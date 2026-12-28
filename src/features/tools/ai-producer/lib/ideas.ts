import type { Brief } from './brief'
import { phrases, trimEndMarks } from './lyrics'
import { formatBpm } from './read'

/**
 * 曲名とサビの案。
 *
 * どちらも、書いてもらった歌詞の言葉だけから作る。
 * 材料が無いときに「無題、それから」のような穴埋めを出さない。
 */

/** 「あの日の約束」「終電のホーム」のような、名詞＋の＋名詞 */
const NOUN_PAIR =
  /((?:あの|この|その|いつか)?[一-龠々ァ-ヶー]{1,6})の([一-龠々ァ-ヶー]{1,6}[ぁ-ん]{0,2}?)(?=$|[\sをがはにでともへの、。]|だけ|から|まで|より)/g

/** 「君の声」より「終電のホーム」のほうが、曲名として残りやすい */
const PLAIN_OWNER = /^(君|僕|私|俺|人|誰|何|今|私達|僕ら)$/

function nounPairs(lines: string[]): string[] {
  const found: string[] = []
  for (const line of lines) {
    for (const part of phrases(line)) {
      for (const m of part.matchAll(NOUN_PAIR)) {
        // 直前がひらがなや漢字なら、言葉の途中から切り取っている
        const before = m.index > 0 ? part[m.index - 1] : ''
        if (/[ぁ-ん一-龠]/.test(before) && !/[をがはにでとも]/.test(before)) continue
        found.push(m[0])
      }
    }
  }
  const unique = [...new Set(found)].filter((t) => t.length >= 4 && t.length <= 12)
  return unique.sort((a, b) => Number(PLAIN_OWNER.test(a.split('の')[0])) - Number(PLAIN_OWNER.test(b.split('の')[0])))
}

/** 途中で切らずに、曲名の長さに収まる一節を選ぶ */
function shortPhrase(line: string | null | undefined): string {
  if (!line) return ''
  const whole = trimEndMarks(line)
  if (whole.length <= 12 && !/\s/.test(whole)) return whole.length >= 3 ? whole : ''
  return phrases(whole).filter((p) => p.length >= 3 && p.length <= 12).sort((a, b) => b.length - a.length)[0] ?? ''
}

/** 曲名がまだ無い人にだけ出す */
export function titleIdeas(brief: Brief): string[] {
  const { lyrics, input } = brief
  if (input.title.trim() || lyrics.lines.length === 0) return []
  const chorus = lyrics.sections.filter((s) => s.kind === 'chorus').flatMap((s) => s.lines)
  const pairs = nounPairs([...chorus, ...lyrics.lines])
  const ideas = [
    shortPhrase(lyrics.hook),
    pairs[0],
    shortPhrase(chorus[0]),
    pairs[1],
    pairs[2],
    shortPhrase(lyrics.lines[lyrics.lines.length - 1]),
    shortPhrase(lyrics.lines[0]),
  ]
  return [...new Set(ideas.filter((t): t is string => Boolean(t)))].slice(0, 4)
}

export function chorusIdeas(brief: Brief): string[] {
  const { lyrics, input } = brief
  const wants = [...brief.troubles, ...brief.inferred].some((t) => t.id === 'weak-chorus')
  if (brief.instrumental) {
    return [
      `サビの代わりに、覚えやすい短いメロディ（4〜8拍）を1つ決めて、同じ楽器で2回くり返す`,
      '2回目は楽器を1つだけ足して、同じメロディのまま広がりを出す',
    ]
  }
  const ideas: string[] = []
  const chorus = lyrics.sections.find((s) => s.kind === 'chorus' && s.lines.length > 0)
  const title = input.title.trim()
  const text = lyrics.lines.join('\n').toLowerCase()
  if (title && lyrics.lines.length > 0 && !text.includes(title.toLowerCase()) && title.length <= 12) {
    ideas.push(`サビの最初か最後の行に、曲名「${title}」を入れる`)
  }
  if (chorus) {
    const first = trimEndMarks(chorus.lines[0])
    const repeated = chorus.lines.filter((l) => trimEndMarks(l) === first).length >= 2
      || (phrases(first).length > 1 && new Set(phrases(first)).size === 1)
    if (!repeated) ideas.push(`サビの最後に、1行目の「${first}」をもう一度置いて、覚えてもらう`)
    const long = [...chorus.lines].sort((a, b) => b.length - a.length)[0]
    if (long.replace(/\s/g, '').length > (/[ぁ-んァ-ヶ一-龠]/.test(long) ? 16 : 40)) {
      ideas.push(`サビの「${trimEndMarks(long)}」を短くする。言葉が減ると、伸ばして歌う所ができる`)
    }
  } else if (lyrics.hook) {
    ideas.push(`くり返している「${lyrics.hook}」がサビの芯になりそうです。曲のいちばん最後にも、もう一度だけ置く`)
  }
  if (wants) {
    ideas.push('サビの直前の1行だけ、伴奏をほとんど無くす')
    if (brief.bpm && brief.bpm.min >= 120) ideas.push(`${formatBpm(brief.bpm)} と速いので、サビは言葉を減らして、1音を長く伸ばす`)
  }
  return [...new Set(ideas)].slice(0, 3)
}
