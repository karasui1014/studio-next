import type { MvPlanDetail } from './types'

/**
 * 英語のプロンプトに残った日本語を見つける。
 * 辞書に無い言葉は、まちがった訳を入れずに “日本語” のまま引用している（words.ts）。
 * 引用のままだと、画像AIや動画AIは、その部分を絵にできないことがある。だまって渡さず、画面で見せるために集める。
 */
const JA = /[ぁ-んァ-ヶ一-龯々]/

/** わざと日本語のまま入れてあるもの。歌う言葉は曲と同じでないといけないし、色は英語の横に添えてあるだけ */
const MEANT = [
  /sings along with it: “[^”]*”/g,
  /\b(Light and color|Color)(: [^“”\n]*)\(“[^”]*”\)/g,
]

/** 1つのプロンプトの中で、英語にできていない言葉。前の言葉が先に来る */
export function untranslated(prompt: string): string[] {
  const text = MEANT.reduce((t, re) => t.replace(re, ''), prompt)
  const out: string[] = []
  const rest = text.replace(/“([^”]*)”/g, (_, words: string) => { if (JA.test(words)) out.push(words.trim()); return ' ' })
  // 引用の外に出ている日本語も、見落とさない
  for (const m of rest.match(/[ぁ-んァ-ヶー一-龯々]+/g) ?? []) if (JA.test(m)) out.push(m)
  return [...new Set(out)]
}

/** 企画1つぶんのプロンプト全部から集める。どのカットに残っているかも添える */
export function untranslatedIn(detail: MvPlanDetail): { word: string; shots: number[] }[] {
  const found = new Map<string, Set<number>>()
  const add = (prompt: string, shots: number[]) => {
    for (const w of untranslated(prompt)) {
      const at = found.get(w) ?? new Set<number>()
      shots.forEach((n) => at.add(n))
      found.set(w, at)
    }
  }
  for (const s of detail.shots) { add(s.imagePrompt, [s.no]); add(s.videoPrompt, [s.no]) }
  for (const r of detail.references ?? []) add(r.prompt, [])
  // まとめ用にだけ出てくる言葉もある。カット番号は、上で分かったものを優先する
  for (const g of detail.generations ?? []) for (const w of untranslated(g.prompt)) if (!found.has(w)) found.set(w, new Set(g.shotNos))
  return [...found].map(([word, at]) => ({ word, shots: [...at].sort((a, b) => a - b) }))
}
