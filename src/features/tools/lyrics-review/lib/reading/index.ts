/**
 * 日本語の歌詞の読みと拍数。画面（React）には依存しないので、このフォルダごと別のツールへ写して使える。
 *
 * 歌詞は端末の中だけで読む。外の辞書や AI は使わず、同じ行なら必ず同じ答えになる。
 */
import { buildDictionary } from './dictionary'
import { createReader, type Reader } from './reader'
import type { LineReading, ReadingOverrides } from './types'

let reader: Reader | null = null
/** 辞書を組み立てるのは、はじめて読むときの1回だけ */
const getReader = (): Reader => (reader ??= createReader(buildDictionary()))

/** 1行を語に分け、語ごとの読み・拍数・出どころを返す */
export function readLine(line: string, overrides?: ReadingOverrides): LineReading {
  return getReader().readLine(line, overrides)
}

/** 歌詞全体を行ごとに読む */
export function readLyrics(text: string, overrides?: ReadingOverrides): LineReading[] {
  return text.split(/\r\n|\r|\n/).map((line) => readLine(line, overrides))
}

/** 辞書の見出しの数 */
export const dictionarySize = (): number => getReader().dictionary.size

export { AMBIGUOUS_WORDS, findAmbiguousStem, findAmbiguousWord } from './ambiguous'
export type { AmbiguousWord, ReadingCandidate } from './ambiguous'
export { countSyllables } from './english'
export { kanaMora, toHiragana, vowelsOf } from './kana'
export { checkWritten, findMisreads, openToKana, readingChoices } from './misread'
export type { MisreadItem, MisreadReason, ReadingChoices } from './misread'
export { overrideFor } from './reader'
export { groupRhymes, lineTail } from './rhyme'
export type { LineTail, RhymeGroup } from './rhyme'
export type { LineReading, ReadingOverrides, ReadingSource, ReadToken, TokenKind } from './types'
