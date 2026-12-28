import { candidatesHere, findAmbiguousStem, findAmbiguousWord, type ReadingCandidate } from './ambiguous'
import { isKanji, toHiragana } from './kana'
import type { LineReading, ReadToken } from './types'

/**
 * 音楽AIに歌わせたときに読み違えが起きやすい語を拾う。
 * 「まちがい」ではなく「この読みで合っていますか」と確かめるための一覧。
 */

export type MisreadReason =
  /** 読みが2つ以上ある語 */
  | 'ambiguous'
  /** 表に無い漢字をふくみ、こちらでは読めない語。正しい読みは、書いた人に聞くしかない */
  | 'unknown'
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
  /** いま採用している読み。読めない語では空 */
  current: string
  reason: MisreadReason
  /**
   * ほかの読みも含めた候補。語の全体（送りがなまで）の読みにしてある。
   * 押すと歌詞に入るので、言い切れない読み（推定・読めない語）では空にする
   */
  candidates: ReadingCandidate[]
  note: string
  /** ほかの読みになることがめったに無い語。ふだんは隠しておいてよい */
  seldom: boolean
}

const NOTES: Record<Exclude<MisreadReason, 'ambiguous'>, string> = {
  unknown: '読みが分からない語です。拍数は1字を2拍とした仮の数なので、読みを書くと正しく数え直せます',
  guess: '辞書に無い語なので、読みは推定です。違っていたら、正しい読みを書いてください',
  number: '数字は読み方が分かれます。かなで書くと、思ったとおりに歌われやすくなります',
  acronym: '英字の略語は、つづりのまま読まれることがあります。かなで書くと安心です',
  ruby: '（　）の中まで歌われることがあります。歌わせたい読みだけを書くと安心です',
}

/**
 * 漢字がくっついていても、別の語だと言い切れる語（「今君に」「今永遠に」）。
 * いつのことかを言う語も同じ。「明日世界が終わる」「明日会える」の 明日 は、うしろの語とは別に読まれる。
 */
const APART = new Set([...'今君僕俺私皆又只唯何誰', '今日', '明日', '昨日', '一昨日', '明後日', '今朝', '今夜', '昨夜', '貴方', '貴女'])

/** 「放課後」の後、「工場長」の工場のように、前後の漢字とひと続きの言葉になっているか */
function joined(line: LineReading, index: number): boolean {
  const { surface, start } = line.tokens[index]
  if (APART.has(surface)) return false
  const before = line.tokens[index - 1]
  const after = line.tokens[index + 1]
  const next = line.text[start + surface.length] ?? ''
  return (start > 0 && isKanji(line.text[start - 1]) && !APART.has(before?.surface ?? '')) || (isKanji(next) && !APART.has(after?.surface ?? ''))
}

export interface ReadingChoices {
  candidates: ReadingCandidate[]
  note: string
  seldom: boolean
}

/**
 * その語に、この行の中でありえる読みの候補。読みが分かれない語なら null。
 * 候補はボタンになって歌詞に入るので、熟語の中の語や、前後と合わない読みは出さない。
 */
export function readingChoices(line: LineReading, index: number): ReadingChoices | null {
  const token = line.tokens[index]
  if (token.ruby || token.unknown || (token.kind !== 'verb' && token.kind !== 'word')) return null
  const { stem } = token
  const word = stem ? findAmbiguousStem(stem.surface) : findAmbiguousWord(token.surface)
  const current = stem ? stem.reading : token.reading
  // 同じ字でも別の動詞なら、この表の候補は当てはまらない（行う＝おこなう は い／ゆ ではない）
  if (!word || !word.candidates.some((c) => c.reading === current)) return null
  if (stem) {
    // 「行った」は「いった」、「通る」は「とおる」しか無い
    if (/^[行往逝征]っ/.test(token.surface) || /^通(?!っ)/.test(token.surface)) return null
  } else if (joined(line, index)) return null
  const head = (stem ?? token).surface.length
  const here = candidatesHere(word, line.text.slice(0, token.start), line.text.slice(token.start + head))
  const candidates = word.candidates.filter((c) => c.reading === current || here.includes(c))
  // もともと1つしか書いていない語は、音楽AIが読み違えた例があるもの（七輪など）
  if (candidates.length < 2 && word.candidates.length > 1) return null
  const tail = stem ? token.reading.slice(stem.reading.length) : ''
  return { candidates: candidates.map((c) => ({ ...c, reading: c.reading + tail })), note: word.note, seldom: word.seldom }
}

function describe(line: LineReading, index: number): Omit<MisreadItem, 'line' | 'token' | 'surface' | 'current'> | null {
  const token = line.tokens[index]
  const own: ReadingCandidate = { reading: token.reading, hint: 'いまの読み' }
  if (token.source === 'user' || token.kind === 'symbol') return null
  if (token.unknown) return { reason: 'unknown', candidates: [], note: NOTES.unknown, seldom: false }
  if (token.ruby) return { reason: 'ruby', candidates: [own], note: NOTES.ruby, seldom: false }
  const choices = readingChoices(line, index)
  if (choices) return { reason: 'ambiguous', ...choices }
  // 推定の読みはボタンにしない。まちがっていたとき、押すだけで歌詞が別の言葉になってしまう
  if (token.source === 'guess' && token.kind !== 'english') return { reason: 'guess', candidates: [], note: NOTES.guess, seldom: false }
  if (token.kind === 'number') return { reason: 'number', candidates: [own], note: NOTES.number, seldom: false }
  if (token.kind === 'acronym') return { reason: 'acronym', candidates: [own], note: NOTES.acronym, seldom: false }
  return null
}

/**
 * 利用者が書いた読みを、歌詞に入れてよい形にする。入れられなければ、その理由を返す。
 * 空や漢字まじりを通すと語が消えたり崩れたりし、送りがなが足りないと活用が壊れる。
 */
export function checkWritten(token: ReadToken, written: string): { kana: string } | { error: string } {
  const kana = written.trim()
  if (!/^[ぁ-ゖー]*[ぁ-ゖ][ぁ-ゖー]*$/.test(toHiragana(kana))) return { error: '読みは、ひらがなかカタカナで書いてください。' }
  if (token.stem) {
    const tail = token.unknown ? token.reading : token.reading.slice(token.stem.reading.length)
    if (tail && (!toHiragana(kana).endsWith(tail) || toHiragana(kana) === tail)) {
      return { error: `「${tail}」まで、語の全体の読みを書いてください。` }
    }
  }
  return { kana }
}

/** 全部の行から、確かめたほうがよい語を順番に拾う */
export function findMisreads(lines: readonly LineReading[]): MisreadItem[] {
  const out: MisreadItem[] = []
  lines.forEach((line, lineIndex) => {
    line.tokens.forEach((token, tokenIndex) => {
      const hit = describe(line, tokenIndex)
      if (hit) out.push({ line: lineIndex, token: tokenIndex, surface: token.surface, current: token.unknown ? '' : token.reading, ...hit })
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
      // 読みが空なら、語を消さずに元のまま残す
      if (i === tokenIndex) return (reading ?? (token.unknown ? '' : token.reading)) || token.surface
      if (i === tokenIndex + 1 && line.tokens[tokenIndex].ruby && token.kind === 'symbol') return ''
      return token.surface
    })
    .join('')
}
