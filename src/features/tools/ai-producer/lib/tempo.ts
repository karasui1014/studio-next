import { negatedAfter, negationLength } from './scan'

/**
 * 数字ではない速さの話（「速い曲」「ゆっくり」「テンポは速くない」）を読む。
 *
 * 「速くない」の「速く」だけを拾うと、頼んだことの逆になる。
 * 打ち消された速さは採らずに、打ち消されていたことを返す（画面で「使っていない所」に出し、候補からも外すため）。
 */

/** 「速い」は、曲の速さのことだけを拾う（fast arpeggios は楽器の話なので拾わない） */
export const TEMPO_EN =
  /(^|[^a-z])((up|mid|down)[- ]?tempo|tempo|(slow|fast)(?=\s*($|,|\.|-?paced|tempo|driving|burning))|laid-back|half-time|double-time)(?=$|[^a-z])/
/** 「not too fast」 */
const NOT_EN = /\b(not|never|no|isn't|don't|without)\b[^,.]{0,14}$/

const TEMPO_JA: [RegExp, string, string][] = [
  [/スローテンポ|テンポ(は|が|の)?(ゆっくり|遅[いめく])|ゆっくり(?!な(時|朝|日|暮))|遅め|スローな/, 'slow tempo', 'ゆっくり'],
  [/ミドルテンポ|ミディアムテンポ/, 'mid-tempo', 'ふつう'],
  [/アップテンポ|速め|早め(の|な)(曲|テンポ)|テンポ(は|が|の)?(速[いめく]|早[いめく]|良|よ|いい)|速い|スピード感|高速(?!道路)|ハイテンポ/, 'fast tempo', '速め'],
]
/** 「速くない」「速すぎず」「遅くなく」。TEMPO_JA の語の形（速い・速め）では拾えないもの */
const NOT_JA = /(?:テンポ(?:は|が|も)?)?(?:速|早|遅)くも(?:速|早|遅)くもな(?:い|く)|(?:テンポ(?:は|が|も|の)?)?(?:そんなに|そこまで|それほど|あまり|あんまり)?(速|早|はや|遅|おそ)(?:く(?:は|も)?な(?:い|くて?)|(?:す|過)ぎ(?:では|じゃ)?(?:ない|ず|なくて?))(?!と(?!い[いう]))/

type Way = 'fast' | 'slow'
export interface TempoRead {
  tempo: { tag: string; label: string } | null
  /** 打ち消された速さと、その場所 */
  not: { way: Way; from: number; to: number }[]
  /** 採った速さが書かれていた場所 */
  used: [number, number][]
}

/** text は normalize 済み */
export function readTempo(text: string): TempoRead {
  const not: TempoRead['not'] = []
  const used: [number, number][] = []
  let tempo: TempoRead['tempo'] = null
  for (const m of text.matchAll(new RegExp(NOT_JA.source, 'g'))) {
    const span = { from: m.index, to: m.index + m[0].length }
    // 「遅くも速くもない」は、両方の打ち消し
    if (!m[1]) not.push({ way: 'slow', ...span }, { way: 'fast', ...span })
    else not.push({ way: /速|早|はや/.test(m[1]) ? 'fast' : 'slow', ...span })
  }
  for (const [re, tag, label] of TEMPO_JA) {
    for (const m of text.matchAll(new RegExp(re.source, 'g'))) {
      const [from, to] = [m.index, m.index + m[0].length]
      if (not.some((n) => from < n.to && to > n.from)) continue
      if (negatedAfter(text, to)) {
        // 「前の曲より速い」のような比べ方は、打ち消しではないが、どのくらいの速さかも決められない
        if (tag !== 'mid-tempo' && negationLength(text, to) > 0) not.push({ way: tag === 'fast tempo' ? 'fast' : 'slow', from, to: to + negationLength(text, to) })
        continue
      }
      used.push([from, to])
      tempo ??= { tag, label }
    }
  }
  return { tempo: tempo ?? tempoEn(text), not: not.sort((a, b) => a.from - b.from), used }
}

/** 英語の速さの言葉を、スタイル欄に入れる形にする */
function tempoEn(text: string): TempoRead['tempo'] {
  const m = TEMPO_EN.exec(text)
  if (!m || NOT_EN.test(text.slice(0, m.index + m[1].length))) return null
  return /slow|down/.test(m[2]) ? { tag: 'slow tempo', label: 'ゆっくり' } : /fast|up/.test(m[2]) ? { tag: 'fast tempo', label: '速め' }
    : /mid/.test(m[2]) ? { tag: 'mid-tempo', label: 'ふつう' } : null
}
