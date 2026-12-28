import { fitTips } from './advice'
import { readBpm, readVocal } from './readStyle'
import { applySwap, describeSwap, type Swap } from './swap'
import {
  bpmToBand, createEmptyEntryInput, normalizeEntry, PROMPT_DEX_SCHEMA_VERSION, UNSORTED_GENRE, VOCAL_OPTIONS,
  type PromptEntry,
} from './types'

/**
 * 自分用プロンプトの入力欄と、保存する形の間をつなぐ。
 *
 * 入力欄は、題名とスタイルだけ書けば貯められるようにする。
 * 声と速さは本文に書いてあることが多いので、空なら本文から読み取る。
 */

export interface EntryForm {
  title: string
  prompt: string
  genre: string
  /** VOCAL_OPTIONS の値。空なら本文から見分ける */
  vocal: string
  memo: string
  styleLong: string
  exclude: string
  lyricTemplate: string
}

export function createEntryForm(): EntryForm {
  return { title: '', prompt: '', genre: '', vocal: '', memo: '', styleLong: '', exclude: '', lyricTemplate: '' }
}

export function formFromEntry(entry: PromptEntry): EntryForm {
  return {
    title: entry.title,
    prompt: entry.prompt,
    genre: entry.genre === UNSORTED_GENRE ? '' : entry.genre,
    vocal: VOCAL_OPTIONS.some((v) => v.value === entry.vocal) ? entry.vocal : '',
    memo: entry.description,
    styleLong: entry.styleLong ?? '',
    exclude: entry.exclude ?? '',
    lyricTemplate: entry.lyricTemplate ?? '',
  }
}

/**
 * 書きかけを読み戻すとき、入力欄の形に合わせる。
 * 文字でないものが1つでも混ざっていると、入力欄を開いた瞬間に画面が真っ白になっていた。
 */
export function readForm(saved: unknown): EntryForm {
  const from = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>
  const form = createEntryForm()
  for (const key of Object.keys(form) as (keyof EntryForm)[]) {
    const value = from[key]
    if (typeof value === 'string') form[key] = value
  }
  if (!VOCAL_OPTIONS.some((v) => v.value === form.vocal)) form.vocal = ''
  return form
}

/**
 * 入力欄の1つを書き換える。
 *
 * スタイルの female を male に直したのに「声」の欄が女性のまま残ると、逆の設定を Suno に入れることになる。
 * だから、スタイルに書いてある声が開いたときと変わったら、「声」の欄も合わせる。
 * 「声」を自分で選んだあと（voicePicked）は、勝手に変えない。
 */
export function changeForm(form: EntryForm, patch: Partial<EntryForm>, start: EntryForm, voicePicked: boolean): EntryForm {
  const next = { ...form, ...patch }
  // 空の欄は「スタイルから読み取る」なので、もともと食い違わない
  if (patch.prompt === undefined || patch.vocal !== undefined || voicePicked || !start.vocal) return next
  const [was, now] = [readVocal(start.prompt), readVocal(next.prompt)]
  return { ...next, vocal: now && now !== was ? now : start.vocal }
}

const CLEAR_VOICES = ['female', 'male', 'instrumental']

/** 欄どうしで声が食い違っている所。合唱が混ざる「男女」は、食い違いと言い切れないので数えない */
export function voiceGaps(form: EntryForm): {
  /** スタイルに書いてある声（「声」の欄と違うとき） */
  prompt?: string
  /** これから保存する声と違う声が書いてある、ほかの欄 */
  others: ('styleLong' | 'lyricTemplate')[]
} {
  const differs = (written: string, chosen: string) =>
    CLEAR_VOICES.includes(written) && CLEAR_VOICES.includes(chosen) && written !== chosen
  const inPrompt = readVocal(form.prompt)
  const inTemplate = readVocal(form.lyricTemplate)
  const chosen = form.vocal || inPrompt
  return {
    ...(differs(inPrompt, chosen) ? { prompt: inPrompt } : {}),
    others: [
      ...(differs(readVocal(form.styleLong), chosen) ? ['styleLong' as const] : []),
      // 骨組みの [Instrumental] は間奏のことなので、歌なしとは読まない
      ...(inTemplate !== 'instrumental' && differs(inTemplate, chosen) ? ['lyricTemplate' as const] : []),
    ],
  }
}

export function isFormEmpty(form: EntryForm): boolean {
  return Object.values(form).every((v) => !v.trim())
}

export function validateForm(form: EntryForm): { title?: string; prompt?: string } {
  return {
    ...(form.title.trim() ? {} : { title: '題名を入れてください' }),
    ...(form.prompt.trim() ? {} : { prompt: 'スタイル（Suno に貼る文）を入れてください' }),
  }
}

function newId(): string {
  return `mine-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** 入力欄から、新しい自分用プロンプトを作る。base を渡すと、欄に無い項目（コツ・設定など）を引き継ぐ */
export function entryFromForm(form: EntryForm, base?: PromptEntry, now = new Date()): PromptEntry {
  const at = now.toISOString()
  const text = `${form.prompt}\n${form.styleLong}`
  const bpm = readBpm(form.prompt) ?? readBpm(form.styleLong)
  const optional = (v: string) => (v.trim() ? v.trim() : undefined)
  const vocal = form.vocal || readVocal(text)
  const next: PromptEntry = {
    ...createEmptyEntryInput(),
    ...base,
    id: newId(),
    title: form.title.trim(),
    prompt: form.prompt.trim(),
    description: form.memo.trim(),
    genre: form.genre.trim() || UNSORTED_GENRE,
    vocal,
    bpm: bpm ? bpmToBand(bpm) ?? 'mid' : base?.bpm ?? '',
    bpmNumber: bpm ?? base?.bpmNumber,
    styleLong: optional(form.styleLong),
    exclude: optional(form.exclude),
    lyricTemplate: optional(form.lyricTemplate),
    beginnerFriendly: false,
    createdAt: at,
    updatedAt: at,
    source: 'user',
    schemaVersion: PROMPT_DEX_SCHEMA_VERSION,
  }
  return tidy(next, base)
}

/** 編集を反映する。id・作った日・出どころは変えない */
export function applyForm(entry: PromptEntry, form: EntryForm, now = new Date()): PromptEntry {
  const edited = entryFromForm(form, entry, now)
  return tidy({
    ...edited,
    id: entry.id,
    source: entry.source,
    createdAt: entry.createdAt,
    beginnerFriendly: entry.beginnerFriendly,
    // 本文から数字が消えたら、速さの札も外す
    ...(readBpm(form.prompt) === undefined && readBpm(form.styleLong) === undefined && form.prompt.trim() !== entry.prompt
      ? { bpm: '', bpmNumber: undefined }
      : {}),
  }, entry)
}

/** 直して合わなくなった助言を外し、声の設定も本文に合わせる */
function tidy(entry: PromptEntry, before?: PromptEntry): PromptEntry {
  const tips = before ? fitTips(entry, before) : { settings: entry.settings }
  const settings = tips.settings && { ...tips.settings }
  if (settings) {
    if (entry.vocal === 'female' || entry.vocal === 'male') settings.vocalGender = entry.vocal
    else delete settings.vocalGender
    if (entry.vocal === 'instrumental') settings.instrumental ??= true
    else if (entry.vocal) delete settings.instrumental
  }
  const next: PromptEntry = { ...entry, ...tips, settings }
  // undefined の項目を残さない（書き出したファイルを読み戻したときに、違うものに見えないように）
  return Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as unknown as PromptEntry
}

/** 8月までに貯めたものには、BPM の数字や声が入っていないことがある。本文に書いてあれば読んで補う */
export function fillFromPrompt(entry: PromptEntry): PromptEntry {
  const bpmNumber = entry.bpmNumber ?? readBpm(entry.prompt)
  return {
    ...entry,
    ...(bpmNumber === undefined ? {} : { bpmNumber, bpm: bpmToBand(bpmNumber) ?? entry.bpm }),
    vocal: entry.vocal || readVocal(entry.prompt),
  }
}

/**
 * 見本を写して、直せる入力欄にする。
 * 速さ・声・楽器を差し替えている途中なら、画面に見えている差し替えたあとの文を入れる
 * （前は差し替える前の文が入り、直したことが黙って消えていた）。
 */
export function formFromSample(entry: PromptEntry, swap: Swap = {}): EntryForm {
  const swapped = applySwap(entry, swap)
  if (swapped.changes.length > 0) return { ...formFromEntry(swapped.entry), ...describeSwap(entry, swapped) }
  return { ...formFromEntry(entry), title: `${entry.title}（自分用）` }
}

// ---------- 保存データの読み書き ----------

/**
 * 保存してある中身のうち、1件だけを書き換える。
 *
 * 読めない形のものや、このツールが知らない項目が混ざっていても、そのまま残す。
 * 「読めなかったから消えた」を起こさないため、必ず保存してある生の配列に対して行う。
 */
export function putEntry(raw: unknown[], entry: PromptEntry): unknown[] {
  let replaced = false
  const next = raw.map((item) => {
    if (replaced || !isEntryWithId(item, entry.id)) return item
    replaced = true
    const unknownKeys = Object.fromEntries(
      Object.entries(item as Record<string, unknown>).filter(([k]) => !KNOWN_KEYS.has(k)),
    )
    return { ...unknownKeys, ...entry }
  })
  return replaced ? next : [entry, ...next]
}

/**
 * 同じ id の項目が2つあると、片方を消して元に戻したとき、もう片方を上書きしてしまう。
 * 2つ目からは、別の id を付ける。読むだけのときも書くときも同じ付け方なので、画面と保存データで食い違わない。
 * taken には、見本の id を渡す（見本と同じ id の自分用も、別のものとして扱うため）。
 */
export function separateIds(raw: unknown[], taken: Iterable<string> = []): unknown[] {
  const used = new Set(taken)
  const own = new Set(raw.map((item) => normalizeEntry(item, 'user')?.id))
  return raw.map((item) => {
    const id = normalizeEntry(item, 'user')?.id
    if (id === undefined) return item
    if (!used.has(id)) {
      used.add(id)
      return item
    }
    let n = 2
    while (used.has(`${id}~${n}`) || own.has(`${id}~${n}`)) n += 1
    used.add(`${id}~${n}`)
    return { ...(item as Record<string, unknown>), id: `${id}~${n}` }
  })
}

export function dropEntry(raw: unknown[], id: string): unknown[] {
  const at = raw.findIndex((item) => isEntryWithId(item, id))
  return at < 0 ? raw : raw.filter((_, i) => i !== at)
}

function isEntryWithId(item: unknown, id: string): boolean {
  return normalizeEntry(item, 'user')?.id === id
}

const KNOWN_KEYS = new Set([
  'id', 'title', 'prompt', 'styleLong', 'exclude', 'lyricTemplate', 'settings', 'targetModel', 'checkedAt', 'checkedModel',
  'checkedNote', 'bpmNumber', 'keywords', 'description', 'genre', 'subgenre', 'emotions', 'bpm', 'vocal', 'instruments', 'era',
  'uses', 'services', 'beginnerFriendly', 'successPoints', 'failurePoints', 'adjustments', 'tags', 'version', 'createdAt',
  'updatedAt', 'source', 'schemaVersion',
])
