/**
 * 検索と比べ合わせのために、文字の書き方のゆれをそろえる。
 *
 * 「Ｊ－ＰＯＰ」「jpop」「J-POP」、「かわいい」「カワイイ」は、利用者にとって同じ言葉。
 * 以前は1文字でも書き方が違うと0件になっていた。
 */

/** 全角英数→半角、小文字、ひらがな→カタカナ */
export function fold(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
}

/** ハイフンの仲間。長音の「ー」は言葉の一部なので入れない */
const HYPHENS = '\\-‐‑‒–—―−'

/** すき間・ハイフン・記号を全部取った形。日本語の言葉どうしを比べるのに使う */
export function squash(text: string): string {
  return fold(text).replace(new RegExp(`[\\s${HYPHENS}・·'’"“”「」『』()\\[\\]{}<>!?。、,.:;~〜/×+_]`, 'g'), '')
}

/**
 * 英語の言葉の頭がわかる形。先頭と、言葉の間に空白が1つずつ入る。
 * ハイフンは「空白にした形」と「詰めた形」の両方を持つ（pop でも jpop でも J-pop に当たるように）。
 */
export function wordForm(text: string): string {
  const base = fold(text)
    // 「なJ-POP」のように日本語とつながっていても、英語の頭として見つけられるようにする
    .replace(/([^\x20-\x7e])([a-z0-9])/g, '$1 $2')
    .replace(/([a-z0-9])([^\x20-\x7e])/g, '$1 $2')
    .replace(/[^a-z0-9&#'\-‐‑‒–—―−\s]/g, ' ')
  const hyphen = new RegExp(`[${HYPHENS}]`, 'g')
  return ` ${base.replace(hyphen, ' ')} ${base.replace(hyphen, '')} `.replace(/\s+/g, ' ')
}

/** 英数字だけでできた言葉か（fold したあとの形で渡す） */
export function isLatin(text: string): boolean {
  return /^[a-z0-9&#' ]+$/.test(text)
}

/** 日本語（かな・漢字）が入っているか */
export function hasJapanese(text: string): boolean {
  return /[ぁ-ゖァ-ヺ一-龠々]/.test(text.normalize('NFKC'))
}

/** 2文字ずつに分けて、どれくらい似ているかを0〜1で返す（打ち間違いの「もしかして」に使う） */
export function similarity(a: string, b: string): number {
  const pairs = (s: string) => Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2))
  const left = pairs(a)
  const right = pairs(b)
  if (left.length === 0 || right.length === 0) return 0
  const rest = [...right]
  let hit = 0
  for (const p of left) {
    const at = rest.indexOf(p)
    if (at < 0) continue
    rest.splice(at, 1)
    hit += 1
  }
  return (2 * hit) / (left.length + right.length)
}
