import { findAmbiguousStem, findAmbiguousWord, type ReadingCandidate } from './ambiguous'
import type { LineReading, ReadToken } from './types'

/**
 * 音楽AIに歌わせたときに読み違えが起きやすい語を拾う。
 * 「まちがい」ではなく「この読みで合っていますか」と確かめるための一覧。
 */

export type MisreadReason =
  /** 読みが2つ以上ある語 */
  | 'ambiguous'
  /** 辞書に無く、こちらも推定で読んでいる語 */
  | 'guess'
  /** 数字 */
  | 'number'
  /** AI・SNS のような略語 */
  | 'acronym'
  /** 「宇宙（そら）」のような書きそえ */
  | 'ruby'

export interface MisreadItem {
  /** 渡した配列の中の行番号（0から） */
  line: number
  /** その行の tokens の中の番号 */
  token: number
  surface: string
  /** いま採用している読み */
  current: string
  reason: MisreadReason
  /** ほかの読みも含めた候補。語の全体（送りがなまで）の読みにしてある */
  candidates: ReadingCandidate[]
  note: string
  /** ほかの読みになることがめったに無い語。ふだんは隠しておいてよい */
  seldom: boolean
}

const NOTES: Record<Exclude<MisreadReason, 'ambiguous'>, string> = {
  guess: '辞書に無い語なので、読みは推定です。違っていたら直してください',
  number: '数字は読み方が分かれます。かなで書くと、思ったとおりに歌われやすくなります',
  acronym: '英字の略語は、つづりのまま読まれることがあります。かなで書くと安心です',
  ruby: '（　）の中まで歌われることがあります。歌わせたい読みだけを書くと安心です',
}

function describe(token: ReadToken): Omit<MisreadItem, 'line' | 'token' | 'surface' | 'current'> | null {
  const own: ReadingCandidate = { reading: token.reading, hint: 'いまの読み' }
  if (token.source === 'user' || token.kind === 'symbol') return null
  if (token.ruby) return { reason: 'ruby', candidates: [own], note: NOTES.ruby, seldom: false }
  if (token.kind === 'verb' && token.stem) {
    const hit = findAmbiguousStem(token.stem.surface)
    // 同じ字でも別の動詞なら、この表の候補は当てはまらない（行う＝おこなう は い／ゆ ではない）
    const applies = hit?.candidates.some((c) => c.reading === token.stem?.reading)
    // 「行った」は「いった」、「通る」は「とおる」しか無い
    const fixed = token.surface.startsWith('行っ') || /^通(?!っ)/.test(token.surface)
    if (hit && applies && !fixed) {
      const tail = token.reading.slice(token.stem.reading.length)
      return { reason: 'ambiguous', candidates: hit.candidates.map((c) => ({ ...c, reading: c.reading + tail })), note: hit.note, seldom: hit.seldom }
    }
  }
  if (token.kind === 'word') {
    const hit = findAmbiguousWord(token.surface)
    if (hit) return { reason: 'ambiguous', candidates: hit.candidates, note: hit.note, seldom: hit.seldom }
  }
  if (token.source === 'guess' && token.kind !== 'english') return { reason: 'guess', candidates: [own], note: NOTES.guess, seldom: false }
  if (token.kind === 'number') return { reason: 'number', candidates: [own], note: NOTES.number, seldom: false }
  if (token.kind === 'acronym') return { reason: 'acronym', candidates: [own], note: NOTES.acronym, seldom: false }
  return null
}

/** 全部の行から、確かめたほうがよい語を順番に拾う */
export function findMisreads(lines: readonly LineReading[]): MisreadItem[] {
  const out: MisreadItem[] = []
  lines.forEach((line, lineIndex) => {
    line.tokens.forEach((token, tokenIndex) => {
      const hit = describe(token)
      if (hit) out.push({ line: lineIndex, token: tokenIndex, surface: token.surface, current: token.reading, ...hit })
    })
  })
  return out
}

/**
 * 語をかなに開いた行を返す。ほかの部分は1文字も変えない。
 * 書きそえ（宇宙（そら））は、漢字と（　）をまとめてかな1つにする。
 */
export function openToKana(line: LineReading, tokenIndex: number, reading?: string): string {
  return line.tokens
    .map((token, i) => {
      if (i === tokenIndex) return reading ?? token.reading
      if (i === tokenIndex + 1 && line.tokens[tokenIndex].ruby && token.kind === 'symbol') return ''
      return token.surface
    })
    .join('')
}
