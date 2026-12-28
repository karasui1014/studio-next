import type { Option, Source } from './cutting'
import type { Device } from './devices'
import type { Found } from './extract'
import type { CutLine, Motif } from './motifs'
import { isIndoor, type SongKit } from './songKit'
import type { Story, StoryCut, StoryEvent } from './story/story'

/**
 * 話が読み取れた曲の、1カットごとの候補。
 * 書いてあるできごとと、その前・あいだ・あとの動きを先に使い、
 * 足りない所だけを「書いてある場所」「書いてある物」「天気と時刻」で埋める。
 * 書いていない小物や動物（室外機の猫・砂時計など）は、ここでは候補に入れない。
 */
export type Phase = 'before' | 'core' | 'after' | 'still'

export interface TaleSlot {
  k: SongKit
  d: Device
  story: Story
  phase: Phase
  human: boolean
  /** 次の人物カットが、最初の見せ場か */
  leadIn: boolean
  /** 曲の終わりに近いか。最後のできごとの前ぶれは、ここから先だけに置く */
  late: boolean
  /** 2番か。「2つの視点」の企画では、2番を相手の側から見せる */
  side: 'hero' | 'other'
  place: Found
  /** 人を出さない企画（歌詞グラフィック）か */
  noHuman: boolean
  /** その文を、もう見せたか。書いてある順に見せるために使う */
  shown?: (ja: string) => boolean
}

/**
 * 話のいまの場所。人のいない画も、そのとき話が起きている場所で撮る。
 * 見せ場の場所だけで埋めると、教室の話のあいだに海が映ったり、その逆になったりする。
 */
export function stageOf(s: Story, phase: Phase, shown: (ja: string) => boolean): Found | null {
  if (phase === 'core') return s.core.place
  const mine = s.events.filter((e) => !e.past && !e.inside && e !== s.core && e.place && (phase === 'before' ? e.start < s.core.start : e.start > s.core.start && (e !== s.end || shown(e.ja))))
  const done = mine.filter((e) => shown(e.ja))
  return (done[done.length - 1] ?? (phase === 'before' ? mine[0] : null))?.place ?? s.core.place
}

/** できごとが、どこに置かれるものか */
function phaseOfEvent(e: StoryEvent, s: Story): Phase {
  if (e.past) return 'still'
  return e.start < s.core.start ? 'before' : 'after'
}

const NEAR: Record<Phase, Record<Phase, number>> = {
  before: { before: 1, core: 0.35, after: 0.2, still: 0.45 },
  core: { before: 0.1, core: 1, after: 0.55, still: 0.2 },
  after: { before: 0, core: 0.6, after: 1, still: 0.55 },
  still: { before: 0.4, core: 0.4, after: 0.6, still: 1.2 },
}

export function storyOptions(o: TaleSlot): Option[] {
  const { k, d, story: s, phase, human } = o
  const out: Option[] = []
  const push = (c: StoryCut, e: StoryEvent, weight: number, source: Source = 'act') => {
    if ((c.cast.length > 0) !== human) return
    const bySide = d.id === 'tale-sides' && phase !== 'core' && k.other && c.cast.length === 1
      ? (c.cast[0] === k.other) === (o.side === 'other') ? 1.6 : -1.2 : 0
    out.push({
      line: c, source, weight: weight + bySide, motif: e.thing?.motifs[0], cast: c.cast, also: c.also, many: c.many,
      place: e.place ?? (e.past ? k.p1 : null), past: e.past, told: c === e,
    })
  }
  let order = 0
  // 書いてある順に見せる。まだ見せていない場面より先のことは、候補に入れない。
  // 見せ場の前の区間（イントロ・1番）では、見せ場よりあとの場面を出さない。「別れる」の前に「列車に乗る」が映ると、別の話になるため
  const mid = s.events.filter((e) => e !== s.core && e !== s.end && !e.past)
  // 「返事が届く」のように人の出ない場面も、人の場面と同じ列で待つ。曲の終わりに近いのに残っているものだけ、先に進める
  const waiting = (after: boolean) => mid.find((e) => (e.start > s.core.start) === after && (!o.late || (e.cast.length > 0) === human) && !(o.shown?.(e.ja) ?? true))
  const tooEarly = (e: StoryEvent): boolean => {
    if (e.past || e === s.core || e === s.end) return false
    const after = e.start > s.core.start
    if (after && phase === 'before') return true
    const next = waiting(after)
    return next !== undefined && e.start > next.start
  }
  for (const e of s.events) {
    if (tooEarly(e)) continue
    const near = NEAR[phase][e === s.core ? 'core' : e === s.end ? 'after' : phaseOfEvent(e, s)]
    if (e !== s.core && e !== s.end) {
      // 書かれた動きは、順番どおりに、必ず1回は使う
      push(e, e, (e.trigger && o.leadIn && e.start < s.core.start ? 11 : 4 + near * 3) - order++ * 0.25)
    }
    // 「最後は二人で踊る」の手前の動きを、まだ追いかけている所で見せない
    if (e === s.end && !o.late) continue
    const alts = e === s.end ? 0.6 : 1
    for (const [i, c] of e.before.entries()) push(c, e, (e === s.core ? (phase === 'before' ? 5 : 1.6) : e === s.end ? (phase === 'after' ? 4 : 1) : near < 0.3 ? 0.4 : 1.8 + near * 1.6) - i * 0.3)
    for (const [i, c] of e.alts.entries()) push(c, e, (near < 0.3 ? 1.2 : 2.2 + near * 2.6) * alts - i * 0.2)
    for (const [i, c] of e.after.entries()) push(c, e, (e === s.core ? (phase === 'after' ? 4.4 : 1) : 1.4 + near * 1.6) * alts - i * 0.3)
  }
  // 「置く」が見せ場の話で、その手前に、もう置いている画を出さない
  // 土に生えている花の話に、花びんや花束を出さない
  const growing = s.events.some((e) => /^(water|bloom|raise)$/.test(e.def?.id ?? ''))
  // 「雨が上がり、虹がかかる」。まだ起きていない景色を、天気や物の画で先に見せない
  const ahead = phase === 'before' ? s.events.filter((e) => e.start >= s.core.start && e.cast.length === 0 && e.thing && e.plain.length >= 2) : []
  const spoils = (line: CutLine) => ahead.some((e) => line.ja.includes(e.thing?.short ?? '\u0000') && line.ja.endsWith(e.plain)) || (growing && /花びん|花瓶|花束|花を一輪|テーブル/.test(line.ja)) || phase === 'before' && s.core.cast.length > 0 && s.core.plain.length >= 2 && line.ja.endsWith(s.core.plain)
  const add = (motifs: Motif[], key: 'cuts' | 'acts', source: Source, weight: number, common = false, place: Found | null = null) => {
    for (const m of motifs) {
      if (m.id.startsWith('free')) continue
      for (const line of m[key]) if (!spoils(line)) out.push({ line, source, weight, motif: m, common, place, ...(human ? { cast: [k.hero] } : {}) })
    }
  }
  const { place } = o
  if (human) {
    // ここから先は埋め草。主役だけの、小さな動きにする
    add(place.motifs, 'acts', 'place', 2.4, false, place)
    // なくした物を、なくす前のように手に持たせない
    const lost = new Set(s.events.filter((e) => /^(lose|missed|steal|throw|give|break|burn)$/.test(e.def?.id ?? '')).flatMap((e) => e.thing?.motifs.map((m) => m.id) ?? []))
    for (const p of k.props.slice(0, 4)) if (!p.motifs.some((m) => lost.has(m.id))) add(p.motifs, 'acts', 'prop', 1.9)
    // 別れや、なくした物の話で、急に笑わせない
    const sad = s.events.some((e) => /^(part|lose|cry|missed|passaway|vanish)$/.test(e.def?.id ?? ''))
    for (const m of [k.mood, k.mood2]) for (const line of (m ? (phase === 'core' ? m.peaks : m.acts) : []).filter((l) => !(sad && /笑/.test(l.ja)) && !(isIndoor(place) && /外の空気/.test(l.ja)))) out.push({ line, source: 'mood', weight: 1.7, cast: [k.hero] })
    for (const line of quietActs(place)) out.push({ line, source: 'mood', weight: 1.5, cast: [k.hero], place })
    if (d.id === 'tale-sides' && o.side === 'other' && k.other && !k.other.gone) {
      for (const line of quietActs(place)) out.push({ line, source: 'other', weight: 2.6, cast: [k.other], place })
    }
    return out
  }
  const witness = d.id === 'tale-witness' ? 1.4 : 0
  add(place.motifs, 'cuts', 'place', 3, false, place)
  for (const [i, p] of k.props.slice(0, 5).entries()) add(p.motifs, 'cuts', 'prop', 3 + witness - i * 0.3)
  for (const n of k.ex.nature.slice(0, 3)) add(n.motifs, 'cuts', 'nature', 2.7)
  for (const line of emptyCuts(place)) out.push({ line, source: 'place', weight: 2.2, place })
  // どこにでもある光と影だけの画。書いていない物を足さずに、同じ画のくり返しを減らす
  for (const line of someOf(isIndoor(place) ? LIGHT_IN : LIGHT_OUT.filter((l) => !(/地面/.test(l.ja) && /海|湖|川|空|船|舟|宇宙|雲/.test(place.ja))), k.h % 97)) out.push({ line, source: 'place', weight: 1.6, place })
  for (const e of s.events) {
    const t = e.thing
    if (!t || e.cast.length === 0 || e.def?.inner || k.props.some((p) => t.ja.includes(p.short)) || s.cast.some((c) => t.ja.includes(c.word)) || t.motifs[0]?.kind === 'place' || t.motifs[0]?.kind === 'nature' || /(空|海|風|道|雲|光|夢|別れ|さよなら|返事|地球|名前|言葉|年|歌|声|髪)$/.test(t.short)) continue
    // 映像の辞書に無い物も、書いてある物なら映せる
    out.push({ line: { ja: `${t.short}に、光がゆっくり当たる`, en: `light slowly falls on ${t.en}` }, source: 'prop', weight: 2.8, motif: t.motifs[0], place: e.place })
  }
  return out
}

/** どの場所でもできる、物を使わない動き */
const quietActs = (p: Found): CutLine[] => [
  { ja: `${p.short}を、ゆっくり見わたす`, en: `slowly looks around ${bare(p.en)}` },
  { ja: '目を閉じて、息をととのえる', en: 'closes the eyes and steadies the breath' },
  { ja: '一歩だけ、前へ出る', en: 'takes a single step forward' },
  { ja: '光のほうへ、ゆっくり顔を向ける', en: 'slowly turns the face toward the light' },
]
/** その場所にあるもの（光・影・空気）だけの画 */
const emptyCuts = (p: Found): CutLine[] => [
  { ja: `${p.short}を、光の筋がゆっくり横切る`, en: `a streak of light slowly crosses ${bare(p.en)}` },
  { ja: `人のいない${p.short.replace(/の中$/, '')}に、影がのびていく`, en: `shadows stretch across the empty ${bare(p.en).replace(/^the /, '')}` },
  { ja: `${p.short.replace(/の中$/, '')}の空気の中を、細かいちりが光って流れる`, en: `fine dust drifts and glints in the air of ${bare(p.en)}` },
]
/** どの曲にも同じ景色が並ばないように、曲ごとに3つだけ選ぶ */
const LIGHT_IN: CutLine[] = [
  { ja: '床の上を、光がゆっくり動いていく', en: 'a patch of light slowly moves across the floor' },
  { ja: '壁に、うすい影がゆっくりのびる', en: 'a faint shadow slowly stretches along the wall' },
  { ja: '暗がりの中に、光の当たる所がひとつ残る', en: 'one lit spot remains in the dark' },
  { ja: '天井の近くを、光が静かに流れる', en: 'light quietly drifts near the ceiling' },
  { ja: '手前がぼけて、奥の明るい所だけが見える', en: 'the foreground blurs and only the bright spot in the back stays clear' },
  { ja: '光が弱まり、物の形だけがうかび上がる', en: 'the light dims until only the outlines of things stand out' },
]
const LIGHT_OUT: CutLine[] = [
  { ja: '地面に、長い影がのびている', en: 'a long shadow stretches over the ground' },
  { ja: '風が通って、影の形がゆれる', en: 'wind passes and the shapes of the shadows sway' },
  { ja: '遠くの景色が、うすくかすんで見える', en: 'the distant scenery looks faint and hazy' },
  { ja: '足もとの地面を、光がゆっくり流れていく', en: 'light slowly drifts over the ground at our feet' },
  { ja: '光と影の境目が、ゆっくり動いていく', en: 'the edge between light and shadow slowly moves' },
  { ja: '手前がぼけて、奥の明るい所だけが見える', en: 'the foreground blurs and only the bright spot in the back stays clear' },
]
const someOf = (list: CutLine[], seed: number): CutLine[] => [0, 2, 5].map((n) => list[(seed + n) % list.length])
const bare = (en: string) => en.replace(/^(inside|on top of|under|in front of|beside|beyond|deep in|at the edge of|in the middle of|on|in|at|along|by) /, '').replace(/^a (?=deck|ship)/, 'the ')
