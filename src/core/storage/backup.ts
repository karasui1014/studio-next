import { DEFAULT_SECRETARY_SETTINGS, normalizeMilestones, normalizeSettings, SECRETARY_KEYS, type SecretarySettings } from '@/core/secretary/types'

import { mergeActivities, normalizeActivities, readFavorites, readRecent, type Activity } from './activity'
import { draftKey, draftToolId, isDraftToolId } from './draft'
import { fingerprint, normalizeSong, readSongs, songTitle, writeSongs, type Song } from './songs'
import { mergeVisits, readVisits } from './streak'
import { readJson, writeJson } from './write'

/**
 * 書き出しと読み込み。
 *
 * ■ 約束
 * 1. 利用者がこの端末で作ったものは、全部出て、全部戻る
 * 2. 読み込みで、いまあるものを黙って消さない・上書きしない
 * 3. ライセンスキー・権限・ログインの情報は、絶対に出さない
 *
 * 3 のために「出してよいもの」だけを1つずつ書く。
 * 保存領域を丸ごと出す作りにはしないこと。権限の記録はもちろん、
 * 同じ場所（github.io）に置いたほかのアプリの記録まで混ざってしまう。
 *
 * ■ ファイルの形
 * version 2 からの項目名は変えず、足すだけにしている。
 *   version 2 … songs / favorites / recent / secretary
 *   version 3 … ＋ visits / promptDex / lyricsReadings / mvRuns / drafts
 * 読むときは version を見ず、入っている項目だけを使う（古いファイルも、足りないファイルも読める）。
 */

export const BACKUP_VERSION = 3

/** ツールが保存しているもの。キー名は GUIDE.md 4章の約束 */
export const TOOL_KEYS = {
  promptEntries: 'studio-next:prompt-dex:user:v1',
  promptFavorites: 'studio-next:prompt-dex:favorites:v1',
  lyricsReadings: 'studio-next:lyrics-review:readings:v1',
  mvRuns: 'studio-next:mv-idea:runs:v1',
} as const

const LAST_EXPORT_KEY = 'studio-next:last-export:v1'

export interface SecretaryBackup {
  settings: SecretarySettings
  celebratedMilestones: number[]
  /** 画像。data URL のまま持ち出せるようにしている（未設定なら null） */
  avatar: string | null
}

/** 自分用プロンプト。くわしい形は prompt-dex の側が持つので、ここでは最低限だけ見る */
export interface PromptItem extends Record<string, unknown> {
  id: string
  title: string
  prompt: string
}

export interface StudioBackup {
  app: 'ai-music-club-studio'
  version: number
  exportedAt: string
  songs: Song[]
  favorites: Activity[]
  recent: Activity[]
  secretary: SecretaryBackup | null
  visits: string[]
  promptDex: { entries: PromptItem[]; favorites: string[] }
  lyricsReadings: unknown
  mvRuns: unknown
  drafts: Record<string, unknown>
}

type Rec = Record<string, unknown>

function isRec(v: unknown): v is Rec {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function toPromptItems(raw: unknown): PromptItem[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((v): v is PromptItem =>
    isRec(v) && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.prompt === 'string')
}

function toStrings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
}

function toDrafts(raw: unknown): Record<string, unknown> {
  if (!isRec(raw)) return {}
  return Object.fromEntries(Object.entries(raw).filter(([id, v]) => isDraftToolId(id) && isRec(v)))
}

function readDrafts(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      const id = key ? draftToolId(key) : null
      const value = id && key ? readJson(key) : null
      if (id && isRec(value)) out[id] = value
    }
  } catch {
    /* 読めない環境では、書きかけは無いものとして扱う */
  }
  return out
}

function isDefaultSecretary(s: SecretarySettings): boolean {
  return same(s, DEFAULT_SECRETARY_SETTINGS)
}

/** 秘書を一度でも設定したか。初期値のままなら「この端末の設定」とは扱わない */
function currentSecretary(): SecretarySettings | null {
  const raw = readJson(SECRETARY_KEYS.settings)
  if (!raw) return null
  const settings = normalizeSettings(raw)
  return isDefaultSecretary(settings) ? null : settings
}

// ---------------- 書き出し ----------------

/** いま端末にあるものを、書き出す形に集める。avatar は IndexedDB にあるので、呼ぶ側が渡す */
export function collectBackup(avatar: string | null, now = new Date()): StudioBackup {
  return {
    app: 'ai-music-club-studio',
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    songs: readSongs(),
    favorites: readFavorites(),
    recent: readRecent(),
    secretary: {
      settings: normalizeSettings(readJson(SECRETARY_KEYS.settings)),
      celebratedMilestones: normalizeMilestones(readJson(SECRETARY_KEYS.milestones)),
      avatar,
    },
    visits: readVisits(),
    promptDex: {
      entries: toPromptItems(readJson(TOOL_KEYS.promptEntries)),
      favorites: toStrings(readJson(TOOL_KEYS.promptFavorites)),
    },
    lyricsReadings: readJson(TOOL_KEYS.lyricsReadings),
    mvRuns: readJson(TOOL_KEYS.mvRuns),
    drafts: readDrafts(),
  }
}

/** 自分で足したプロンプト（検索用） */
export function readOwnPrompts(): PromptItem[] {
  return toPromptItems(readJson(TOOL_KEYS.promptEntries))
}

/** 最後に書き出した日時（ISO）。まだなら null */
export function readLastExport(): string | null {
  const v = readJson(LAST_EXPORT_KEY)
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null
}

export function markExported(now = new Date()): void {
  writeJson(LAST_EXPORT_KEY, now.toISOString())
}

// ---------------- 読み込み ----------------

export interface ParsedBackup {
  songs: Song[]
  favorites: Activity[]
  recent: Activity[]
  secretary: SecretaryBackup | null
  visits: unknown
  promptDex: { entries: PromptItem[]; favorites: string[] }
  lyricsReadings: unknown
  mvRuns: unknown
  drafts: Record<string, unknown>
  /** 曲の形になっておらず、読めなかった件数 */
  unreadableSongs: number
  /** 日付が無い曲。いまの曲と中身が違っても「新しい」とは言えないので覚えておく */
  undated: Set<string>
  /** 旧Studio（V1）の形のプロンプトを持つ曲の数 */
  legacySongs: number
}

const NOT_STUDIO = 'AI音楽部 Studio の書き出しファイルではないようです'

/** ファイルの中身を調べる。使えないときは、利用者に見せる文を持つ Error を投げる */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('ファイルを読み取れませんでした。途中で切れているか、別の種類のファイルかもしれません')
  }
  if (!isRec(raw)) throw new Error(NOT_STUDIO)

  // プロンプト工房だけの書き出し（entries / favorites が直に入っている）も受け取る
  const data: Rec = raw.kind === 'prompt-dex' ? { promptDex: raw } : raw

  const known = ['songs', 'favorites', 'recent', 'secretary', 'visits', 'promptDex', 'lyricsReadings', 'mvRuns', 'drafts']
  if (!known.some((k) => data[k] !== undefined && data[k] !== null)) throw new Error(NOT_STUDIO)

  const rawSongs = Array.isArray(data.songs) ? (data.songs as unknown[]) : []
  const songs: Song[] = []
  const undated = new Set<string>()
  let legacySongs = 0
  for (const v of rawSongs) {
    const song = normalizeSong(v)
    if (!song) continue
    const r = v as Rec
    if (typeof r.updatedAt !== 'string' || Number.isNaN(Date.parse(r.updatedAt))) undated.add(song.id)
    if ((Array.isArray(r.sunoPrompts) && r.sunoPrompts.length > 0) || (Array.isArray(r.mvPrompts) && r.mvPrompts.length > 0)) legacySongs++
    songs.push(song)
  }

  const sec = isRec(data.secretary) && isRec(data.secretary.settings) ? data.secretary : null
  const dex = isRec(data.promptDex) ? data.promptDex : {}

  return {
    songs,
    favorites: normalizeActivities(data.favorites),
    recent: normalizeActivities(data.recent),
    secretary: sec && {
      settings: normalizeSettings(sec.settings),
      celebratedMilestones: normalizeMilestones(sec.celebratedMilestones),
      avatar: typeof sec.avatar === 'string' && sec.avatar.startsWith('data:image/') ? sec.avatar : null,
    },
    visits: data.visits,
    promptDex: { entries: toPromptItems(dex.entries), favorites: toStrings(dex.favorites) },
    lyricsReadings: data.lyricsReadings ?? null,
    mvRuns: data.mvRuns ?? null,
    drafts: toDrafts(data.drafts),
    unreadableSongs: rawSongs.length - songs.length,
    undated,
    legacySongs,
  }
}

/** 項目の並び順が違うだけのものを「違う」と言わないための比べ方 */
function stable(v: unknown): string {
  return JSON.stringify(v, (_k, value: unknown) =>
    isRec(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value) ?? ''
}

function same(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b)
}

/** 中身が同じか。更新日時だけの違いは、作品の違いとは数えない */
function sameContent(a: Rec, b: Rec): boolean {
  return same({ ...a, createdAt: '', updatedAt: '' }, { ...b, createdAt: '', updatedAt: '' })
}

export interface Conflicts {
  /** 同じ曲・同じプロンプトなのに、中身が違うもの */
  items: { kind: 'song' | 'prompt'; title: string }[]
  /** 秘書の設定か画像が違う */
  secretary: boolean
  /** 書きかけが違うツールのid */
  drafts: string[]
}

export function hasConflicts(c: Conflicts): boolean {
  return c.items.length > 0 || c.secretary || c.drafts.length > 0
}

/** 読み込む前に、いまの内容とぶつかるものを調べる（何も書きかえない） */
export function findConflicts(p: ParsedBackup, currentAvatar: string | null): Conflicts {
  const items: Conflicts['items'] = []

  const songs = new Map(readSongs().map((s) => [s.id, s]))
  for (const s of p.songs) {
    const now = songs.get(s.id)
    if (now && !sameContent(now as unknown as Rec, s as unknown as Rec)) items.push({ kind: 'song', title: songTitle(now) })
  }
  const prompts = new Map(toPromptItems(readJson(TOOL_KEYS.promptEntries)).map((e) => [e.id, e]))
  for (const e of p.promptDex.entries) {
    const now = prompts.get(e.id)
    if (now && !sameContent(now, e)) items.push({ kind: 'prompt', title: now.title.trim() || '無題のプロンプト' })
  }

  const mine = currentSecretary()
  const incoming = p.secretary
  const drafts = readDrafts()

  return {
    items,
    secretary: Boolean(incoming) && (
      (mine !== null && !isDefaultSecretary(incoming!.settings) && !same(mine, incoming!.settings)) ||
      (currentAvatar !== null && incoming!.avatar !== null && currentAvatar !== incoming!.avatar)
    ),
    drafts: Object.keys(p.drafts).filter((id) => drafts[id] !== undefined && !same(drafts[id], p.drafts[id])),
  }
}

export interface ImportChoices {
  /**
   * 中身の違う曲・プロンプトをどうするか。
   *   newer … 更新が新しいほうを残す
   *   both  … いまのものはそのまま、ファイルの分を別の1件として足す
   */
  items: 'newer' | 'both'
  /** 秘書の設定を、ファイルのものに置きかえるか */
  secretary: boolean
  /** 書きかけを、ファイルのものに置きかえるか */
  drafts: boolean
}

/** 聞かずに済むときの初期値。いまあるものを残す側に倒す */
export const SAFE_CHOICES: ImportChoices = { items: 'newer', secretary: false, drafts: false }

export interface ImportResult {
  /** 戻したものを「曲3曲」のような形で。何も変わらなければ空 */
  restored: string[]
  /** 利用者に知らせておくこと（残したもの・読めなかったもの） */
  notes: string[]
  /** 端末の空きが足りないなどで、保存できなかったもの */
  failed: string[]
  /** 画像を戻すべきとき、その data URL。IndexedDB への保存は呼ぶ側で行う */
  avatar: string | null
}

interface Item { id: string; title: string; updatedAt?: unknown }

/**
 * id で合流する。いまあるものは減らさない。
 * 「両方」のときに足す1件の id は中身から決めるので、同じファイルを2回読んでも増えない。
 */
function mergeItems<T extends Item>(
  current: T[], incoming: T[], mode: ImportChoices['items'], undated: ReadonlySet<string> = new Set(),
) {
  const list = [...current]
  const at = new Map(list.map((v, i) => [v.id, i]))
  let added = 0
  let updated = 0
  let kept = 0
  const push = (v: T) => { at.set(v.id, list.length); list.push(v); added++ }

  for (const v of incoming) {
    const i = at.get(v.id)
    if (i === undefined) { push(v); continue }
    const now = list[i]
    if (sameContent(now as unknown as Rec, v as unknown as Rec)) continue
    if (mode === 'both') {
      const { updatedAt: _ignored, ...content } = v as unknown as Rec
      const id = `${v.id}-copy-${fingerprint(stable(content))}`
      if (!at.has(id)) push({ ...v, id, title: `${v.title.trim() || '無題'}（読み込んだ分）` })
      continue
    }
    const fileIsNewer = !undated.has(v.id) &&
      (Date.parse(String(v.updatedAt)) || 0) > (Date.parse(String(now.updatedAt)) || 0)
    if (fileIsNewer) { list[i] = v; updated++ } else kept++
  }
  return { list, added, updated, kept }
}

/**
 * ツールが持つ記録（直した読み・MVの企画）の合流。
 * 形はツールごとに違い、これからも変わりうるので、形を決めつけずに
 * 「無いものだけを足し、いまある値はそのまま」にする。
 */
export function mergeKeepingCurrent(current: unknown, incoming: unknown): { value: unknown; added: number } {
  if (current === null || current === undefined) {
    const added = Array.isArray(incoming) ? incoming.length : isRec(incoming) ? Object.keys(incoming).length : incoming == null ? 0 : 1
    return { value: incoming ?? null, added }
  }
  if (Array.isArray(current) && Array.isArray(incoming)) {
    const keyOf = (v: unknown) => (isRec(v) && typeof v.id === 'string' ? `id:${v.id}` : stable(v))
    const seen = new Set(current.map(keyOf))
    const fresh = incoming.filter((v) => !seen.has(keyOf(v)))
    return { value: [...current, ...fresh], added: fresh.length }
  }
  if (isRec(current) && isRec(incoming)) {
    const value: Rec = { ...current }
    let added = 0
    for (const [k, v] of Object.entries(incoming)) {
      if (k === '__proto__') continue
      if (!Object.hasOwn(value, k)) { value[k] = v; added++; continue }
      const inner = mergeKeepingCurrent(value[k], v)
      value[k] = inner.value
      added += inner.added
    }
    return { value, added }
  }
  return { value: current, added: 0 }
}

/** ファイルの内容を、この端末に足す */
export function applyBackup(p: ParsedBackup, choices: ImportChoices, currentAvatar: string | null): ImportResult {
  const restored: string[] = []
  const notes: string[] = []
  const failed: string[] = []

  /** 保存を試し、できたら restored、できなければ failed に入れる */
  const put = (label: string, ok: boolean, text: string) => {
    if (ok) restored.push(text)
    else failed.push(label)
  }

  // 曲（いちばん大事なので最初に。空きが足りないときも、曲から戻す）
  const songs = mergeItems(readSongs(), p.songs, choices.items, p.undated)
  if (songs.added + songs.updated > 0) {
    put('曲', writeSongs(songs.list), `曲 ${songs.added + songs.updated}曲${songs.updated > 0 ? `（うち${songs.updated}曲は、ファイルの新しい内容に更新）` : ''}`)
  }
  if (songs.kept > 0) notes.push(`${songs.kept}曲は、この端末のほうが新しいため、いまの内容を残しました。`)

  // 自分用プロンプトと★
  const prompts = mergeItems(toPromptItems(readJson(TOOL_KEYS.promptEntries)), p.promptDex.entries, choices.items)
  if (prompts.added + prompts.updated > 0) {
    put('自分用プロンプト', writeJson(TOOL_KEYS.promptEntries, prompts.list), `自分用プロンプト ${prompts.added + prompts.updated}件`)
  }
  if (prompts.kept > 0) notes.push(`自分用プロンプト${prompts.kept}件は、この端末のほうが新しいため、いまの内容を残しました。`)

  const stars = toStrings(readJson(TOOL_KEYS.promptFavorites))
  const newStars = [...new Set(p.promptDex.favorites)].filter((id) => !stars.includes(id))
  if (newStars.length > 0) {
    put('プロンプトの★', writeJson(TOOL_KEYS.promptFavorites, [...stars, ...newStars]), `プロンプト工房の★ ${newStars.length}件`)
  }

  // ホームのお気に入りと履歴
  const acts = mergeActivities({ recent: p.recent, favorites: p.favorites })
  if (!acts.ok) failed.push('お気に入り・履歴')
  else {
    if (acts.favorites > 0) restored.push(`ホームのお気に入り ${acts.favorites}件`)
    if (acts.recent > 0) restored.push(`最近ひらいたもの ${acts.recent}件`)
  }

  // ツールの記録
  for (const [key, incoming, label, unit] of [
    [TOOL_KEYS.lyricsReadings, p.lyricsReadings, '直した読み', '件'],
    [TOOL_KEYS.mvRuns, p.mvRuns, 'MVの企画', '件'],
  ] as const) {
    if (incoming === null) continue
    const m = mergeKeepingCurrent(readJson(key), incoming)
    if (m.added > 0) put(label, writeJson(key, m.value), `${label} ${m.added}${unit}`)
  }

  // 書きかけ
  const drafts = readDrafts()
  let draftCount = 0
  let draftFailed = false
  for (const [id, value] of Object.entries(p.drafts)) {
    if (drafts[id] !== undefined && (same(drafts[id], value) || !choices.drafts)) continue
    if (writeJson(draftKey(id), value)) draftCount++
    else draftFailed = true
  }
  if (draftCount > 0) restored.push(`ツールの書きかけ ${draftCount}件`)
  if (draftFailed) failed.push('ツールの書きかけ')

  // 開いた日の記録
  const visits = mergeVisits(p.visits)
  if (visits.added > 0) put('開いた日の記録', visits.ok, `開いた日の記録 ${visits.added}日分`)

  // AI秘書
  let avatar: string | null = null
  if (p.secretary) {
    const mine = currentSecretary()
    // ファイルの側が初期値のままなら、いまの設定を初期値に戻してしまわないよう触らない
    const settingsDiffer = !isDefaultSecretary(p.secretary.settings) && !same(mine, p.secretary.settings)
    let touched = false
    let ok = true
    if (settingsDiffer && (mine === null || choices.secretary)) {
      ok = writeJson(SECRETARY_KEYS.settings, p.secretary.settings)
      touched = true
    }
    const milestones = normalizeMilestones(readJson(SECRETARY_KEYS.milestones))
    const merged = [...new Set([...milestones, ...p.secretary.celebratedMilestones])]
    if (merged.length > milestones.length) ok = writeJson(SECRETARY_KEYS.milestones, merged) && ok

    if (p.secretary.avatar && p.secretary.avatar !== currentAvatar && (currentAvatar === null || choices.secretary)) {
      avatar = p.secretary.avatar
      touched = true
    }
    if (!ok) failed.push('AI秘書の設定')
    else if (touched) restored.push('AI秘書の設定')
  }

  if (p.unreadableSongs > 0) notes.push(`曲として読み取れないデータが${p.unreadableSongs}件あり、読み込めませんでした。`)
  if (p.legacySongs > 0) {
    notes.push(`旧Studioの形のプロンプトが入った曲が${p.legacySongs}曲あります。プロンプトはまだ画面に出せませんが、消さずに持っています。`)
  }
  return { restored, notes, failed, avatar }
}

/** 結果を、画面に出す文にする */
export function describeImport(r: ImportResult): string {
  const lines: string[] = []
  if (r.restored.length > 0) lines.push(`戻しました：${r.restored.join('、')}。`)
  else if (r.failed.length === 0) lines.push('新しく足すものはありませんでした。このファイルの内容は、もうこの端末に入っています。')
  if (r.failed.length > 0) {
    lines.push(`保存できませんでした：${r.failed.join('、')}。端末の空きが足りないのかもしれません。ファイルは消さずに取っておいてください。`)
  }
  return [...lines, ...r.notes].join('\n')
}

/** いま端末にあるものの件数。データ管理の一覧に使う */
export function countStored(): { label: string; count: number; unit: string }[] {
  const size = (v: unknown): number =>
    Array.isArray(v) ? v.length : isRec(v) ? Object.keys(v).length : 0
  return [
    { label: '曲', count: readSongs().length, unit: '曲' },
    { label: '自分用プロンプト', count: toPromptItems(readJson(TOOL_KEYS.promptEntries)).length, unit: '件' },
    { label: 'プロンプト工房の★', count: toStrings(readJson(TOOL_KEYS.promptFavorites)).length, unit: '件' },
    { label: 'ホームのお気に入り', count: readFavorites().length, unit: '件' },
    { label: '最近ひらいたもの', count: readRecent().length, unit: '件' },
    { label: '直した読み', count: size(readJson(TOOL_KEYS.lyricsReadings)), unit: '件' },
    { label: 'MVの企画', count: size(readJson(TOOL_KEYS.mvRuns)), unit: '件' },
    { label: 'ツールの書きかけ', count: Object.keys(readDrafts()).length, unit: '件' },
    { label: '開いた日の記録', count: readVisits().length, unit: '日分' },
  ]
}

