import { hashText, TIMES, type CastMember, type Found } from './extract'
import { suitsHero } from './heroFit'
import { matchMotifs, type CutLine, type Line, type Material } from './motifs'
import { actsOf, cutsOf, firstFit, isIndoor, type SongKit } from './songKit'
import { parseStory } from './story/parse'
import { TALES, taleBeats, taleById } from './tales'
import type { MvApproach } from './types'

/**
 * 企画の「仕掛け」。
 * 方向性（物語・演出・日常…）だけでは、どの曲でも同じ案になる。
 * 曲から拾ったものに合う仕掛けを選び、場所・小道具・人物を入れて初めて1つの案にする。
 */
export interface Device {
  id: string
  approach: MvApproach
  /** この曲に合う度合い。大きいほど先に出す */
  fit: (k: SongKit) => number
  title: (k: SongKit) => string
  line: (k: SongKit) => string
  world: (k: SongKit) => string
  /** 何で伝えるか（狙いの文に入れる） */
  how: (k: SongKit) => string
  openTail: (k: SongKit) => string
  chorusLead: (k: SongKit) => string
  endTail: (k: SongKit) => string
  flow: (k: SongKit, b: KeyBeats) => string[]
  /** サビの主役の動きを、どこから取るか */
  climax: 'act' | 'place' | 'prop' | 'mood'
  /** 場所を1つに絞る仕掛けか */
  onePlace?: boolean
  /** 最後に、その場所を離れていく仕掛けか */
  leaves?: boolean
  /** 最後に人物を入れるか */
  endWithHero: boolean
  /** 話が読み取れた曲のための仕掛けか（tales.ts） */
  tale?: boolean
}

/** 企画の文とショットの両方で使う、要になる3つの場面 */
export interface KeyBeats {
  open: Line
  climax: Line
  end: Line
  /** 最後の場面に人物がいるか */
  endHasHero: boolean
  /** 最後の場面を、主語まで入れた1文にしたもの */
  endText: string
  /** 終わりが説明に書かれていたら、その言葉 */
  toldEnd?: string
  toldChorus?: string
  // --- 話が読み取れた曲だけにあるもの ---
  /** 見せ場を、主語まで入れた1文にしたもの */
  climaxText?: string
  openPlace?: Found | null
  climaxPlace?: Found | null
  endPlace?: Found | null
  /** その場面に出る人。空なら、人のいない画 */
  peakCast?: CastMember[]
  endCast?: CastMember[]
  endAlso?: CastMember[]
}

/** 主語を足して1文にする。引用だけの場面には主語を付けない */
export function withHero(k: SongKit, line: Line): string {
  return line.ja.startsWith('「') ? line.ja : `${k.hero.short}が、${line.ja}`
}

// 手わたしたり、持ち歩いたりできない物
const FIXED_PROPS = new Set([
  'piano', 'drums', 'streetlamp', 'neon', 'car', 'rails', 'airplane', 'rocket', 'tv', 'chair', 'curtain', 'door', 'fire',
  'bubble', 'waves', 'dust', 'smoke', 'smallboat', 'motorcycle', 'bicycle', 'computer', 'game', 'magic', 'noodle', 'sleepitems',
])

const has = (k: SongKit, ...ids: string[]) =>
  [...k.ex.places, ...k.ex.props, ...k.ex.acts, ...k.ex.nature, ...k.ex.others, k.hero]
    .some((f) => f.motifs.some((m) => ids.includes(m.id)))
const feels = (k: SongKit, ...ids: string[]) =>
  // 感情とジャンルだけで仕掛けが決まると、同じ人の曲がみんな同じ案になる。拾ったものより弱くしておく
  (ids.includes(k.mood.id) ? 1.1 : 0) + (k.mood2 && ids.includes(k.mood2.id) ? 0.6 : 0)
const genreIs = (k: SongKit, ...ids: string[]) => (ids.includes(k.ex.genre.id) ? 1.2 : 0)
const portable = (k: SongKit) => !k.prop.motifs.some((m) => FIXED_PROPS.has(m.id))
const found = (k: SongKit) => (k.prop.source === 'fallback' ? 0 : 1)
const yes = (b: boolean, n: number) => (b ? n : 0)
const span = (k: SongKit) => (k.time.id === 'night' ? '一晩' : '一日')
/** ふたり1組の主役か（「少年と少女」「ふたり」）。3人組では「すれちがい」にならない */
const isPair = (k: SongKit) => k.hero.plural && /と|ふたり|二人|2人/.test(k.hero.ja) && !k.hero.creature
const withOther = (k: SongKit) => (k.other ? `${k.other.ja}と過ごした` : '昔ここで過ごした')

/** 昼間の曲か。暗やみで見せる仕掛けを、朝や昼の曲に選ばないために見る */
const isDay = (k: SongKit) => k.time.id === 'morning' || k.time.id === 'noon'

/**
 * 題に入れる場所の名前。
 * 仮に置いた場所を題にすると、書いていない場所の曲に見えるので、曲から拾えた物や人で言いかえる。
 */
function spot(k: SongKit): string {
  if (k.p1.source !== 'fallback') return k.p1.short
  if (k.prop.source !== 'fallback') return `${k.prop.short}のある場所`
  return k.hero.source !== 'fallback' ? `${k.hero.short}のいる場所` : 'いつもの場所'
}
/** 題に入れてよい小道具。仮に置いた物なら null */
const thing = (k: SongKit) => (k.prop.source === 'fallback' ? null : k.prop.short)
/** 曲の中に、はっきり出てくる2つ目の場所があるか */
const hasSecond = (k: SongKit) => k.p2.source !== 'fallback'
/** 同じ仕掛けの題が、どの曲でも同じ形にならないようにする */
const vary = (k: SongKit, id: string, ...titles: string[]) => titles[hashText(`${k.h}:${id}:title`) % titles.length]

export const MATERIALS: Record<Material, Line & { cuts: Line[] }> = {
  light: { ja: '光の帯', en: 'bands of light', cuts: [
    { ja: '細い光の帯が、暗い面をゆっくり横切る', en: 'a thin band of light slowly crosses a dark plane' },
    { ja: '光の輪が、中心から外へ広がる', en: 'a ring of light opens from the center outward' },
    { ja: '光の柱が何本も立ち、順に明るくなる', en: 'columns of light rise and brighten in turn' }] },
  water: { ja: '水の波紋', en: 'ripples of water', cuts: [
    { ja: '波紋が重なり、しま模様に変わっていく', en: 'ripples overlap and turn into stripes' },
    { ja: '透明な面が、うねりながら光を曲げる', en: 'a clear surface undulates and bends the light' },
    { ja: 'しずくが落ち、色の輪が開く', en: 'a drop falls and a ring of color opens' }] },
  fire: { ja: '火の粉', en: 'drifting sparks', cuts: [
    { ja: '火の粉が、下から上へ静かにのぼる', en: 'sparks rise quietly from below' },
    { ja: '炎の輪郭だけが、線になってゆれる', en: 'only the outline of a flame sways as a line' },
    { ja: '小さな火が集まって、ひとつの円になる', en: 'small flames gather into one circle' }] },
  grain: { ja: '細かい粒', en: 'fine grains', cuts: [
    { ja: '粒が斜めに流れ、見えない形を浮かび上がらせる', en: 'grains stream diagonally and reveal a hidden shape' },
    { ja: '粒が集まり、丘のような線を作る', en: 'grains gather into a line like a hill' },
    { ja: '粒が一度止まり、いっせいにほどける', en: 'the grains freeze, then scatter all at once' }] },
  paper: { ja: '折り重なる紙', en: 'folding sheets of paper', cuts: [
    { ja: '白い紙が折れて、影で形を作る', en: 'a white sheet folds and makes shapes with its shadow' },
    { ja: '紙の層が1枚ずつめくれ、色が変わる', en: 'layers of paper peel away one by one, changing color' },
    { ja: '小さな紙片が、風に乗って円をえがく', en: 'small scraps of paper circle on the wind' }] },
  glass: { ja: '割れたガラスの反射', en: 'reflections in broken glass', cuts: [
    { ja: '透明なかけらが回り、光を分ける', en: 'clear shards turn and split the light' },
    { ja: '面と面がずれて、色が何重にも重なる', en: 'planes slide apart and colors stack in layers' },
    { ja: 'ひびの線が、中心から走っていく', en: 'crack lines run out from the center' }] },
  metal: { ja: '金属の光沢', en: 'the sheen of metal', cuts: [
    { ja: '磨かれた曲面を、光が一筋すべる', en: 'a line of light slides over a polished curve' },
    { ja: '細い線が等間かくに並び、順に光る', en: 'thin evenly spaced lines light up in sequence' },
    { ja: '輪がいくつもかみ合って回る', en: 'interlocking rings turn together' }] },
  plant: { ja: 'のびていく枝葉', en: 'growing branches', cuts: [
    { ja: '細い線が枝分かれしながらのびる', en: 'thin lines branch as they grow' },
    { ja: '花びらの形が、内側から順に開く', en: 'petal shapes open from the inside out' },
    { ja: '葉の影が、画面をゆっくり横切る', en: 'leaf shadows slowly cross the frame' }] },
  sky: { ja: '空の色の移り変わり', en: 'the shifting colors of the sky', cuts: [
    { ja: '大きな色の層が、上から下へゆっくり入れかわる', en: 'great layers of color slowly change places from top to bottom' },
    { ja: 'うすい雲のような線が、横に流れる', en: 'thin cloud-like lines drift sideways' },
    { ja: '地平線が1本だけ残り、色が反転する', en: 'a single horizon line remains and the colors invert' }] },
  smoke: { ja: 'けむりの線', en: 'threads of smoke', cuts: [
    { ja: '白い線がほどけて、ふたつに分かれる', en: 'a white thread unravels and splits in two' },
    { ja: '濃い色のけむりが、画面の下にたまる', en: 'dense colored smoke pools at the bottom of the frame' },
    { ja: 'けむりが止まり、形だけが残る', en: 'the smoke stops, leaving only its shape' }] },
  thread: { ja: '張りつめた糸', en: 'taut threads', cuts: [
    { ja: '何本もの糸が、音に合わせてふるえる', en: 'many threads tremble with the sound' },
    { ja: '糸が交差して、面のように見えてくる', en: 'threads cross until they read as a surface' },
    { ja: '1本だけ色のちがう糸が、最後まで通る', en: 'one thread of a different color runs all the way through' }] },
  grid: { ja: '並んだ四角', en: 'rows of squares', cuts: [
    { ja: '四角が1つずつ灯り、街の形になる', en: 'squares light up one by one into the shape of a city' },
    { ja: '格子がかたむき、奥へたおれていく', en: 'the grid tilts and falls away into depth' },
    { ja: '1つだけ動かない四角のまわりを、ほかが流れる', en: 'the others flow around a single square that stays still' }] },
  sound: { ja: '音の波形', en: 'waves of sound', cuts: [
    { ja: '1本の線が、音の大きさで上下にゆれる', en: 'a single line swings up and down with the volume' },
    { ja: '円が拍ごとに、ひとまわり大きくなる', en: 'a circle grows a step larger on each beat' },
    { ja: '線の束がほどけて、また1本にもどる', en: 'a bundle of lines loosens and becomes one again' }] },
}
const mat = (k: SongKit) => MATERIALS[k.material]
/** 曲名はあとで決める人もいるので、空のときは「」を出さない */
const titleOf = (k: SongKit) => (k.input.title.trim() ? `曲名の「${k.input.title.trim()}」` : '曲名')

export const DEVICES: Device[] = [
  // ------------------------------------------------------------------ 物語型
  {
    id: 'memory', approach: 'story', climax: 'act', endWithHero: true,
    fit: (k) => yes(k.other?.gone ?? false, 5) + yes(has(k, 'remember', 'growold', 'oldhome', 'photo'), 3) + feels(k, 'nostalgic', 'sad', 'warm', 'regret'),
    title: (k) => vary(k, 'memory', `もう一度、${spot(k)}で`, `${spot(k)}に、昔の光がもどる`, `あのころの、${spot(k)}へ`),
    line: (k) => `${k.hero.ja}が${k.p1.ja}にもどり、${withOther(k)}時間を、${k.prop.ja}を手がかりにたどり直す`,
    world: (k) => `いまの${k.p1.ja}と、記憶の中の${k.p1.short}。場所と構図は同じまま、光の色だけで時間を分ける（いまは${k.mood.color.ja}、昔は夕方のような金色）`,
    how: () => '光の色の切りかえ',
    openTail: (k) => `人はまだ映さず、だれもいない${k.p1.short}から始める`,
    chorusLead: () => 'サビの頭で、画面が昔の光に切りかわる。',
    endTail: (k) => `冒頭と同じ構図。ちがうのは、そこに${k.hero.short}がいること`,
    flow: (k, b) => [
      `いまの${k.p1.short}。${b.open.ja}`,
      `${k.p2.ja}で${k.prop.short}を見つけ、昔の光が少しずつまざる`,
      `昔といまが入れかわり、${withHero(k, b.climax)}`,
      `いまにもどる。${b.endText}`],
  },
  {
    id: 'handover', approach: 'story', climax: 'prop', endWithHero: true,
    fit: (k) => yes(!portable(k), -20) + yes(has(k, 'give', 'light', 'letter', 'present', 'bread'), 3) + yes(k.other !== null, 1) + found(k) * 2 + feels(k, 'warm', 'thanks') - yes(!thing(k), 3),
    title: (k) => (thing(k) ? vary(k, 'handover', `${thing(k)}は、だれの手に`, `${thing(k)}がたどり着くまで`, `手から手へ、${thing(k)}`) : '手から手へ、わたるもの'),
    line: (k) => `${k.prop.ja}が、${k.p2.ja}から${k.p1.ja}へと人の手をわたり、${k.other && !k.other.gone ? `${k.hero.ja}から${k.other.ja}のもとへ` : `最後に${k.hero.ja}のもとへ`}届くまで`,
    world: (k) => `${k.p2.ja}と${k.p1.ja}。人の顔より、${k.prop.short}と、それを受け取る手を中心に見せる`,
    how: (k) => `${k.prop.short}の行き先`,
    openTail: (k) => `最初の3秒で、${k.prop.short}が主役だと分かるように見せる`,
    chorusLead: (k) => `サビの頭で、${k.prop.short}が次の人にわたる。`,
    endTail: (k) => `冒頭と同じ構図で、${k.prop.short}の置き場所だけが変わっている`,
    flow: (k, b) => [
      `${b.open.ja}。その手前に${k.prop.short}がある`,
      `${k.prop.short}が${k.p2.ja}を通り、少しずつ光を集める`,
      withHero(k, b.climax),
      b.endText],
  },
  {
    id: 'onenight', approach: 'story', climax: 'place', endWithHero: true,
    fit: (k) => yes(k.time.id === 'night' && k.time.source !== 'fallback', 3) + yes(k.ex.timeEnd !== null, 3) + yes(has(k, 'city', 'downtown', 'highway', 'konbini'), 1) + feels(k, 'lonely', 'cool', 'calm'),
    title: (k) => vary(k, 'onenight', `${spot(k)}の、${k.time.ja}から${k.timeEnd.ja}まで`, `${k.timeEnd.ja}が来るまでの、${spot(k)}`),
    line: (k) => `${k.p1.ja}での${k.hero.ja}の${span(k)}を、寄り道ごと、${k.time.ja}から${k.timeEnd.ja}まで順番に追う`,
    world: (k) => `${k.p1.ja}と${k.p2.ja}。空の色が${k.time.ja}から${k.timeEnd.ja}へ、曲と同じ長さをかけて変わる`,
    how: () => '空の色が変わっていく時間',
    openTail: (k) => `${k.time.ja}だと、ひと目で分かる光で始める`,
    chorusLead: (k) => (isIndoor(k.p1) ? 'サビで、窓の外まで画面が広がる。' : 'サビで広い場所へ出て、画面が一気に開ける。'),
    endTail: (k) => `冒頭と同じ場所・同じ構図のまま、空だけが${k.timeEnd.ja}になっている`,
    flow: (k, b) => [
      `${k.time.ja}。${b.open.ja}`,
      `${k.p2.ja}に寄り、${k.prop.short}と過ごす`,
      `${k.p1.ja}で、${withHero(k, b.climax)}`,
      `${k.timeEnd.ja}になる。${b.endText}`],
  },
  {
    id: 'search', approach: 'story', climax: 'act', endWithHero: false,
    fit: (k) => yes(!portable(k), -6) + yes(has(k, 'search', 'detective', 'thief'), 5) + yes(has(k, 'key', 'map', 'letter', 'hide', 'maze'), 2) + feels(k, 'restless', 'dreamy') - yes(!thing(k), 4),
    title: (k) => (thing(k) ? `消えた${thing(k)}をさがして` : 'なくしたものを、さがして'),
    line: (k) => `${k.hero.ja}が、${k.p2.ja}から${k.p1.ja}へと${k.prop.ja}をさがし歩き、最後に、さがしていたのは別のものだったと気づく`,
    world: (k) => `${k.p1.ja}と${k.p2.ja}。画面のすみに、いつも${k.prop.short}の手がかりが1つだけ映っている`,
    how: (k) => `${k.prop.short}の手がかり`,
    openTail: (k) => `画面のすみに、${k.prop.short}があった跡だけを見せる`,
    chorusLead: () => 'サビのたびに、手がかりが1つ見つかる。',
    endTail: (k) => `冒頭と同じ構図に、${k.prop.short}だけがもどっている`,
    flow: (k, b) => [
      `${b.open.ja}。あるはずの${k.prop.short}が無い`,
      `${k.p2.ja}で、手がかりを1つ見つける`,
      withHero(k, b.climax),
      b.endText],
  },
  {
    id: 'waiting', approach: 'story', climax: 'mood', onePlace: true, endWithHero: true,
    fit: (k) => yes(has(k, 'wait'), 6) + yes(has(k, 'station', 'platform', 'busstop', 'railcrossing', 'airport'), 2) + yes(k.other !== null && !k.other.gone, 1) + feels(k, 'sad', 'lonely', 'love') - yes(has(k, 'shout', 'run', 'drive', 'fight', 'dance', 'escape', 'depart'), 4),
    title: (k) => `${spot(k)}で、待っている`,
    line: (k) => `${k.hero.ja}は、${k.p1.ja}からほとんど動かない。変わるのは、光と天気と、まわりを通りすぎるものだけ`,
    world: (k) => `${k.p1.ja}ひとつだけ。${k.time.ja}から${k.timeEnd.ja}まで、同じ場所の光が変わっていく`,
    how: () => '動かない人と、変わっていく光の差',
    openTail: () => '3秒間、だれも入ってこない。待つ時間の長さを先に見せる',
    chorusLead: () => 'サビで、待っていたものが来たように光が強くなる。',
    endTail: (k) => (suitsHero('立ち上がる', k, true) && !k.hero.creature ? `冒頭と同じ構図で、${k.hero.short}が立ち上がったところで終わる` : `冒頭と同じ構図で、${k.hero.short}が動きだしたところで終わる`),
    flow: (k, b) => [
      b.open.ja,
      `${k.prop.short}を見て、また顔を上げる。人と影だけが通りすぎる`,
      withHero(k, b.climax),
      b.endText],
  },
  {
    id: 'escape', approach: 'story', climax: 'act', endWithHero: true,
    fit: (k) => yes(has(k, 'escape', 'run', 'shout', 'depart', 'fight', 'drive', 'worker'), 3) + yes(has(k, 'rooftop', 'office', 'classroom', 'chain', 'birdcage'), 1) + feels(k, 'hot', 'speed', 'hope', 'angry', 'emo') + genreIs(k, 'rock', 'punk', 'anison'),
    title: (k) => (hasSecond(k) ? `${k.p2.short.replace(/の中$/, '')}を出て、${spot(k)}へ` : vary(k, 'escape', `ここを出て、${spot(k)}へ`, `${spot(k)}へ、走りだす`, `扉のむこうの、${spot(k)}`)),
    line: (k) => `${k.p2.ja}にいた${k.hero.short}が、${k.p1.ja}へ向かって動きだし、たどり着くまでを一気に見せる`,
    world: (k) => `せまくて暗い${k.p2.ja}と、開けた${k.p1.ja}。進むほど画面が広く、明るくなる`,
    how: () => '画面が広がっていく気持ちよさ',
    openTail: () => '行き先を最初に1カットだけ見せて、すぐに暗い場所へもどる',
    chorusLead: () => 'サビの頭で、扉が開くように画面が広がる。',
    endTail: (k) => `冒頭に見せた景色へ、${k.hero.short}がたどり着いている`,
    flow: (k, b) => [
      `行き先の${k.p1.short}。${b.open.ja}`,
      `${k.p2.ja}で、${k.hero.short}が${suitsHero('立ち上がる', k, true) && !k.hero.creature ? '立ち上がる' : '動きだす'}`,
      `${k.p1.ja}で、${withHero(k, b.climax)}`,
      b.endText],
  },
  {
    id: 'reveal', approach: 'story', climax: 'mood', endWithHero: true,
    fit: (k) => yes(has(k, 'hide', 'mask', 'clown', 'mirror', 'break', 'thief', 'cards'), 3) + feels(k, 'angry', 'jealous', 'revenge', 'dark', 'comic') * 1.5,
    title: (k) => `${k.hero.short}の、見せなかったほう`,
    line: (k) => `前半は、${k.p1.ja}で笑っている${k.hero.ja}。サビで同じ場面を反対側から見せると、${k.prop.ja}の意味がひっくり返る`,
    world: (k) => `${k.p1.ja}を、表と裏の2つの角度から見せる。表は明るく平らに、裏は${k.mood.light.ja}で`,
    how: () => '同じ場面を、反対側から見せること',
    openTail: (k) => `何もおかしくない${k.p1.short}に見せておく`,
    chorusLead: () => 'サビの頭で、カメラが反対側へ回り、本当の顔が見える。',
    endTail: () => '冒頭と同じ角度にもどるが、もう同じ場面には見えない',
    flow: (k, b) => [
      `表の顔。${b.open.ja}`,
      `${k.prop.short}だけが、少しずつおかしな位置に動いている`,
      `裏の顔。${withHero(k, b.climax)}`,
      b.endText],
  },
  {
    id: 'adventure', approach: 'story', climax: 'prop', endWithHero: true,
    fit: (k) => genreIs(k, 'kids', 'game') * 2 + yes(k.hero.creature, 3) + feels(k, 'happy', 'cute', 'comic') - yes(feels(k, 'happy', 'cute', 'comic', 'hope') === 0 && k.ex.genre.id !== 'kids', 3),
    title: (k) => `${k.hero.short}の、いちばん長い一日`,
    line: (k) => `${k.hero.ja}が${k.p1.ja}で大いそがし。${k.prop.ja}をめぐる3つの小さな困りごとを、ひとつずつ片づけていく`,
    world: (k) => `${k.p1.ja}から${k.p2.ja}へ。道も空もやさしい形で、困ったことが起きても、すぐに助けが来る世界`,
    how: () => '3つの困りごとと、その片づけ方',
    openTail: (k) => `そこへ、${k.hero.short}の影だけが先に飛びこんでくる`,
    chorusLead: () => 'サビは、困りごとが片づいたお祝いの場面。',
    endTail: (k) => `冒頭と同じ構図に、${k.hero.short}と${k.other ? k.other.short : '新しい仲間'}がそろっている`,
    flow: (k, b) => [
      `一日の始まり。${b.open.ja}`,
      `${k.prop.short}が足りない・運べない・届かない、の3つが順に起こる`,
      withHero(k, b.climax),
      b.endText],
  },
  {
    id: 'crossing', approach: 'story', climax: 'act', endWithHero: true,
    fit: (k) => yes(has(k, 'meet', 'couple', 'lover', 'you'), 3) + yes(isPair(k), 3) + feels(k, 'love', 'emo') - yes(k.other?.gone ?? false, 4) - yes(!isPair(k) && (!k.other || k.hero.plural), 9),
    title: (k) => `${spot(k)}で、すれちがう`,
    line: (k) => `${k.hero.plural ? k.hero.ja : `${k.hero.ja}と${k.other?.ja ?? 'もうひとり'}`}を、${k.p1.ja}と${k.p2.ja}の別々の場所で交互に見せ、最後のサビで初めて同じ画面に入れる`,
    world: (k) => `${k.p1.ja}と${k.p2.ja}。ふたつの場所に、同じ${k.prop.short}が1つずつある`,
    how: () => 'なかなか同じ画面に入らない距離',
    openTail: () => '画面の片側を空けておき、「もうひとり」がいないことを見せる',
    chorusLead: () => 'サビのたびに、ふたりの距離が1歩ずつ近づく。',
    endTail: () => '冒頭と同じ構図の、空いていた片側がうまっている',
    flow: (k, b) => [
      `ひとりめの場所、${k.p1.short}。${b.open.ja}`,
      `もうひとりの場所、${k.p2.short}。同じ${k.prop.short}がある`,
      withHero(k, b.climax),
      b.endText],
  },
  // ------------------------------------------------------------------ 演出型
  {
    id: 'stage', approach: 'performance', climax: 'mood', onePlace: true, endWithHero: true,
    fit: (k) => yes(k.ex.genre.vocal, 0.5) + yes(has(k, 'mic', 'livehouse', 'sing', 'shout', 'band', 'idol', 'karaoke', 'guitar'), 3) + feels(k, 'sad', 'hot', 'epic', 'emo') - yes(!k.ex.genre.vocal, 4),
    title: (k) => (k.p1.source === 'fallback' ? `${k.hero.short}の、客のいないステージ` : vary(k, 'stage', `客のいない、${spot(k)}のステージ`.replace('ステージのステージ', 'ステージ').replace('ステージの上のステージ', 'ステージ'), `${spot(k)}に、マイクを1本`, `${spot(k)}で、歌いきる`)),
    line: (k) => `${k.p1.ja}にマイクを1本だけ立て、${k.hero.ja}がそこで最後まで歌いきる。客はいない。曲が進むほど、光だけが増えていく`,
    world: (k) => `${k.p1.ja}を、そのままステージに見立てる。飾りは足さず、${k.mood.light.ja}で見せる`,
    how: (k) => `${k.p1.short}に立つ歌声`,
    openTail: () => 'そこに、マイクが1本だけ立っている',
    chorusLead: () => 'サビの頭で、うしろの光がいっせいにつく。',
    endTail: (k) => `冒頭と同じ構図で、${k.hero.short}はまだ、マイクのそばにいる`,
    flow: (k, b) => [
      b.open.ja,
      `${k.hero.short}がマイクの前に立つ。${k.prop.short}がそばにある`,
      `光がつき、${withHero(k, b.climax)}`,
      b.endText],
  },
  {
    id: 'lightup', approach: 'performance', climax: 'mood', onePlace: true, endWithHero: true,
    fit: (k) => yes(k.time.id === 'night', 1) + yes(has(k, 'lantern', 'flame', 'candle', 'neon', 'lamp', 'stars', 'fireworks', 'light'), 4) + feels(k, 'hope', 'dreamy', 'warm', 'epic', 'dark') - yes(isDay(k), 20),
    title: (k) => vary(k, 'lightup', `${spot(k)}に、光がひとつずつ`, `${spot(k)}が、少しずつ見えてくる`),
    line: (k) => `真っ暗な${k.p1.ja}で、曲の区切りごとに光が1つずつ増える。サビで全部そろったとき、${k.hero.ja}と${k.prop.ja}の全体が見える`,
    world: (k) => `${k.p1.ja}の暗やみ。見えているのは、光が当たったところだけ。色は${k.mood.color.ja}`,
    how: () => '光の数',
    openTail: () => '画面の9割は暗いまま。光は1つだけ',
    chorusLead: () => 'サビの頭で、残りの光が全部つく。',
    endTail: () => '光が1つずつ消え、冒頭と同じ1つだけが残る',
    flow: (k, b) => [
      `光は1つ。${b.open.ja}`,
      `光が3つに増え、${k.prop.short}が見えてくる`,
      `全部の光の中で、${withHero(k, b.climax)}`,
      b.endText],
  },
  {
    id: 'nonstop', approach: 'performance', climax: 'act', endWithHero: true,
    fit: (k) => yes(has(k, 'run', 'drive', 'motorcycle', 'car', 'bicycle', 'highway', 'trainride', 'nightbus', 'bus', 'fly', 'escape', 'depart'), 4) + feels(k, 'speed', 'hot') * 1.5 + genreIs(k, 'edm', 'rock', 'metal', 'game') - yes(has(k, 'wait'), 6) - yes(k.ex.genre.pace < 0 && !has(k, 'drive', 'car', 'motorcycle', 'trainride', 'nightbus'), 3),
    title: (k) => (k.p1.source === 'fallback' ? `${k.hero.short}は、最後まで止まらない` : `${spot(k)}まで、止まらない`),
    line: (k) => `${k.hero.ja}は、最初から最後まで一度も止まらない。${k.p2.ja}から${k.p1.ja}まで、進む向きはいつも画面の左から右`,
    world: (k) => `${k.p2.ja}と${k.p1.ja}が、流れる光でつながっている。手前の物は速く、遠くの景色はゆっくり動く`,
    how: () => '止まらない横の動き',
    openTail: () => '画面の左から右へ、光がひとつ走り抜ける',
    chorusLead: () => 'サビで、速さがもう一段上がる。',
    endTail: (k) => `冒頭と同じ構図。${k.hero.short}だけが、初めて止まる`,
    flow: (k, b) => [
      b.open.ja,
      `${k.p2.ja}を抜ける。${k.prop.short}が一瞬だけ手前を横切る`,
      `${k.p1.ja}で、${withHero(k, b.climax)}`,
      b.endText],
  },
  {
    id: 'onemove', approach: 'performance', climax: 'mood', endWithHero: true,
    fit: (k) => yes(has(k, 'dance', 'idol', 'dancer', 'club'), 4) + yes(k.hero.plural, 2) + feels(k, 'happy', 'cute', 'cool', 'sexy') + genreIs(k, 'idol', 'edm', 'hiphop', 'latin'),
    title: (k) => vary(k, 'onemove', `${k.hero.short}の、サビだけの合図`, `サビで、${k.hero.short}がひとつの形になる`),
    line: (k) => `${k.hero.ja}が、サビのたびに同じ動きをする。場所が${k.p2.ja}から${k.p1.ja}へ変わっても、動きと立ち位置は変えない`,
    world: (k) => `${k.p2.ja}と${k.p1.ja}。色は${k.mood.color.ja}にそろえ、場所が変わっても同じ世界に見せる`,
    how: () => 'まねしたくなる、ひとつの動き',
    openTail: () => 'その動きの「最後の形」を、一瞬だけ先に見せる',
    chorusLead: () => 'サビの1拍目で、決めの動き。',
    endTail: () => '冒頭と同じ構図で、最後の形のまま止まる',
    flow: (k, b) => [
      b.open.ja,
      `${k.p2.ja}で、動きのはじめの部分だけを見せる`,
      `${k.p1.ja}で、${withHero(k, b.climax)}`,
      b.endText],
  },
  {
    id: 'propplay', approach: 'performance', climax: 'prop', onePlace: true, endWithHero: false,
    fit: (k) => found(k) * 3 + yes(k.ex.places.length === 0, 1) + feels(k, 'cool', 'sexy', 'jealous', 'regret'),
    title: (k) => (thing(k) ? vary(k, 'propplay', `${thing(k)}ひとつで、最後まで`, `${thing(k)}だけに、光が当たる`, `${thing(k)}に、手が届くまで`, `${k.hero.short}と、${thing(k)}の距離`) : `${k.hero.short}と、ひとつだけの物`),
    line: (k) => `画面にあるのは、${k.p1.ja}と${k.hero.ja}と${k.prop.ja}だけ。${k.prop.short}との距離と光の当て方だけで、${k.mood.ja}の見え方を変えていく`,
    world: (k) => `余計な物を消した${k.p1.ja}。${k.prop.short}だけに、いちばん強い光が当たる`,
    how: (k) => `${k.prop.short}との距離`,
    openTail: (k) => `画面の真ん中に、${k.prop.short}だけがある`,
    chorusLead: (k) => `サビの頭で、${k.prop.short}に手が届く。`,
    endTail: (k) => `冒頭と同じ構図に、${k.prop.short}だけが残る`,
    flow: (k, b) => [
      b.open.ja,
      `${k.hero.short}は、${k.prop.short}に近づかない`,
      withHero(k, b.climax),
      b.endText],
  },
  {
    id: 'double', approach: 'performance', climax: 'mood', endWithHero: true,
    fit: (k) => yes(has(k, 'mirror', 'mask', 'shadow', 'clown'), 3) + feels(k, 'dark', 'jealous', 'angry', 'revenge', 'restless') * 1.5 - yes(k.hero.plural, 4),
    title: (k) => `${k.hero.short}が、もうひとり`,
    line: (k) => `明るい${k.hero.ja}と、暗い${k.hero.short}。同じ${k.p1.ja}・同じ構図で交互に見せ、サビで入れかわる`,
    world: (k) => `左右対称の${k.p1.ja}。片側は白い光、もう片側は${k.mood.light.ja}`,
    how: () => '左右で入れかわる、ふたつの顔',
    openTail: () => '画面の真ん中で、光と影がきっちり分かれている',
    chorusLead: () => 'サビの頭で、左右の光が入れかわる。',
    endTail: () => '冒頭と同じ左右対称の構図で、どちらが本物か分からないまま終わる',
    flow: (k, b) => [
      b.open.ja,
      `明るいほうの${k.hero.short}。${k.prop.short}がすぐそばにある`,
      `入れかわる。${withHero(k, b.climax)}`,
      b.endText],
  },
  // ------------------------------------------------------------------ 日常型
  {
    id: 'hands', approach: 'slice-of-life', climax: 'prop', onePlace: true, endWithHero: false,
    fit: (k) => yes(has(k, 'cook', 'write', 'read', 'coffee', 'bread', 'record', 'book', 'letter', 'paint'), 3) + feels(k, 'calm', 'warm') + genreIs(k, 'lofi', 'folk') - yes(!isIndoor(k.p1), 3) - yes(k.hero.creature, 3),
    title: (k) => (thing(k) ? vary(k, 'hands', `${thing(k)}と、手だけの物語`, `顔の見えない、${thing(k)}の時間`) : '顔の見えない、手だけの物語'),
    line: (k) => `${k.p1.ja}で過ごす${k.hero.ja}の時間を、手元と${k.prop.ja}のまわりだけで見せる。顔は最後まで映さない`,
    world: (k) => `${k.p1.ja}の、手の届く範囲だけ。${k.time.ja}の光が、手元をゆっくり動いていく`,
    how: () => '手元のしぐさ',
    openTail: () => '音楽が始まる前の、静かな手元から入る',
    chorusLead: (k) => `サビで、初めて手が止まり、${k.p1.short}の全体が見える。`,
    endTail: (k) => `冒頭と同じ構図。手はもう無く、${k.prop.short}だけが残る`,
    flow: (k, b) => [
      b.open.ja, `${k.prop.short}のまわりで、手が少しずつ動く`, withHero(k, b.climax), b.endText],
  },
  {
    id: 'fixed', approach: 'slice-of-life', climax: 'place', onePlace: true, endWithHero: true,
    fit: (k) => yes(k.ex.places.length === 1, 2) + yes(k.ex.weather !== null, 2) + feels(k, 'calm', 'lonely', 'nostalgic'),
    title: (k) => vary(k, 'fixed', `${spot(k)}の、決まった3か所から`, `${spot(k)}を、動かないカメラで`, `${spot(k)}の、小さな変化`, `じっと見ている、${spot(k)}`),
    line: (k) => `カメラは、${k.p1.ja}の決まった3か所から動かない。変わるのは、光と天気と、${k.hero.ja}のいる位置だけ`,
    world: (k) => `${k.p1.ja}の${k.time.ja}から${k.timeEnd.ja}。何も起きないようで、よく見ると少しずつ変わっている`,
    how: () => '同じ画の中の小さな変化',
    openTail: () => '3か所のうち、いちばん引いた画から始める',
    chorusLead: () => 'サビで、3か所を順に切りかえる。',
    endTail: () => '最初の1か所にもどる。物の位置が、1つだけ変わっている',
    flow: (k, b) => [
      b.open.ja, `${k.prop.short}の置かれた、2か所目`, `3か所目で、${withHero(k, b.climax)}`, b.endText],
  },
  {
    id: 'traces', approach: 'slice-of-life', climax: 'place', endWithHero: false,
    fit: (k) => yes(k.other?.gone ?? false, 6) + yes(has(k, 'chair', 'photo', 'oldhome', 'goodbye'), 2) + feels(k, 'lonely', 'sad', 'regret') - yes(!k.other?.gone && !has(k, 'chair', 'photo', 'oldhome', 'goodbye', 'depart', 'clean'), 4),
    title: (k) => `${k.other ? k.other.short : 'だれか'}がいた跡`,
    line: (k) => `${k.other ? k.other.ja : 'もういない人'}の姿は、一度も見せない。${k.p1.ja}に残った${k.prop.ja}や光だけで、そこにいた時間を見せる`,
    world: (k) => `片づけられていない${k.p1.ja}。物の置き方に、その人のくせが残っている`,
    how: () => '残された物の置き方',
    openTail: () => '人がいないのに、さっきまでいたように見せる',
    chorusLead: (k) => `サビで、${k.hero.short}がその場所に入ってくる。`,
    endTail: (k) => `冒頭と同じ構図。${k.prop.short}の位置だけが、少し動いている`,
    flow: (k, b) => [
      b.open.ja, `${k.prop.short}に、使った跡が残っている`, withHero(k, b.climax), b.endText],
  },
  {
    id: 'wayhome', leaves: true, approach: 'slice-of-life', climax: 'place', endWithHero: true,
    fit: (k) => yes(has(k, 'home', 'walk', 'road', 'station', 'city', 'student', 'worker'), 3) + feels(k, 'emo', 'weary', 'nostalgic', 'happy'),
    title: (k) => vary(k, 'wayhome', `${spot(k)}までの、遠まわり`, `${spot(k)}へ、寄り道しながら`, `${spot(k)}に着くまでの景色`, `まっすぐには行かない、${spot(k)}`),
    line: (k) => `${k.hero.ja}が、${k.p2.ja}から${k.p1.ja}まで遠まわりして歩く。足を止めた場所だけをつないで、${k.mood.ja}の理由を見せる`,
    world: (k) => `${k.p2.ja}から${k.p1.ja}までの道。${k.time.ja}の光の中の、だれも気にとめないものが主役`,
    how: () => '足を止めた場所',
    openTail: () => 'だれも急いでいない景色から、ゆっくり始める',
    chorusLead: () => 'サビで、道が開けて空が広くなる。',
    endTail: (k) => `冒頭と同じ構図を、${k.hero.short}が通りすぎていく`,
    flow: (k, b) => [
      b.open.ja, `${k.p2.ja}で足を止め、${k.prop.short}を見つける`, withHero(k, b.climax), b.endText],
  },
  // ------------------------------------------------------------------ 静止画アニメ型
  {
    id: 'pages', approach: 'still-anime', climax: 'prop', endWithHero: true,
    fit: (k) => genreIs(k, 'kids') * 2 + yes(has(k, 'book', 'forest', 'castle', 'witch', 'princess'), 2) + feels(k, 'warm', 'cute', 'dreamy'),
    title: (k) => `めくるたびに進む、${spot(k)}の絵本`,
    line: (k) => `絵本のように1枚ずつめくる。左のページに${k.p1.ja}、右のページに${k.hero.ja}。サビだけ、見開きいっぱいに描く`,
    world: (k) => `紙の上の${k.p1.ja}と${k.p2.ja}。余白を広く取り、1枚に描く物は3つまで`,
    how: () => 'ページをめくる間',
    openTail: () => '表紙を開く動きから始める',
    chorusLead: () => 'サビは見開き1枚。',
    endTail: () => '最初のページと同じ構図の絵で、本が閉じる',
    flow: (k, b) => [
      `1枚目。${b.open.ja}`, `${k.p2.ja}と${k.prop.short}の絵を、小さく2枚`, `見開き。${withHero(k, b.climax)}`, `最後の1枚。${b.endText}`],
  },
  {
    id: 'fourlights', approach: 'still-anime', climax: 'place', onePlace: true, endWithHero: true,
    fit: (k) => yes(k.ex.places.length > 0, 2) + yes(k.ex.timeEnd !== null, 1) + feels(k, 'nostalgic', 'calm', 'sad', 'lonely', 'epic'),
    title: (k) => `同じ${spot(k)}を、4つの光で`,
    line: (k) => `${k.p1.ja}の同じ構図を、光だけ変えて4枚描く。ちがうのは、空の色と、${k.hero.ja}の立つ位置`,
    world: (k) => `${k.p1.ja}ひとつ。${k.time.ja}・${k.timeEnd.ja}・記憶の金色・最後の白、の4つの光`,
    how: () => '同じ絵の、光のちがい',
    openTail: () => 'いちばん暗い1枚から始める',
    chorusLead: () => 'サビで、4枚のうちいちばん明るい絵に変わる。',
    endTail: () => '最初の絵と同じ構図で、光だけがちがう',
    flow: (k, b) => [
      `1枚目の光。${b.open.ja}`, `2枚目の光。手前に${k.prop.short}が加わる`, `3枚目の光。${withHero(k, b.climax)}`, `4枚目の光。${b.endText}`],
  },
  {
    id: 'pullback', approach: 'still-anime', climax: 'prop', endWithHero: false,
    fit: (k) => found(k) * 3 + feels(k, 'cute', 'cool', 'jealous', 'dark', 'happy'),
    title: (k) => (thing(k) ? `${thing(k)}から、引いていく` : 'いちばん小さいものから、引いていく'),
    line: (k) => `${k.prop.ja}の大写しから始め、1枚ごとに少しずつ引いていく。${k.hero.ja}が見え、最後に${k.p1.ja}の全体が見える`,
    world: (k) => `最初は${k.prop.short}しか見えない。引くたびに、そこが${k.p1.ja}だったと分かってくる`,
    how: () => '少しずつ引いていく驚き',
    openTail: (k) => `${k.prop.short}の一部だけを、画面いっぱいに見せる`,
    chorusLead: (k) => `サビで、${k.hero.short}の全身が初めて画面に入る。`,
    endTail: (k) => `いちばん引いた絵で終わる。${k.prop.short}は、小さな点になっている`,
    flow: (k, b) => [
      `${k.prop.short}の大写し。${b.open.ja}`, `引くと、${k.p2.ja}が見える`, `さらに引くと、${withHero(k, b.climax)}`, `全体が見える。${b.endText}`],
  },
  {
    id: 'postcards', approach: 'still-anime', climax: 'place', endWithHero: false,
    fit: (k) => yes(has(k, 'letter', 'traveler', 'depart', 'you', 'lover', 'ship', 'airport'), 3) + feels(k, 'love', 'sad', 'thanks', 'regret'),
    title: (k) => `${spot(k)}からの、出さなかった絵はがき`,
    line: (k) => `${k.hero.ja}が${k.p1.ja}と${k.p2.ja}から送るつもりだった絵はがきを、1枚ずつ机に並べていく`,
    world: (k) => `はがきの中の${k.p1.ja}は明るく、机の上は${k.time.ja}の光。ふたつの明るさのちがいで、距離を見せる`,
    how: () => '送れなかった1枚ずつの景色',
    openTail: () => '机に、裏返しのはがきが重なっている',
    chorusLead: () => 'サビの1枚だけ、絵の中に入りこむ。',
    endTail: () => '冒頭と同じ机。はがきが1枚だけ無くなっている',
    flow: (k, b) => [
      `1枚目のはがき。${b.open.ja}`, `${k.p2.ja}のはがき。すみに${k.prop.short}が描かれている`, `絵の中で、${withHero(k, b.climax)}`, b.endText],
  },
  // ------------------------------------------------------------------ 歌詞グラフィック型
  {
    id: 'wordsinplace', approach: 'lyric-graphic', climax: 'place', endWithHero: false,
    fit: (k) => yes(k.ex.places.length > 0, 3) + feels(k, 'sad', 'nostalgic', 'lonely', 'emo'),
    title: (k) => `言葉が、${spot(k)}に住んでいる`,
    line: (k) => `${k.p1.ja}の空・床・壁の空いた所に、歌詞を短い区切りごとに置いていく。文字は編集で重ね、背景の絵には文字を描かせない`,
    world: (k) => `人のいない${k.p1.ja}と${k.p2.ja}。どの背景にも、言葉を置くための広い余白がある`,
    how: () => '言葉の置き場所',
    openTail: (k) => `広い余白に、${titleOf(k)}がそっと現れる`,
    chorusLead: () => 'サビだけ背景が明るくなり、決め言葉を余白いっぱいに置く。',
    endTail: () => '冒頭と同じ背景に、最後の一行だけが残る',
    flow: (k, b) => [
      b.open.ja, `${k.p2.ja}と${k.prop.short}を背景に、歌詞を小さくすみに置く`, `サビの背景は「${b.climax.ja}」`, b.endText],
  },
  {
    id: 'bigword', approach: 'lyric-graphic', climax: 'mood', onePlace: true, endWithHero: false,
    fit: (k) => feels(k, 'hot', 'happy', 'speed', 'cool', 'angry', 'cute', 'comic') * 1.5 + genreIs(k, 'rock', 'idol', 'edm', 'vocaloid', 'hiphop'),
    title: (k) => `${spot(k)}に、サビの一語だけ大きく`,
    line: (k) => `ふだんの歌詞は小さく寄せておき、サビの決め言葉だけを画面いっぱいに出す。背景は${k.p1.ja}と${k.prop.ja}の2種類にしぼる`,
    world: (k) => `${k.mood.color.ja}の3色まで。${k.p1.ja}と${k.prop.short}を、平らな面に近い形で使う`,
    how: () => '文字の大きさの差',
    openTail: (k) => `${titleOf(k)}を、拍の頭でぱっと出す`,
    chorusLead: () => 'サビの頭で、決め言葉が画面をおおう。',
    endTail: () => '冒頭と同じ背景で、いちばん小さい文字に戻して終わる',
    flow: (k, b) => [
      b.open.ja, `${k.prop.short}の背景に、歌詞を小さく短く`, `背景が大きく動く。「${b.climax.ja}」`, b.endText],
  },
  {
    id: 'readbylight', approach: 'lyric-graphic', climax: 'prop', onePlace: true, endWithHero: false,
    fit: (k) => yes(k.time.id === 'night', 2) + yes(has(k, 'lighthouse', 'lantern', 'flame', 'neon', 'candle', 'lamp', 'moon', 'car'), 3) + feels(k, 'dreamy', 'calm', 'dark', 'sexy') - yes(isDay(k), 20),
    title: (k) => `${spot(k)}を照らす光で、歌詞を読む`,
    line: (k) => `暗い${k.p1.ja}を光がゆっくり横切り、照らされた所の歌詞だけが読める。光が止まるのは、サビの決め言葉の上だけ`,
    world: (k) => `${k.p1.ja}の暗い面と、動く光が1つ。${k.prop.short}は、影の形だけで見せる`,
    how: () => '光の動き',
    openTail: (k) => `光が横切り、${titleOf(k)}が一瞬だけ読める`,
    chorusLead: () => 'サビで光が止まり、言葉の全体が見える。',
    endTail: () => '冒頭と同じ暗さにもどり、光が画面の外へ出ていく',
    flow: (k, b) => [
      b.open.ja, `${k.prop.short}の影の上を、光がゆっくり通る`, `光が止まる。背景は「${b.climax.ja}」`, b.endText],
  },
  // ------------------------------------------------------------------ 抽象型
  {
    id: 'material', approach: 'abstract', climax: 'mood', endWithHero: false,
    fit: (k) => yes(k.ex.places.length > 0, 2) + 1,
    title: (k) => `${spot(k)}を、${mat(k).ja}に変える`,
    line: (k) => `${k.p1.ja}と${k.prop.ja}を、形のない「${mat(k).ja}」に置きかえる。人も物も出さず、動きの速さと量だけで${k.mood.ja}を見せる`,
    world: (k) => `${k.mood.color.ja}。${k.p1.short}の輪郭が、${mat(k).ja}の中に一瞬だけ見える`,
    how: (k) => `${mat(k).ja}の速さと量`,
    openTail: () => '何も無い面に、最初の動きが1つだけ生まれる',
    chorusLead: () => 'サビで、量と明るさを最大にする。',
    endTail: () => '最初の「1つだけ」にもどって消える',
    flow: (k) => [
      `${mat(k).cuts[0].ja}`, `${k.p1.short}の形が、少しずつ見えてくる`, `${mat(k).cuts[1].ja}。画面全体に広がる`, `ほどけて、最初の1つにもどる`],
  },
  {
    id: 'breathing', approach: 'abstract', climax: 'mood', endWithHero: false,
    fit: (k) => feels(k, 'calm', 'dreamy', 'epic', 'sad', 'warm') + genreIs(k, 'lofi', 'classical'),
    title: (k) => `${spot(k)}の色で息をする、${mat(k).ja}`,
    line: (k) => `ひとつの形が、曲の強弱に合わせて息をするように広がって縮む。形は${k.prop.ja}から、色は${k.p1.ja}の${k.time.ja}から取る`,
    world: (k) => `${k.time.ja}の${k.p1.ja}から取った色だけの空間。中心に、${mat(k).ja}でできた形が1つある`,
    how: () => '広がって縮む、呼吸の速さ',
    openTail: () => 'ほとんど止まっているように見える呼吸から始める',
    chorusLead: () => 'サビで、いちばん大きく息を吸う。',
    endTail: () => '最後の息をはいて、最初の大きさにもどる',
    flow: (k) => [
      '小さな呼吸が1つ', `${mat(k).cuts[2].ja}`, `いちばん大きく広がる。${mat(k).cuts[1].ja}`, '最初の大きさにもどる'],
  },
  {
    id: 'pulse', approach: 'abstract', climax: 'mood', endWithHero: false,
    fit: (k) => feels(k, 'speed', 'hot', 'cool', 'happy', 'dark', 'angry', 'comic') * 1.5 + genreIs(k, 'edm', 'metal', 'game', 'hiphop'),
    title: (k) => `拍で生まれる、線だけの${spot(k)}`,
    line: (k) => `1拍に1本ずつ線が増え、サビで${k.p1.ja}の形が完成する。${k.prop.ja}は、くずれる合図として一瞬だけ出す`,
    world: (k) => `黒い面と、${k.mood.color.ja}の線だけ。奥行きは、線の太さのちがいで作る`,
    how: () => '拍ごとに増える線',
    openTail: () => '1拍目に、線が1本だけ走る',
    chorusLead: () => 'サビの頭で、線がつながって形になる。',
    endTail: () => '線が1本ずつ減り、最初の1本で終わる',
    flow: (k) => [
      '線が1本、横に走る', `線が増え、${k.p1.short}の輪郭になる`, `${mat(k).cuts[0].ja}。形が拍ではじける`, '線が1本にもどる'],
  },
  // ------------------------------------------------------------------ ループ型
  {
    id: 'onescene', approach: 'loop', climax: 'place', onePlace: true, endWithHero: true,
    fit: (k) => yes(k.ex.places.length > 0, 2) + feels(k, 'calm', 'warm', 'cute') + 1,
    title: (k) => `ずっと見ていられる、${spot(k)}`,
    line: (k) => `${k.p1.ja}の1場面を作りこみ、${k.hero.ja}と${k.prop.ja}のまわりだけが、小さく動き続ける`,
    world: (k) => `${k.p1.ja}の、箱庭のような1場面。動くのは、光・空気・${k.prop.short}のまわりだけ`,
    how: () => '小さく動き続けるもの',
    openTail: () => '見た瞬間から、もう静かに動いている',
    chorusLead: () => 'サビで、光の色だけが変わる。',
    endTail: () => '最初のコマとつながる形で終わり、どこからでもくり返せる',
    flow: (k, b) => [
      b.open.ja, `${k.prop.short}のまわりの空気が、ゆっくり動く`, `光が変わり、${withHero(k, b.climax)}`, '最初と同じ状態にもどる'],
  },
  {
    id: 'slowhours', approach: 'loop', climax: 'place', onePlace: true, endWithHero: false,
    fit: (k) => yes(k.ex.timeEnd !== null, 3) + yes(k.time.source !== 'fallback', 2) + feels(k, 'nostalgic', 'lonely', 'epic', 'sad'),
    title: (k) => `${spot(k)}に、${k.time.ja}から${k.timeEnd.ja}が来る`,
    line: (k) => `構図は${k.p1.ja}の1枚だけ。曲のあいだに、${k.time.ja}から${k.timeEnd.ja}へ、光だけがゆっくり進む`,
    world: (k) => `動かない${k.p1.ja}と、進み続ける${isIndoor(k.p1) ? '窓の光' : '空'}。${k.prop.short}の影の向きで、時間が分かる`,
    how: () => '影の向きの変化',
    openTail: (k) => `${k.time.ja}の光のまま、何も急がない`,
    chorusLead: (k) => (isIndoor(k.p1) ? 'サビで、窓から入る光の色がいちばん大きく変わる。' : 'サビで、空の色がいちばん大きく変わる。'),
    endTail: (k) => `同じ構図のまま${k.timeEnd.ja}になり、次のくり返しで${k.time.ja}にもどる`,
    flow: (k, b) => [
      `${k.time.ja}。${b.open.ja}`, `${k.prop.short}の影が、少し動く`, `空の色が大きく変わる`, `${k.timeEnd.ja}になる`],
  },
  {
    id: 'moving', approach: 'loop', climax: 'place', onePlace: true, endWithHero: false,
    fit: (k) => yes(has(k, 'highway', 'trainride', 'car', 'motorcycle', 'ship', 'spaceship', 'drive', 'bicycle'), 6) + feels(k, 'speed', 'cool') + genreIs(k, 'synthwave', 'edm'),
    title: (k) => `${spot(k)}を、走り続ける窓`,
    line: (k) => `外の${k.p1.ja}だけが流れ続け、手前の${k.prop.ja}は止まったまま。速さは曲と同じで、最後まで変えない`,
    world: (k) => `${k.p1.ja}と、その手前の静かな空間。流れる光の間かくが、曲の拍になっている`,
    how: () => '流れる光の間かく',
    openTail: () => '最初から同じ速さで流れている',
    chorusLead: () => 'サビで、流れる光の数が増える。',
    endTail: () => '最初の景色が、もう一度流れてきてつながる',
    flow: (k, b) => [
      b.open.ja, `手前の${k.prop.short}に、流れる光が当たる`, `光の数が増え、${withHero(k, b.climax)}`, '最初の景色につながる'],
  },
  {
    id: 'company', approach: 'loop', climax: 'mood', onePlace: true, endWithHero: true,
    fit: (k) => yes(k.hero.creature || (k.other?.creature ?? false), 4) + feels(k, 'cute', 'happy', 'comic', 'love'),
    title: (k) => `${k.hero.short}の、いつもの場所`,
    line: (k) => `${k.p1.ja}のいつもの場所に、${k.hero.ja}がいる。3回のくり返しのたびに、${k.prop.ja}が1つずつ増える`,
    world: (k) => `${k.p1.ja}のすみの、小さな居場所。よく見ると、物が少しずつ増えている`,
    how: () => '気づくと増えている物',
    openTail: (k) => `まだ、${k.prop.short}は1つも無い`,
    chorusLead: () => 'サビの1拍目で、1回だけ大きく動く。',
    endTail: () => '増えた物がふっと消え、最初の画につながる',
    flow: (k, b) => [
      b.open.ja, `${k.prop.short}が1つ増える`, withHero(k, b.climax), '最初の画にもどる'],
  },
]

/** 要になる3つの場面を決める。企画の文と、ショットの1本目・サビ・最後が同じ場面になる */
export function keyBeats(k: SongKit, d: Device): KeyBeats {
  const turn = k.seed + (k.h % 3)
  const abstract = d.approach === 'abstract'
  const toldOpen = k.ex.told.opening
  const openMotif = toldOpen ? matchMotifs(toldOpen).find((m) => m.motif.cuts.length > 0 && m.motif.kind !== 'who') : undefined
  const open: Line = abstract
    ? mat(k).cuts[turn % 3]
    : openMotif ? firstFit(openMotif.motif.cuts, k.time.id, k)
    : firstFit(cutsOf(k.p1.motifs), k.time.id, k, k.seed)

  if (d.tale && k.story) return taleBeats(k, d, open)

  const actLines = k.ex.acts.flatMap((a) => (a.motifs.some((m) => m.big) ? actsOf(a.motifs) : []))
  const calmActs = k.ex.acts.flatMap((a) => actsOf(a.motifs))
  const nonHuman = d.approach === 'lyric-graphic'
  let from: CutLine[] = {
    act: [...actLines, ...calmActs, ...k.mood.peaks],
    place: actsOf(k.p1.motifs),
    prop: [...actsOf(k.prop.motifs), ...actLines],
    mood: k.mood.peaks,
  }[d.climax]
  const told = k.ex.told.chorus
  // 最後の場面が決まっているなら、サビで先に見せてしまわない
  const ending = k.ex.told.ending
  if (d.id === 'stage') from = STAGE_PEAKS
  // 「止まらない」と言いながら、サビで立ち止まらせない
  if (d.id === 'nonstop') {
    // 乗り物があるなら、まず乗っている動きにする
    const riding = [...k.ex.acts, ...k.ex.props, ...k.ex.places].flatMap((f) => f.motifs)
      .filter((m) => ['drive', 'car', 'motorcycle', 'bicycle', 'highway'].includes(m.id))
    const going = [...actsOf(riding), ...from, ...actsOf(k.p1.motifs)]
      .filter((l) => !/止ま|止め|座|腰|動かない|こらえ|閉じ|手を置|しゃがん/.test(l.ja))
    from = going.length > 0 ? going : [{ ja: '速さを上げて、光の中を進む', en: 'picks up speed and moves on through the light' }]
  }
  const last = ending ? toldLine(k, ending).ja : ''
  // 「ともす」で終わる曲なら、サビでは「ともす」以外を選ぶ（最後の1回を取っておく）
  const stem = (last.split('、').pop() ?? '').slice(0, 2)
  let climax: Line = told
    ? toldLine(k, told)
    : firstFit(from.filter((l) => !stem || !l.ja.includes(stem)), k.time.id, k, k.seed, k.mood.peaks[0], true)
  if (abstract) climax = mat(k).cuts[(turn + 1) % 3]
  // 歌詞動画の背景には人を入れないので、感情を物や光で見せるカットにする
  else if (nonHuman) climax = firstFit([...k.mood.cuts, ...cutsOf(k.p1.motifs).slice(1), ...cutsOf(k.prop.motifs)], k.time.id, k, k.seed)

  const end: Line = abstract
    ? mat(k).cuts[turn % 3]
    : ending && !nonHuman
      ? toldLine(k, ending)
      : d.endWithHero
        ? firstFit(endActs(k, d), k.timeEnd.id, k, k.seed + (k.h % 5), undefined, true)
        : firstFit(cutsOf(k.prop.motifs), k.timeEnd.id, k, k.seed + 1, open)
  const endHasHero = !abstract && !nonHuman && (d.endWithHero || Boolean(ending))
  return {
    open, climax, end, endHasHero,
    endText: endHasHero ? withHero(k, end) : end.ja,
    toldEnd: ending && !abstract && !nonHuman ? ending : undefined,
    toldChorus: told && !abstract && !nonHuman ? told : undefined,
  }
}

/** 終わりにふさわしい、静かな動き */
/** 終わり方の文と、最後の動きが食いちがわないように、仕掛けごとに決めておく動き */
const OWN_ENDS: Record<string, Line[]> = {
  waiting: [
    { ja: 'ゆっくり立ち上がり、顔を上げる', en: 'slowly stands up and lifts the face' },
    { ja: '静かに立ち上がって、一歩前へ出る', en: 'quietly stands up and takes one step forward' }],
  nonstop: [
    { ja: '足を止めて、ゆっくり息を整える', en: 'comes to a stop and slowly catches a breath' },
    { ja: '初めて止まり、来たほうをふり返る', en: 'stops for the first time and looks back the way they came' }],
  adventure: [
    { ja: 'やりきった顔で、にっこり笑う', en: 'smiles with a look of a job well done' },
    { ja: '大きくのびをして、満足そうに笑う', en: 'stretches wide and smiles, satisfied' }],
  stage: [
    { ja: '歌い終わって、静かに息をはく', en: 'finishes singing and quietly breathes out' },
    { ja: '最後の音が消えるまで、顔を上げている', en: 'keeps the face lifted until the last note fades' }],
  onenight: [
    { ja: '明るくなった空に、目を細める', en: 'narrows the eyes at the brightening sky' },
    { ja: '空の色を見て、小さく息をはく', en: 'looks at the color of the sky and lets out a small breath' }],
  onemove: [
    { ja: '決めの形のまま、ぴたりと止まる', en: 'freezes in the final pose' }],
  crossing: [
    { ja: '同じ画面の中で、同じほうを見る', en: 'looks in the same direction within the same frame' }],
}
/** 歌うステージの見せ場。走ったり、物を投げたりはしない */
const STAGE_PEAKS: Line[] = [
  { ja: 'サビの一声を、遠くへ届けるように放つ', en: 'throws the first line of the chorus into the distance' },
  { ja: '片手を高く上げて、声を張る', en: 'raises one hand high and lets the voice go' },
  { ja: '目を閉じたまま、いちばん高い声を出す', en: 'reaches the highest note with eyes closed' },
]

function endActs(k: SongKit, d: Device): Line[] {
  if (d.id === 'nonstop' && has(k, 'motorcycle')) return [{ ja: 'バイクを止めて、ゆっくりふり返る', en: 'stops the motorcycle and slowly looks back' }]
  if (d.id === 'nonstop' && has(k, 'car', 'highway')) return [{ ja: '車を止めて、明るくなる空を見る', en: 'stops the car and watches the sky grow light' }]
  const own = OWN_ENDS[d.id]
  if (own) return own
  if (d.leaves) {
    return [
      { ja: '一度だけふり返り、また歩きだす', en: 'looks back once, then walks on' },
      { ja: `${k.p1.short}に背を向けて、歩いていく`, en: `turns away from ${k.p1.en} and walks on` },
      { ja: '空を一度見上げてから、また歩きだす', en: 'looks up at the sky once, then walks on' },
    ]
  }
  return [
    { ja: `${k.p1.short}の真ん中で、ゆっくり顔を上げる`, en: `slowly lifts the face in the middle of ${k.p1.en}` },
    { ja: '一度だけふり返り、また前を向く', en: 'looks back once, then faces forward again' },
    { ja: '光の中で、静かに立っている', en: 'stands quietly in the light' },
    { ja: '小さく息をはいて、笑う', en: 'lets out a small breath and smiles' },
    { ja: 'まっすぐ前を見たまま、動かない', en: 'looks straight ahead and does not move' },
  ]
}

/**
 * 「気づく」「決める」のような心の動きは、そのままでは映せない。見て分かる動作に置きかえる。
 * （先頭が合うものを使う。2つ目の動作は、明るい曲のとき）
 */
const INNER: [RegExp, Line, Line?][] = [
  [/(気づ|気付|分か|わか|知)[^、]{0,5}$/, { ja: 'はっと顔を上げて、動きを止める', en: 'looks up with a start and goes still' },
    { ja: 'はっと顔を上げて、うれしそうに笑う', en: 'looks up with a start and smiles with joy' }],
  [/(決め|決意|誓|覚悟)[^、]{0,5}$/, { ja: '小さくうなずいて、まっすぐ前を見る', en: 'gives a small nod and looks straight ahead' }],
  [/(許|受け入れ|認め)[^、]{0,6}$/, { ja: '肩の力をぬいて、ゆっくりうなずく', en: 'lets the shoulders relax and slowly nods' }],
  [/(あきらめ|諦め)[^、]{0,5}$/, { ja: 'のばしかけた手を、ゆっくり下ろす', en: 'slowly lowers the hand that was reaching out' }],
  [/(思う|思え|思い|感じ|願|信じ|祈)[^、]{0,4}$/, { ja: '胸に片手を当てて、静かに目を閉じる', en: 'places one hand on the chest and quietly closes the eyes' }],
  [/(に|く)なる$/, { ja: 'ゆっくり顔を上げて、一歩前へ出る', en: 'slowly lifts the face and takes one step forward' }],
]
const BRIGHT = new Set(['happy', 'cute', 'comic', 'warm', 'hope', 'thanks', 'love'])

/** 「爆発する」「温かい気持ちになる」「静かに」。曲の流れを言う言葉を、見て分かる動きにする */
function flowLine(text: string): Line | null {
  const { clauses } = parseStory(text.trim())
  const c = clauses[clauses.length - 1]
  return clauses.length === 1 && c.def?.show && /^(swell|brighten|calm)$/.test(c.def.id) && !c.args.some((a) => a.kind === 'who') ? c.def.show : null
}

/** 「刀を鞘におさめて歩き去る」のように、主語を足すだけで1カットの文になるなら、その文を返す */
function plainAction(k: SongKit, text: string): string | null {
  const names = ['主人公', '自分', k.hero.short, k.hero.ja].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const body = text.trim().replace(new RegExp(`^(${names})(が|は|も)[、,]?`), '').replace(/^(自分で|自ら)、?/, '')
    .replace(/(ところ|場面|シーン)(で終わる|で終わり|を見せる)?$/, '')
  // ほかの主語が入っている文（「光が消える」）に、主役の名前を足すと壊れる
  if (body.length < 4 || body.length > 32 || /は(?=[、一-龯ァ-ヴ])|が(?![るりっんられき])/.test(body)) return null
  return /(る|く|う|つ|ぬ|む|ぶ|す|ぐ)$/.test(body) && !/(になる|くなる|がある|である)$/.test(body) ? body : null
}

/**
 * 説明に書かれた場面（「最後に自分が灯りをともす側になる」）を1カットにする。
 * 書いてあることと逆の動きを見せないよう、辞書の動作は、文がほぼその動作だけのときに使う。
 * そのほかは書かれた文を優先し、英語には訳さずに引用して渡す。
 */
function toldLine(k: SongKit, text: string): Line {
  const flow = flowLine(text)
  if (flow) return flow
  const plain = plainAction(k, text)
  const act = matchMotifs(text).filter((m) => m.motif.kind === 'act' && m.motif.acts.length > 0 && !m.absent).pop()
  const line = act ? firstFit(act.motif.acts, k.timeEnd.id, k, 0, undefined) : null
  const short = act !== undefined && plain !== null && plain.length - act.word.length <= 5
  if (line && (short || (plain === null && !INNER.slice(0, -1).some(([re]) => re.test(text))))) return { ja: line.ja, en: line.en }
  const inner = INNER.find(([re]) => re.test(text.trim()))
  if (inner) return inner[2] && BRIGHT.has(k.mood.id) ? inner[2] : inner[1]
  if (plain) return { ja: plain, en: `does exactly this: “${plain}”` }
  return { ja: `「${text}」の場面`, en: `the moment described as “${text}”` }
}

/** 曲に合う順に並べる。同じ点のときは曲ごとの種で決める */
export function rankDevices(k: SongKit, approach: MvApproach): Device[] {
  // 話が読めた曲は、その話を見せる仕掛けだけから選ぶ
  return (k.story ? TALES : DEVICES).filter((d) => d.approach === approach && (!d.tale || d.fit(k) > -50))
    .map((d) => ({ d, score: d.fit(k) * 10 + (hashText(`${k.h}:${d.id}`) % 32) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.d)
}

export function deviceById(id: string | undefined): Device | undefined {
  return DEVICES.find((d) => d.id === id) ?? taleById(id)
}

/** 昔の場面に使う光 */
export const MEMORY_LIGHT: Line = { ja: '記憶の中の、金色の光', en: 'golden light, as in a memory' }
export const lightOf = (id: keyof typeof TIMES): Line => TIMES[id].light
