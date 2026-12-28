import type { WorkLine } from './document'

/** 歌詞レビューの入力。必須は歌詞だけ。ほかは、書いてあれば見方に使う */
export interface ReviewInput {
  lyrics: string
  title: string
  genre: string
  bpm: string
  /** 残したい表現（改行・読点区切り）。ふくむ行には、直す候補を出さない */
  keepPhrases: string
  /** 使いたくない表現（改行・読点区切り）。どこにあるかを知らせる */
  avoidWords: string
}

/** 端末に残す書きかけ。入力に加えて、レビュー中の歌詞（直した分）も残す */
export interface ReviewDraft extends ReviewInput {
  songId: string | null
  /** レビューを始めたときの歌詞と、そこから直した行。まだ始めていなければ null */
  work: ReviewWork | null
  /** 「この読みで合っている」と答えた語 */
  confirmed: string[]
}

export interface ReviewWork {
  source: string
  lines: WorkLine[]
}

export function createEmptyDraft(): ReviewDraft {
  return {
    lyrics: '', title: '', genre: '', bpm: '', keepPhrases: '', avoidWords: '',
    songId: null, work: null, confirmed: [],
  }
}

/**
 * 端末から戻した「直している途中の歌詞」が、使える形か。
 * 行番号が元の歌詞とずれていると別の行を書き換えてしまうので、少しでも合わなければ使わない。
 */
export function isReviewWork(value: unknown): value is ReviewWork {
  const work = value as ReviewWork | null
  if (!work || typeof work.source !== 'string' || !Array.isArray(work.lines)) return false
  const count = work.source.split('\n').length
  let last = -1
  for (const line of work.lines) {
    if (!line || typeof line.text !== 'string' || !Number.isInteger(line.from)) return false
    if (line.from !== last && line.from !== last + 1) return false
    last = line.from
  }
  return last === count - 1
}

/** 「改行・読点・カンマ」で区切った言葉を取り出す */
export function splitPhrases(text: string): string[] {
  return [...new Set(text.split(/[\n、,，]/).map((s) => s.trim()).filter(Boolean))]
}

/** 結果で見る項目の絞り込み */
export type ReviewFocus = 'all' | 'length' | 'rhyme' | 'reading' | 'structure' | 'words'

export const REVIEW_FOCUSES: { id: ReviewFocus; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'length', label: '字余り' },
  { id: 'rhyme', label: '韻' },
  { id: 'reading', label: '読み' },
  { id: 'structure', label: '構成' },
  { id: 'words', label: '言葉' },
]
