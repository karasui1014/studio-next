import { extractSong, hashText, TIMES, type CastMember, type Extraction, type Found, type TimeSetting } from './extract'
import { motifById, type CutLine, type Line, type Material, type Motif, type TimeOfDay } from './motifs'
import type { Mood } from './moods'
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
}

/** 時刻が進んだ先の時間帯 */
const NEXT_TIME: Record<TimeOfDay, TimeOfDay> = {
  dawn: 'morning', morning: 'noon', noon: 'dusk', dusk: 'night', night: 'dawn',
}

const OUTSIDE = ['road', 'riverside', 'veranda', 'footbridge']
const INSIDE = ['room', 'window', 'stairs', 'road']
const FANTASY = ['dreamland', 'ruins', 'stairs', 'deepforest']
const SPACE = ['spaceship', 'moonland', 'tunnel']
const KIDS = ['meadow', 'village', 'forest', 'park']
const INDOOR_IDS = new Set(['bakery', 'trainride', 'spaceship', 'nightbus', 'bus', 'dorm', 'bath', 'market', 'basement', 'jail', 'schoolfest', 'schooltrip', 'room', 'kitchen', 'window', 'attic', 'hotel', 'hospital', 'office', 'classroom', 'library', 'cafe', 'bar', 'karaoke', 'theater', 'livehouse', 'club', 'agency', 'laundromat', 'musicroom', 'museum', 'lab', 'elevator', 'restaurant', 'bakery'])
const OUTDOOR_PROPS = new Set(['umbrella', 'bicycle', 'car', 'motorcycle', 'leaf', 'streetlamp', 'rails', 'bubble', 'waves', 'airplane', 'smallboat'])
const SPACE_IDS = new Set(['space', 'moonland', 'mars', 'spaceship', 'futurecity', 'sunkencity', 'virtual'])
const FANTASY_IDS = new Set(['dreamland', 'castle', 'abovecloud', 'underwater', 'deepforest', 'maze', 'mansion', 'cave'])

/** 屋根のある場所か。場面に合わない小物（屋上の机、部屋の波）を避けるために見る */
export const isIndoor = (p: Found): boolean => p.motifs.some((m) => INDOOR_IDS.has(m.id))

/** その言葉が出たら、まず思いつく場所。説明に場所が無いときだけ使う */
const SCENE_OF: Record<string, string[]> = {
  sakura: ['park', 'riverside', 'road'], schoolgirl: ['classroom', 'schoolyard'], student: ['classroom', 'schoolyard', 'riverside'],
  graduation: ['classroom', 'schoolyard'], worker: ['office', 'station', 'footbridge'], scarf: ['station', 'park', 'bridge'],
  depart: ['station', 'platform', 'busstop'], drive: ['highway', 'road'], car: ['highway', 'road', 'parking'], motorcycle: ['highway', 'tunnel', 'road'],
  bicycle: ['riverside', 'road'], cook: ['kitchen', 'restaurant'], sleep: ['room', 'window'], dancer: ['club', 'rooftop'], idol: ['livehouse', 'rooftop'],
  band: ['livehouse', 'rooftop'], stars: ['mountain', 'meadow', 'rooftop'], moon: ['rooftop', 'veranda', 'lake'], fireworks: ['riverside', 'rooftop', 'festival'],
  bride: ['church', 'garden'], baby: ['room', 'park'], chef: ['kitchen', 'restaurant'], nurse: ['hospital'], detective: ['agency', 'alley'],
  bury: ['garden', 'park'], confess: ['rooftop', 'riverside', 'schoolyard'], practice: ['musicroom', 'riverside', 'room'], fishing: ['breakwater', 'riverside', 'lake'],
  clean: ['room', 'stairs'], florist: ['shotengai', 'garden'], bartender: ['bar'], farmer: ['ricefield', 'meadow'], carpenter: ['factory', 'village'],
  police: ['city', 'crossing'], photographer: ['riverside', 'footbridge'], king: ['castle'], nightworker: ['downtown', 'bar'], loner: ['room', 'window'],
  lipstick: ['room', 'hotel'], calendar: ['room', 'kitchen'], icecream: ['beach', 'park', 'konbini'], snow: ['park', 'station', 'snowfield'], rain: ['busstop', 'crossing', 'alley'],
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
  const ex = extractSong(input)
  const seed = input.seed
  const h = hashText([
    input.title, input.description, input.genre, input.mood, input.lyrics, input.characters, input.stage, input.mode,
  ].join('\u0001'))
  const usable = (id: string) => {
    const m = motifById(id)
    return m !== undefined && !(input.motifOff ?? []).includes(id) && !ex.isAvoided(m.ja)
      && !m.keys.some((k) => k.length >= 2 && ex.isAvoided(k))
  }
  const choose = (ids: string[], n: number, kind: 'place' | 'prop' = 'place'): string => {
    const open = ids.filter(usable)
    // 避けたい表現が多くて何も残らないときも止まらないように、どこにでもある物を最後の控えにする
    const last = kind === 'prop' ? ['lamp', 'clock', 'letter', 'door'] : ['road', 'room', 'window']
    return at(open.length > 0 ? open : last.filter(usable).length > 0 ? last.filter(usable) : last, n)
  }

  // 場所が書かれていないときは、拾ったものの近くから選ぶ（桜の曲なら桜の道や公園）。それも無ければジャンルから
  const hinted = [...ex.nature, ...ex.acts, ...ex.props, ...ex.hero.motifs.map((m) => ({ motifs: [m] }))]
    .flatMap((f) => f.motifs).flatMap((m) => [...m.near, ...(SCENE_OF[m.id] ?? [])]).filter((id) => motifById(id)?.kind === 'place')
  const p1 = ex.places[0] ?? fallbackFound(choose(hinted.length > 0 ? hinted : ex.genre.places, h + seed))
  const p2 = ex.places.find((p) => p.id !== p1.id)
    ?? fallbackFound(choose(contrastPlaces(p1, ex).filter((id) => id !== p1.id), (h >>> 3) + seed))
  // 小道具が無いときは、まず場所のそばにありそうな物から選ぶ（駅なら時計、喫茶店ならコーヒー）
  const nearProps = p1.motifs.flatMap((m) => m.near).filter((id) => motifById(id)?.kind === 'prop')
  // 部屋の中の曲に、仮の「傘」や「自転車」を持ちこまない
  const spare = [...nearProps, ...ex.genre.props.filter((id) => (!isIndoor(p1) || !OUTDOOR_PROPS.has(id)) && (id !== 'umbrella' || ex.weather === 'rain'))]
  const prop = ex.props[0] ?? fallbackFound(choose(spare, (h >>> 5) + seed, 'prop'))
  // 曲の中に物が見つかっているときは、ジャンルの物を足さない。書いていない物が急に映ると、別の話に見える
  const spare2 = ex.props.length > 0 ? [...nearProps, ...prop.motifs.flatMap((m) => m.near).filter((id) => motifById(id)?.kind === 'prop')] : spare
  const prop2 = ex.props.find((p) => p.id !== prop.id)
    ?? fallbackFound(choose([...spare2, 'clock', 'lamp'].filter((id) => id !== prop.id), (h >>> 7) + seed, 'prop'))

  const other = ex.others[0] ?? null
  // 場所を仮に置いたときは、その場所に合う時間にする（ネオン街なら夜）
  const own = /終電|花火|星空|流れ星/.test(input.description) ? 'night' as const
    : ex.places.length === 0 ? p1.motifs.find((m) => m.time)?.time : undefined
  const time: TimeSetting = ex.time.source === 'fallback' && own ? { ...TIMES[own], id: own, source: 'fallback', word: '' } : ex.time
  const timeEnd: TimeSetting = ex.timeEnd
    ?? { ...TIMES[NEXT_TIME[time.id]], id: NEXT_TIME[time.id], source: 'fallback', word: '' }
  const material = ([...ex.places, ...ex.props, ...ex.nature].flatMap((f) => f.motifs).find((m) => m.material)
    ?? prop.motifs[0])?.material ?? 'light'

  return {
    input, ex, h, seed,
    hero: ex.hero, other, p1, p2, places: ex.places.length > 0 ? ex.places : [p1],
    prop, prop2, props: ex.props, mood: ex.moods[0], mood2: ex.moods[1] ?? null,
    time, timeEnd, material, excerpt: excerptOf(input.description),
    listener: input.audience.trim() || (ex.genre.id === 'kids' ? '小さな子どもと、いっしょに見る大人' : ex.moods[0].listener),
  }
}

/** その時間・天気の場面で使ってよい文か */
/** その時間帯に見えるはずのない光。夜の祭りに「夕日」が差しこまないようにする */
export const offHours = (ja: string, time: TimeOfDay): boolean => {
  if (time === 'night') return /夕日|夕焼け|朝の|朝日|朝焼け|午後|日ざし|木もれ日|青空|影が足もと/.test(ja)
  if (time === 'dusk') return /朝の|朝日|朝焼け|星|月が|月の|深夜|夜/.test(ja)
  return /夕日|夕焼け|星|月が|月の|深夜|夜の|ネオン|街灯/.test(ja)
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
export function firstFit(lines: CutLine[], time: TimeOfDay, k: SongKit, skip = 0, spare?: Line): Line {
  const ok = lines.filter((l) => fits(l, time, k))
  if (ok.length === 0) return spare ?? { ja: `${k.p1.short}に、光がゆっくり差していく`, en: `light slowly moves across ${k.p1.en}` }
  return at(ok, skip)
}
