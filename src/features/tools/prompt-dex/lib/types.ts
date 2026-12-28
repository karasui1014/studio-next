import { SUNO_MODELS } from '@/core/facts/suno'

/**
 * プロンプト図鑑のデータモデル。
 * 「単なる一覧」ではなく「どんな条件で使い・何が成功しやすく・どう調整するか」まで
 * 学べる図鑑にするため、成功点/失敗点/調整方法を必須項目として持つ。
 */

export const PROMPT_DEX_SCHEMA_VERSION = 1

/** データの種類。将来 'from-community' などを足す場合もここへ追加する */
export type PromptSource = 'builtin' | 'user' | 'from-ai-producer' | 'imported'

/**
 * Suno の設定の目安。どれも「試す候補」で、決まりではない。
 * 画面に出す言葉は settings.ts の settingsLines() が作る（英語の内部値をそのまま出さないため）。
 */
export interface PromptSettings {
  /** 0〜4。0 なら、書いたスタイルの言葉をそのまま使う */
  variety?: number
  /** 0〜100(%)。高いほど冒険した仕上がり */
  weirdness?: number
  /** 0〜100(%)。高いほどスタイル欄の言葉に寄せる */
  styleInfluence?: number
  /** 歌なしで作る */
  instrumental?: boolean
  /** Vocal Gender で選ぶ声。男女が混ざる曲では入れない */
  vocalGender?: 'female' | 'male'
  /** なぜこの設定を勧めるか(日本語のひとこと) */
  note?: string
}

export interface PromptEntry {
  id: string
  title: string
  /** プロンプト本文。スタイル欄に貼る「タグで書く版」(短い言葉のカンマ区切り) */
  prompt: string
  /** スタイル欄に貼る「文章で書く版」。タグ版とどちらか片方だけを使う */
  styleLong?: string
  /** Exclude(入れたくない音)の欄に貼る言葉。カンマ区切り */
  exclude?: string
  /** 歌詞欄に貼る骨組み。[Verse] などの区切りと、角かっこの指示だけ(歌詞の例文は入れない) */
  lyricTemplate?: string
  settings?: PromptSettings
  /** どの版に向けて書いたか(例: v6.1) */
  targetModel?: string
  /** 実際に生成して聴いて確かめた日(YYYY-MM-DD)。確かめていないものには入れない */
  checkedAt?: string
  /** 確かめたときの版 */
  checkedModel?: string
  /** 聴いた結果のメモ */
  checkedNote?: string
  /** 目安のBPM。本文に数字が無い見本でも、テンポを伝えられるように持つ */
  bpmNumber?: number
  /** 検索のときだけ使う言い換え(失恋・卒業・ボカロ など)。画面には出さない */
  keywords?: string[]
  /** 日本語説明 */
  description: string
  genre: string
  subgenre: string
  /** 感情(複数) */
  emotions: string[]
  /** BPM帯。BPM_BANDS の value を1つ持つ */
  bpm: string
  /** ボーカル属性。VOCAL_OPTIONS の value を1つ持つ */
  vocal: string
  /** 楽器(複数) */
  instruments: string[]
  /** 時代感 */
  era: string
  /** 用途(複数) */
  uses: string[]
  /** 対応AI音楽サービス(複数) */
  services: string[]
  /** 初心者向けか */
  beginnerFriendly: boolean
  /** 成功しやすい点 */
  successPoints: string[]
  /** 失敗しやすい点 */
  failurePoints: string[]
  /** 調整方法 */
  adjustments: string[]
  tags: string[]
  version: string
  createdAt: string
  updatedAt: string
  source: PromptSource
  schemaVersion: number
}

/** BPM帯の定義。フィルタ表示にも、AIプロデューサーからの数値→帯変換にも使う */
export const BPM_BANDS = [
  { value: 'slow', label: 'スロー(〜75)', min: 0, max: 75 },
  { value: 'mid', label: 'ミッド(76〜105)', min: 76, max: 105 },
  { value: 'upper', label: 'アッパー(106〜125)', min: 106, max: 125 },
  { value: 'fast', label: 'ファスト(126〜)', min: 126, max: 999 },
] as const

export const VOCAL_OPTIONS = [
  { value: 'female', label: '女性ボーカル' },
  { value: 'male', label: '男性ボーカル' },
  { value: 'mixed', label: '男女/コーラス' },
  { value: 'instrumental', label: 'インスト(歌なし)' },
] as const

export const SOURCE_LABELS: Record<PromptSource, string> = {
  builtin: '初期収録',
  user: '自分用',
  'from-ai-producer': 'AIプロデューサーから保存',
  imported: 'インポート',
}

export function bpmBandLabel(value: string): string {
  return BPM_BANDS.find((b) => b.value === value)?.label ?? value
}

/** 読み込んだファイルやほかのツールから来る、声の別の書き方 */
const VOCAL_ALIASES: Record<string, string> = {
  woman: 'female', women: 'female', 'female vocal': 'female', 'female vocals': 'female',
  man: 'male', men: 'male', 'male vocal': 'male', 'male vocals': 'male',
  duet: 'mixed', choir: 'mixed', chorus: 'mixed', 'mixed vocals': 'mixed',
  inst: 'instrumental', 'no vocals': 'instrumental',
}

/** 声の画面での呼び名。保存してある値は変えない */
export function vocalLabel(value: string): string {
  const key = value.trim().toLowerCase()
  const known = VOCAL_ALIASES[key] ?? key
  return VOCAL_OPTIONS.find((v) => v.value === known)?.label ?? value
}

/** 札や選択肢に出す名前。気分やタグに female などが入っていても、画面では日本語で見せる */
export const wordLabel = vocalLabel

/** 生成して聴いて確かめた見本か。日付と版の両方がそろっているときだけ「確認済み」とみなす */
export function isVerified(entry: PromptEntry): boolean {
  return Boolean(entry.checkedAt && entry.checkedModel)
}

/**
 * 見本に必ず添える、確かめ具合の札。
 * 自分用(source が builtin 以外)には出さない。空文字なら札は不要という意味。
 */
export function verificationLabel(entry: PromptEntry): string {
  if (isVerified(entry)) return `${entry.checkedModel} で確認済み`
  if (entry.source !== 'builtin') return ''
  return `参考（${entry.targetModel ?? SUNO_MODELS.latest} では未確認）`
}

/** 数値BPMを帯の value へ変換(AIプロデューサー連携で使用) */
export function bpmToBand(bpm: number): string | undefined {
  return BPM_BANDS.find((b) => bpm >= b.min && bpm <= b.max)?.value
}

/** 収録元の絞り込み。'' すべて / 'builtin' 初期収録 / 'mine' 自分の辞書(自分用・インポート・AI由来) */
export type OwnerFilter = '' | 'builtin' | 'mine'

/** 絞り込み条件。'' は「すべて」を意味する */
export interface PromptFilters {
  keyword: string
  genre: string
  subgenre: string
  emotion: string
  use: string
  vocal: string
  bpm: string
  service: string
  tag: string
  owner: OwnerFilter
  favoritesOnly: boolean
}

export type SortKey = 'recommended' | 'title' | 'newest' | 'bpm'

export const SORT_LABELS: Record<SortKey, string> = {
  recommended: 'おすすめ順',
  title: 'タイトル順',
  newest: '新しい順',
  bpm: 'BPMが遅い順',
}

export function createEmptyFilters(): PromptFilters {
  return {
    keyword: '',
    genre: '',
    subgenre: '',
    emotion: '',
    use: '',
    vocal: '',
    bpm: '',
    service: '',
    tag: '',
    owner: '',
    favoritesOnly: false,
  }
}

/** 自分用プロンプトの入力(編集フォーム用)。ID・日時・source・schemaは付与側で設定 */
export type PromptEntryInput = Omit<
  PromptEntry,
  'id' | 'createdAt' | 'updatedAt' | 'source' | 'schemaVersion'
>

export function createEmptyEntryInput(): PromptEntryInput {
  return {
    title: '',
    prompt: '',
    description: '',
    genre: '',
    subgenre: '',
    emotions: [],
    bpm: 'mid',
    vocal: 'female',
    instruments: [],
    era: '',
    uses: [],
    services: ['Suno'],
    beginnerFriendly: false,
    successPoints: [],
    failurePoints: [],
    adjustments: [],
    tags: [],
    version: 'v1',
  }
}

/** ジャンルを決めずに貯めたものの置き場。入力の手間で、貯めるのをやめてしまわないように必須にしない */
export const UNSORTED_GENRE = '未分類'

/** 自分用プロンプト保存前の必須チェック。満たさない理由を返す */
export function validateEntryInput(input: PromptEntryInput): string[] {
  const errors: string[] = []
  if (!input.title.trim()) errors.push('題名を入れてください')
  if (!input.prompt.trim()) errors.push('スタイル（Suno に貼る文）を入れてください')
  return errors
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === 'string')
}

/** 0〜max の数だけを通す(壊れた値は「指定なし」にする) */
function inRange(v: unknown, max: number): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined
}

function normalizeSettings(raw: unknown): PromptSettings | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const r = raw as Record<string, unknown>
  const settings: PromptSettings = {
    variety: Number.isInteger(r.variety) ? inRange(r.variety, 4) : undefined,
    weirdness: inRange(r.weirdness, 100),
    styleInfluence: inRange(r.styleInfluence, 100),
    instrumental: typeof r.instrumental === 'boolean' ? r.instrumental : undefined,
    vocalGender: r.vocalGender === 'female' || r.vocalGender === 'male' ? r.vocalGender : undefined,
    note: optionalText(r.note),
  }
  return Object.values(settings).some((v) => v !== undefined) ? settings : undefined
}

function optionalText(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : undefined
}

/**
 * 2026年12月に足した、無くてもよい項目を取り出す。
 * 無いものはキーごと付けない(8月に書き出したデータを読んでも、形が変わって見えないように)。
 */
function normalizeOptional(r: Record<string, unknown>): Partial<PromptEntry> {
  const keywords = asStringArray(r.keywords)
  const found: Partial<PromptEntry> = {
    styleLong: optionalText(r.styleLong),
    exclude: optionalText(r.exclude),
    lyricTemplate: optionalText(r.lyricTemplate),
    settings: normalizeSettings(r.settings),
    targetModel: optionalText(r.targetModel),
    checkedAt: optionalText(r.checkedAt),
    checkedModel: optionalText(r.checkedModel),
    checkedNote: optionalText(r.checkedNote),
    bpmNumber: inRange(r.bpmNumber, 999),
    keywords: keywords.length > 0 ? keywords : undefined,
  }
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v !== undefined))
}

/**
 * 未知の値を安全に PromptEntry へ変換する(インポート・バックアップ復元で使用)。
 * 必須(id/title/prompt)が壊れていれば null。他は既定値で補完し、
 * 壊れたファイルでもアプリが落ちないようにする。
 */
export function normalizeEntry(raw: unknown, fallbackSource: PromptSource): PromptEntry | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.title !== 'string' || typeof r.prompt !== 'string') {
    return null
  }
  const now = new Date().toISOString()
  const validSources: PromptSource[] = ['builtin', 'user', 'from-ai-producer', 'imported']
  return {
    id: r.id,
    title: r.title,
    prompt: r.prompt,
    description: typeof r.description === 'string' ? r.description : '',
    genre: typeof r.genre === 'string' ? r.genre : '',
    subgenre: typeof r.subgenre === 'string' ? r.subgenre : '',
    emotions: asStringArray(r.emotions),
    bpm: typeof r.bpm === 'string' ? r.bpm : '',
    vocal: typeof r.vocal === 'string' ? r.vocal : '',
    instruments: asStringArray(r.instruments),
    era: typeof r.era === 'string' ? r.era : '',
    uses: asStringArray(r.uses),
    services: asStringArray(r.services),
    beginnerFriendly: typeof r.beginnerFriendly === 'boolean' ? r.beginnerFriendly : false,
    successPoints: asStringArray(r.successPoints),
    failurePoints: asStringArray(r.failurePoints),
    adjustments: asStringArray(r.adjustments),
    tags: asStringArray(r.tags),
    version: typeof r.version === 'string' ? r.version : 'v1',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : typeof r.createdAt === 'string' ? r.createdAt : now,
    source: validSources.includes(r.source as PromptSource)
      ? (r.source as PromptSource)
      : fallbackSource,
    schemaVersion:
      typeof r.schemaVersion === 'number' ? r.schemaVersion : PROMPT_DEX_SCHEMA_VERSION,
    ...normalizeOptional(r),
  }
}
