import type { PromptEntry } from './types'
import { BAND_PROMPTS } from './prompts/band'
import { BEAT_PROMPTS } from './prompts/beat'
import { INST_WORLD_PROMPTS } from './prompts/inst'
import { JAPAN_PROMPTS } from './prompts/japan'
import { JPOP_PROMPTS } from './prompts/jpop'

/**
 * 初期収録の見本(builtin)。すべて Suno 向け。
 *
 * ■ 1件の中身
 * - prompt … スタイル欄に貼る「タグで書く版」
 * - styleLong … スタイル欄に貼る「文章で書く版」(タグ版とどちらか片方を使う)
 * - exclude … Exclude の欄 ／ lyricTemplate … 歌詞欄の骨組み ／ settings … 設定の目安
 *
 * ■ 書くときの約束
 * - 7月からある36件の prompt(英語の本文)は書き換えない。直したいときは、ほかの項目を足す。
 * - 実際に生成して聴くまで、checkedAt・checkedModel を入れない(画面では「未確認」と出る)。
 * - アーティスト名・曲名は入れない。雰囲気・時代・楽器・声の言葉に置きかえる。
 * - 使い方の共通のコツは tips.ts に1回だけ書く。ここには、その見本にしか言えないことを書く。
 * - 感情・用途は、テストにある決まった言葉から選ぶ。細かい言い換えは keywords に入れる。
 */
const ALL: PromptEntry[] = [
  ...JPOP_PROMPTS,
  ...JAPAN_PROMPTS,
  ...BAND_PROMPTS,
  ...BEAT_PROMPTS,
  ...INST_WORLD_PROMPTS,
]

/** 「おすすめ順」の先頭に並べる見本。最初の画面で、いろいろな分野が目に入るようにする */
export const PICKUP_IDS = [
  'bp-jpop-bright', 'bp-jpop-ballad', 'bp-emo-rock', 'bp-citypop', 'bp-vocaloid-electro',
  'bp-anison-op', 'bp-idol-sparkle', 'bp-chill-rnb', 'bp-lofi-study', 'bp-graduation',
  'bp-wa-rock', 'bp-showa-kayo', 'bp-hikigatari-bright', 'bp-edm-festival',
]

/** この並びが、そのまま「おすすめ順」の元になる */
export const BUILTIN_PROMPTS: PromptEntry[] = [
  ...PICKUP_IDS.map((id) => ALL.find((e) => e.id === id)).filter((e): e is PromptEntry => e !== undefined),
  ...ALL.filter((e) => !PICKUP_IDS.includes(e.id)),
]

/**
 * 2026年12月に、同じ分野の見本へまとめて無くなった id → 引っ越し先。
 * 古い id で付けた★を消さないために使う。ここから行を消さないこと。
 */
export const LEGACY_ID_MAP: Record<string, string> = {
  'bp-jpop-bright-udio': 'bp-jpop-bright',
  'bp-ballad-udio': 'bp-jpop-ballad',
  'bp-rock-udio': 'bp-rock-band',
  'bp-anison-udio': 'bp-anison-op',
  'bp-lofi-udio': 'bp-lofi-study',
  'bp-edm-udio': 'bp-edm-festival',
  'bp-game-udio': 'bp-game-battle',
  'bp-ambient-udio': 'bp-ambient-focus',
  'bp-shorts-udio': 'bp-shorts-hook',
  'bp-acoustic-udio': 'bp-acoustic-inst',
  'bp-citypop-udio': 'bp-citypop',
  'bp-rnb-udio': 'bp-rnb-soul',
}
