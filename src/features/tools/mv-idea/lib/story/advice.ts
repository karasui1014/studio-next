import { parseStory } from './parse'

/**
 * 使えなかった文が、もう目に見える動きで書いてあるか。
 * 動きで書いた人に「動きで書いてください」と返しても、どう直せばよいか分からない。
 */
export function tellsMotion(text: string): boolean {
  if (/^「.+」という言葉$/.test(text)) return false
  // 「だれが・何を」と、動きの両方がある文だけ。「優しくて」「触れると」のような切れはしは入れない
  // 「猫が、箱をころがす」。動きの言葉を知らなかっただけで、書き方は合っている
  if (/^[^、。]{1,12}[がは]、?.+[をにへでと].+[うくすつぬぶむるぐ]$/.test(text)) return true
  // 画面を描いている途中に呼ばれる。ここで止まると画面ごと消えるので、読めないときは「動きではない」とする
  try { return /[がはをにへで]/.test(text) && parseStory(text).clauses.length > 0 } catch { return false }
}
