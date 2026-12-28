/**
 * 日本語歌詞のモーラ（拍）計測。
 *
 * 「歌いやすさ」は文字数ではなく **拍の数** で決まる。
 * 例: 「東京」は2文字だが「とうきょう」＝4拍、「ちょっと」は4文字だが3拍。
 *
 * 数え方の中身は reading/ にある。行をまるごと読んでから数えるので、
 * 「勿論（もちろん）」「100回（ひゃっかい）」のように、字の数からは分からない拍も正しく数えられる。
 */
import { countSyllables } from './reading/english'
import { readLine } from './reading'
import { isKanji } from './reading/kana'

/** 英単語の音節の数。歌う時の拍数にほぼ一致する */
export const englishSyllables = (word: string): number => countSyllables(word)

export interface MoraDetail {
  /** 拍数 */
  count: number
  /** 辞書に無く、読みを推定した漢字（推定であることを画面に出すため） */
  unknownKanji: string[]
}

/** 歌詞1行の拍数を数える（内訳つき） */
export function moraDetail(text: string): MoraDetail {
  const line = readLine(text)
  const unknownKanji = line.tokens.filter((t) => t.source === 'guess').flatMap((t) => [...t.surface].filter(isKanji))
  return { count: line.mora, unknownKanji }
}

/** 歌詞1行の拍数（モーラ数）を数える */
export function countMora(text: string): number {
  return readLine(text).mora
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** BPM未入力時に使う「1行の目安の拍数」 */
export const DEFAULT_MAX_MORA = 24

/**
 * BPMから「1行に無理なく収まる拍数」を求める。
 *
 * 前提: 1行 ≒ 2小節(4/4拍子で8拍ぶん)、歌として自然に発音できる速さを毎秒4拍とする。
 * 例: BPM80 → 6秒 → 24拍、BPM120 → 4秒 → 16拍。1行を4小節で歌う曲なら、時間は2倍になる。
 * ラップのような極端な詰め込みは想定しないため14〜34拍に収める（34拍は、ひと息で歌える長さの上限の目安でもある）。
 */
export function maxMoraForBpm(bpmText: string, bars: 2 | 4 = 2): number {
  const bpm = Number.parseFloat(bpmText.replace(/[^0-9.]/g, ''))
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 220) return DEFAULT_MAX_MORA
  const secondsPerLine = (60 / bpm) * 4 * bars
  return clamp(Math.round(secondsPerLine * 4), 14, 34)
}
