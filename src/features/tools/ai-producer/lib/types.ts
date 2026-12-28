import type { Unused } from './unused'

/** いまの段階。選ぶと、聞くことと、出てくる順番が変わる */
export const STAGES = [
  { id: 'make', label: 'これから作る', note: '足りない指定を決めて、作る前の準備をします' },
  { id: 'fix', label: '曲はできたが、直したい', note: '困りごとに合わせて、Suno のどの機能で直すかを出します' },
  { id: 'release', label: 'もうすぐ公開', note: '公開先ごとに、出す前に確かめることを出します' },
] as const
export type Stage = (typeof STAGES)[number]['id']

export const SUNO_PLANS = [
  { id: 'free', label: '無料' },
  { id: 'pro', label: 'Pro' },
  { id: 'premier', label: 'Premier' },
  { id: 'platinum', label: 'Platinum' },
] as const
export type SunoPlan = (typeof SUNO_PLANS)[number]['id'] | ''

/**
 * 画面の入力。書きかけとして端末に残るので、
 * 項目を減らしたり型を変えたりしないこと（増やすのはよい）。
 */
export interface ProducerInput {
  /** 曲一覧から読み込んだときの曲 */
  songId: string | null
  stage: Stage | ''
  title: string
  /** 狙い（どんな曲にしたいか。自由な文） */
  aim: string
  sunoPrompt: string
  lyrics: string
  /** 困りごとの札（fixRoutes の id） */
  troubles: string[]
  /** ほかに気になること（自由な文） */
  note: string
  /** 「気になること」が読めず、近い札から選んでもらったときの、その文。同じ文で何度も聞かないために残す */
  noteAnswered: string
  /** 公開先の札（facts/release の id） */
  destinations: string[]
  plan: SunoPlan
  /** 公開前に聞くこと */
  version: string
  ownParts: string[]
  // ---- くわしく伝える（任意） ----
  audience: string
  genre: string
  mood: string
  /** 声。結果の画面で候補から選んでもらうこともある */
  singer: string
  quality: string
  bpm: string
  duration: string
  /** 変えたくない所 */
  keep: string
}

export function createEmptyInput(): ProducerInput {
  return {
    songId: null, stage: '', title: '', aim: '', sunoPrompt: '', lyrics: '',
    troubles: [], note: '', noteAnswered: '', destinations: [], plan: '', version: '', ownParts: [],
    audience: '', genre: '', mood: '', singer: '', quality: '', bpm: '', duration: '', keep: '',
  }
}

/** 進める前に足りないもの。無ければ空 */
export function validateInput(input: ProducerInput): string[] {
  if (!input.stage) return ['いまの段階を選んでください']
  if (input.aim.trim() || input.sunoPrompt.trim() || input.lyrics.trim()) return []
  // 困りごとや公開先だけでも答えられることがあるので、歌詞やプロンプトを無理に書かせない
  if (input.stage === 'fix' && (input.troubles.length > 0 || input.note.trim())) return []
  if (input.stage === 'release' && input.destinations.length > 0) return []
  if (input.stage === 'fix') return ['困りごとを選ぶか、狙い・Sunoプロンプト・歌詞のどれか1つを入れてください']
  if (input.stage === 'release') return ['公開先を選ぶか、狙い・Sunoプロンプト・歌詞のどれか1つを入れてください']
  return ['狙い・Sunoプロンプト・歌詞のうち、どれか1つを入れてください']
}

export type StepTarget = 'style' | 'lyrics' | 'title' | 'song' | 'release' | 'next'

export const TARGET_LABEL: Record<StepTarget, string> = {
  style: 'スタイル欄', lyrics: '歌詞', title: '曲名', song: 'できた曲', release: '公開の準備', next: '次の一歩',
}

/** 勝手に決めず、候補から選んでもらうもの */
export interface Choice {
  field: 'genre' | 'mood' | 'singer' | 'bpm'
  label: string
  /** なぜこの候補なのか */
  reason: string
  options: { value: string; label: string; note?: string }[]
}

/** 次にやること1つ分 */
export interface Step {
  /** 変えないこと。前回との突き合わせと「できた」の記録に使う */
  id: string
  target: StepTarget
  /** やること（〜する） */
  title: string
  /** 「直った：声」のように短く言うときの名前 */
  short: string
  why: string
  how: string[]
  example?: string
  /** 直ったかどうかの確かめ方 */
  check?: string
  /** だめだったときの、次の手 */
  fallback?: { title: string; how: string[]; sources?: { label: string; url: string }[] }
  /** 但し書き（プランの条件・残したい所への注意など） */
  notes?: string[]
  choice?: Choice
  /** 「気になること」が読めなかったときの、近い困りごとの札 */
  near?: { id: string; label: string; for: string }[]
  /** 公開のルールのときだけ */
  service?: string
  severity?: 'stop' | 'must' | 'care' | 'know'
  /** 変わりやすいこと（公開のルール・Suno の機能）を書いた手順の、確認日 */
  asOf?: string
  /** 公式の説明。公開のルールと、Suno の機能を使う手順に付ける */
  sources?: { label: string; url: string }[]
  /**
   * 入力の中身から見つけたものか。
   * true のものは、入力を直して見直すと「直った」と分かる。false は本人が「できた」と押す。
   */
  detected: boolean
}

/** Suno の画面に入れるもの */
export interface Sheet {
  /** スタイル欄に入れる英語 */
  style: string
  styleNotes: string[]
  /** 英語にできなかった日本語 */
  untranslated: string[]
  /** 歌詞欄の見出しに入れる指示（見本） */
  cues: { line: string; why: string }[]
  /** 見出しや指示を書き足した歌詞。歌詞が無い・足すものが無いときは空 */
  lyrics: string
  lyricsNote: string
  exclude: string
  excludeNote: string
  settings: { label: string; value: string; why: string }[]
  /** 狙いの雰囲気のうち、スタイル欄に足さなかったものと、その理由 */
  skipped: Unused[]
}

export interface ProducerResult {
  stage: Stage
  /** 書いてもらったことを、どう読み取ったか */
  reading: { label: string; value: string }[]
  steps: Step[]
  /** 公開のルールのうち、知っておけばよいもの */
  know: Step[]
  /** 公開のルールの、いちばん古い確認日。ルールを出していなければ空 */
  rulesCheckedAt: string
  sheet: Sheet | null
  /** 狙いの文のうち、使わなかった所と、その理由 */
  unused: Unused[]
  /** まだ決まっていないもの */
  choices: Choice[]
  good: string[]
  chorusIdeas: string[]
  titleIdeas: string[]
}
