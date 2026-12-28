import { heroActs, suitsHero } from './heroFit'
import { newId } from './deps'
import { MATERIALS, MEMORY_LIGHT, type Device, type KeyBeats } from './devices'
import { TIMES, hashText, type CastMember, type Found } from './extract'
import { MOTIFS, motifById, type CutLine, type Line, type Motif, type TimeOfDay } from './motifs'
import { CAMERA_MOVES as M, COMPOSITIONS as C, type Phrase } from './phrases'
import { crowded, fits, lightAt, offHours, suits, type SongKit } from './songKit'
import { bareAll } from './story/verbs'
import { stageOf, storyOptions, type Phase } from './taleCuts'
import { assignLyrics, type Block } from './timeline'
import type { MvApproach, MvConsistency, MvShot, MvSubject, MvWords } from './types'

/**
 * カット割り。運営者がアニメMVを数十本作って確かめたコツを、決まりとして入れている。
 *  - 人物のカットを2つ続けない（間に風景・小物をはさむ）
 *  - サビは短く、静かな所は長く。BPM があれば、サビ2小節・Aメロ4小節
 *  - 同じ構図・同じカメラの動きを続けない
 *  - 冒頭と最後は、同じ場所・同じ構図にする
 *  - サビは拍で切り、それ以外は短く重ねる
 */

/** 上限の目安。これを超える長い曲は、1カットを長くして合わせる */
const MAX_SHOTS = 80
/** 1カットの最長。どの動画AIでも1回で作れる長さに収める */
const MAX_CUT_SEC = 15

/** BPM が分からないときの、1カットの秒数 [静かな所, サビ] */
const BASE_SEC: Record<MvApproach, [number, number]> = {
  story: [6, 4],
  performance: [5, 3],
  'slice-of-life': [7, 5],
  'still-anime': [8, 6],
  'lyric-graphic': [6, 4],
  abstract: [8, 5],
  loop: [10, 8],
}

type Tempo = { quiet: number; chorus: number }

function tempoOf(approach: MvApproach, bpm: number | null, pace: number, lowBudget: boolean, total: number): Tempo {
  let [quiet, chorus] = BASE_SEC[approach]
  // 絵を1枚ずつ見せるもの・ずっと流すものは、小節で細かく切らない
  const slow = approach === 'still-anime' || approach === 'loop' || approach === 'abstract'
  if (bpm && !slow) {
    const bar = 240 / bpm
    quiet = bar * 4
    chorus = bar * 2
    if (quiet > 11) { quiet = bar * 2; chorus = bar }
  } else {
    quiet = Math.max(3, quiet - pace)
    chorus = Math.max(2, chorus - pace)
  }
  if (lowBudget) { quiet *= 1.4; chorus *= 1.4 }
  const average = total / (quiet * 0.65 + chorus * 0.35)
  if (average > MAX_SHOTS) {
    const rate = average / MAX_SHOTS
    quiet *= rate
    chorus *= rate
  }
  return { quiet: Math.min(MAX_CUT_SEC, quiet), chorus: Math.min(MAX_CUT_SEC, Math.max(2, chorus)) }
}

/** 区間を、整数の秒で切る */
function cutBlock(block: Block, unit: number): { startSec: number; endSec: number }[] {
  const len = block.endSec - block.startSec
  const count = Math.max(1, Math.ceil(len / MAX_CUT_SEC), Math.min(Math.floor(len / 2), Math.round(len / unit)))
  const out: { startSec: number; endSec: number }[] = []
  let start = block.startSec
  for (let i = 1; i <= count; i++) {
    const end = i === count ? block.endSec : block.startSec + Math.round((len * i) / count)
    if (end > start) out.push({ startSec: start, endSec: end })
    start = end
  }
  return out
}

interface Slot {
  startSec: number
  endSec: number
  block: Block
  blockIndex: number
  /** 区間の中で何番目か */
  k: number
  lyric: string
  human: boolean
  role: 'open' | 'peak' | 'end' | 'plain'
}

/** 人物のカットと、人のいないカットを先に割り振る */
function planSlots(blocks: Block[], tempo: Tempo, noHuman: boolean, endHasHero: boolean, offsetSec: number, peakHuman = true): Slot[] {
  const slots: Slot[] = []
  blocks.forEach((block, blockIndex) => {
    const cuts = cutBlock(block, block.kind === 'chorus' ? tempo.chorus : tempo.quiet)
    const lyrics = assignLyrics(block.lines, cuts, offsetSec)
    cuts.forEach((c, k) => slots.push({ ...c, block, blockIndex, k, lyric: lyrics[k], human: false, role: 'plain' }))
  })
  if (slots.length === 0) return slots
  const last = slots.length - 1
  slots[0].role = 'open'
  if (last > 0) {
    slots[last].role = 'end'
    slots[last].human = endHasHero && !noHuman
  }
  // サビの頭は見せ場。冒頭や最後と重なるときは、1つずらす
  blocks.forEach((b, bi) => {
    if (b.kind !== 'chorus') return
    const mine = slots.filter((s) => s.blockIndex === bi && s.role === 'plain')
    const head = mine.find((s) => {
      const i = slots.indexOf(s)
      return noHuman || !peakHuman || !(slots[i + 1]?.role === 'end' && slots[i + 1].human)
    })
    if (!head) return
    head.role = 'peak'
    head.human = !noHuman && peakHuman
  })
  // 30秒ほどの曲で、サビが1カットしか無いとき。人物が続いてでも、見せ場を落とさない
  if (!slots.some((s) => s.role === 'peak')) {
    const only = slots.find((s) => s.block.kind === 'chorus' && s.role === 'plain')
    if (only) { only.role = 'peak'; only.human = !noHuman && peakHuman }
  }
  if (noHuman) return slots
  // 残りは、前後が人物でない所にだけ人物を入れる
  for (let i = 1; i < last; i++) {
    const s = slots[i]
    if (s.role !== 'plain' || slots[i - 1].human || slots[i + 1].human) continue
    // 間奏は景色で息をつく。歌いだし（前奏）も、人を急いで出さない
    if (s.block.kind === 'interlude' && s.k === 0) continue
    s.human = true
  }
  return slots
}

// ---------------------------------------------------------------------------
// 何を映すか
// ---------------------------------------------------------------------------

export type Source = 'place' | 'prop' | 'who' | 'nature' | 'mood' | 'near' | 'act' | 'material' | 'other'

export interface Option {
  line: CutLine
  source: Source
  weight: number
  motif?: Motif
  /** 主役ではない人のカット */
  member?: SongKit['other']
  /** どの曲にも合う景色（時刻の景色、ジャンルによくある小物）。使いすぎると、別の曲と同じ映像になる */
  common?: boolean
  // --- 話が読み取れた曲だけ ---
  /** 画面に出る人（2人なら2人とも、参照画像を付ける） */
  cast?: CastMember[]
  /** 主語ではないが、同じ画に映る人 */
  also?: CastMember[]
  /** 英語で主語が複数になる文か */
  many?: boolean
  /** そのできごとの場所 */
  place?: Found | null
  /** 説明に書いてある動きそのもの。「屋外にピアノは合わない」のような、合う・合わないの判断で落とさない */
  told?: boolean
  /** 昔のこと。金色の光で見せる */
  past?: boolean
}

/** 時間帯そのものを見せるカット（朝焼け、伸びる影など）。クリスマスや誕生日は、曲に出てきたときだけ使う */
const HOURS = new Set(['dawn', 'morning', 'noon', 'dusk', 'night', 'midnight'])
export const TIME_MOTIFS = MOTIFS.filter((m) => HOURS.has(m.id))

function optionsWithoutPeople(k: SongKit, place: Found, d: Device, time: TimeOfDay): Option[] {
  if (d.approach === 'abstract') {
    const own = MATERIALS[k.material].cuts.map((line): Option => ({ line, source: 'material', weight: 3 }))
    const light = MATERIALS[k.material === 'light' ? 'sky' : 'light'].cuts.map((line): Option => ({ line, source: 'material', weight: 1.5 }))
    return [...own, ...light]
  }
  const out: Option[] = []
  const add = (motifs: Motif[], source: Source, weight: number, common = false) => {
    for (const m of motifs) for (const line of m.cuts) out.push({ line, source, weight, motif: m, common })
  }
  add(place.motifs, 'place', 3)
  for (const [i, p] of k.props.slice(0, 5).entries()) add(p.motifs, 'prop', 3.2 - i * 0.3)
  if (k.props.length === 0) add(k.prop.motifs, 'prop', 1.4)
  add(k.prop2.motifs, 'prop', k.prop2.source === 'fallback' ? 0.6 : 1.6)
  for (const o of k.ex.others) if (!o.creature) add(o.motifs, 'who', o.gone ? 3.4 : 1.8)
  if (!k.hero.creature) add(k.hero.motifs, 'who', 1.8)
  for (const n of k.ex.nature.slice(0, 3)) add(n.motifs, 'nature', 2.6)
  for (const a of k.ex.acts.slice(0, 4)) add(a.motifs, 'act', 2)
  for (const m of [k.mood, k.mood2]) if (m) for (const line of m.cuts) out.push({ line, source: 'mood', weight: 1.6 })
  for (const id of place.motifs.flatMap((m) => m.near)) {
    const m = motifById(id)
    if (m && m.kind !== 'who' && m.kind !== 'act' && !m.weather) add([m], 'near', 0.9)
  }
  // 長い曲で同じカットばかりにならないように、時間帯の景色と、ジャンルによくある小物を控えに置く
  add(TIME_MOTIFS.filter((m) => m.time === time), 'nature', 0.9, true)
  for (const id of k.ex.genre.props) {
    const m = motifById(id)
    // 書いていない傘が急に映ると、雨の話に見えるので、雨の曲だけにする
    if (m && (id !== 'umbrella' || k.ex.weather === 'rain') && !out.some((o) => o.motif?.id === id)) add([m], 'near', 0.3, true)
  }
  return out
}

function optionsWithHero(k: SongKit, place: Found, chorus: boolean, d: Device): Option[] {
  const out: Option[] = []
  const add = (motifs: Motif[], source: Source, weight: number, member?: SongKit['other']) => {
    for (const m of motifs) for (const line of m.acts) out.push({ line, source, weight: weight + (m.big ? (chorus ? 1 : -0.6) : 0), motif: m, member })
  }
  for (const [i, a] of k.ex.acts.slice(0, 5).entries()) add(a.motifs, 'act', 3.4 - i * 0.2)
  add(place.motifs, 'place', 2.8)
  for (const [i, p] of k.props.slice(0, 5).entries()) add(p.motifs, 'prop', 3 - i * 0.3)
  if (k.props.length === 0) add(k.prop.motifs, 'prop', 1.5)
  add(k.hero.motifs, 'who', 2.4)
  for (const n of k.ex.nature.slice(0, 2)) add(n.motifs, 'nature', 1.8)
  for (const o of k.ex.others) if (!o.gone) add(o.motifs, 'other', 2.2, o)
  for (const m of [k.mood, k.mood2]) {
    if (!m) continue
    for (const line of chorus ? m.peaks : m.acts) out.push({ line, source: 'mood', weight: 2.2 })
  }
  // 人魚や動物が主役なら、その体でできる動きを足す
  for (const line of heroActs(k)) out.push({ line, source: 'who', weight: 2.3 })
  // 手元だけで見せる企画では、体を大きく使う動きは選ばない
  return d.id === 'hands' ? out.filter((o) => o.source !== 'other' && !o.motif?.big) : out
}

/** 同じ場面が2回目に出るときの、見せ方の変え方 */
const AGAIN: Line[] = [
  { ja: '前より近くから', en: 'seen closer than before' },
  { ja: '反対側から', en: 'seen from the opposite side' },
  { ja: '前より暗い光で', en: 'in dimmer light than before' },
  { ja: '前より引いて', en: 'seen from farther away' },
]

// ---------------------------------------------------------------------------
// どう映すか
// ---------------------------------------------------------------------------

const FACE = /顔|目を|目が|まばたき|口を|笑|にら|息を|表情|うなず|ほほ|泣|つぶや|にっこり/
const HANDS = /手を|手の|手で|指|にぎ|なで|ふれ|触|つか|ページ|むすぶ|結ぶ|弾|書|開け|持ち上げ|そそ|まぜ|ならべ|並べる|めく/
const MOVING = /走|歩[いくきけ]|かけ上|駆|上って|のぼ|下り|飛[びぶ]|とびは|跳|こぐ|こい|進む|通りすぎ|通る|入って|出て|おど|踊|抜け|追い|すべ|泳|ふみ出|ふみこ|つめよ/
/** 画面の外へ出ていく動き。終わりの状態を変えるために分けて見る */
const LEAVING = /(ていく|走る|走りだす|抜ける|通る|歩く|進む|かけ上がる|歩きだす)$/
/** 最後の動きだけを見る。「坂道を下りながら、海のほうを見る」は、見る動き */
const lastMove = (ja: string) => ja.split('、').pop() ?? ja
const SKY = /空|星|月|雲|花火|太陽|朝日|夕日|にじ|虹|見上げ|天井|頭上/
const WIDE = /全景|街|海|波|遠く|並|地平|水平|広|森|山|道|列|車|電車|列車|客席|校庭|町|景色|ビル|群れ|全体|草原|雪原|砂/
const SMALL = /すみ|手前|角が|ふち|しずく|粒|ガラス|机|テーブル|皿|カップ|グラス|針|ボタン|ページ|足跡|くつ|靴|床|影だけ|ひとつ|1つ|1本|1枚|糸|弦|紙|鍵|湯気|画面|鏡|カード|手すり|イス|椅子|花びら|リボン|キーホルダー|盤|レコード|灯りがひとつ|湯のみ|弁当|傘|本が|箱|びん|切符|時計|ロープ|泡|アイス|くだもの|パン|ろうそく/
interface Look { comps: Phrase[]; cams: Phrase[] }

const NO_FACE = new Set(['hands'])
/** 話を見せる企画の、仕掛けごとの構図。企画の文に書いた見せ方を、カットでもそのとおりにする */
const TALE_COMPS: Record<string, Phrase[]> = {
  'tale-gesture': [C.bust, C.handsOnly, C.closeUp, C.shoulderDown, C.overShoulder],
  'tale-behind': [C.overShoulder, C.backView, C.shoulderDown, C.medium],
  'tale-shadow': [C.silhouetteLong, C.fullBody, C.sideWide, C.backView],
  'tale-witness': [C.throughFrame, C.medium, C.fullBody, C.backView, C.profile],
}
/** 2人とも画面に入る構図 */
const PAIR_COMPS: Phrase[] = [C.medium, C.fullBody, C.wideAngle, C.lowAngle, C.sideWide]
const PAIR_MOVING: Phrase[] = [C.fullBody, C.sideTrack, C.wideAngle, C.backView, C.lowAngle]
const isSmall = (o: Option) => o.motif?.kind === 'prop' || o.source === 'prop' || o.source === 'who'

function lookFor(o: { small?: boolean; pair?: boolean; line: Line; human: boolean; role: Slot['role']; source: Source; approach: MvApproach; deviceId: string; chorus: boolean }): Look {
  const ja = o.line.ja
  if (o.approach === 'abstract') {
    return {
      comps: [C.abstractCenter, C.fullTexture, C.horizonMinimal, C.vortex, C.grid],
      cams: [M.fixed, M.forward, M.rotate, M.verySlowZoomIn, M.wave],
    }
  }
  if (o.approach === 'lyric-graphic') {
    return {
      comps: [C.textSpaceSide, C.textSpaceTop, C.negativeSpace, C.bgWithLowerText, C.diagonal],
      cams: [M.verySlowZoomIn, M.fixed, M.pan, M.verySlowZoomOut, M.tilt],
    }
  }
  if (o.approach === 'loop') {
    return o.human
      ? { comps: [C.throughFrame, C.sideWide, C.backView, C.roomWide], cams: [M.fixed, M.verySlowZoomIn, M.verySlowZoomOut] }
      : { comps: [C.fixedWide, C.throughFrame, C.objectFront, C.topDown], cams: [M.verySlowZoomIn, M.fixed, M.verySlowZoomOut] }
  }
  const own = o.human && !o.chorus ? TALE_COMPS[o.deviceId] : undefined
  if (o.human && (o.pair || own)) {
    const moving = MOVING.test(lastMove(ja))
    const comps = o.pair ? (moving ? PAIR_MOVING : PAIR_COMPS) : own as Phrase[]
    const plain = lookFor({ ...o, pair: false, deviceId: '' })
    return { comps, cams: plain.cams }
  }
  // 静止画を動かすときは、編集で付けられる寄り・引き・横・縦だけを使う
  const still = o.approach === 'still-anime'
  if (o.human) {
    if (NO_FACE.has(o.deviceId)) {
      return { comps: [C.handsOnly, C.shoulderDown, C.overShoulder, C.topDown], cams: [M.fixed, M.slowDollyIn, M.focusPull, M.pan] }
    }
    if (FACE.test(ja)) {
      const comps = [C.bust, C.closeUp, C.profile, C.lowAngle]
      return { comps, cams: still ? [M.slowZoomIn, M.fixed, M.pan, M.slowZoomOut] : o.chorus ? [M.slowDollyIn, M.orbit, M.handheld, M.fixed] : [M.fixed, M.slowDollyIn, M.handheld, M.slowDollyOut] }
    }
    if (MOVING.test(lastMove(ja))) {
      const comps = [C.fullBody, C.sideTrack, C.backView, C.wideAngle, C.smallFigure, C.lowAngle]
      return { comps, cams: still ? [M.pan, M.slowZoomOut, M.slowZoomIn, M.tilt] : [M.follow, M.fixed, M.followBack, M.pan, M.craneUp] }
    }
    if (HANDS.test(ja)) {
      return { comps: [C.medium, C.overShoulder, C.handsOnly, C.bust, C.highAngle], cams: still ? [M.slowZoomIn, M.fixed, M.pan] : [M.slowDollyIn, M.fixed, M.focusPull, M.handheld] }
    }
    return {
      comps: o.chorus ? [C.lowAngle, C.medium, C.wideAngle, C.fullBody, C.silhouetteLong] : [C.medium, C.backView, C.smallFigure, C.profile, C.fullBody],
      cams: still ? [M.slowZoomIn, M.slowZoomOut, M.fixed, M.tilt] : o.chorus ? [M.orbit, M.slowDollyIn, M.craneUp, M.fixed] : [M.fixed, M.slowDollyIn, M.slowDollyOut, M.pan],
    }
  }
  if (SKY.test(ja)) return { comps: [C.lookUpWide, C.longLonely, C.scenery, C.lowWide], cams: still ? [M.tilt, M.slowZoomOut, M.fixed] : [M.tilt, M.fixed, M.craneUp, M.slowDollyOut] }
  if (SMALL.test(ja) || (o.small && !WIDE.test(ja))) {
    return { comps: [C.objectFront, C.objectMacro, C.topDown, C.insert, C.highAngle], cams: still ? [M.slowZoomIn, M.fixed, M.pan] : [M.fixed, M.slowDollyIn, M.focusPull, M.pan] }
  }
  return {
    comps: [C.wideEstablish, C.throughFrame, C.sideWide, C.lowWide, C.birdsEye, C.symmetry],
    cams: still ? [M.pan, M.slowZoomIn, M.slowZoomOut, M.fixed, M.tilt] : [M.slowDollyIn, M.fixed, M.pan, M.slowDollyOut, M.craneDown],
  }
}

/** 使った回数がいちばん少なく、直前と同じでないものを選ぶ */
function rotate(list: Phrase[], used: Map<string, number>, prev: string, salt: number): Phrase {
  const open = list.filter((p) => p.ja !== prev)
  const pool = open.length > 0 ? open : list
  let best = pool[0]
  let bestScore = Infinity
  pool.forEach((p, i) => {
    const score = (used.get(p.ja) ?? 0) * 10 + i * 0.6 + ((salt >>> (i % 16)) % 4)
    if (score < bestScore) { bestScore = score; best = p }
  })
  used.set(best.ja, (used.get(best.ja) ?? 0) + 1)
  return best
}

const LENS = {
  wide: { ja: '広めのレンズ（24mm）。奥までくっきり', en: '24mm wide lens, deep focus' },
  normal: { ja: '標準のレンズ（35mm）。背景は少しぼかす', en: '35mm lens, softly blurred background' },
  close: { ja: '長めのレンズ（85mm）。背景を大きくぼかす', en: '85mm lens, shallow focus' },
  macro: { ja: '接写のレンズ。手前だけにピント', en: 'macro lens, only the nearest edge in focus' },
} as const
const CLOSE_COMPS = new Set<string>([C.closeUp.ja, C.bust.ja, C.profile.ja])
const MACRO_COMPS = new Set<string>([C.objectMacro.ja, C.insert.ja, C.handsOnly.ja])
const WIDE_COMPS = new Set<string>([C.wideEstablish.ja, C.birdsEye.ja, C.lookUpWide.ja, C.lowWide.ja, C.sideWide.ja, C.symmetry.ja, C.smallFigure.ja, C.wideAngle.ja, C.scenery.ja, C.longLonely.ja, C.silhouetteLong.ja])

const lensFor = (comp: string): Line =>
  MACRO_COMPS.has(comp) ? LENS.macro : CLOSE_COMPS.has(comp) ? LENS.close : WIDE_COMPS.has(comp) ? LENS.wide : LENS.normal

const ENDS = {
  human: [
    { ja: '動きを終えて止まり、髪と服だけが揺れている', en: 'the movement finishes and holds; only hair and clothes keep moving' },
    { ja: 'その姿勢のまま、静かに息をしている', en: 'holds the pose, breathing quietly' },
  ],
  face: [{ ja: '表情を保ったまま、動きが止まる', en: 'the expression holds and the movement comes to rest' }],
  moving: [
    { ja: '画面の外へ抜けて、景色だけが残る', en: 'leaves the frame; only the scenery remains' },
    { ja: '遠ざかって小さくなる', en: 'grows small in the distance' },
  ],
  animal: [{ ja: '動きを終えて、こちらを向いて止まる', en: 'finishes the movement and stops, facing us' }],
  thing: [
    { ja: '動きが静まり、光だけがゆっくり変わる', en: 'the motion settles; only the light keeps changing slowly' },
    { ja: '同じ速さのまま、静かに続いている', en: 'continues quietly at the same speed' },
    { ja: '明るさが、ほんの少しだけ落ちる', en: 'the brightness drops just a little' },
    { ja: '最後は、ほとんど動かなくなる', en: 'comes almost to a stop' },
  ],
} as const

/** 動きに合う、カットの終わりの状態 */
export function endsFor(action: string, who: 'none' | 'human' | 'animal', o: { last?: boolean; singing?: boolean } = {}): readonly Line[] {
  if (who === 'none') return ENDS.thing
  if (who === 'animal') return ENDS.animal
  if (LEAVING.test(action) && !o.last) return ENDS.moving
  return FACE.test(action) || o.singing ? ENDS.face : ENDS.human
}

/** AIが崩しやすいもの。運営者が実際の制作で失敗したものだけを入れる */
const CAUTIONS: [RegExp, string][] = [
  [/涙|泣/, '涙は崩れやすいところです。「目がうるむ」までにして、こぼれる所は見せないと安定します'],
  [/マイク/, '両手でにぎると指が溶けやすいので、「片手で持つ」と書くと安定します'],
  [/カップ|グラス|コップ|湯のみ|ソーダ/, '両手で包むと指が崩れやすいので、片手か、机に置いたままにすると安定します'],
  [/ギター|ピアノ|弦|鍵盤|バイオリン|ドラム|三味線/, '弾いている指は崩れやすいところです。手元を小さく映すか、肩から上にすると安定します'],
  [/窓|ガラス/, '窓の水滴はねばって見えがちです。雨は窓の外に降らせ、「ガラスはきれいなまま」と書くと安定します'],
  [/星/, '「星」は星型のマークになりがちです。「小さな光の点」と書くと夜空らしくなります'],
  [/看板|手紙|本の|ページ|新聞|文字|画面|ポスター|日記|黒板|切符|楽譜|はがき/, '文字は崩れます。読めない距離やぼけにして、必要な文字は編集で載せてください'],
  [/鏡/, '鏡の中の動きはずれやすいので、映る側を少しぼかすと目立ちません'],
  [/自転車|こぐ/, '足とペダルがずれやすいので、足元は映さないと安定します'],
  [/抱き|抱え|手をつな|つないだ手|にぎり合/, '体が重なる所は溶けやすいので、短く切って使うのが安心です'],
  [/人ごみ|人混み|観客|客席|行列|群衆/, '大勢の顔は崩れます。後ろ姿か、ぼかしにすると安定します'],
]

export function cautionsFor(...texts: string[]): string[] {
  const joined = texts.join('。')
  return CAUTIONS.filter(([re]) => re.test(joined)).map(([, note]) => note).slice(0, 2)
}

const SING: CutLine[] = [
  { ja: 'カメラの少し横を見ながら歌う', en: 'sings, looking just past the camera' },
  { ja: '目を閉じて歌い、最後に開ける', en: 'sings with eyes closed, then opens them at the end' },
  { ja: '遠くへ届けるように歌う', en: 'sings as if to someone far away' },
  { ja: '横を向いたまま歌う', en: 'sings while turned to the side' },
]

// ---------------------------------------------------------------------------
// 組み立て
// ---------------------------------------------------------------------------

export interface CutPlan {
  kit: SongKit
  device: Device
  beats: KeyBeats
  blocks: Block[]
  offsetSec: number
  totalSec: number
  bpm: number | null
  consistency: MvConsistency
}

/** 話のどのあたりか。前＝できごとの前、核＝サビ、後＝できごとのあと、静＝いちばん静かな所 */
function phaseOf(slot: Slot, blocks: Block[]): Phase {
  const { kind } = slot.block
  if (kind === 'chorus') return 'core'
  if (kind === 'bridge') return 'still'
  const before = blocks.slice(0, slot.blockIndex)
  return before.some((b) => b.kind === 'chorus') || kind === 'outro' ? 'after' : 'before'
}

function placeFor(slot: Slot, k: SongKit, d: Device, blocks: Block[], beats: KeyBeats, shown: (ja: string) => boolean): Found {
  if (k.story && d.tale) {
    if (slot.role === 'open') return beats.openPlace ?? k.p1
    if (slot.role === 'end') return beats.endPlace ?? k.p1
    if (slot.role === 'peak' && !(k.story.journey && slot.blockIndex >= blocks.length / 2)) return beats.climaxPlace ?? k.p1
    // 旅の話は、前半が出発した場所、後半が着く場所
    if (k.story.journey) return ['before', 'core'].includes(phaseOf(slot, blocks)) && slot.blockIndex < blocks.length / 2 ? k.story.journey.from : k.story.journey.to
    // できごとの場所がいくつもあれば、そのとき話が起きている場所で見せる
    const spots = new Set(k.story.events.filter((e) => !e.past && !e.inside && e.place).map((e) => e.place?.id))
    if (spots.size > 1) return stageOf(k.story, phaseOf(slot, blocks), shown) ?? k.p1
    // もう1つ場所が書いてあれば、間奏といちばん静かな所で見せる
    if (!d.onePlace && (slot.block.kind === 'interlude' || slot.block.kind === 'bridge' || (slot.block.kind === 'verse' && !slot.human && slot.k % 2 === 1))) return k.p2
    return k.p1
  }
  if (d.onePlace || slot.role === 'open' || slot.role === 'end') return k.p1
  const kind = slot.block.kind
  if (kind === 'chorus' || kind === 'intro' || kind === 'outro') return k.p1
  // 1番は対になる場所、2番と間奏は、ほかに拾えた場所があればそこへ
  const others = [k.p2, ...k.places.filter((p) => p.id !== k.p1.id && p.id !== k.p2.id)]
  const nth = blocks.slice(0, slot.blockIndex).filter((b) => b.kind === 'verse' || b.kind === 'interlude' || b.kind === 'bridge').length
  if (kind === 'pre') return k.p1
  return others[nth % others.length]
}

const TIME_MOVES = new Set(['onenight', 'waiting', 'fixed', 'slowhours', 'fourlights'])

function timeFor(slot: Slot, k: SongKit, d: Device, total: number, place: Found): TimeOfDay {
  // 旅の話は、着いた先で時間が進んでいる
  if (k.story?.journey && d.tale) return place.id === k.story.journey.to.id ? k.timeEnd.id : k.time.id
  const changes = k.ex.timeEnd !== null || TIME_MOVES.has(d.id)
  if (!changes) return k.time.id
  return slot.role === 'end' || slot.startSec / total >= 0.85 ? k.timeEnd.id : k.time.id
}

/** 区間ごとの光。サビは明るく、終わりは弱く。値はどれも日本語と英語の組で持つ */
function lightFor(slot: Slot, k: SongKit, d: Device, time: TimeOfDay, place: Found, base: Line): Line {
  if (d.id === 'memory' && slot.block.kind === 'chorus') return MEMORY_LIGHT
  const here = lightAt(time !== k.time.id ? TIMES[time].light : base, time, place)
  if (slot.block.kind === 'chorus') return { ja: `${here.ja}。いちばん明るく`, en: `${here.en}, at its brightest` }
  if (slot.block.kind === 'outro') return { ja: `${here.ja}。少しずつ弱まる`, en: `${here.en}, slowly fading` }
  return here
}

function transitionFor(slots: Slot[], i: number): string {
  const s = slots[i]
  const next = slots[i + 1]
  if (!next) return '余韻を引っぱらず、最後の音でパッと切る'
  if (next.block.kind === 'outro' && next.blockIndex !== s.blockIndex) return '次へは、約1秒かけて重ねる（終わりに入る合図）'
  if (next.block.kind === 'chorus' && next.blockIndex !== s.blockIndex) return 'サビの1拍目で、パッと切る'
  if (s.block.kind === 'chorus' && next.blockIndex === s.blockIndex) return '拍の頭で、パッと切る'
  return '次へは、0.3秒だけ重ねる'
}

export function buildShotList(plan: CutPlan): MvShot[] {
  const { kit: k, device: d, beats, blocks, consistency } = plan
  const noHuman = d.approach === 'lyric-graphic' || d.approach === 'abstract'
  const tempo = tempoOf(d.approach, plan.bpm, k.ex.genre.pace, k.input.mode === 'low-budget', plan.totalSec)
  const tale = k.story && d.tale ? k.story : null
  const slots = planSlots(blocks, tempo, noHuman, beats.endHasHero, plan.offsetSec, !tale || (beats.peakCast?.length ?? 0) > 0)
  const sings = canSing(k, d)

  const usedLine = new Map<string, number>()
  const usedComp = new Map<string, number>()
  const usedCam = new Map<string, number>()
  let prevComp = ''
  let prevCam = ''
  let prevSource: Source | '' = ''
  const lastChorus = blocks.map((b) => b.kind).lastIndexOf('chorus')
  let peaks = 0
  let repeats = 0
  let sung = 0
  let sungHere = 0
  let common = 0
  // 演技は、カットの番号ではなく「何人目の人物カットか」で回す。番号で回すと、1つおきの人物カットに同じ演技が並ぶ
  let turn = 0
  let lastBlock = -1
  // 見せ場と最後の場面は、ほかの所で先に見せない
  usedLine.set(beats.climax.ja, 2)
  usedLine.set(beats.end.ja, 2)
  let openComp: Phrase = C.wideEstablish
  const shots: MvShot[] = []

  slots.forEach((slot, i) => {
    const shown = (ja: string) => (usedLine.get(ja) ?? 0) > 0
    let place = placeFor(slot, k, d, blocks, beats, shown)
    // 1つ目の見せ場の直前か。「のぞくと」のような、きっかけの場面を置く
    const lead = slots.slice(i + 1).find((s) => s.human || s.role === 'peak')
    const told = tale ? storyOptions({
      k, d, story: tale, phase: phaseOf(slot, blocks), human: slot.human, leadIn: lead?.role === 'peak' && peaks === 0,
      side: slot.block.kind === 'verse' && blocks.slice(0, slot.blockIndex).some((b) => b.kind === 'verse') ? 'other' : 'hero', place, noHuman, late: slot.startSec / plan.totalSec > 0.66, shown,
    }) : null
    const time = timeFor(slot, k, d, plan.totalSec, place)
    const chorus = slot.block.kind === 'chorus'
    let chosen: Option
    let again: Line | null = null
    let singing = false
    if (slot.blockIndex !== lastBlock) { sungHere = 0; lastBlock = slot.blockIndex }

    const human = slot.human
    const peak = slot.role === 'peak'
    const takeFrom = (options: Option[], salt: string): Option => {
      // 「人魚が、スマホをポケットにもどす」のような、主役と世界に合わない動きも外す
      const fit = options.filter((o) => (o.told ? !k.ex.isAvoided(o.line.ja) : fits(o.line, time, k)))
      const mine = fit.filter((o) => o.told || suitsHero(o.line.ja, k, human && (!o.cast || o.cast.includes(k.hero))))
      const open = mine.length > 0 ? mine : fit
      // 場所に合わない小物（駅のホームの机など）は、点を下げるのではなく候補から外す
      const here = open.filter((o) => o.told || suits(o.line, place) || (tale !== null && o.source === 'place' && !crowded(o.line, place)))
      const pool = here.length > 0 ? here : open
      let best = pool[0] ?? options[0]
      let bestScore = -Infinity
      for (const o of pool) {
        const uses = usedLine.get(o.line.ja) ?? 0
        const odd = o.common ? common * 2.5 : 0
        const winter = k.ex.weather === 'snow' && /草|落ち葉|花|虫|セミ|波/.test(o.line.ja) ? 3 : 0
        // 仮に置いた場所では、小道具の動きがちぐはぐになりやすい（道の真ん中でストローを回す、など）
        const away = human && o.source === 'prop' && place.source === 'fallback' && place.id !== k.p1.id ? 2.5 : 0
        const grand = peak ? (o.source === 'mood' || o.motif?.big ? 1.5 : 0) : 0
        const score = o.weight - uses * 4 - Math.max(0, uses - 1) * 3 - odd - away - winter - (!o.told && offHours(o.line.ja, time) ? 5 : 0) + grand - (o.source === prevSource ? 1.1 : 0)
          + (hashText(`${k.h}|${k.seed}|${salt}|${o.line.ja}`) % 1000) / 1000
        if (score > bestScore) { bestScore = score; best = o }
      }
      return best
    }

    if (slot.role === 'open') chosen = { line: beats.open, source: d.approach === 'abstract' ? 'material' : 'place', weight: 0 }
    else if (slot.role === 'end') chosen = { line: beats.end, source: beats.endHasHero ? 'act' : 'prop', weight: 0, cast: beats.endCast, also: noHuman ? undefined : beats.endAlso, motif: tale?.end?.thing?.motifs[0] }
    else if (slot.role === 'peak' && (peaks === 0 || slot.blockIndex === lastChorus)) {
      // 最後のサビは、1回目と同じ見せ場にもどる。くり返すほど、その曲の絵として覚えてもらえる
      chosen = { line: beats.climax, source: 'act', weight: 0, cast: beats.peakCast, also: noHuman ? undefined : tale?.core.also, motif: tale?.core.thing?.motifs[0] }
      if (peaks > 0) again = { ja: '1回目より広く、明るく', en: 'wider and brighter than the first time' }
      peaks++
    } else if (tale && slot.role === 'peak' && !noHuman) {
      // 2回目のサビも、同じできごとを見せる。相手や別の向きから見た画が無ければ、同じ場面を反対側から
      const toward = tale.journey ? { ja: `${tale.journey.to.short}が見えてきて、足を速める`, en: `quickens the pace as ${tale.journey.to.en} comes into view` } : null
      const alt = toward ? { ...toward, cast: tale.core.cast, also: undefined, many: undefined } : tale.core.alts.find((c) => (c.cast.length > 0) === slot.human && (usedLine.get(c.ja) ?? 0) === 0)
      chosen = alt
        ? { line: alt, source: 'act', weight: 0, cast: alt.cast, also: alt.also, many: alt.many, motif: tale.core.thing?.motifs[0] }
        : { line: beats.climax, source: 'act', weight: 0, cast: beats.peakCast, also: tale.core.also, motif: tale.core.thing?.motifs[0] }
      if (!alt) again = AGAIN[1]
      peaks++
    } else if (slot.human) {
      // 歌うカットは、歌詞のあるサビの2つ目の人物カットから。数をしぼって、口の合うモデルで作る
      const cap = d.approach === 'performance' ? 2 : 1
      const spot = chorus || (d.id === 'stage' && slot.block.kind === 'verse')
      if (sings && spot && sungHere < cap && (slot.role !== 'peak') && slot.endSec - slot.startSec >= 2) {
        chosen = { line: SING[(k.h + sung) % SING.length], source: 'act', weight: 0, ...(tale ? { cast: [k.hero] } : {}) }
        singing = true
        sung++
        sungHere++
      } else {
        chosen = takeFrom(told ?? optionsWithHero(k, place, chorus, d), 'h')
      }
      if (slot.role === 'peak') peaks++
    } else {
      chosen = takeFrom(told && d.approach !== 'abstract' ? told : optionsWithoutPeople(k, place, d, time), 'n')
    }

    if (chosen.place) place = chosen.place
    const uses = usedLine.get(chosen.line.ja) ?? 0
    if (uses > 0 && slot.role === 'plain' && !singing && d.approach !== 'abstract') again = AGAIN[(repeats++ + (k.h % 4)) % AGAIN.length]
    usedLine.set(chosen.line.ja, slot.role === 'open' ? 2 : uses + 1)
    prevSource = chosen.source
    if (chosen.common) common++

    const look = lookFor({ line: chosen.line, human, role: slot.role, source: chosen.source, approach: d.approach, deviceId: d.id, chorus, small: isSmall(chosen), pair: (chosen.cast?.length ?? 0) + (chosen.also?.length ?? 0) > 1 })
    let comp: Phrase
    if (slot.role === 'open') {
      comp = noHuman || d.approach === 'loop' ? look.comps[0] : C.wideEstablish
      openComp = comp
      usedComp.set(comp.ja, 1)
    } else if (slot.role === 'end') comp = openComp
    else {
      // 最後のカットは冒頭と同じ構図にするので、その1つ前で同じ構図を使わない
      const beforeEnd = slots[i + 1]?.role === 'end'
      const comps = beforeEnd ? look.comps.filter((c) => c.ja !== openComp.ja) : look.comps
      comp = rotate(comps.length > 0 ? comps : look.comps, usedComp, prevComp, k.h >>> (i % 13))
    }
    const cam = rotate(look.cams, usedCam, prevCam, k.h >>> (i % 11))
    prevComp = comp.ja
    prevCam = cam.ja

    const light = chosen.past ? MEMORY_LIGHT : lightFor(slot, k, d, time, place, { ja: consistency.light, en: consistency.en?.[consistency.light] ?? consistency.light })
    shots.push({
      id: newId(),
      no: i + 1,
      startSec: slot.startSec,
      endSec: slot.endSec,
      block: slot.block.label,
      ...(slot.lyric ? { lyricText: slot.lyric } : {}),
      imagePrompt: '', videoPrompt: '', negativePrompt: '',
      assets: '',
      editMemo: memoFor(slot, i, d, plan),
      transition: transitionFor(slots, i),
      singing: singing || undefined,
      ...describe({
        k, d, line: chosen.line, source: chosen.source, motif: chosen.motif, member: chosen.member ?? null, cast: chosen.cast, also: chosen.also, many: chosen.many,
        human: slot.human, peak: slot.role === 'peak', last: slot.role === 'end', singing, again, place, time, light, comp, cam, salt: i, turn: human ? turn++ : 0,
      }),
    })
  })
  return shots
}

interface Described {
  k: SongKit
  d: Device
  line: Line
  source: Source
  motif?: Motif
  member: SongKit['other']
  cast?: CastMember[]
  also?: CastMember[]
  many?: boolean
  human: boolean
  peak: boolean
  last: boolean
  singing: boolean
  again: Line | null
  place: Found
  time: TimeOfDay
  light: Line
  comp: Phrase
  cam: Phrase
  salt: number
  /** 何人目の人物カットか。演技を順に回すために使う */
  turn: number
}

/** 選んだ場面・構図・カメラを、日本語と英語の組にしてショットの項目へ書き出す */
function describe(o: Described) {
  const { k, d, line, human } = o
  const cast = o.cast && o.cast.length > 0 ? o.cast : [o.member ?? k.hero]
  const who = cast[0]
  // 2人のときは、英語でも2人の名前を書く。1つのまとまりとして単数で受ける文と、複数で受ける文がある
  const whoJa = cast.map((c) => c.short).join('と')
  const whoEn = cast.length === 1 ? who.en : o.many ? cast.map((c) => c.en).join(' and ')
    : cast.length > 2 ? `the group of ${cast.length}, ${cast.slice(0, -1).map((c) => c.en).join(', ')} and ${cast[cast.length - 1].en},` : `the pair, ${cast.map((c) => c.en).join(' and ')},`
  const words: MvWords = {}
  const put = (l: Line): string => { words[l.ja] = l.en; return l.ja }
  const quote = /^「[^」]*」$/.test(line.ja)
  const bodyJa = human && !quote ? `${whoJa}が、${line.ja}` : line.ja
  // 「the man and the daughter leans」にしない。2人の名前を and でつないだら、動詞は s の付かない形
  const bodyEn = human && !quote ? `${whoEn} ${cast.length === 2 && o.many ? bareAll(line.en) : line.en}` : line.en
  const abstract = d.approach === 'abstract'
  const endPool = endsFor(line.ja, !human ? 'none' : who.creature ? 'animal' : 'human', { last: o.last, singing: o.singing })
  const subject: MvSubject = abstract ? 'abstract'
    : human ? (who.creature ? 'animal' : 'human')
      : o.source === 'prop' || o.source === 'who' ? 'object' : 'place'
  return {
    scene: put({
      ja: `${o.peak ? '見せ場: ' : ''}${bodyJa}${o.again ? `（${o.again.ja}）` : ''}`,
      en: `${bodyEn}${o.again ? `, ${o.again.en}` : ''}`,
    }),
    composition: o.comp.ja,
    cameraMove: o.cam.ja,
    subjectMove: put(line),
    background: put(abstract
      ? { ja: `${k.p1.short}の色を取り入れた、何もない空間`, en: 'an empty space with no objects' }
      : { ja: `${o.place.ja}（${TIMES[o.time].ja}）`, en: `${o.place.en}, ${TIMES[o.time].en}` }),
    light: put(o.light),
    lens: abstract ? undefined : put(lensFor(o.comp.ja)),
    acting: human && !o.singing && !who.creature && !NO_FACE.has(d.id) ? put(actingFor(k, line, o.comp.ja, o.turn)) : undefined,
    endState: put(endPool[o.salt % endPool.length]),
    subject,
    cautions: cautionsFor(line.ja, abstract || o.singing ? '' : o.place.short),
    refIds: refsFor(k, d, o.place, human, o.motif, o.member, o.cast && withNamed(k, line.ja, [...o.cast, ...(o.also ?? [])])),
    en: words,
  }
}

/** ショットを1つだけ選び直す。まだ使っていない場面を優先し、前後と同じ構図・カメラを避ける */
export function rerollCut(k: SongKit, d: Device, shots: MvShot[], index: number, turn: number): MvShot {
  const shot = shots[index]
  const human = shot.subject === 'human' || shot.subject === 'animal'
  const places = [k.p1, k.p2, ...k.places]
  const place = places.find((p) => shot.background.startsWith(p.ja)) ?? k.p1
  const time = (Object.keys(TIMES) as TimeOfDay[]).find((t) => shot.background.includes(`（${TIMES[t].ja}）`)) ?? k.time.id
  const chorus = (shot.block ?? '').includes('サビ')
  const used = new Set(shots.map((s) => s.subjectMove))
  const block = shot.block ?? ''
  const told = k.story && d.tale && d.approach !== 'abstract' ? storyOptions({
    k, d, story: k.story, human, place, leadIn: false, side: 'hero', late: index > shots.length * 0.66, noHuman: d.approach === 'lyric-graphic',
    phase: chorus ? 'core' : /Cメロ|ブリッジ|落ち/.test(block) ? 'still' : index < shots.length * 0.35 ? 'before' : 'after',
  }) : null
  const options = (told ?? (human ? optionsWithHero(k, place, chorus, d) : optionsWithoutPeople(k, place, d, time)))
    .filter((o) => fits(o.line, time, k) && suitsHero(o.line.ja, k, human && (!o.cast || o.cast.includes(k.hero))) && suits(o.line, place) && o.line.ja !== shot.subjectMove)
    .sort((a, b) => Number(used.has(a.line.ja)) - Number(used.has(b.line.ja)) || b.weight - a.weight)
  const n = Math.max(0, turn - 1)
  const pick = options[n % Math.max(1, Math.min(options.length, 12))]
  if (!pick) return shot
  const look = lookFor({ line: pick.line, human, role: 'plain', source: pick.source, approach: d.approach, deviceId: d.id, chorus, small: isSmall(pick), pair: (pick.cast?.length ?? 0) + (pick.also?.length ?? 0) > 1 })
  const near = (key: 'composition' | 'cameraMove') => new Set([shots[index - 1]?.[key], shots[index + 1]?.[key]])
  const choose = (list: Phrase[], key: 'composition' | 'cameraMove') => {
    const open = list.filter((p) => !near(key).has(p.ja))
    const pool = open.length > 0 ? open : list
    return pool[(n + index) % pool.length]
  }
  return {
    ...shot,
    singing: undefined,
    ...describe({
      k, d, line: pick.line, source: pick.source, motif: pick.motif, member: pick.member ?? null, cast: pick.cast, also: pick.also, many: pick.many, human,
      peak: shot.scene.startsWith('見せ場:'), last: index === shots.length - 1, singing: false, again: null, place: pick.place ?? place, time,
      light: pick.past ? MEMORY_LIGHT : { ja: shot.light, en: shot.en?.[shot.light] ?? shot.light },
      comp: choose(look.comps, 'composition'), cam: choose(look.cams, 'cameraMove'), salt: index + n, turn: index + n,
    }),
  }
}

/** 顔が見えるカットの演技。どの感情にも合うものだけ */
const FACE_PLAYS: Line[] = [
  { ja: '視線だけが先に動き、顔があとから続く', en: 'the eyes move first and the face follows' },
  { ja: 'くちびるを軽く結んでから、ゆるめる', en: 'presses the lips together lightly, then relaxes them' },
  { ja: 'まばたきを二度。そのあと、ゆっくり息をはく', en: 'blinks twice, then slowly breathes out' },
  { ja: '息を吸って、肩がほんの少し上がる', en: 'breathes in, the shoulders rising slightly' },
]
/** 歩く・走るカットの演技。顔ではなく、体の重さと速さで見せる */
const MOVE_PLAYS: Line[] = [
  { ja: '足で地面をおして、体の重みを前へ移す', en: 'pushes off the ground, the weight shifting forward' },
  { ja: '髪と服のすそが、少しおくれてついてくる', en: 'the hair and hem follow a moment behind the body' },
  { ja: '動きだしはゆっくり、途中から自然な速さになる', en: 'starts slowly, then settles into a natural speed' },
  { ja: '腕の力をぬいて、動きに合わせてゆらす', en: 'the arms hang loose and sway with the movement' },
]
/** 後ろ姿や遠くの人の演技。表情は見えないので書かない */
const BACK_PLAYS: Line[] = [
  { ja: '肩が、息に合わせて小さく上下する', en: 'the shoulders rise and fall slightly with each breath' },
  { ja: '髪と服だけが、空気の流れで少しゆれる', en: 'only the hair and clothes stir a little in the air' },
  { ja: '背すじが、ゆっくりのびる', en: 'the back slowly straightens' },
  { ja: '頭の向きが、少しだけ変わる', en: 'the head turns only slightly' },
]
/** 手元だけのカットの演技 */
const HAND_PLAYS: Line[] = [
  { ja: '指先に力を入れず、そっと動かす', en: 'the fingers move gently, without tension' },
  { ja: '動きの終わりで、手が一瞬だけ止まる', en: 'the hand pauses for an instant at the end of the movement' },
]
const FACE_HIDDEN = new Set<string>([C.backView.ja, C.smallFigure.ja, C.silhouetteLong.ja, C.sideTrack.ja, C.longLonely.ja, C.scenery.ja, C.wideEstablish.ja, C.birdsEye.ja, C.topDown.ja, C.roomWide.ja, C.fixedWide.ja])
const HANDS_COMPS = new Set<string>([C.handsOnly.ja, C.handsDetail.ja])

/** 演技の種類。動きと構図のどちらかが変わって種類が変わったら、演技も選び直す */
export const playKind = (action: string, comp: string): 'hands' | 'move' | 'back' | 'face' =>
  HANDS_COMPS.has(comp) ? 'hands' : MOVING.test(lastMove(action)) ? 'move' : FACE_HIDDEN.has(comp) ? 'back' : 'face'

/** 動きと構図に合う演技だけの一覧。歩きながら「すぐには動かない」、後ろ姿で「目もとがゆるむ」を出さない */
export function playsFor(action: string, comp: string, mood: Line[] = []): Line[] {
  const kind = playKind(action, comp)
  if (kind !== 'face') return { hands: HAND_PLAYS, move: MOVE_PLAYS, back: BACK_PLAYS }[kind]
  // 感情ごとの演技と、どの曲にも合う演技を、かわるがわる使う
  return FACE_PLAYS.flatMap((p, i) => (mood[i] ? [mood[i], p] : [p]))
}

const actingFor = (k: SongKit, line: Line, comp: string, turn: number): Line => {
  const plays = playsFor(line.ja, comp, [...k.mood.plays, ...(k.mood2?.plays ?? [])])
  return plays[(turn + k.h) % plays.length]
}

function canSing(k: SongKit, d: Device): boolean {
  if (!['story', 'performance'].includes(d.approach)) return false
  if (NO_FACE.has(d.id) || d.id === 'traces') return false
  return k.ex.genre.vocal || k.ex.lyrics.sections.some((s) => s.lines.length > 0)
}

/**
 * 「弟の手首をつかむ」のように、文に名前が出てくる人にも参照画像を付ける。付け忘れると、その人だけ別人になる。
 * 手紙の相手や、もういない人のように、名前は出ても画面にいない人は、話のほうで外してある。
 */
function withNamed(k: SongKit, ja: string, cast: CastMember[]): CastMember[] {
  const events = k.story?.events ?? []
  const event = events.find((e) => e.ja === ja)
  // できごとの文は、だれが同じ画にいるかを、話を読むときに決めてある
  if (event || cast.length === 0) return cast
  const more = k.cast.filter((c) => !c.gone && !cast.includes(c) && c.short.length >= 2 && ja.includes(c.short) && !new RegExp(`${c.short}(から|への|の(写真|手紙|声|名前|こと))`).test(ja))
  return [...cast, ...more]
}

function refsFor(k: SongKit, d: Device, place: Found, human: boolean, motif: Motif | undefined, member: SongKit['other'], cast?: CastMember[]): string[] {
  if (d.approach === 'abstract') return []
  const ids: string[] = []
  // 2人出るカットは、2人とも参照画像を付ける
  if (human && cast && cast.length > 0) ids.push(...cast.map((c) => castRef(k, c)).filter((x) => x !== ''))
  // 「影が少年を飲みこむ」。主語は影でも、少年は映る
  else if (cast && cast.length > 0) ids.push(...cast.map((c) => castRef(k, c)).filter((x) => x !== ''))
  else if (human) ids.push(member ? 'other' : 'hero')
  ids.push(place.id === k.p1.id ? 'place1' : place.id === k.p2.id ? 'place2' : 'place3')
  if (motif && k.prop.motifs.some((m) => m.id === motif.id)) ids.push('prop')
  return ids
}

/** 参照画像の印。3人目からは other2、other3 */
export function castRef(k: SongKit, c: CastMember): string {
  const i = k.cast.indexOf(c)
  return i <= 0 ? (i === 0 || c === k.hero ? 'hero' : '') : i === 1 ? 'other' : `other${i}`
}

function memoFor(slot: Slot, i: number, d: Device, plan: CutPlan): string {
  const parts: string[] = []
  const k0 = plan.kit
  if (slot.lyric && d.approach === 'lyric-graphic') {
    parts.push(`表示する歌詞「${slot.lyric}」。文字は編集ソフトで載せます（生成した絵に文字を描かせない）`)
  }
  if (slot.role === 'open') parts.push('曲より先に絵を出し、ゆっくり明るくして入る。AI動画は頭が止まりがちなので、最初の数コマは切る')
  if (slot.role === 'peak') parts.push('サビの1拍目に、カットの頭をぴったり合わせる')
  if (slot.role === 'end' && k0.story?.journey) parts.push('1本目と同じ構図で、場所だけが変わっている。並べて見て、旅をしたことが分かるようにする')
  else if (slot.role === 'end') parts.push(`1本目と同じ構図・同じ場所。${plan.beats.endHasHero ? '並べて見て、ちがいが分かるようにする' : '物の位置だけが変わって見えるようにする'}`)
  if (d.approach === 'still-anime' && i > 0) parts.push('寄り・引きは編集ソフトで付ける（倍率は1.0→1.1くらいまで）')
  return parts.join('。')
}

