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

export function isFormEmpty(form: EntryForm): boolean {
  return Object.values(form).every((v) => !v.trim())
}

export function validateForm(form: EntryForm): { title?: string; prompt?: string } {
  return {
    ...(form.title.trim() ? {} : { title: '題名を入れてください' }),
    ...(form.prompt.trim() ? {} : { prompt: 'スタイル（Suno に貼る文）を入れてください' }),
  }
}

/** 本文の「128 BPM」「BPM128」から数字を読む */
export function readBpm(text: string): number | undefined {
  const m = /(\d{2,3})\s*bpm/i.exec(text.normalize('NFKC')) ?? /bpm\s*[:：=]?\s*(\d{2,3})/i.exec(text.normalize('NFKC'))
  const n = m ? Number(m[1]) : NaN
  return n >= 30 && n <= 300 ? n : undefined
}

/** 本文から声を見分ける。分からなければ空（決めつけない） */
export function readVocal(text: string): string {
  const t = text.normalize('NFKC').toLowerCase()
  const female = /\bfemale\b|\bwoman\b|\bgirl/.test(t) || /女性|女声|女の子/.test(t)
  const male = /\bmale\b|\bman\b|\bboy/.test(t) || /男性|男声|男の子/.test(t)
  if ((female && male) || /\bduet\b|デュエット|男女/.test(t)) return 'mixed'
  if (female) return 'female'
  if (male) return 'male'
  if (/\binstrumental\b(?!\s+(?:break|solo|interlude))|インスト|歌なし|\bno vocals?\b/.test(t)) return 'instrumental'
  return ''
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
  return tidy(next)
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
  })
}

/** 本文から消えた言葉の説明は、読んでも意味が通らないので外す。声の設定も本文に合わせる */
function tidy(entry: PromptEntry): PromptEntry {
  const text = `${entry.prompt}\n${entry.styleLong ?? ''}\n${entry.lyricTemplate ?? ''}`.toLowerCase()
  const alive = (point: string) => {
    const quoted = [...point.matchAll(/「([\x20-\x7e]+)」/g)].map((m) => m[1])
    const replaced = [...point.matchAll(/([A-Za-z0-9][\x20-\x7e]*?) を [A-Za-z0-9]/g)].map((m) => m[1])
    return [...quoted, ...replaced].every((q) => /^(Vocal Gender|Weirdness|Variety|Instrumental)$/.test(q) || text.includes(q.toLowerCase()))
  }
  const settings = entry.settings && { ...entry.settings }
  if (settings) {
    if (entry.vocal === 'female' || entry.vocal === 'male') settings.vocalGender = entry.vocal
    else delete settings.vocalGender
    if (entry.vocal === 'instrumental') settings.instrumental ??= true
    else if (entry.vocal) delete settings.instrumental
  }
  const next: PromptEntry = {
    ...entry,
    settings,
    successPoints: entry.successPoints.filter(alive),
    failurePoints: entry.failurePoints.filter(alive),
    adjustments: entry.adjustments.filter(alive),
  }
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

/** 見本を写して、直せる入力欄にする */
export function formFromSample(entry: PromptEntry): EntryForm {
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
