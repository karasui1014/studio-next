import { parseStory } from './parse'
import { nounEn } from './story'

/**
 * 「古いライブハウス」「深夜の練習室」。場所や物の欄に書かれた短い呼び名を、話の辞書で英語にする。
 * 一部でも訳せないときは null。半分だけ訳した言葉を、訳せたように見せない。
 */
export function labelEn(label: string): string | null {
  const text = label.trim()
  if (!text || text.length > 16 || /[、。\n]/.test(text)) return null
  const parsed = parseStory(`${text}を見る`)
  const n = parsed.clauses[0]?.args[0]
  if (!n || parsed.clauses.length !== 1 || parsed.clauses[0].args.length !== 1 || n.text !== text || n.mates.length > 0) return null
  const en = nounEn(n)
  return /[ぁ-んァ-ヶ一-龯]/.test(en) ? null : en
}
