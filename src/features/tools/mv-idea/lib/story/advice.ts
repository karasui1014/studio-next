import { parseStory } from './parse'

/**
 * 使えなかった文が、もう目に見える動きで書いてあるか。
 * 動きで書いた人に「動きで書いてください」と返しても、どう直せばよいか分からない。
 */
export function tellsMotion(text: string): boolean {
  if (/^「.+」という言葉$/.test(text)) return false
  // 「だれが・何を」と、動きの両方がある文だけ。「優しくて」「触れると」のような切れはしは入れない
  return /[がはをにへで]/.test(text) && parseStory(text).clauses.length > 0
}
