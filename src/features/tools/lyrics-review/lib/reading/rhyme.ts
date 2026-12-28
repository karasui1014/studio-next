import { isLatin, toHiragana, vowelsOf } from './kana'
import type { LineReading } from './types'

/**
 * 韻（行末の響き）。
 *
 * 行の終わりの母音をくらべて、同じ響きで終わる行をまとめる。
 * どこがそろっているかを見せるだけで、良い・悪いは判定しない（踏まないのも作風のうち）。
 */

const VOWEL_KANA: Record<string, string> = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お', n: 'ん', q: 'っ' }

export interface LineTail {
  /** 行末の母音（最大5拍ぶん、前から順）。読めない英語で終わる行は空 */
  vowels: string[]
  /** 「おおえ」のような、画面に出せる形 */
  label: string
  /** 行末の読み（最大5拍ぶんのかな） */
  kana: string
}

const TAIL_LENGTH = 5

/** 英単語の最後の「ト・ド・ス」などは、歌うと母音がほとんど聞こえないので外す（night＝ないと → あい） */
function trimEnglishEnd(reading: string, surface: string): string {
  const word = surface.toLowerCase().replace(/[^a-z]/g, '')
  const endsInConsonant = /[^aeiouy]$/.test(word) || /[^aeiouy]e$/.test(word)
  if (!endsInConsonant || reading.length < 2) return reading
  return reading.replace(/(?:しゅ|[くすつぬふむゆるぐずづぶぷとどちじ])$/, '')
}

export function lineTail(line: LineReading): LineTail {
  const empty = { vowels: [], label: '', kana: '' }
  const spoken = line.tokens.filter((t) => t.kind !== 'symbol')
  if (spoken.length === 0) return empty
  let kana = ''
  for (let i = spoken.length - 1; i >= 0; i -= 1) {
    const token = spoken[i]
    let reading = token.reading
    // 読みの分からない語と、それより前は、響きも分からない
    if (token.unknown) {
      kana = reading + kana
      break
    }
    if (token.kind === 'english') {
      // 表に無い英単語はつづりのままなので、響きは分からない
      if (isLatin(reading[0] ?? '')) break
      if (i === spoken.length - 1) reading = trimEnglishEnd(reading, token.surface)
    }
    kana = toHiragana(reading) + kana
    if (vowelsOf(kana).length >= TAIL_LENGTH) break
  }
  const vowels = vowelsOf(kana).slice(-TAIL_LENGTH)
  if (vowels.length === 0) return empty
  // 母音の数に当たるかなだけを、後ろから残す
  while (kana.length > 1 && vowelsOf(kana.slice(1)).length >= vowels.length) kana = kana.slice(1)
  return { vowels, label: vowels.map((v) => VOWEL_KANA[v]).join(''), kana }
}

export interface RhymeGroup {
  /** 渡した配列の中の番号（0から） */
  lines: number[]
  /** 全部の行でそろっている母音（前から順） */
  vowels: string[]
  /** 「あい」のような、画面に出せる形 */
  label: string
  /**
   * same-word … 行末の言葉そのものが同じ（「歩いていた」「探していた」）
   * vowel … 言葉は違うが、響きがそろっている（韻を踏んでいる）
   */
  kind: 'same-word' | 'vowel'
  /** 行ごとの、そろっている所のかな（lines と同じ順） */
  tails: string[]
  /** 行ごとの「いちばん近い行と、母音がいくつそろっているか」（lines と同じ順。2〜5）。多いほど固い韻 */
  depth: number[]
}

/** 行の最後の語が名詞なら、その語。助詞や活用の終わり（〜まで・〜って）なら空 */
function lastNoun(line: LineReading): string {
  const token = line.tokens.filter((t) => t.kind !== 'symbol').at(-1)
  if (!token) return ''
  return token.kind === 'word' || token.kind === 'english' || (token.kind === 'kana' && /^[ァ-ヺー]+$/.test(token.surface)) ? token.surface : ''
}

/** 後ろから count 個の母音に当たるかな */
function kanaTail(kana: string, count: number): string {
  let out = kana
  while (out.length > 1 && vowelsOf(out.slice(1)).length >= count) out = out.slice(1)
  // 「ほーむ」が「ーむ」だけになると読めないので、のばす音の前の字も残す
  return out.startsWith('ー') ? kana.slice(Math.max(0, kana.length - out.length - 1)) : out
}

/** 後ろからいくつ同じか */
function commonTail<T>(a: readonly T[], b: readonly T[]): number {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1
  return n
}

/**
 * 同じ響きで終わる行をまとめる。
 * 1つのまとまり（1番のAメロなど、4〜8行）ごとに渡すこと。1曲まるごと渡すと、離れた行の偶然の一致まで拾ってしまう。
 *
 * @param minimum そろっている母音の数の下限。2より小さくすると偶然の一致ばかりになる
 */
export function groupRhymes(lines: readonly LineReading[], minimum = 2): RhymeGroup[] {
  const tails = lines.map(lineTail)
  const buckets = new Map<string, number[]>()
  tails.forEach((tail, i) => {
    if (tail.vowels.length < minimum) return
    const key = tail.vowels.slice(-minimum).join('')
    buckets.set(key, [...(buckets.get(key) ?? []), i])
  })
  const groups: RhymeGroup[] = []
  for (const members of buckets.values()) {
    if (members.length < 2) continue
    const near = (i: number, of: (j: number) => number) => members.filter((j) => j !== i).map(of)
    const depth = members.map((i) => Math.max(...near(i, (j) => commonTail(tails[i].vowels, tails[j].vowels))))
    const first = members[0]
    const shared = Math.min(...near(first, (j) => commonTail(tails[first].vowels, tails[j].vowels)))
    const vowels = tails[first].vowels.slice(-shared)
    const kana = [...tails[first].kana]
    // 「ていた」「だった」のように2文字以上まるごと同じなら、韻ではなく同じ言葉
    // ただし「リリック」と「ロジック」のように、違う名詞どうしなら韻を踏んでいる
    const nouns = members.map((i) => lastNoun(lines[i]))
    const differentNouns = nouns.every(Boolean) && new Set(nouns).size === nouns.length
    const sameWord = !differentNouns && near(first, (j) => commonTail(kana, [...tails[j].kana])).every((n) => n >= 2)
    groups.push({
      tails: members.map((i) => kanaTail(tails[i].kana, shared)),
      lines: members, vowels, label: vowels.map((v) => VOWEL_KANA[v]).join(''), kind: sameWord ? 'same-word' : 'vowel', depth,
    })
  }
  return groups
}
