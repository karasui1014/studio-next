import { STYLES } from './genres'
import { TIMES } from './extract'
import { MOODS } from './moods'
import { MOTIFS } from './motifs'
import { phraseEn } from './phrases'
import type { MvWords } from './types'

/**
 * 日本語 → 英語。
 * 辞書に無い言葉は、勝手に訳さず “日本語” のまま引用する。
 * 訳を間違えると、利用者が気づかないまま別の絵ができてしまうため。
 */

const WORDS = new Map<string, string>()
for (const m of MOTIFS) {
  WORDS.set(m.ja, m.en)
  if (m.look) WORDS.set(m.look.ja, m.look.en)
  for (const l of [...m.cuts, ...m.acts]) WORDS.set(l.ja, l.en)
}
for (const m of MOODS) {
  for (const l of [m.color, m.light, ...m.acts, ...m.peaks, ...m.plays, ...m.cuts]) WORDS.set(l.ja, l.en)
}
for (const s of Object.values(STYLES)) WORDS.set(s.ja, s.en)
for (const t of Object.values(TIMES)) {
  WORDS.set(t.ja, t.en)
  WORDS.set(t.light.ja, t.light.en)
}
for (const [ja, en] of [
  ['20代前後', 'in their twenties'],
  ['黒のミディアムヘア', 'medium-length black hair'],
  ['シンプルな私服1着', 'one simple casual outfit'],
  ['自然な表情、カメラ目線なし', 'natural expression, not looking at the camera'],
  ['主人公', 'the main character'],
  ['主人公とはっきり見分けがつく服と髪型', 'clothes and a hairstyle clearly different from the main character'],
  ['実在の人物・有名人の顔', 'faces of real people or celebrities'],
  ['実在のロゴ・商標', 'real logos or trademarks'],
  ['読めない崩れた文字', 'garbled unreadable text'],
  ['涙', 'tears'], ['看板の文字', 'text on signs'],
  ['35mm・背景は少しぼかす', '35mm lens, softly blurred background'],
  ['28〜50mm・ゆがみを少なく', '28-50mm lens, low distortion'],
  ['平らな遠近のイラスト', 'illustration with flat perspective'],
  ['昭和', 'Showa-era Japan, 1960s-1980s'], ['平成', 'Heisei-era Japan, 1990s-2000s'],
  ['大正', 'Taisho-era Japan, 1910s-1920s'], ['明治', 'Meiji-era Japan, late 19th century'],
  ['江戸', 'Edo-period Japan'], ['江戸時代', 'Edo-period Japan'], ['戦国時代', 'Sengoku-period Japan'],
  ['近未来', 'the near future'], ['未来', 'the future'], ['中世', 'medieval Europe'],
  ['80年代', 'the 1980s'], ['90年代', 'the 1990s'], ['2000年代', 'the 2000s'],
]) WORDS.set(ja, en)

const isPlainAscii = (s: string) => /^[\x20-\x7e]*$/.test(s)

export const quoted = (ja: string) => `“${ja.replace(/[“”]/g, '')}”`

/** 辞書にあれば英語、無ければ引用。先に渡した対応表（そのショットのもの）を優先する */
export function toEnglish(ja: string | undefined, ...tables: (MvWords | undefined)[]): string {
  const text = String(ja ?? '').trim()
  if (!text) return ''
  for (const t of tables) if (t && Object.hasOwn(t, text)) return t[text]
  const known = WORDS.get(text) ?? phraseEn(text)
  if (known) return known
  return isPlainAscii(text) ? text : quoted(text)
}

/** 色の言葉。利用者の言葉も引用で添えるので、だいたいの色味だけ当てればよい */
const COLORS: [string[], string][] = [
  [['モノクロ', '白黒'], 'a monochrome palette'],
  [['パステル'], 'a soft pastel palette'],
  [['セピア'], 'a sepia palette'],
  [['ネオン', 'サイバー'], 'a neon glow palette'],
  [['水色'], 'pale blue'], [['紺', '藍'], 'deep navy'], [['青', 'ブルー', '寒色'], 'blue'],
  [['夕焼け', 'オレンジ', '橙', '琥珀', '暖色'], 'warm amber and orange'],
  [['ピンク', '桃色'], 'pink'], [['赤', '朱', '紅'], 'red'], [['黄', '金'], 'golden yellow'],
  [['緑', 'グリーン', 'ミント'], 'green'], [['紫', 'パープル'], 'violet'], [['茶', 'ブラウン'], 'warm brown'],
  [['白', 'ホワイト'], 'white'], [['黒', 'ブラック'], 'black'], [['銀', 'シルバー', '灰', 'グレー'], 'silver gray'],
]

export function colorEn(text: string): string {
  const hits = COLORS.filter(([keys]) => keys.some((k) => text.includes(k))).map(([, en]) => en)
  if (hits.length === 0) return quoted(text)
  return `${hits.slice(0, 3).join(' and ')} (${quoted(text)})`
}
