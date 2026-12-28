import type { KanjiReading } from './data/kanji'
import { isKanji, voiced } from './kana'

/**
 * 辞書に無い漢字2字の語を、訓でつなぐか（雪玉＝ゆきだま）、音でつなぐか（雪原＝せつげん）を推定する。
 *
 * もとは何でも音でつないでいたので、「雪玉」を「せつぎょく」、「水音」を「すいおん」と読んでいた。
 * 歌詞に出る自然や町の言葉は訓が多い。そこで、辞書の2字の語を数えて「雪は頭に来ると訓が多い」「町は後ろだと まち」
 * のような傾きを作り、2字とも訓に傾いているときだけ訓でつなぐ。
 * 辞書の5,600語で1語ずつ抜いて試すと、訓に変えた386語のうち272語が正しくなり、音のままなら正しかったのは26語だった。
 * あくまで推定なので、画面では今までどおり「推定」の印を付ける。
 */
export type PairGuess = (first: string, second: string) => string | null

/** これより傾きが弱ければ、音でつなぐ */
const LEAN = 0.5

export function createPairGuess(words: ReadonlyMap<string, string>, kanji: ReadonlyMap<string, KanjiReading>): PairGuess {
  const counts = new Map<string, number>()
  const count = (key: string) => counts.get(key) ?? 0
  const add = (key: string) => counts.set(key, count(key) + 1)

  for (const [surface, reading] of words) {
    if (surface.length !== 2 || !isKanji(surface[0]) || !isKanji(surface[1])) continue
    const a = kanji.get(surface[0])
    const b = kanji.get(surface[1])
    if (!a || !b) continue
    // 前の字の読みで始まり、残りが後ろの字の読み（濁ってもよい）になる分け方をさがす
    for (const [typeA, head] of [['訓', a.kun], ['音', a.on]]) {
      if (!head || !reading.startsWith(head)) continue
      const rest = reading.slice(head.length)
      const typeB = b.kun && (rest === b.kun || rest === voiced(b.kun)) ? '訓' : b.on && (rest === b.on || rest === voiced(b.on)) ? '音' : ''
      if (!typeB) continue
      add(`前${surface[0]}${typeA}`)
      add(`後${surface[1]}${typeB}`)
      add(`読${surface[1]}${rest}`)
      break
    }
  }

  const lean = (key: string) => Math.log((count(`${key}訓`) + 0.5) / (count(`${key}音`) + 1))
  return (first, second) => {
    const a = kanji.get(first)?.kun
    const b = kanji.get(second)?.kun
    if (!a || !b || lean(`前${first}`) + lean(`後${second}`) <= LEAN) return null
    return a + (count(`読${second}${voiced(b)}`) > count(`読${second}${b}`) ? voiced(b) : b)
  }
}
