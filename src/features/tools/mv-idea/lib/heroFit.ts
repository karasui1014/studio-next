import type { CastMember } from './extract'
import type { CutLine } from './motifs'
import type { MvIdeaInput } from './types'

/**
 * 主役と時代に合わない動きを外す。
 * 話が読めなかった曲は、場所・物・感情の辞書から動きを借りて組む。そのまま使うと
 * 「人魚が、スマホを見て、ポケットにもどす」のような、曲の世界をこわすカットが見せ場になってしまう。
 * 書いた人が自分で「スマホ」と書いた曲（スマホを拾った人魚の話など）では、外さない。
 */
interface Scene { hero: CastMember; input: MvIdeaInput }

const FANTASY = /人魚|マーメイド|セイレーン|魔女|魔法使い|魔法少女|魔術師|魔導士|ドラゴン|竜|龍|怪獣|恐竜|騎士|勇者|戦士|魔王|王子|王女|姫|女王|王様|国王|皇帝|妖精|エルフ|ドワーフ|精霊|巨人|小人|ペガサス|海賊|吸血鬼|ヴァンパイア|女神|神様|赤ずきん|雪女/
const OLD_DAYS = /侍|武士|忍者|剣士|殿様|浪人|花魁|舞妓|芸者|平安|江戸|戦国|明治|大正|中世|古代|昔話|むかしむかし/
/** 手や服のある生きもの。動物でも、立って歩いて手を使う絵になりやすいもの */
const HANDED = /人魚|マーメイド|セイレーン|妖精|天使|悪魔|女神|神|鬼|幽霊|ゴースト|死神|吸血鬼|ヴァンパイア|ロボット|アンドロイド|AI|人形|ぬいぐるみ|雪だるま|おもちゃ|巨人|小人|宇宙人|エルフ|精霊|雪女|ゾンビ|女|男|少年|少女|姫|王/
const SEA = /人魚|マーメイド|セイレーン|魚|イルカ|クジラ|くじら|クラゲ|サメ/

const MODERN = /スマホ|イヤホン|ヘッドホン|ヘッドフォン|電話|通話|自転車|バイク|電車|列車|地下鉄|新幹線|バス停|バスの|バスを|バスに|車の|車を|車が|車で|改札|コンビニ|室外機|自動販売機|自販機|信号|横断歩道|スーツ|ネクタイ|ネオン|パソコン|キーボード|カメラ|リュック|かばん|カバン|ポケット|ホームの|ビル|レジ|エレベーター|テレビ|ラジオ|レコード|スニーカー|タクシー|パーカー|フード|ヘルメット|アクセル|ハンドル|高速|街灯|電線|電球|缶|ストロー|ペットボトル|エスカレーター|マイク|名刺|教科書|ランドセル|制服|上着を|時計の針|腕時計|チケット|切符/g
const HUMAN_ONLY = /両手|片手|手を|手に|手の|手で|手もと|手首|手のひら|手まね|指|こぶし|拳|腕|そで|えり|コート|上着|マフラー|手袋|帽子|くつ|靴|はだし|服|ドレス|リボン|髪|ひざ|腰に|肩で|ページ|本を|手紙を|日記|カップ|グラス|コーヒー|傘を|鍵を|ドアを|窓を開|ノート|ペン|弾く|書く|めくる|ハンカチ|歌詞|メイク|口紅|ネックレス|拍手|にぎ|いすに|椅子に|ベンチに|腰かけ|腰を下ろ|ひじ|もたれ|涙をふ|踊|ステップ/
const ON_FEET = /歩|走|階段|足|靴|くつ|はだし|ひざ|しゃが|立ち上が|立ちあが|立ち止ま|立って|座|道を|丘の|坂|跳|ジャンプ|ステップ|踊|またぐ|またが|こぐ|つま先/

const nameOf = (h: CastMember): string => `${h.ja}${h.word}`
const isAnimal = (h: CastMember): boolean => h.creature && !HANDED.test(nameOf(h))

/**
 * 場所や物が書かれていないときに、仮に置いてよいもの（motifs.ts の id）。
 * ジャンルから選ぶと「人魚が草原にいる」「侍がトンネルを走る」になるので、主役のいる世界から選ぶ。
 */
const WORLDS: [RegExp, { place: string[]; prop: string[] }][] = [
  [SEA, { place: ['underwater', 'beach', 'sunkencity', 'cave'], prop: ['shell', 'gem', 'bottle'] }],
  [/侍|武士|忍者|剣士|殿様|浪人|花魁|江戸|戦国|平安/, { place: ['bamboo', 'shrine', 'castle', 'battlefield', 'riverside', 'mountain'], prop: ['sword', 'lantern', 'leaf'] }],
  [FANTASY, { place: ['castle', 'deepforest', 'ruins', 'mountain', 'meadow', 'cave'], prop: ['lantern', 'candle', 'flower'] }],
]
export function worldIds(kind: 'place' | 'prop', hero: CastMember, input: MvIdeaInput): string[] | null {
  const own = WORLDS.find(([re]) => re.test(nameOf(hero)) || (re !== SEA && re !== FANTASY && re.test(`${input.description}${input.era}`)))
  if (own) return own[1][kind]
  // 犬や猫は、町のどこにいてもよい。ただし自転車や手紙は使わない
  return kind === 'prop' && isAnimal(hero) ? ['leaf', 'dandelion', 'flower'] : null
}

const written = (k: Scene): string => [k.input.title, k.input.description, k.input.lyrics, k.input.characters, k.input.stage].join('\n').normalize('NFKC')

/** 今の道具が似合わない世界の話か */
const oldWorld = (k: Scene): boolean => FANTASY.test(nameOf(k.hero)) || OLD_DAYS.test(`${nameOf(k.hero)}${k.input.description}${k.input.stage}${k.input.characters}`)

/** その動き（または物のカット）が、この曲の主役と世界に合うか。body は主役の体を映すカットか */
export function suitsHero(ja: string, k: Scene, body: boolean): boolean {
  const world = oldWorld(k) || k.hero.creature
  if (world) {
    const text = written(k)
    // 書いた人が自分で書いた物は、その世界にあってよい
    if ([...ja.matchAll(MODERN)].some((m) => !text.includes(m[0].replace(/[のをがにで]$/, '')))) return false
  }
  if (!body) return true
  if (isAnimal(k.hero) && HUMAN_ONLY.test(ja)) return false
  return !(SEA.test(nameOf(k.hero)) && ON_FEET.test(ja) && !new RegExp('歩|走|足').test(k.input.description))
}

const line = (s: string): CutLine => { const [ja, en] = s.split('|'); return { ja, en } }
const SEA_ACTS = [
  '水面から、そっと顔を出す|quietly lifts the head above the surface of the water', '光のさす水の中を、ゆっくり進む|glides slowly through water lit from above', '大きく身をひるがえして、泡をまき上げる|turns with a wide sweep, stirring up a cloud of bubbles', '水の上の世界を、じっと見上げる|gazes up at the world above the water',
].map(line)
const ANIMAL_ACTS = [
  '耳をぴんと立てて、音のするほうを見る|pricks up the ears and looks toward a sound', '体をのばして、大きく息をする|stretches out and takes a deep breath', '光の中へ、ゆっくり進む|moves slowly into the light', 'ふり返って、じっとこちらを見る|looks back and gazes this way', '高い所に上がって、遠くを見る|climbs to a high spot and looks into the distance',
].map(line)
const TALE_ACTS = [
  '風の中で、ゆっくり目を開ける|slowly opens the eyes in the wind', '遠くを見て、一歩前へ出る|looks into the distance and takes a step forward', 'ふり返って、光のほうを見る|turns around toward the light', '空を見上げて、大きく息をする|looks up at the sky and takes a deep breath',
].map(line)

/** 合わない動きを外したあとに足す、その主役ならではの動き。ふつうの人の話では、何も足さない */
export function heroActs(k: Scene): CutLine[] {
  if (SEA.test(nameOf(k.hero))) return SEA_ACTS
  if (isAnimal(k.hero)) return ANIMAL_ACTS
  return oldWorld(k) ? TALE_ACTS : []
}
