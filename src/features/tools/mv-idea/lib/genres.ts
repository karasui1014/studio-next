import type { Line } from './motifData/kit'
import { parseLine } from './motifData/kit'

/** ジャンルごとの「画のくせ」。場所や小道具が拾えなかったときの、仮の置き場所にもなる */
export interface GenreFamily {
  id: string
  ja: string
  keys: string[]
  /** カットの速さ（-1＝ゆっくり、0＝ふつう、1＝速い） */
  pace: -1 | 0 | 1
  /** 歌が主役か（歌うカットを入れるか） */
  vocal: boolean
  /** 仮に置く場所・小道具（motifs の id） */
  places: string[]
  props: string[]
  /** 画風の既定値 */
  style: string
  mood: string
}

/** 画風。日本語の企画書とプロンプトの両方で使う */
export const STYLES: Record<string, Line> = {
  film: parseLine('実写の映画調。フィルムの粒子を少し|live-action film look with fine film grain'),
  anime: parseLine('手描きの2Dアニメ。背景は絵の具で描いたような質感|hand-drawn 2D animation with painted backgrounds, flat cel shading'),
  picturebook: parseLine('絵本の挿絵。やわらかい水彩と、紙の質感|picture-book illustration in soft watercolor on textured paper'),
  comic: parseLine('太い線と平らな色のコミック調|comic-style 2D animation with bold lines and flat colors'),
  retro: parseLine('80年代のセル画アニメ調。少しにじんだ色|1980s cel animation look with slightly bleeding colors'),
  cg: parseLine('つやのある3DCG|polished 3D animation with glossy surfaces'),
  pixel: parseLine('ドット絵のゲーム画面風|pixel-art game look'),
  ink: parseLine('墨と和紙の質感。色は少なめ|ink-wash look on Japanese paper with few colors'),
  clay: parseLine('ねんど人形のコマ撮り|stop-motion clay animation'),
  paper: parseLine('切り絵のコマ撮り|layered paper-cut stop motion'),
  oil: parseLine('油絵の筆あとが残る絵|oil painting with visible brush strokes'),
  abstract: parseLine('線と面だけの抽象的なモーション|abstract motion graphics made of lines and planes'),
}

const genre = (
  id: string, ja: string, keys: string, pace: -1 | 0 | 1, vocal: boolean,
  places: string, props: string, style: string, mood: string,
): GenreFamily => ({
  id, ja, keys: keys.split(' '), pace, vocal,
  places: places.split(' '), props: props.split(' '), style, mood,
})

/** 上から順に当てる。「ダークポップ」を「ポップ」より先に見るため、細かいものを上に置く */
export const GENRES: GenreFamily[] = [
  genre('lofi', 'ローファイ', 'lofi lo-fi ローファイ チルホップ chillhop 作業用', -1, false,
    'room window laundromat veranda', 'record lamp coffee', 'anime', 'calm'),
  genre('enka', '演歌・歌謡', '演歌 歌謡 民謡 ムード歌謡 昭和歌謡 enka', -1, true,
    'harbor station bar snowfield', 'wine umbrella suitcase', 'film', 'sad'),
  genre('kids', '童謡・キッズ', '童謡 子ども 子供 こども キッズ 絵本 子守唄 知育 みんなのうた kids nursery', 0, true,
    'meadow bakery forest park', 'balloon bread candy', 'picturebook', 'happy'),
  genre('vocaloid', 'ボカロ・ダークポップ', 'ボカロ vocaloid ダークポップ 病みかわ 電波 ハイパーポップ hyperpop darkpop', 1, true,
    'maze classroom downtown mansion', 'mask cards mirror', 'comic', 'dark'),
  genre('metal', 'メタル', 'メタル metal ハードコア スクリーモ デスコア djent', 1, true,
    'ruins factory battlefield', 'fire chain guitar', 'film', 'hot'),
  genre('punk', 'パンク', 'パンク punk メロコア スカ ガレージロック ガレージパンク', 1, true,
    'alley livehouse parking', 'guitar shoes newspaper', 'comic', 'angry'),
  genre('synthwave', 'シンセウェイブ・シティポップ', 'シンセウェイブ synthwave シティポップ citypop city vaporwave ヴェイパー レトロウェイブ 80年代 80s', 0, true,
    'highway downtown hotel', 'car neon cassette', 'retro', 'cool'),
  genre('edm', 'EDM・ダンス', 'edm ハウス house テクノ techno トランス trance ダブステップ dubstep ダンス dance ドラムンベース dnb フューチャーベース future electro エレクトロ ユーロビート クラブ', 1, false,
    'club futurecity tunnel', 'neon headphone motorcycle', 'cg', 'speed'),
  genre('hiphop', 'ヒップホップ', 'ヒップホップ hiphop hip-hop ラップ rap トラップ trap ドリル drill ブーンバップ', 0, true,
    'alley footbridge parking', 'mic shoes cassette', 'film', 'cool'),
  genre('rnb', 'R&B・ソウル', 'r&b rnb ソウル soul ファンク funk ネオソウル', -1, true,
    'bar hotel rooftop', 'wine mirror lamp', 'film', 'sexy'),
  genre('jazz', 'ジャズ・ボサノバ', 'ジャズ jazz ボサノバ ボサノヴァ bossa スウィング swing ビッグバンド', -1, true,
    'bar cafe alley', 'horn piano wine', 'film', 'cool'),
  genre('idol', 'アイドル', 'アイドル idol k-pop kpop ガールズ ボーイズ カワイイ kawaii', 1, true,
    'livehouse amusement schoolyard', 'mic creamsoda candy', 'anime', 'happy'),
  genre('anison', 'アニソン', 'アニソン アニメ anime 主題歌 オープニング op エンディング', 1, true,
    'rooftop schoolyard railcrossing', 'coat sword bicycle', 'anime', 'hope'),
  genre('wafu', '和風', '和風 和ロック 和楽器 雅楽 琴 三味線 祭囃子 japanese', 0, true,
    'shrine onsen festival', 'lantern mask umbrella', 'ink', 'dreamy'),
  genre('game', 'ゲーム音楽', 'チップチューン chiptune 8bit 8-bit ゲーム game rpg', 1, false,
    'maze castle virtual', 'game sword key', 'pixel', 'speed'),
  genre('classical', 'クラシック・アンビエント', 'クラシック classical オーケストラ orchestra アンビエント ambient ピアノソロ インスト instrumental サウンドトラック サントラ 劇伴 ヒーリング 環境音楽 bgm', -1, false,
    'lake forest museum abovecloud', 'piano strings wing', 'film', 'epic'),
  genre('latin', 'ラテン・レゲエ', 'レゲエ reggae ラテン latin サルサ レゲトン reggaeton ボサ サンバ トロピカル tropical 沖縄', 0, true,
    'beach festival shotengai', 'fire drums hat', 'film', 'happy'),
  genre('folk', 'フォーク・アコースティック', 'フォーク folk アコースティック acoustic 弾き語り カントリー country ケルト celtic ブルース blues', -1, true,
    'road riverside oldhome', 'guitar letter bicycle', 'film', 'nostalgic'),
  genre('ballad', 'バラード', 'バラード ballad ラブソング スロー', -1, true,
    'beach bridge window', 'letter umbrella photo', 'film', 'sad'),
  genre('rock', 'ロック', 'ロック rock オルタナ alternative シューゲイザー ポストロック ギターロック エモ emo バンド', 1, true,
    'rooftop livehouse tunnel', 'guitar shoes streetlamp', 'film', 'hot'),
  genre('pop', 'ポップス', 'j-pop jpop ポップ pop 歌もの ポップス', 0, true,
    'city park station', 'phone bicycle umbrella', 'anime', 'happy'),
]

const POP = GENRES[GENRES.length - 1]

export function findGenre(text: string): { family: GenreFamily; matched: boolean } {
  const source = String(text ?? '').normalize('NFKC').toLowerCase()
  for (const g of GENRES) {
    for (const key of g.keys) {
      const at = source.indexOf(key)
      if (at === -1) continue
      // 「pop」が「hiphop」に、「op」が「pop」に当たらないように、英字は単語の切れ目を見る
      if (/^[a-z0-9&-]+$/.test(key)) {
        const before = source[at - 1] ?? ' '
        const after = source[at + key.length] ?? ' '
        if (/[a-z0-9]/.test(before) || /[a-z0-9]/.test(after)) continue
      }
      return { family: g, matched: true }
    }
  }
  return { family: POP, matched: false }
}

const STYLE_KEYS: [string, string[]][] = [
  ['picturebook', ['絵本', '水彩']],
  ['retro', ['セル画', '80年代', '昭和アニメ', 'レトロアニメ']],
  ['clay', ['クレイ', 'ねんど', '粘土', 'コマ撮り']],
  ['paper', ['切り絵', '紙芝居', 'ペーパー']],
  ['pixel', ['ドット絵', 'ピクセル', '8bit']],
  ['ink', ['墨', '水墨', '浮世絵', '和紙', '日本画']],
  ['oil', ['油絵', '印象派']],
  ['comic', ['コミック', '漫画', 'マンガ', 'アメコミ']],
  ['anime', ['アニメ', '2d', '手描き', 'イラスト', 'セル']],
  ['cg', ['3d', 'cg', 'ピクサー', 'フルcg']],
  ['film', ['実写', '映画', 'フィルム', 'シネマ', 'リアル', 'ドキュメンタリー']],
]

/** 希望する映像表現の言葉から画風を選ぶ。見つからなければ null */
export function findStyle(text: string): Line | null {
  const source = String(text ?? '').normalize('NFKC').toLowerCase()
  for (const [id, keys] of STYLE_KEYS) {
    if (keys.some((k) => source.includes(k))) return STYLES[id]
  }
  return null
}
