import { extractSong, freeFound, hashText, maskMeta, TIMES, type CastMember, type Extraction, type Found, type TimeSetting } from './extract'
import { motifById, type CutLine, type Line, type Material, type Motif, type TimeOfDay } from './motifs'
import { heroActs, suitsHero, worldIds } from './heroFit'
import type { Mood } from './moods'
import { applyFix, hasFix, tidyFix, toldOf } from './story/fix'
import { readStory, type Story, type StoryEvent } from './story/story'
import type { MvIdeaInput } from './types'

/**
 * 拾ったものを、企画とショットに使える「材料箱」にまとめる。
 * 足りないものはジャンルや場所の近くから仮に補うが、仮だと分かる印（source: 'fallback'）を残す。
 */
export interface SongKit {
  input: MvIdeaInput
  ex: Extraction
  /** 曲ごとの種。同じ入力なら同じ数 */
  h: number
  /** 「別の3案」の番号 */
  seed: number
  hero: CastMember
  other: CastMember | null
  /** 主な場所と、対になる場所 */
  p1: Found
  p2: Found
  /** 曲名にはあるが、舞台には使わなかった場所。画面で知らせる */
  titlePlaces: string[]
  places: Found[]
  prop: Found
  prop2: Found
  props: Found[]
  mood: Mood
  mood2: Mood | null
  time: TimeSetting
  timeEnd: TimeSetting
  material: Material
  excerpt: string
  /** だれに届けるか */
  listener: string
  /** 説明（または歌詞）から読み取った話。読めなければ null で、従来どおり場所と物から組む */
  story: Story | null
  /** 話の読み取りが途中でこわれたか。黙っていると、書いた人には何が起きたか分からない */
  storyFailed?: boolean
  /** 画面に出る人の全員。0番が主役 */
  cast: CastMember[]
  /** 「登場人物」「舞台」の欄に書いてあること。読み取りを直したときは、直したあとのもの */
  typed: { hero: string; stage: string }
  /** 直す前の読み取り。直していなければ無い */
  before?: SongKit
}

/** 時刻が進んだ先の時間帯 */
const NEXT_TIME: Record<TimeOfDay, TimeOfDay> = {
  dawn: 'morning', morning: 'noon', noon: 'dusk', dusk: 'night', night: 'dawn',
}

const OUTSIDE = ['road', 'riverside', 'veranda', 'footbridge', 'alley', 'park', 'bridge', 'rooftop']
const INSIDE = ['room', 'window', 'stairs', 'road', 'kitchen', 'veranda', 'alley']
const FANTASY = ['dreamland', 'ruins', 'stairs', 'deepforest']
const SPACE = ['spaceship', 'moonland', 'tunnel']
const KIDS = ['meadow', 'village', 'forest', 'park']
const INDOOR_IDS = new Set(['bakery', 'trainride', 'spaceship', 'nightbus', 'bus', 'dorm', 'bath', 'market', 'basement', 'jail', 'schoolfest', 'schooltrip', 'room', 'kitchen', 'window', 'attic', 'hotel', 'hospital', 'office', 'classroom', 'library', 'cafe', 'bar', 'karaoke', 'theater', 'livehouse', 'club', 'agency', 'laundromat', 'musicroom', 'museum', 'lab', 'elevator', 'restaurant', 'infirmary', 'aquarium', 'factory', 'rink', 'mansion', 'church'])
const OUTDOOR_PROPS = new Set(['umbrella', 'bicycle', 'car', 'motorcycle', 'leaf', 'streetlamp', 'rails', 'bubble', 'waves', 'airplane', 'smallboat'])
const SPACE_IDS = new Set(['space', 'moonland', 'mars', 'spaceship', 'futurecity', 'sunkencity', 'virtual'])
const FANTASY_IDS = new Set(['dreamland', 'castle', 'abovecloud', 'underwater', 'deepforest', 'maze', 'mansion', 'cave'])

/** 屋内とも屋外とも言える場所。小物をしぼらない */
const BOTH_IDS = new Set(['castle', 'mansion', 'church', 'ruins', 'village', 'stairs', 'engawa', 'oldhome', 'circus', 'ship', 'garage', 'dreamland', 'virtual', 'agency', 'onsen', 'amusement', 'tunnel'])
/** 建物や街灯の無い場所 */
const NATURE_IDS = new Set(['bamboo', 'tropics', 'northland', 'beach', 'sea', 'breakwater', 'island', 'underwater', 'lake', 'waterfall', 'mountain', 'forest', 'deepforest', 'meadow', 'flowerfield', 'ricefield', 'desert', 'snowfield', 'cave', 'abovecloud', 'space', 'moonland', 'mars', 'battlefield', 'garden', 'lighthouse', 'shrine', 'graveyard'])

const INDOOR_LINE = /机|いす|部屋|棚|床|ベッド|テーブル|カーテン|天井|ひざ掛け|椅子|カップ|皿|鏡台|化粧台|グラス|玄関|湯のみ|台所|食器|となりの席|レジ|畳|引き出し|洗面|電球|窓辺|廊下|こたつ|ソファ|枕|壁に|壁の|壁が|フック|暖炉|レコード|ピアノ|冷蔵庫|流し台|オーブン|時計の針|窓から|障子|ふすま|扉から/
const OUTDOOR_LINE = /波が|波の|草の|空から|砂(?!時計)|海|道の|道を|道に|地平|雪が|川の|川面|落ち葉|水たまり|土手|電線|ブランコ|自転車|信号|街灯|通りを|並木|街の|ビルの|坂を|坂の|草の上|寝ころんで、空/
const EMPTY_PLACE = /(だれも|誰も|人の|人気の|人けの)(い)?ない|無人|廃墟/
const CROWD_LINE = /人ごみ|人混み|人の影|人波|行き交う|大勢|となりの席の人|客が/
const TOWN_LINE = /建物|ビル|街の|街灯|信号|ネオン|電線|看板|自動販売機|車の|車が|道路|シャッター|店の|扉|ドア|窓|部屋|だれもいない道/
/** 家の中だけの小物。オフィスや教室に、台所や布団を映さない */
const HOME_LINE = /台所|食器|玄関|こたつ|畳|枕|ベッド|鏡台|冷蔵庫|流し台/
const HOME_IDS = new Set(['room', 'kitchen', 'window', 'attic', 'dorm', 'hotel', 'bath', 'schooltrip', 'hospital', 'infirmary'])

/** 地面から離れた場所に、道や自転車を映さない */
const HIGH_IDS = new Set(['veranda', 'rooftop', 'footbridge'])
const GROUND_LINE = /自転車|道を|道の|道に|車が|水たまり|土手/

/**
 * その文に出てくる小物が、場所に合うか。駅のホームに机、竹林に窓、のような取り合わせを外す。
 * その場所のために書いてある文は、いつでも使ってよい。
 */
/** 「だれもいない街」に、人ごみや行き交う人を映していないか */
export const crowded = (line: CutLine, place: Found): boolean => EMPTY_PLACE.test(place.ja) && CROWD_LINE.test(line.ja)

export function suits(line: CutLine, place: Found): boolean {
  if (crowded(line, place)) return false
  if (place.motifs.some((m) => m.cuts.includes(line) || m.acts.includes(line))) return true
  const ids = place.motifs.map((m) => m.id)
  if (ids.some((id) => BOTH_IDS.has(id))) return true
  // 辞書に無い場所は、名前の終わりで見分ける（「美容室」「写真館」）
  const inside = isIndoor(place)
  if (inside && HOME_LINE.test(line.ja) && !ids.some((id) => HOME_IDS.has(id))) return false
  if (inside) return !OUTDOOR_LINE.test(line.ja) || /窓/.test(line.ja)
  if (ids.some((id) => HIGH_IDS.has(id)) && GROUND_LINE.test(line.ja)) return false
  return !INDOOR_LINE.test(line.ja) && !(ids.some((id) => NATURE_IDS.has(id)) && TOWN_LINE.test(line.ja))
}

const MOONLIGHT: Line = { ja: '月明かりだけの、うす暗い光', en: 'dim moonlight only' }
/**
 * 感情に合わせた光を、時刻と場所に合わせる。
 * 夜の曲に「昼の光」、森の中に「机の灯り」を頼まないように、合わないときはその時刻の光にする。
 */
export function lightAt(base: Line, time: TimeOfDay, place: Found): Line {
  const off = time === 'night' || time === 'dawn' ? /昼の光|夕方|夕日|太陽/ : time === 'dusk' ? /昼の光/ : /夕日|夕方|灯り/
  if (!off.test(base.ja) && suits(base, place)) return base
  const own = TIMES[time].light
  return time === 'night' && !suits(own, place) ? MOONLIGHT : own
}

/** 屋根のある場所か。場面に合わない小物（屋上の机、部屋の波）を避けるために見る */
/** 辞書に無い場所は、名前で決める（「娘の枕元」「校舎の廊下」） */
const INDOOR_NAME = /(室|屋|店|館|部屋|枕元|ルーム|スタジオ|廊下|玄関|台所|食卓|布団|ベッド|校舎)(の中)?$/
export const isIndoor = (p: Found): boolean => p.motifs.some((m) => INDOOR_IDS.has(m.id)) || (p.motifs.every((m) => m.id.startsWith('free')) && INDOOR_NAME.test(p.ja))

/** その言葉が出たら、まず思いつく場所。説明に場所が無いときだけ使う */
const SCENE_OF: Record<string, string[]> = {
  sakura: ['park', 'riverside', 'road'], schoolgirl: ['classroom', 'schoolyard'], student: ['classroom', 'schoolyard', 'riverside'],
  graduation: ['classroom', 'schoolyard'], worker: ['office', 'station', 'footbridge'], scarf: ['station', 'park', 'bridge'],
  depart: ['station', 'platform', 'busstop'], drive: ['highway', 'road'], car: ['highway', 'road', 'parking'], motorcycle: ['highway', 'tunnel', 'road'],
  bicycle: ['riverside', 'road'], cook: ['kitchen', 'restaurant'], sleep: ['room', 'window'], dancer: ['club', 'rooftop'], idol: ['livehouse', 'rooftop'],
  band: ['livehouse', 'rooftop'], stars: ['mountain', 'meadow', 'rooftop'], moon: ['rooftop', 'veranda', 'lake'], fireworks: ['riverside', 'rooftop', 'festival'],
  bride: ['church', 'garden'], wedding: ['church', 'garden'], baby: ['room', 'park'], chef: ['kitchen', 'restaurant'], nurse: ['hospital'], fisher: ['harbor', 'sea', 'beach'], teacher: ['classroom', 'schoolyard'], detective: ['agency', 'alley'],
  bury: ['garden', 'park'], confess: ['rooftop', 'riverside', 'schoolyard'], practice: ['musicroom', 'riverside', 'room'], fishing: ['breakwater', 'riverside', 'lake'],
  clean: ['room', 'stairs'], florist: ['shotengai', 'garden'], bartender: ['bar'], farmer: ['ricefield', 'meadow'], carpenter: ['factory', 'village'],
  police: ['city', 'crossing'], photographer: ['riverside', 'footbridge'], king: ['castle'], nightworker: ['downtown', 'bar'], loner: ['room', 'window'],
  mirror: ['room', 'hotel', 'theater'], athlete: ['circuit', 'riverside', 'road'],
  lipstick: ['room', 'hotel'], calendar: ['room', 'kitchen'], icecream: ['beach', 'park', 'konbini'], snow: ['park', 'station', 'snowfield'], rain: ['busstop', 'crossing', 'alley'],
}

/** 場所が書いていないとき、できごとから決まる場所 */
const STAGE_OF: [RegExp, string[]][] = [
  [/タイヤがパンク|エンスト|立ち往生/, ['road']],
  [/(列車|電車|汽車|新幹線)を.*見送/, ['platform']],
  [/船を.*見送/, ['harbor']],
  [/(教師|先生|生徒|教え子|クラスの|クラスメイト|同級生|転校生|担任)/, ['classroom']],
  // ここから下は、人・物・することから思いつく場所。上にあるものほど、先に決まる
  [/(指揮者|タクト|オーケストラ|楽団|バレリーナ|バレエ|オペラ|観客|客席|開演|カーテンコール|アンコール|舞台に立|舞台の上|演奏会|独奏)/, ['hall']],
  [/塔の時計/, ['clocktower']],
  [/時計職人/, ['workshop']],
  [/(画家|絵描き|キャンバス|絵を描|肖像画|自画像)/, ['atelier', 'attic']],
  [/(職人|鍛冶|陶芸|木彫り|靴を作|人形を作|ギターを作|楽器を作)/, ['workshop']],
  [/(宇宙飛行士|ロケット|人工衛星|宇宙人)/, ['spaceship', 'moonland']],
  [/(雪女|雪だるま|かまくら|雪うさぎ|トナカイ|オーロラ|白くま|ペンギン|そりに)/, ['snowfield', 'village']],
  [/(猟師|狩人|狼|オオカミ|熊|クマ|鹿|きつね|キツネ|狐|たぬき|リス|ふくろう|妖精|魔女|小人|木こり)/, ['forest', 'deepforest']],
  [/(人魚|漁師|船長|海賊|イルカ|クジラ|灯台守)/, ['beach', 'harbor', 'sea']],
  [/(王様|女王|王女|王子|お姫様|姫君|騎士|家来)/, ['castle']],
  [/(侍|忍者|くノ一|殿様|武士|浪人)/, ['bamboo', 'village', 'shrine']],
  [/(旅人|冒険者|勇者|放浪)/, ['road', 'meadow', 'desert']],
  [/(ロボット|アンドロイド|人造人間|博士|発明)/, ['lab', 'garage', 'ruins']],
  [/(レシピ|料理|包丁|シチュー|スープ|おにぎり|お弁当|カレー|味噌汁|みそ汁|オムライス|ケーキを焼|パンを焼|クッキー)/, ['kitchen']],
  [/(花束|花屋|枯れた花|花に水|花を育て|花を植え|種をまく|種を植え|芽が出|水をやる)/, ['garden', 'veranda']],
  [/(鐘を鳴らす|祈りをささげ|讃美歌|聖歌|ろうそくをともす)/, ['church']],
  [/(医者|看護師|患者|手術|入院|お見舞い|点滴)/, ['hospital']],
  [/(ピアニスト|バイオリニスト|吹奏楽|合唱|合奏)/, ['musicroom', 'hall']],
  [/(会社員|サラリーマン|残業|上司|部長|新入社員|名刺)/, ['office', 'footbridge']],
  [/(ボクサー|レスラー|チャンピオン)/, ['battlefield']],
  [/(編む|編み物|毛糸|ミシン|縫う|繕う|アイロン|湯のみ|こたつ|みかん)/, ['engawa', 'oldhome']],
  [/(段ボール箱|引っ越し|荷造り|目覚まし|パジャマ|ぬいぐるみ|子守唄|寝かしつけ|日記|アルバム)/, ['room', 'attic']],
  [/(色あせた写真|古い写真|形見|遺品|仏壇|亡くなった|亡き|死んだ兄|死んだ姉|死んだ母|死んだ父)/, ['oldhome', 'engawa', 'attic']],
  [/(猫をなで|子猫|猫が箱|猫が眠)/, ['room', 'engawa']],
  [/(風船|シャボン玉|縄跳び|ブランコ|すべり台|砂場|かけっこ|紙飛行機|凧|キャッチボール|迷子)/, ['park', 'riverside']],
  [/(石を拾|石を投げ|水切り|笹舟|メダカ|ザリガニ)/, ['riverside', 'beach']],
  [/(手紙を開|手紙を読|手紙を書|封筒を開|便せん|ラブレターを書)/, ['room', 'window', 'attic']],
  [/(星を拾|星を数え|流れ星|天の川|星座|望遠鏡|月に手紙|月を見上げ|満月)/, ['meadow', 'mountain', 'rooftop']],
  [/(傘をさ|傘を差|傘に入|相合い?傘|雨宿り|傘を届|忘れた傘)/, ['busstop', 'crossing', 'alley']],
  [/(弾き語り|路上ライブ|路上で歌|ギターケース)/, ['footbridge', 'shotengai', 'riverside']],
  [/(鍵を拾|財布を拾|ハンカチを拾|定期を拾|転ぶ|倒れる|駆けよる)/, ['road', 'shotengai', 'crossing']],
]

/**
 * その動きなら、まずここ、という場所。できごとの文に場所が書いていないときだけ使う。
 * 前の文の場所（病室・教室）のまま、花火を打ち上げたり、雨の中を走ったりさせないため。
 */
const SPOT_OF: [RegExp, string[]][] = [
  [/バスを(待つ|待って|追い|見送|逃)|バス(が|の)来/, ['busstop']],
  [/(電車|列車|汽車|新幹線|終電|始発)を(待つ|待って|追い|見送|逃)/, ['platform']],
  [/花火を打ち上げ|最後の一発を打ち上げ/, ['riverside']],
  [/ポストに/, ['shotengai', 'crossing']],
  [/タクシーを(止め|とめ|拾|つかまえ)/, ['crossing', 'city']],
  [/(雨|大雨|どしゃ降り|土砂降り|雪|吹雪|嵐|風|霧|夕日|夕焼け|月明かり|星空)の中(を|、)|夜道を|(傘もささずに|ずぶ濡れで|ずぶぬれで)(、)?(走|歩|駆)|雨に(打たれ|ぬれて|濡れて)(走|歩|駆|立)/, ['crossing', 'road', 'alley']],
  [/自転車(で|に乗って|をこい)|バイクで/, ['road', 'riverside']],
]

/**
 * 場所が書いていないできごとに、その動きに合う場所を仮に置く。
 * 前の場所（家の中）で足りる動きは、そのままにする。
 */
function settleSpots(story: Story, home: Found | null, choose: (ids: string[]) => string): StoryEvent[] {
  const guessed: StoryEvent[] = []
  let out: Found | null = null
  for (const e of story.events) {
    // 旅の話は、行きと帰りの2つの場所で組む。昔のこと・説明の中のことも、そのまま
    if (e.place && !e.held) { out = null; continue }
    if (story.journey || e.past || e.inside) continue
    const ids = SPOT_OF.find(([re]) => re.test(`${e.ja}｜${e.said}`))?.[1]
    if (!ids) continue
    const here = e.place ?? home
    if (here && (here.motifs.some((m) => ids.includes(m.id)) || (!isIndoor(here) && here.source !== 'fallback' && !/^(busstop|platform)$/.test(ids[0])))) continue
    // 「雨の中を走って、ポストに手紙を入れる」。続けて外にいるあいだは、同じ場所
    out = out && !/^(busstop|platform|riverside)$/.test(ids[0]) ? out : fallbackFound(choose(ids))
    e.place = out
    e.assumed = true
    guessed.push(e)
  }
  return guessed
}

/** 仮に置くもの。出どころを fallback にして、画面で「仮」と言えるようにする */
export function fallbackFound(id: string): Found {
  const m = motifById(id)
  if (!m) throw new Error(`辞書に ${id} がありません`)
  return { id, kind: m.kind, ja: m.ja, short: m.ja, en: m.en, source: 'fallback', word: '', score: 0, motifs: [m] }
}

const at = <T,>(list: T[], n: number): T => list[((n % list.length) + list.length) % list.length]

function contrastPlaces(p1: Found, ex: Extraction): string[] {
  const id = p1.id
  if (ex.genre.id === 'kids') return KIDS
  // 森や海の曲は、となりにありそうな場所と組にする（森の次に、急にベランダが映らないように）
  if (NATURE_IDS.has(id) && !SPACE_IDS.has(id) && !FANTASY_IDS.has(id)) {
    const near = p1.motifs.flatMap((m) => m.near).filter((n) => motifById(n)?.kind === 'place')
    return near.length > 1 ? near : [...near, 'riverside', 'road', 'meadow']
  }
  if (SPACE_IDS.has(id)) return SPACE
  if (FANTASY_IDS.has(id)) return FANTASY
  return INDOOR_IDS.has(id) ? OUTSIDE : INSIDE
}

/** 説明の書き出し。「この説明から作った」と分かるように、企画の文に引用する */
function excerptOf(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (!flat) return ''
  const sentences = flat.split(/[。!！?？]/).map((s) => s.trim()).filter(Boolean)
  const first = sentences[0] ?? flat
  if (first.length <= 34) return first
  const head = first.slice(0, 34)
  const comma = head.lastIndexOf('、')
  return comma >= 12 ? `${head.slice(0, comma)}…` : `${head.slice(0, 32)}…`
}

export function buildKit(input: MvIdeaInput): SongKit {
  if (!hasFix(input.storyFix)) return assemble(input)
  // 直した所だけを入れかえるので、直す前の読み取りも要る
  return assemble(input, assemble({ ...input, storyFix: undefined }))
}

function assemble(input: MvIdeaInput, before?: SongKit): SongKit {
  const fix = before && hasFix(input.storyFix) ? tidyFix(input.storyFix) : null
  const typedHero = input.characters.trim() !== ''
  const typed = {
    hero: fix?.hero !== undefined && typedHero ? fix.hero : input.characters.trim(),
    stage: fix?.place !== undefined ? '' : input.stage.trim(),
  }
  const ex = extractSong(fix ? { ...input, characters: typed.hero, stage: typed.stage, description: [input.description, fix.core, fix.end].filter(Boolean).join('。\n') } : input)
  const seed = input.seed
  // 直しても、案の選び方は変えない。同じ3案が、直した話で組み直される
  const h = before?.h ?? hashText([
    input.title, input.description, input.genre, input.mood, input.lyrics, input.characters, input.stage, input.mode,
  ].join('\u0001'))
  const usable = (id: string) => {
    const m = motifById(id)
    return m !== undefined && !(input.motifOff ?? []).includes(id) && !ex.isAvoided(m.ja)
      && !m.keys.some((k) => k.length >= 2 && ex.isAvoided(k))
  }
  const choose = (ids: string[], n: number, kind: 'place' | 'prop' = 'place', taken = ''): string => {
    // 人魚の曲に草原、侍の曲にトンネルを仮に置かない
    const world = worldIds(kind, ex.hero, input)
    const same = world ? ids.filter((id) => world.includes(id)) : ids
    const all = (same.length > 0 ? same : world ?? ids).filter((id) => id !== taken && usable(id))
    // 昼や朝の曲に、夜の街を仮に置かない
    const day = ex.daytime ? all.filter((id) => motifById(id)?.time !== 'night') : all
    const open = day.length > 0 ? day : all
    // 避けたい表現が多くて何も残らないときも止まらないように、どこにでもある物を最後の控えにする
    const last = kind === 'prop' ? ['lamp', 'clock', 'letter', 'door'] : ['road', 'room', 'window']
    return at(open.length > 0 ? open : last.filter(usable).length > 0 ? last.filter(usable) : last, n)
  }

  let storyFailed = false
  /** 話の読み取りで何か起きても、企画づくりまで止めない。話なしで組み、読めなかったことは画面で伝える */
  const readSafely = (src: Parameters<typeof readStory>[0]) => { try { return readStory(src) } catch (e) { console.error('MVアイデア: 話を読み取れませんでした', e); storyFailed = true; return null } }
  const source: Parameters<typeof readStory>[0] = {
    description: maskMeta(input.description.normalize('NFKC')),
    lyricLines: ex.lyrics.sections.flatMap((s) => s.lines.map((l) => ({ text: l.text.normalize('NFKC'), chorus: s.kind === 'chorus' }))),
    hero: ex.hero, others: ex.others, places: ex.places, props: ex.props,
    typed: input.characters.trim() !== '' || ex.hero.source === 'input',
    usable: (id) => !(input.motifOff ?? []).includes(id) && !(motifById(id) && motifById(id)?.keys.some((x) => x.length >= 2 && ex.isAvoided(x))),
    isAvoided: ex.isAvoided,
  }
  const fixed = before && fix ? applyFix({ ...source, places: before.places.length > 0 ? [...before.places, ...ex.places.filter((p) => !before.places.some((q) => q.id === p.id))] : ex.places, hero: typedHero ? ex.hero : before.hero, others: before.other ? [before.other] : [] },
    before.story, before.p1.source === 'fallback' ? null : before.p1, fix, typedHero && fix.hero !== undefined && fix.hero !== '') : null
  const story = fixed ? fixed.story : readSafely(source)
  if (fixed && before) {
    storyFailed = !fixed.story && before.storyFailed === true
    ex.hero = fixed.hero
    // 書きかえた場面にだけ出てきた物や場所は、もうこの話のものではない（見せ場を変えたのに、前の宝石だけが映るのを防ぐ）
    const events = before.story?.events ?? []
    const dropped = events.filter((e) => (e === before.story?.core && fix?.core !== undefined) || (e === before.story?.end && fix?.end !== undefined) || fix?.off?.includes(toldOf(e))).map(toldOf).join('。')
    const kept = [...events.filter((e) => !dropped.includes(toldOf(e))).map(toldOf), fix?.core, fix?.end, fix?.place, ...(fixed.story?.cast ?? [fixed.hero]).map((c) => c.ja), input.title, input.lyrics].join('。').normalize('NFKC')
    const stays = (f: { word: string }) => !f.word || !dropped.includes(f.word) || kept.includes(f.word)
    ex.props = ex.props.filter(stays)
    ex.places = ex.places.filter(stays)
    // 直した文の動きは、見せ場の文でそのまま見えている。似た意味の札（「渡す」に「配る」など）は出さない
    ex.evidence = ex.evidence.filter((e) => stays(e) && !(e.kind === 'act' && !input.description.normalize('NFKC').includes(e.word)))
    // 直した文にだけ出てくる言葉は、「曲の説明」にあったとは言わない
    ex.evidence = ex.evidence.map((e) => (e.source === 'description' && !input.description.normalize('NFKC').includes(e.word) ? { ...e, source: 'fix' } : e))
    if (fixed.place !== undefined) {
      const old = before.p1.source === 'fallback' ? '' : before.p1.id
      ex.places = [...(fixed.place ? [fixed.place] : []), ...ex.places.filter((p) => p.id !== old && p.id !== fixed.place?.id)]
      ex.evidence = [...(fixed.place ? [{ id: fixed.place.id, kind: 'place' as const, label: fixed.place.ja, source: 'fix' as const, word: fixed.place.word }] : []), ...ex.evidence.filter((e) => e.id !== old && e.id !== fixed.place?.id)]
    }
  }
  // 「ディスコでディストーション」という曲名でも、説明が駅の話なら、舞台は駅だけ
  const fromTitle = story && ex.places.some((p) => p.source !== 'title') ? ex.places.filter((p) => p.source === 'title') : []
  if (fromTitle.length > 0) {
    ex.places = ex.places.filter((p) => !fromTitle.includes(p))
    ex.evidence = ex.evidence.filter((e) => !fromTitle.some((p) => p.id === e.id))
  }
  // 話の舞台になっている場所を、先に使う。「舞台」の欄に書いた場所があれば、それがいちばん
  const staged = ex.places[0]?.source === 'input' || ex.places[0]?.source === 'fix'
  const scene = staged ? null : story?.journey?.from ?? story?.core.place ?? null

  // 場所が書かれていないときは、拾ったものの近くから選ぶ（桜の曲なら桜の道や公園）。それも無ければジャンルから
  const hinted = [...ex.props, ...ex.nature, ...ex.evidence.filter((e) => e.kind === 'time' && SCENE_OF[e.id]).flatMap((e) => { const m = motifById(e.id); return m ? [{ motifs: [m] }] : [] }), ...ex.acts, ...ex.hero.motifs.map((m) => ({ motifs: [m] }))]
    .flatMap((f) => f.motifs).flatMap((m) => [...m.near, ...(SCENE_OF[m.id] ?? [])]).filter((id) => motifById(id)?.kind === 'place')
  /** できごとの中身から決まる場所。「列車を見送る」のは、列車の中ではなくホーム */
  const folks = story?.cast.filter((c) => !c.gone).map((c) => c.ja).join('、') ?? ''
  const matter = story ? [folks, ...story.events.flatMap((e) => [e.ja, e.thing?.ja ?? '', e.plain])].join('｜') : ''
  const told = STAGE_OF.find(([re]) => re.test(matter))?.[1]
  // 「列車を見送る」の列車は、見ているもの。カメラを置く場所ではない
  const watched = (p: Found) => story?.events.some((e) => e.cast.length > 0 && !e.place && new RegExp(`${p.word}を`).test(e.ja)
    && (/^(見送る|見上げる|眺める|ながめる|撮る)$/.test(e.plain) || (/(船|列車|電車|汽車|バス|飛行機|新幹線)$/.test(p.word) && /^(見つける|待つ|追う|追いかける|逃す|乗りおくれる)$/.test(e.plain)))) ?? false
  // 「塔の時計を直す。町の人が見上げる」。直すのは塔の中で、町はそのあと
  const tower: Found[] = !staged && /塔の時計/.test(matter) && !ex.places.some((p) => p.id === 'clocktower') ? [{ ...fallbackFound('clocktower'), source: 'description', word: '塔の時計', score: 1 }] : []
  const spots = [...tower, ...ex.places.filter((p) => p.source === 'input' || p.source === 'fix' || !(told && watched(p)))]
  const building = scene || spots[0] ? undefined : story?.events.find((e) => e.thing && !e.place && /(家|屋敷|小屋|建物|倉庫|塔|校舎|ビル|お寺|実家)$/.test(e.thing.short) && /^(飛びこむ|飛び込む|駆けこむ|駆け込む|忍びこむ|忍び込む|建てる|直す|守る|見つける|訪れる|訪ねる|たどり着く|住む|暮らす|壊す|燃やす)$/.test(e.plain))?.thing
  const house = building ? { ...freeFound('place', building.ja, 'description', 0, building.en), short: building.short } : null
  const written = scene ?? spots[0] ?? null
  if (story) settleSpots(story, written, (ids) => choose(ids, h + seed))
  const p1 = (staged ? null : story?.journey?.from ?? story?.core.place) ?? spots[0] ?? story?.events.find((e) => e.place && !e.assumed)?.place ?? house ?? fallbackFound(choose(ex.evidence.some((e) => e.id === 'wedding') ? ['church'] : story?.events.some((e) => /^(compete|shoot|strikeout)$/.test(e.def?.id ?? '')) ? ['schoolyard'] : told ? told : hinted.length > 0 ? hinted : ex.genre.places, h + seed))
  // 名前が出てきただけの場所（「文化祭の前の夜」）を、2つ目の舞台にはしない
  // 話が読めた曲には、書いていない場所を足さない
  const p2 = (staged ? null : story?.journey?.to) ?? spots.find((p) => p.id !== p1.id && p.score >= 0.5 && !p1.ja.includes(p.word)
    // 「都会へ出ていく少年を見送る」。見送る人は、都会へは行かない
    && !story?.away.some((w) => p.word === w || p.ja.includes(w))
    // 「街が見える」の街は、見えているもの。カメラを置く場所ではない
    && !story?.events.some((e) => e.thing && e.cast.length === 0 && e.thing.ja.includes(p.word)))
    ?? (story ? p1 : null) ?? fallbackFound(choose(contrastPlaces(p1, ex), (h >>> 3) + seed, 'place', p1.id))
  // 小道具が無いときは、まず場所のそばにありそうな物から選ぶ（駅なら時計、喫茶店ならコーヒー）
  const nearProps = p1.motifs.flatMap((m) => m.near).filter((id) => motifById(id)?.kind === 'prop')
  // 部屋の中の曲に、仮の「傘」や「自転車」を持ちこまない
  const spare = [...nearProps, ...ex.genre.props.filter((id) => (!isIndoor(p1) || !OUTDOOR_PROPS.has(id)) && (id !== 'umbrella' || ex.weather === 'rain'))]
  // 話に出てくる物は、話で使っている短い呼び名にそろえる（「亡くなった祖母から届いた手紙」→「手紙」）
  const things = story?.events.flatMap((e) => (e.thing ? [e.thing] : [])) ?? []
  // 「灯火の港町」の灯火は、町の名前の一部。くり返し映す物ではない
  const inName = (p: Found) => story !== null && ex.places.some((x) => x.ja.includes(`${p.word}の`)) && !things.some((t) => t.motifs[0]?.id === p.motifs[0]?.id)
  const props = ex.props.filter((p) => !inName(p)).map((p) => { const t = things.find((x) => x.motifs[0]?.id === p.motifs[0]?.id && p.motifs[0]?.kind === 'prop'); return t ? { ...p, ja: t.ja, short: t.short, en: t.en } : p })
  const prop = props[0] ?? fallbackFound(choose(spare, (h >>> 5) + seed, 'prop'))
  // 曲の中に物が見つかっているときは、ジャンルの物を足さない。書いていない物が急に映ると、別の話に見える
  const spare2 = ex.props.length > 0 ? [...nearProps, ...prop.motifs.flatMap((m) => m.near).filter((id) => motifById(id)?.kind === 'prop')] : spare
  const prop2 = props.find((p) => p.id !== prop.id)
    ?? fallbackFound(choose((spare2.some((id) => id !== prop.id) ? spare2 : ['clock', 'lamp']), (h >>> 7) + seed, 'prop', prop.id))

  const other = story ? story.other : fixed ? fixed.other : ex.others[0] ?? null
  const hero = story?.hero ?? ex.hero
  // 場所を仮に置いたときは、その場所に合う時間にする（ネオン街なら夜）
  const own = /終電|花火|星空|流れ星/.test(input.description) ? 'night' as const
    : ex.places.length === 0 && !ex.daytime ? p1.motifs.find((m) => m.time)?.time : undefined
  const time: TimeSetting = ex.time.source === 'fallback' && own ? { ...TIMES[own], id: own, source: 'fallback', word: '' } : ex.time
  const timeEnd: TimeSetting = ex.timeEnd
    // 灯火のともる町へ着くころには、夜になっている
    ?? (story?.journey && time.id !== 'night' && /灯|明かり|あかり|夜|ネオン/.test(story.journey.to.ja) ? { ...TIMES.night, id: 'night' as const, source: 'description' as const, word: story.journey.to.ja } : null)
    ?? { ...TIMES[NEXT_TIME[time.id]], id: NEXT_TIME[time.id], source: 'fallback', word: '' }
  const material = ([...ex.places, ...ex.props, ...ex.nature].flatMap((f) => f.motifs).find((m) => m.material)
    ?? prop.motifs[0])?.material ?? 'light'

  // 「塔の時計を直す」話で時計塔を舞台にしたのに、「曲名の時計塔は使っていません」と言わない
  const onStage = new Set([p1, p2, ...spots, ...(story?.events.flatMap((e) => (e.place ? [e.place] : [])) ?? [])].map((p) => p.id))
  return {
    input, ex, h, seed,
    hero, other, p1, p2, titlePlaces: fromTitle.filter((p) => !onStage.has(p.id)).map((p) => p.ja), places: placesOf([p1, ...spots, ...(story?.events.flatMap((e) => (e.place ? [e.place] : [])) ?? [])]), story, storyFailed, cast: story?.cast ?? [hero, ...(other ? [other] : [])], typed, ...(before ? { before } : {}),
    prop, prop2, props, mood: { ...ex.moods[0], light: lightAt(ex.moods[0].light, time.id, p1) }, mood2: ex.moods[1] ?? null,
    time, timeEnd, material, excerpt: excerptOf(input.description),
    listener: input.audience.trim() || (ex.genre.id === 'kids' ? '小さな子どもと、いっしょに見る大人' : ex.moods[0].listener),
  }
}

const placesOf = (list: Found[]): Found[] => list.filter((p, i) => list.findIndex((q) => q.id === p.id) === i)

/** その時間・天気の場面で使ってよい文か */
/** その時間帯に見えるはずのない光。夜の祭りに「夕日」が差しこまないようにする */
export const offHours = (ja: string, time: TimeOfDay): boolean => {
  if (time === 'night') return /夕日|夕焼け|夕方の|朝の|朝日|朝焼け|午後|日ざし|木もれ日|青空|影が足もと/.test(ja)
  if (time === 'dusk') return /朝の|朝日|朝焼け|星|月が|月の|深夜|夜/.test(ja)
  return /夕日|夕焼け|星|月が|月の|深夜|夜の|ネオン|街灯|暗い中|暗がり/.test(ja)
}

export function fits(line: CutLine, time: TimeOfDay, k: SongKit): boolean {
  if (k.ex.isAvoided(line.ja) || offHours(line.ja, time)) return false
  if (line.when === 'night') return time === 'night'
  if (line.when === 'day') return time === 'noon' || time === 'morning'
  if (line.when === 'rain') return k.ex.weather === 'rain'
  if (line.when === 'snow') return k.ex.weather === 'snow'
  return true
}

export const cutsOf = (motifs: Motif[]): CutLine[] => motifs.flatMap((m) => m.cuts)
export const actsOf = (motifs: Motif[]): CutLine[] => motifs.flatMap((m) => m.acts)

/** 使ってよい最初の文を返す。無ければ予備 */
export function firstFit(lines: CutLine[], time: TimeOfDay, k: SongKit, skip = 0, spare?: Line, body = false): Line {
  const fit = lines.filter((l) => fits(l, time, k) && suitsHero(l.ja, k, body))
  // 合うものが1つも残らない主役（人魚・侍・動物など）には、その主役ならではの動きを使う
  const open = fit.length > 0 || !body ? fit : heroActs(k)
  const here = open.filter((l) => suits(l, k.p1))
  const ok = here.length > 0 ? here : open
  if (ok.length === 0) return spare ?? { ja: `${k.p1.short}に、光がゆっくり差していく`, en: `light slowly moves across ${k.p1.en}` }
  return at(ok, skip)
}
