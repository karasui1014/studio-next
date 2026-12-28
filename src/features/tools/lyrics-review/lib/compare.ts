import type { ParsedSection } from './structure'

/**
 * 1番と2番のずれ。
 *
 * 同じメロディーに乗せる行どうしは、拍数がそろっているほど歌いやすい。
 * 1行の長さだけを見ていると、この「2番だけ字余り」には気づけない。
 */
export interface PairDiff {
  /** まとまりの中の何行目か（1から） */
  number: number
  /** いまの並びの行番号 */
  base: number
  other: number
  baseMora: number
  otherMora: number
  /** くらべる側 − もとにする側。プラスなら字余り、マイナスなら字足らず */
  diff: number
}

export interface SectionComparison {
  base: number
  other: number
  baseCount: number
  otherCount: number
  /** 行数が違うときは、どの行どうしが同じメロディーか分からないので、くらべない */
  sameCount: boolean
  /** 2拍以上ずれている行 */
  diffs: PairDiff[]
}

/** この差から知らせる。1拍の差は、のばしたり詰めたりで自然に歌えることが多い */
export const DIFF_FROM = 2

export interface CompareLine { index: number; text: string; mora: number }

const COMPARED: ReadonlySet<string> = new Set(['verse', 'pre', 'chorus', 'post', 'bridge'])

export function compareSections(sections: readonly ParsedSection[], linesOf: (section: number) => CompareLine[]): SectionComparison[] {
  const groups = new Map<string, number[]>()
  sections.forEach((s, i) => {
    if (!COMPARED.has(s.kind) || linesOf(i).length === 0) return
    // ラップの段と歌の段は、同じ「Verse」でも長さが違って当たり前
    const key = s.rap ? `${s.kind}:rap` : s.kind
    groups.set(key, [...(groups.get(key) ?? []), i])
  })
  const out: SectionComparison[] = []
  for (const [base, ...others] of groups.values()) {
    const a = linesOf(base)
    const seen = new Set([a.map((l) => l.text.trim()).join('\n')])
    for (const other of others) {
      const b = linesOf(other)
      const text = b.map((l) => l.text.trim()).join('\n')
      // まったく同じ歌詞（サビのくり返し）は、くらべるまでもない
      if (seen.has(text)) continue
      seen.add(text)
      const sameCount = a.length === b.length
      const diffs = !sameCount ? [] : a.flatMap((line, i) => {
        const diff = b[i].mora - line.mora
        return Math.abs(diff) >= DIFF_FROM
          ? [{ number: i + 1, base: line.index, other: b[i].index, baseMora: line.mora, otherMora: b[i].mora, diff }]
          : []
      })
      out.push({ base, other, baseCount: a.length, otherCount: b.length, sameCount, diffs })
    }
  }
  return out
}

/** 「Verse 1の3行目は14拍、Verse 2の3行目は18拍。4拍多い」 */
export function diffText(d: PairDiff, base: string, other: string): string {
  return `${base}の${d.number}行目は${d.baseMora}拍、${other}の${d.number}行目は${d.otherMora}拍。${Math.abs(d.diff)}拍${d.diff > 0 ? '多い' : '少ない'}`
}
