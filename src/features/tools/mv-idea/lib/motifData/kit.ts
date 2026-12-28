/**
 * 「映像の素（モチーフ）」の型と、辞書を短く書くための道具。
 *
 * 1つの言葉につき、日本語と英語の両方で「そのまま1カットになる文」を持たせる。
 * 名前だけを差し込むと「主人公1名がコーヒーの湯気が立つ」のような壊れた文になるので、
 *  - cuts … 人が映らないカット。主語まで入った完全な文（「灯台の光が、海をひと回りする」）
 *  - acts … 人の動作。主語を抜いた述語（「らせん階段を上っていく」）
 * に分けて持ち、つなぐ側は主語を足すだけにする。
 */

/** 日本語と英語の組 */
export interface Line {
  ja: string
  en: string
}

export type MotifKind = 'place' | 'prop' | 'who' | 'nature' | 'time' | 'act'

/** 時間帯・天気の条件。条件に合わない場面では使わない（昼の場面に夜のカットを混ぜない） */
export type CutCondition = 'night' | 'day' | 'rain' | 'snow'

export interface CutLine extends Line {
  when?: CutCondition
}

/** 1日の中の時間帯 */
export type TimeOfDay = 'dawn' | 'morning' | 'noon' | 'dusk' | 'night'

/** 抽象的な映像に置きかえるときの素材 */
export type Material =
  | 'light' | 'water' | 'fire' | 'grain' | 'paper' | 'glass' | 'metal'
  | 'plant' | 'sky' | 'smoke' | 'thread' | 'grid' | 'sound'

export interface Motif {
  id: string
  kind: MotifKind
  ja: string
  en: string
  /** 見つける言葉。長いものから先に当てる */
  keys: string[]
  cuts: CutLine[]
  acts: CutLine[]
  /** この言葉が出たら、まず考える時間帯 */
  time?: TimeOfDay
  /** 雨や雪の場面になる言葉 */
  weather?: 'rain' | 'snow'
  material?: Material
  /** 場所の近くにあって自然なもの（辞書の id）。カットが足りないときの「連想」に使う */
  near: string[]
  /** 人物の見た目の決め打ち（制服など） */
  look?: Line
  /** 人ではない登場人物（猫・ロボットなど） */
  creature?: boolean
  /** 家族や恋人など、主役よりも「相手」になりやすい人 */
  partner?: boolean
  /** もともと複数の人（親子・バンドなど） */
  plural?: boolean
  /** 激しい・大きい動き。サビで優先する */
  big?: boolean
}

export interface MotifOptions {
  time?: TimeOfDay
  weather?: 'rain' | 'snow'
  mat?: Material
  near?: string
  look?: string
  creature?: boolean
  partner?: boolean
  plural?: boolean
  big?: boolean
}

const CONDITIONS: Record<string, CutCondition> = { n: 'night', d: 'day', r: 'rain', w: 'snow' }

/** 「n:日本語|English」を読む。先頭の n: d: r: w: は、夜・昼・雨・雪の場面だけで使う印 */
export function parseLine(source: string): CutLine {
  const cond = source.match(/^([ndrw]):/)
  const body = cond ? source.slice(2) : source
  const at = body.indexOf('|')
  const line: CutLine = { ja: body.slice(0, at), en: body.slice(at + 1) }
  if (cond) line.when = CONDITIONS[cond[1]]
  return line
}

export function motif(
  kind: MotifKind,
  id: string,
  ja: string,
  en: string,
  keys: string,
  cuts: string[],
  acts: string[] = [],
  o: MotifOptions = {},
): Motif {
  return {
    id,
    kind,
    ja,
    en,
    // 英語の「old man」のように空白をふくむ言葉は、old_man と書く
    keys: keys.split(' ').map((k) => k.replace(/_/g, ' ')),
    cuts: cuts.map(parseLine),
    acts: acts.map(parseLine),
    near: o.near ? o.near.split(' ') : [],
    time: o.time,
    weather: o.weather,
    material: o.mat,
    look: o.look ? parseLine(o.look) : undefined,
    creature: o.creature,
    partner: o.partner,
    plural: o.plural,
    big: o.big,
  }
}
