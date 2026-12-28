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
   * same-word … 行末の言葉そのものが同じ（「〜だった」「〜だった」）
   * vowel … 言葉は違うが、響きがそろっている（韻を踏んでいる）
   */
  kind: 'same-word' | 'vowel'
}

/** 後ろからいくつ同じか */
function commonTail<T>(a: readonly T[], b: readonly T[]): number {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1
  return n
}

/**
 * 同じ響きで終わる行をまとめる。1つのまとまり（1番のAメロなど）ごとに渡すと見やすい。
 *
 * @param minimum そろっている母音の数の下限。2拍より短いと偶然の一致ばかりになる
 */
export function groupRhymes(lines: readonly LineReading[], minimum = 2): RhymeGroup[] {
  const tails = lines.map(lineTail)
  const used = new Set<number>()
  const groups: RhymeGroup[] = []
  // 長くそろっているものから先にまとめる。短い一致に行を取られて、きれいな韻を見落とさないため
  for (let length = TAIL_LENGTH; length >= minimum; length -= 1) {
    const buckets = new Map<string, number[]>()
    tails.forEach((tail, i) => {
      if (used.has(i) || tail.vowels.length < length) return
      const key = tail.vowels.slice(-length).join('')
      buckets.set(key, [...(buckets.get(key) ?? []), i])
    })
    for (const members of buckets.values()) {
      if (members.length < 2) continue
      members.forEach((i) => used.add(i))
      const shared = tails[members[0]].vowels.slice(-length)
      const first = [...tails[members[0]].kana]
      const sameKana = Math.min(...members.slice(1).map((i) => commonTail(first, [...tails[i].kana])))
      groups.push({
        lines: members,
        vowels: shared,
        label: shared.map((v) => VOWEL_KANA[v]).join(''),
        // 「ていた」「だった」のように2文字以上まるごと同じなら、韻ではなく同じ言葉
        kind: sameKana >= 2 ? 'same-word' : 'vowel',
      })
    }
  }
  return groups.sort((a, b) => a.lines[0] - b.lines[0])
}
