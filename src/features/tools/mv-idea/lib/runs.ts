import { onRetrySave, reportSave } from '@/core/storage/saveState'
import { refreshDetail } from './generate'
import { newId } from './deps'
import { createEmptyInput, type MvIdeaInput, type MvIdeaResult, type MvPlanDetail, type MvShot } from './types'

/**
 * 作った企画を端末の中に残す（最新10件。手で直した企画は、数に関係なく残す）。
 *
 * ■ 気をつけていること
 * - プロンプトと「まとめて作る」は、ショットと設定から作り直せるので保存しない。
 *   1件が3分の1ほどになり、曲や歌詞の保存を圧迫しない。
 * - 読めない形のもの（新しい版で保存したものなど）は、画面に出さないだけで消さない。
 * - 保存できなかったときは false を返す。黙っていると、残っていると思って閉じてしまう。
 */
export const RUNS_KEY = 'studio-next:mv-idea:runs:v1'
export const MAX_RUNS = 10

export interface MvRun {
  id: string
  createdAt: string
  updatedAt: string
  /** 曲一覧から読み込んだときの曲 */
  songId: string | null
  /** 案を出したときの入力。画面の入力欄とは別に持つ（あとで入力を変えても混ざらない） */
  input: MvIdeaInput
  /** ショット表まで開いていれば result.detail に入る */
  result: MvIdeaResult
  /** ショット表を手で直したか。直したものは、別の案を開いても上書きしない */
  edited: boolean
  /** カットごとの「作り直し」の回数 */
  turns: Record<string, number>
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

function safeStorage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function packShot(s: MvShot): MvShot {
  const { imagePromptJa: _a, videoPromptJa: _b, genGroup: _c, ...rest } = s
  return { ...rest, imagePrompt: '', videoPrompt: '', negativePrompt: '' }
}

/** 作り直せるものを外す */
export function packDetail(detail: MvPlanDetail): MvPlanDetail {
  const { generations: _g, ...rest } = detail
  return { ...rest, shots: detail.shots.map(packShot) }
}

const pack = (run: MvRun): MvRun => ({
  ...run, result: { ...run.result, input: undefined, ...(run.result.detail ? { detail: packDetail(run.result.detail) } : {}) },
})

/** 保存した形から戻す。使えない形なら null */
function unpack(raw: unknown): MvRun | null {
  if (!isRec(raw) || typeof raw.id !== 'string' || !isRec(raw.input) || !isRec(raw.result)) return null
  const result = raw.result as unknown as MvIdeaResult
  if (!Array.isArray(result.concepts) || result.concepts.length === 0
    || !result.concepts.every((c) => isRec(c) && typeof c.id === 'string' && typeof c.conceptTitle === 'string')) return null
  const input: MvIdeaInput = { ...createEmptyInput(), ...(raw.input as Partial<MvIdeaInput>) }
  const date = typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)) ? raw.createdAt : new Date(0).toISOString()
  let detail: MvPlanDetail | undefined
  try {
    const d = result.detail
    if (d && Array.isArray(d.shots) && d.shots.length > 0 && Array.isArray(d.timeline) && isRec(d.consistency)) detail = refreshDetail(d)
  } catch {
    // ショット表が壊れていても、3案は開けるようにする
  }
  return {
    id: raw.id,
    createdAt: date,
    updatedAt: typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)) ? raw.updatedAt : date,
    songId: typeof raw.songId === 'string' ? raw.songId : null,
    input,
    result: { ...result, conversionNotes: Array.isArray(result.conversionNotes) ? result.conversionNotes : [], input, detail },
    edited: raw.edited === true,
    turns: isRec(raw.turns) ? (raw.turns as Record<string, number>) : {},
  }
}

function readRaw(storage: Store | null): unknown[] {
  try {
    const v: unknown = JSON.parse(storage?.getItem(RUNS_KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

function write(list: unknown[], storage: Store | null): boolean {
  try {
    if (!storage) return false
    storage.setItem(RUNS_KEY, JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

/** 一覧に出すぶんだけの、軽い情報 */
export interface MvRunSummary {
  id: string
  updatedAt: string
  songTitle: string
  conceptTitle: string
  /** ショット表まで作ったもののカット数。まだなら0 */
  cuts: number
  edited: boolean
  /** 端末に残せていなくて、このページを閉じると消えるもの */
  unsaved?: boolean
}

const timeOf = (v: unknown) => (isRec(v) && typeof v.updatedAt === 'string' ? Date.parse(v.updatedAt) || 0 : 0)

/** 新しい順の一覧 */
export function listRuns(storage: Store | null = safeStorage()): MvRunSummary[] {
  return readRaw(storage).filter((r) => isReadable(r)).sort((a, b) => timeOf(b) - timeOf(a)).map((r) => summaryOf(r as unknown as MvRun))
}

function summaryOf(run: MvRun): MvRunSummary {
  const { result } = run
  const open = result.concepts.find((c) => c.id === result.selectedConceptId)
  return {
    id: run.id,
    updatedAt: run.updatedAt,
    songTitle: String(run.input.title ?? '').trim(),
    conceptTitle: result.detail?.conceptTitle ?? open?.conceptTitle ?? result.concepts[0].conceptTitle,
    cuts: Array.isArray(result.detail?.shots) ? result.detail.shots.length : 0,
    edited: run.edited === true,
  }
}

/** 一覧に出せる形か（プロンプトの組み立てはせず、形だけを見る） */
function isReadable(v: unknown): boolean {
  if (!isRec(v) || typeof v.id !== 'string' || !isRec(v.input) || !isRec(v.result)) return false
  const { concepts } = v.result
  return Array.isArray(concepts) && concepts.length > 0
    && concepts.every((c) => isRec(c) && typeof c.id === 'string' && typeof c.conceptTitle === 'string')
}

export function loadRun(id: string | null, storage: Store | null = safeStorage()): MvRun | null {
  if (!id) return null
  const raw = readRaw(storage).find((r) => isRec(r) && r.id === id)
  try {
    return raw ? unpack(raw) : null
  } catch {
    return null
  }
}

/** その曲の、いちばん新しい企画 */
export function latestRunOf(songId: string, storage: Store | null = safeStorage()): MvRun | null {
  const raw = readRaw(storage).filter((r) => isRec(r) && r.songId === songId && isReadable(r)).sort((a, b) => timeOf(b) - timeOf(a))[0]
  return isRec(raw) ? loadRun(String(raw.id), storage) : null
}

/**
 * 保存する。10件を超えたら古いものを外す。
 * 先に外すのは「3案を見ただけ」のもの、次に「開いただけ」のもの。
 * 手で直したショット表は、作り直せない利用者の作品なので、自動では外さない。
 * 増えすぎたときは、どれを消すかを画面で選んでもらう（oldEditedRuns）。
 */
export function storeRun(run: MvRun, storage: Store | null = safeStorage()): boolean {
  let list = [pack(run) as unknown, ...readRaw(storage).filter((r) => !(isRec(r) && r.id === run.id))]
  const readable = list.filter(isReadable) as unknown as MvRun[]
  if (readable.length > MAX_RUNS) {
    const rank = (r: MvRun) => (r.result.detail ? 1 : 0)
    const drop = new Set(
      [...readable].filter((r) => r.id !== run.id && r.edited !== true)
        .sort((a, b) => rank(a) - rank(b) || timeOf(a) - timeOf(b))
        .slice(0, readable.length - MAX_RUNS).map((r) => r.id),
    )
    list = list.filter((r) => !(isRec(r) && drop.has(String(r.id))))
  }
  return write(list, storage)
}

/** 直した企画が上限より多いとき、古いほうから知らせるぶん。無ければ空 */
export function oldEditedRuns(runs: MvRunSummary[]): MvRunSummary[] {
  const edited = runs.filter((r) => r.edited)
  return edited.length > MAX_RUNS ? edited.slice(MAX_RUNS).reverse() : []
}

export function deleteRun(id: string, storage: Store | null = safeStorage()): boolean {
  return write(readRaw(storage).filter((r) => !(isRec(r) && r.id === id)), storage)
}

export function createRun(input: MvIdeaInput, result: MvIdeaResult, songId: string | null, now = new Date()): MvRun {
  const at = now.toISOString()
  return { id: `mv-${newId()}`, createdAt: at, updatedAt: at, songId, input, result, edited: false, turns: {} }
}

// ---------------------------------------------------------------------------
// 画面から使う保存。別のタブでの直しと、端末がいっぱいのときに気をつける
// ---------------------------------------------------------------------------

/**
 * 端末に残せなかった企画。ページを開いている間だけ、ここで預かる。
 * 預からないと、残せないまま別の画面へ移っただけで、直したショット表が消えてしまう。
 */
const held = new Map<string, MvRun>()

/** このタブが最後に見た、保存ずみの企画の時刻。別のタブで直されたかを見分ける */
const seen = new Map<string, string>()

export const unsavedRunKey = (id: string): string => `${RUNS_KEY}#${id}`

function storedAt(id: string, storage: Store | null): string | null {
  const raw = readRaw(storage).find((r) => isRec(r) && r.id === id)
  return isRec(raw) ? String(raw.updatedAt ?? '') : null
}

/** 開いてから保存するまでの間に、別のタブで直されたか */
function changedElsewhere(id: string, storage: Store | null): boolean {
  const known = seen.get(id)
  const now = storedAt(id, storage)
  return known !== undefined && now !== null && now !== known
}

/** 企画を開く。預かっているものがあれば、そちらが新しい */
export function openRun(id: string | null, storage: Store | null = safeStorage()): MvRun | null {
  if (!id) return null
  const kept = held.get(id)
  if (kept) return kept
  const run = loadRun(id, storage)
  const at = storedAt(id, storage)
  if (run && at !== null) seen.set(id, at)
  return run
}

/** その曲の、いちばん新しい企画を開く。預かっているものも見る */
export function openLatestOf(songId: string, storage: Store | null = safeStorage()): MvRun | null {
  const kept = [...held.values()].filter((r) => r.songId === songId).sort((a, b) => timeOf(b) - timeOf(a))[0]
  const saved = latestRunOf(songId, storage)
  return openRun(kept && timeOf(kept) >= timeOf(saved) ? kept.id : saved?.id ?? null, storage)
}

/**
 * 画面で直した企画を残す。
 * - 別のタブで先に直されていたら、上書きせずに、別の企画として残す（copied が true）
 * - 端末に残せなければ預かっておき、画面全体の帯で知らせる
 */
export function saveRun(run: MvRun, storage: Store | null = safeStorage()): { run: MvRun; saved: boolean; copied: boolean } {
  const copied = changedElsewhere(run.id, storage)
  const next = copied ? { ...run, id: `mv-${newId()}`, createdAt: run.updatedAt } : run
  if (copied) forget(run.id)
  const saved = storeRun(next, storage)
  if (saved) {
    held.delete(next.id)
    seen.set(next.id, next.updatedAt)
  } else held.set(next.id, next)
  reportSave(unsavedRunKey(next.id), saved, 'input')
  return { run: next, saved, copied }
}

/** 預かっている企画を手放す */
function forget(id: string): void {
  held.delete(id)
  reportSave(unsavedRunKey(id), true, 'input')
}

/** 消す。預かっている分も消す */
export function discardRun(id: string, storage: Store | null = safeStorage()): boolean {
  forget(id)
  seen.delete(id)
  return deleteRun(id, storage)
}

/** 「前に作った企画」に出すもの。残せていない企画も、開き直せるように入れる */
export function listOpenable(storage: Store | null = safeStorage()): MvRunSummary[] {
  const waiting = [...held.values()].map((r) => ({ ...summaryOf(r), unsaved: true }))
  return [...waiting, ...listRuns(storage).filter((r) => !held.has(r.id))].sort((a, b) => timeOf(b) - timeOf(a))
}

// 空きができたら、預かっている企画も入れる。別のタブで直されていたら、次に直したときに分けて残す
onRetrySave(() => held.forEach((run) => { if (!changedElsewhere(run.id, safeStorage())) saveRun(run) }))

/** テスト用。ページを開きなおしたときと同じ状態にする */
export function resetOpenRuns(): void {
  held.clear()
  seen.clear()
}
