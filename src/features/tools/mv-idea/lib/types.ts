import { videoModel } from '@/core/facts/video'
import type { SongStatus } from './deps'
import { STORY_FIELDS, hasFix, type StoryFix } from './story/fix'

/**
 * MVアイデア生成AIの型定義とSchema検証。
 * テストは src/lib/tools/mv-idea/__tests__/ にあり、`npm test`(vitest)で実行する。
 */

/** 企画モード */
export type MvPlanMode =
  | 'low-budget'
  | 'ai-video'
  | 'still-image'
  | 'lyric-video'
  | 'story'
  | 'shorts'
  | 'youtube'

export const MV_PLAN_MODES: { id: MvPlanMode; label: string; hint: string }[] = [
  { id: 'low-budget', label: '低予算で作る', hint: '無料枠・少ない素材で完成させる構成にします' },
  { id: 'ai-video', label: 'AI動画中心で作る', hint: '1回に15〜45秒作れる、いまの動画AIに合わせて組み立てます' },
  { id: 'still-image', label: '静止画中心で作る', hint: '画像+ズーム/パンで映像化する構成にします' },
  { id: 'lyric-video', label: '歌詞動画として作る', hint: '歌詞タイポグラフィを主役にします' },
  { id: 'story', label: '物語中心で作る', hint: '小さなストーリーを軸に構成します' },
  { id: 'shorts', label: 'Shorts向けに作る', hint: '縦型で、サビのあたりを60秒までに切り出します（YouTubeの上限は3分）' },
  { id: 'youtube', label: 'YouTube向けに作る', hint: 'フル尺の横型MVとして構成します' },
]

/** 画面の向き */
export type MvOrientation = 'horizontal' | 'vertical'

/** 入力フォーム。Song型を肥大化させず、ツール固有の項目はここで持つ */
export interface MvIdeaInput {
  // 必須項目
  title: string // 曲名
  description: string // 曲の説明
  genre: string
  mood: string // 曲の感情
  durationText: string // 曲の長さ(「3:30」「210秒」など自由入力)
  media: string // 公開予定の媒体
  mode: MvPlanMode // 企画モード
  // 任意項目
  lyrics: string
  bpm: string
  audience: string // 想定する視聴者
  visualStyle: string // 希望する映像表現
  characters: string // 登場人物
  stage: string // 舞台
  era: string // 時代
  colorMood: string // 色の雰囲気
  orientation: MvOrientation | '' // 縦型または横型(空=モードから自動)
  budget: string // 制作予算
  videoAiTool: string // 使用予定の動画生成AI
  availableAssets: string // 使用できる素材
  avoid: string // 避けたい表現
  referenceNote: string // 参考画像の説明
  /** 「別の3案」の番号。同じ入力と同じ番号なら、いつも同じ答えになる */
  seed: number
  // ここから下は 3版で足した項目。古い保存データには無いので任意
  /** 使う動画AI（src/core/facts/video.ts の id）。空＝まだ決めていない */
  videoModelId?: string
  /** 「この曲から拾ったもの」から外したものの id */
  motifOff?: string[]
  /** 自分で足したものの id（motifs.ts） */
  motifOn?: string[]
  /** 別に貼り付けた、時刻つきの歌詞（LRC・SRT） */
  timedLyrics?: string
  /** ショート動画の長さ（秒）。空なら60秒まで */
  shortsSec?: number
  /** 「読み取った話」を、書いた人が直した内容。直していなければ無い */
  storyFix?: StoryFix
}

/** 選択した既存曲から自動収集する読み取り専用コンテキスト */
export interface MvIdeaSongContext {
  songId?: string
  songTitle: string
  status?: SongStatus
  sunoPrompt: string
  latestMvPrompt: string
  existingMvPromptCount: number
  youtubeTitle: string
  youtubeDescription: string
  youtubeTags: string
  youtubeUrl: string
  historyCount: number
}

/** 企画の方向性(3案の差別化に使う) */
export type MvApproach =
  | 'story'
  | 'performance'
  | 'lyric-graphic'
  | 'still-anime'
  | 'abstract'
  | 'slice-of-life'
  | 'loop'

export type MvDifficulty = 'easy' | 'normal' | 'hard'
export type MvBudgetTier = 'free' | 'low' | 'mid'

export const DIFFICULTY_META: Record<MvDifficulty, { label: string; badge: string }> = {
  easy: { label: '低', badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  normal: { label: '中', badge: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  hard: { label: '高', badge: 'bg-rose-500/15 text-rose-600 dark:text-rose-400' },
}

export const BUDGET_META: Record<MvBudgetTier, { label: string; badge: string }> = {
  free: { label: '無料枠中心', badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  low: { label: '低予算', badge: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  mid: { label: '中予算', badge: 'bg-violet-500/15 text-violet-600 dark:text-violet-400' },
}

/** 第1段階: 方向性の異なる企画案 */
export interface MvConcept {
  id: string
  approach: MvApproach
  conceptTitle: string // 企画タイトル
  oneLiner: string // 一文で説明した企画
  aim: string // 狙い
  world: string // 世界観
  mainVisuals: string[] // 主な映像表現
  opening3s: string // 冒頭3秒
  chorusHighlight: string // サビの見せ場
  ending: string // ラスト
  difficulty: MvDifficulty
  budgetTier: MvBudgetTier
  timeEstimate: string // 制作時間の目安
  suitableMedia: string[] // 向いている媒体
  // --- 3版で足した項目 ---
  /** 企画の仕掛け（devices.ts の id）。展開するときに同じ仕掛けを使うために持つ */
  deviceId?: string
  /** 「物語型」などの呼び名 */
  approachLabel?: string
}

/** 日本語 → 英語の対応。値を書き直すと鍵が合わなくなり、古い英語が残らない */
export type MvWords = Record<string, string>

/** 画面の主役の種類 */
export type MvSubject = 'human' | 'animal' | 'object' | 'place' | 'abstract'

/** 一貫性設定。各ショットのプロンプトへ反映する共通設定 */
export interface MvConsistency {
  characters: string // 登場人物
  ageRange: string // 年齢層
  hair: string // 髪型
  outfit: string // 衣装
  expression: string // 表情
  stage: string // 舞台
  era: string // 時代
  colors: string // 色
  light: string // 光
  lens: string // レンズ感
  texture: string // 映像の質感
  forbidden: string // 禁止事項
  /** 2人目の人の、名前と見た目。出てくる曲だけにある */
  other?: string
  /** 2人目が「もう一人の自分」か。顔も服も主役と同じなので、参照画像は主役のものを使う */
  twin?: boolean
  /** 上の日本語に対応する英語。ここに無い言葉は、訳さずに引用してプロンプトへ入れる */
  en?: MvWords
}

/** ショット1件 */
export interface MvShot {
  id: string
  no: number // ショット番号
  startSec: number // 開始時間(秒)
  endSec: number // 終了時間(秒)
  /** 所属する時系列ブロック名(イントロ/サビ等)。v1レコードには無いため任意 */
  block?: string
  /** このショットで画面に出す歌詞(歌詞動画モードのみ)。文字は編集時に載せる前提 */
  lyricText?: string
  scene: string // 場面説明
  composition: string // カメラ構図
  cameraMove: string // カメラの動き
  subjectMove: string // 被写体の動き
  background: string // 背景
  light: string // 光
  imagePrompt: string // 画像生成プロンプト
  videoPrompt: string // 動画生成プロンプト
  negativePrompt: string // ネガティブプロンプト
  assets: string // 必要素材
  editMemo: string // 編集メモ
  // --- 3版で足した項目 ---
  subject?: MvSubject // 何が主役のカットか
  lens?: string // レンズ・ぼけ方
  acting?: string // 演技（表情・間）
  endState?: string // 終わりの状態
  transition?: string // 次のカットへのつなぎ方
  singing?: boolean // 歌うカットか（曲の音声を渡して口を合わせる）
  cautions?: string[] // AIが崩しやすいもの
  genGroup?: number // 何回目の生成に入るか
  refIds?: string[] // 使う参照画像（MvReference の id）
  imagePromptJa?: string
  videoPromptJa?: string
  /** 上の日本語に対応する英語 */
  en?: MvWords
}

/** 先に作っておく参照画像（人物・場所・小道具） */
export interface MvReference {
  id: string
  role: 'character' | 'place' | 'prop'
  name: string
  prompt: string
  promptJa: string
  /** 自分で入れた英語を当てる前の文。英語を消したときに、元に戻せるように持つ */
  promptRaw?: string
}

/** 動画AIに1回で頼むまとまり */
export interface MvGeneration {
  no: number
  /** 曲の中の位置（秒） */
  startSec: number
  endSec: number
  /** 動画AIに指定する長さ（秒）。最短に足りないときは、実際に使う長さより長い */
  lengthSec: number
  block: string
  shotNos: number[]
  /** 曲の音声を渡して、口を合わせるまとまりか */
  singing: boolean
  /** 添付する順番。@Image 1、@Image 2 … */
  refs: { tag: string; refId: string; name: string }[]
  prompt: string
  promptJa: string
  /** 使う前に知っておくこと（切り出す場所、長さ、モデルの向き不向き） */
  notes: string[]
}

/** 読み取った話。どの案も、この順番と人で組んでいる */
export interface MvStory {
  /** 1文にまとめたもの */
  gist: string
  steps: { text: string; role: 'before' | 'peak' | 'end' | 'past' | 'then' }[]
  /** 音のことばとして読み、画面には出さなかったもの（「ギターの歪み」） */
  sounds: string[]
  /** 書いていないので、こちらで決めたこと */
  assumed: string[]
  from: 'description' | 'lyrics'
  /** 書いた人が、読み取りを直した話か */
  fixed?: boolean
}

/** 拾ったものの札。画面で外したり足したりする */
export interface MvEvidence {
  id: string
  kind: 'place' | 'prop' | 'who' | 'nature' | 'time' | 'act'
  label: string
  /** 根拠の欄（「曲の説明」「歌詞」など） */
  sourceLabel: string
  word: string
}

/** ショットの秒数(終了-開始)。表示・CSVで使う */
export function shotSeconds(shot: Pick<MvShot, 'startSec' | 'endSec'>): number {
  return Math.max(0, Math.round((shot.endSec - shot.startSec) * 10) / 10)
}

/** 時系列の構成ブロック(イントロ/サビ等) */
export interface MvTimelineBlock {
  id: string
  label: string
  startSec: number
  endSec: number
  summary: string
  /** 区間の種類。色分けや、つなぎ方の判断に使う */
  kind?: 'intro' | 'verse' | 'pre' | 'chorus' | 'bridge' | 'interlude' | 'outro'
}

/** 第2段階: 詳細企画書 */
export interface MvPlanDetail {
  conceptTitle: string // 企画タイトル
  overview: string // 企画概要
  aim: string // 狙い
  audience: string // 想定視聴者
  world: string // 世界観
  colorAndLight: string // 色と光
  characters: string // 登場人物
  stage: string // 舞台
  storyFlow: string[] // 物語の流れ
  opening3s: string // 冒頭3秒
  chorusHighlight: string // サビの見せ場
  lastScene: string // ラストシーン
  orientation: MvOrientation // 縦型/横型
  durationSec: number // 想定尺(秒)
  timeline: MvTimelineBlock[] // タイムライン
  shots: MvShot[] // ショットリスト
  requiredAssets: string[] // 必要素材(全体)
  difficulty: MvDifficulty // 制作難易度
  timeEstimate: string // 制作時間の目安
  budgetTier: MvBudgetTier // 予算区分
  editNotes: string[] // 編集メモ
  thumbnailIdeas: string[] // サムネイル案
  shortsIdeas: string[] // Shorts転用案
  checklist: string[] // 制作チェックリスト
  consistency: MvConsistency // 一貫性設定
  // --- 3版で足した項目 ---
  approach?: MvApproach
  /** 組み立てに使った動画AI。空＝まだ決めていない */
  modelId?: string
  /** 全体を1文で言うときの感情 */
  mood?: { ja: string; en: string }
  /** 曲のどこから始まるか（秒）。ショートで途中を切り出したときだけ0より大きい */
  songOffsetSec?: number
  references?: MvReference[]
  generations?: MvGeneration[]
  /** 組み立てのときに気づいたこと（長さを縮めた、歌詞の時刻が合わない、など） */
  notes?: string[]
  /** この企画で使っている、自分で入れた英語（日本語 → 英語） */
  words?: Record<string, string>
}

/** 結果Schemaのバージョン(構造を変えたら上げる。基盤HANDOFFの慣例) */
export const MV_IDEA_SCHEMA_VERSION = 3

/** 実行結果。ToolRunRecordの `result` に入る(バックアップ互換のためこの形を守る) */
export interface MvIdeaResult {
  schemaVersion: number
  concepts: MvConcept[]
  /** 固有名詞→一般要素の変換メモ(変換がなければ空配列) */
  conversionNotes: string[]
  selectedConceptId?: string
  detail?: MvPlanDetail
  // --- 3版で足した項目 ---
  /** 案を出したときの入力。あとで入力を変えても、展開と書き出しはこれを使う */
  input?: MvIdeaInput
  /** この曲から拾ったもの */
  found?: MvEvidence[]
  /** 拾えなかったものの説明 */
  missing?: string[]
  /** 仮に置いた場所や小道具。札と同じように、外して別のものに替えられる */
  guesses?: MvEvidence[]
  /** 説明（または歌詞）から読み取った話。読めなかった曲には無い */
  story?: MvStory
  /** 使えなかった部分。書かれたままの言葉 */
  unused?: string[]
}

export function createEmptyInput(): MvIdeaInput {
  return {
    title: '',
    description: '',
    genre: '',
    mood: '',
    durationText: '',
    media: '',
    mode: 'ai-video',
    lyrics: '',
    bpm: '',
    audience: '',
    visualStyle: '',
    characters: '',
    stage: '',
    era: '',
    colorMood: '',
    orientation: '',
    budget: '',
    videoAiTool: '',
    availableAssets: '',
    avoid: '',
    referenceNote: '',
    seed: 0,
  }
}

/**
 * 入力欄ごとの最大文字数。
 * 目的は3つ: (1)巨大テキスト貼り付けによるUI凍結の防止 (2)実行履歴1件が
 * localStorageを圧迫して他のデータ(曲・イベント)の保存を妨げるのを防ぐ
 * (3)生成プロンプトが実用不能な長さになるのを防ぐ。
 */
export const MAX_INPUT_LENGTHS = {
  title: 120,
  description: 600,
  genre: 80,
  mood: 120,
  durationText: 20,
  media: 120,
  lyrics: 5000,
  bpm: 10,
  audience: 200,
  visualStyle: 300,
  characters: 300,
  stage: 200,
  era: 60,
  colorMood: 120,
  budget: 80,
  videoAiTool: 80,
  availableAssets: 600,
  avoid: 300,
  referenceNote: 600,
  timedLyrics: 20000,
} as const satisfies Partial<Record<keyof MvIdeaInput, number>>

/** 制御文字を除去し、上限文字数で切り詰める(改行とタブは残す) */
export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  const stripped = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  return stripped.length > maxLength ? stripped.slice(0, maxLength) : stripped
}

/** 話を直す欄の長さ。1つの場面を書くのに足りる長さにする */
export const STORY_FIX_LENGTHS = { hero: 80, other: 80, place: 80, core: 120, end: 120 } as const

/** 直した話。知らない形や、何も直していないものは「直していない」にする */
export function sanitizeStoryFix(value: unknown): StoryFix | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const v = value as Record<string, unknown>
  const fix: StoryFix = {}
  for (const k of STORY_FIELDS) if (typeof v[k] === 'string') fix[k] = sanitizeText(v[k], STORY_FIX_LENGTHS[k]).replace(/\s*\n+\s*/g, '、').trim()
  if (Array.isArray(v.off)) {
    const off = v.off.filter((x): x is string => typeof x === 'string').map((x) => sanitizeText(x, 160)).slice(0, 20)
    if (off.length > 0) fix.off = off
  }
  return hasFix(fix) ? fix : undefined
}

function sanitizeIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((v): v is string => typeof v === 'string').map((v) => sanitizeText(v, 60)).slice(0, 60)
}

/**
 * 生成前に入力全体を正規化する。
 * 上限超過・制御文字・不正なseedを取り除き、以降の処理が安全な値だけを扱えるようにする。
 */
export function sanitizeInput(input: MvIdeaInput): MvIdeaInput {
  const sanitized = { ...input }
  for (const [key, max] of Object.entries(MAX_INPUT_LENGTHS)) {
    const field = key as keyof typeof MAX_INPUT_LENGTHS
    // 任意の欄は、無いものを空文字に変えない（古いデータと形をそろえる）
    if (field === 'timedLyrics' && input.timedLyrics === undefined) continue
    sanitized[field] = sanitizeText(input[field], max)
  }
  sanitized.mode = MV_PLAN_MODES.some((m) => m.id === input.mode) ? input.mode : 'ai-video'
  sanitized.orientation =
    input.orientation === 'horizontal' || input.orientation === 'vertical' ? input.orientation : ''
  if (input.motifOff !== undefined) sanitized.motifOff = sanitizeIds(input.motifOff)
  if (input.motifOn !== undefined) sanitized.motifOn = sanitizeIds(input.motifOn)
  if (input.videoModelId !== undefined) {
    sanitized.videoModelId = videoModel(String(input.videoModelId)) ? input.videoModelId : ''
  }
  if (input.shortsSec !== undefined) {
    const sec = Number(input.shortsSec)
    sanitized.shortsSec = Number.isFinite(sec) ? Math.min(SHORTS_MAX_SEC, Math.max(MIN_DURATION_SEC, Math.round(sec))) : undefined
  }
  const fix = sanitizeStoryFix(input.storyFix)
  if (fix) sanitized.storyFix = fix
  else delete sanitized.storyFix
  const seed = Number(input.seed)
  sanitized.seed = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) % 1000 : 0
  return sanitized
}

/**
 * 必須項目チェック。満たしていない場合は理由の配列を返す。
 * 必須は「曲の説明か歌詞のどちらか」と長さだけ。ほかは無くても、曲の言葉から組み立てられる。
 */
export function validateInput(input: MvIdeaInput): string[] {
  const errors: string[] = []
  if (!input.description.trim() && !input.lyrics.trim() && !input.timedLyrics?.trim()) {
    errors.push('「曲の説明」か「歌詞」の、どちらかを入れてください')
  }
  if (!input.durationText.trim()) errors.push('「曲の長さ」を入れてください')
  if (input.durationText.trim() && parseDurationSec(input.durationText) === null) {
    errors.push('「曲の長さ」が読み取れませんでした。3:30・3分半・210秒 のように入れてください')
  }
  return errors
}

/** 企画として成立する尺の範囲(秒)。10秒未満・20分超は企画書として意味を成さない */
export const MIN_DURATION_SEC = 10
export const MAX_DURATION_SEC = 1200
/** ショート動画の上限（YouTube は3分まで）と、おすすめの長さ */
export const SHORTS_MAX_SEC = 180
export const SHORTS_DEFAULT_SEC = 60
/** 長さが読めなかった場合の既定値(3分30秒) */
export const DEFAULT_DURATION_SEC = 210

/** 尺を安全な範囲に収める。NaN・0・極端な値でも必ず有効な秒数を返す */
export function clampDurationSec(sec: number | null | undefined): number {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return DEFAULT_DURATION_SEC
  return Math.min(MAX_DURATION_SEC, Math.max(MIN_DURATION_SEC, Math.round(sec)))
}

/**
 * 「3:30」「3分30秒」「3分半」「約3分」「3m30s」「210秒」などを秒へ変換。読めなければnull。
 * 日本語入力のまま打つと全角（３：３０）になるので、先に半角へそろえる。
 */
export function parseDurationSec(text: unknown): number | null {
  if (typeof text !== 'string') return null
  const t = text.normalize('NFKC').toLowerCase().replace(/\s/g, '')
    .replace(/^(約|およそ|だいたい|大体)/, '')
    // 「三分」「四分二十秒」。漢字の数は、分と秒の前にあるときだけ数として読む
    .replace(/[一二三四五六七八九十]+(?=分|秒)/g, (n) => {
      const at = (c: string) => '一二三四五六七八九'.indexOf(c) + 1
      const [tens, ones] = n.includes('十') ? n.split('十') : ['', n]
      return String((n.includes('十') ? (tens ? at(tens) : 1) * 10 : 0) + (ones ? at(ones) : 0))
    }).replace(/(くらい|ぐらい|ほど|前後|程度)$/, '')
  if (!t) return null
  const colon = t.match(/^(\d{1,2})[:'](\d{1,2})$/)
  if (colon) {
    const sec = Number(colon[2])
    if (sec > 59) return null
    return Number(colon[1]) * 60 + sec
  }
  const point = t.match(/^(\d{1,2})\.(\d)分$/)
  if (point) return Number(point[1]) * 60 + Number(point[2]) * 6
  const half = t.match(/^(\d{1,2})分半$/)
  if (half) return Number(half[1]) * 60 + 30
  const en = t.match(/^(\d{1,2})m(?:in)?(?:(\d{1,2})s?(?:ec)?)?$/)
  if (en) {
    const sec = Number(en[2] ?? 0)
    return sec > 59 ? null : Number(en[1]) * 60 + sec
  }
  const jp = t.match(/^(\d{1,2})分(?:(\d{1,2})秒?)?$/)
  if (jp) {
    const sec = Number(jp[2] ?? 0)
    if (sec > 59) return null
    return Number(jp[1]) * 60 + sec
  }
  const secOnly = t.match(/^(\d{1,4})(?:秒|s|sec)?$/)
  if (secOnly) {
    const n = Number(secOnly[1])
    if (n === 0) return null
    // 「3」のような小さい数は「分」とみなす
    return n <= 10 ? n * 60 : n
  }
  return null
}

/** 秒 → 「M:SS」表示 */
export function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ---------------------------------------------------------------------------
// Schema検証(構造化出力の検証)
// モックだけでなく、将来AIプロバイダーがJSONを返す場合も同じ検証を通す。
// ---------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function checkString(obj: Record<string, unknown>, keys: string[], where: string, errors: string[]) {
  for (const key of keys) {
    const v = obj[key]
    if (typeof v !== 'string' || v.trim() === '') {
      errors.push(`${where}の「${key}」が空です`)
    }
  }
}

function checkStringArray(
  obj: Record<string, unknown>,
  keys: string[],
  where: string,
  errors: string[],
) {
  for (const key of keys) {
    const v = obj[key]
    if (!Array.isArray(v) || v.some((item) => typeof item !== 'string')) {
      errors.push(`${where}の「${key}」が文字列の配列ではありません`)
    }
  }
}

const CONCEPT_STRING_KEYS = [
  'id',
  'conceptTitle',
  'oneLiner',
  'aim',
  'world',
  'opening3s',
  'chorusHighlight',
  'ending',
  'timeEstimate',
]

/** 企画案3件のSchema検証。問題なければ空配列 */
export function validateConcepts(value: unknown): string[] {
  const errors: string[] = []
  if (!Array.isArray(value)) return ['企画案が配列ではありません']
  if (value.length !== 3) errors.push(`企画案は3件必要です(現在${value.length}件)`)
  const approaches = new Set<string>()
  value.forEach((c, i) => {
    const where = `企画案${i + 1}`
    if (!isRecord(c)) {
      errors.push(`${where}がオブジェクトではありません`)
      return
    }
    checkString(c, CONCEPT_STRING_KEYS, where, errors)
    checkStringArray(c, ['mainVisuals', 'suitableMedia'], where, errors)
    if (typeof c.approach !== 'string') errors.push(`${where}の「approach」がありません`)
    else approaches.add(c.approach)
  })
  if (value.length === 3 && approaches.size < 3) {
    errors.push('3案の方向性(approach)が重複しています')
  }
  return errors
}

const SHOT_STRING_KEYS = [
  'id',
  'scene',
  'composition',
  'cameraMove',
  'subjectMove',
  'background',
  'light',
  'imagePrompt',
  'videoPrompt',
  'negativePrompt',
]

const DETAIL_STRING_KEYS = [
  'conceptTitle',
  'overview',
  'aim',
  'audience',
  'world',
  'colorAndLight',
  'characters',
  'stage',
  'opening3s',
  'chorusHighlight',
  'lastScene',
  'timeEstimate',
]

const DETAIL_ARRAY_KEYS = [
  'storyFlow',
  'requiredAssets',
  'editNotes',
  'thumbnailIdeas',
  'shortsIdeas',
  'checklist',
]

const CONSISTENCY_KEYS: (keyof MvConsistency)[] = [
  'characters',
  'ageRange',
  'hair',
  'outfit',
  'expression',
  'stage',
  'era',
  'colors',
  'light',
  'lens',
  'texture',
  'forbidden',
]

/** 詳細企画書のSchema検証。問題なければ空配列 */
export function validatePlanDetail(value: unknown): string[] {
  const errors: string[] = []
  if (!isRecord(value)) return ['詳細企画書がオブジェクトではありません']
  checkString(value, DETAIL_STRING_KEYS, '詳細企画書', errors)
  checkStringArray(value, DETAIL_ARRAY_KEYS, '詳細企画書', errors)
  if (typeof value.durationSec !== 'number' || value.durationSec <= 0) {
    errors.push('詳細企画書の「durationSec」が正しくありません')
  }
  if (value.orientation !== 'horizontal' && value.orientation !== 'vertical') {
    errors.push('詳細企画書の「orientation」が正しくありません')
  }
  if (!isRecord(value.consistency)) {
    errors.push('詳細企画書の「一貫性設定」がありません')
  } else {
    for (const key of CONSISTENCY_KEYS) {
      if (typeof value.consistency[key] !== 'string') {
        errors.push(`一貫性設定の「${key}」が文字列ではありません`)
      }
    }
  }
  if (!Array.isArray(value.timeline) || value.timeline.length === 0) {
    errors.push('タイムラインが空です')
  } else {
    value.timeline.forEach((b, i) => {
      if (!isRecord(b) || typeof b.label !== 'string' || typeof b.startSec !== 'number' || typeof b.endSec !== 'number') {
        errors.push(`タイムライン${i + 1}件目の形式が正しくありません`)
      }
    })
  }
  if (!Array.isArray(value.shots) || value.shots.length === 0) {
    errors.push('ショットリストが空です')
  } else {
    value.shots.forEach((s, i) => {
      const where = `ショット${i + 1}`
      if (!isRecord(s)) {
        errors.push(`${where}がオブジェクトではありません`)
        return
      }
      checkString(s, SHOT_STRING_KEYS, where, errors)
      if (typeof s.no !== 'number') errors.push(`${where}の「no」が数値ではありません`)
      if (typeof s.startSec !== 'number' || typeof s.endSec !== 'number' || s.endSec <= s.startSec) {
        errors.push(`${where}の開始/終了時間が正しくありません`)
      }
      if (typeof s.assets !== 'string' || typeof s.editMemo !== 'string') {
        errors.push(`${where}の「assets/editMemo」が文字列ではありません`)
      }
    })
  }
  return errors
}
