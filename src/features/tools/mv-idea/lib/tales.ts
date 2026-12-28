import type { Device, KeyBeats } from './devices'
import { hashText, type CastMember, type Found } from './extract'
import type { Line } from './motifs'
import type { SongKit } from './songKit'
import { sentenceOf, type Story, type StoryCut, type StoryEvent } from './story/story'

/**
 * 話が読み取れた曲のための、企画の「仕掛け」。
 * どの案にも、書いてあるできごと（だれが・だれを・どうする）を必ず入れる。
 * 案どうしの違いは「同じ話を、どう見せるか」に置く。
 */

const story = (k: SongKit): Story => k.story as Story
const vary = (k: SongKit, id: string, ...titles: string[]) => titles[hashText(`${k.h}:${k.seed}:${id}`) % titles.length]

const doing = (e: StoryEvent) => e.said
const names = (list: CastMember[]) => list.map((c) => c.short).join('と')
/** 相手が、画面に出してよい人か */
export const partner = (k: SongKit): CastMember | null => {
  const s = story(k)
  return s.other && !s.other.gone && s.events.some((e) => !e.past && (e.cast.includes(s.other as CastMember) || e.to === s.other)) ? s.other : null
}

const pairName = (k: SongKit) => (partner(k) ? `${k.hero.short}と${partner(k)?.short}` : k.hero.short)
/** できごとを短く。「怪盗を追いかける」。景色が核の話では、きっかけの動き（「スノードームをのぞく」） */
const brief = (k: SongKit): string => {
  const { core, journey, events } = story(k)
  if (journey) return `${journey.from.short.replace(/の上$/, '')}から${journey.to.short}へ`
  const act = core.cast.length > 0 ? core : events.find((e) => e.trigger && e.cast.length > 0) ?? events.find((e) => e.cast.length > 0 && !e.past && e.def?.rel)
  if (!act) return ''
  // 「会う」だけでは、どの曲の話か分からない。「夢の中で会う」まで言う
  const said = act.said.length <= 4 ? `${act.where}${act.said}` : act.said
  return said.length <= 14 ? said : act.said.length <= 14 ? act.said : ''
}
/** 「怪盗を追いかける探偵」。長くなるときは、出てくる人の名前だけ */
const doer = (k: SongKit): string => {
  const { core, journey } = story(k)
  const who = names(core.cast) || k.hero.short
  if (journey) return `${journey.to.short}をめざす${who}`
  return brief(k) && `${brief(k)}${who}`.length <= 20 ? `${brief(k)}${who}` : pairName(k)
}

/** 題のもと。長い言い回しは、題が2行にならないように短くする */
function headline(k: SongKit): string[] {
  const s = story(k)
  const c = s.core
  const who = names(c.cast) || k.hero.short
  const act = doing(c)
  const seen = c.cast.length === 0
  const out: string[] = []
  if (seen) {
    const trigger = s.events.find((e) => e.trigger && e.start < c.start)
    if (trigger?.thing) out.push(`${trigger.thing.short}をのぞいた、${k.hero.short}`.replace('をのぞいた', trigger.def?.id === 'peek' ? 'をのぞいた' : 'と'))
    if (c.thing) out.push(`${c.thing.ja}`)
    out.push(act.length <= 20 ? act : `${c.thing?.short ?? k.hero.short}が見える`)
  } else if (s.journey) {
    out.push(`${s.journey.to.ja}へ`, `${s.journey.from.short.replace(/の上$/, '')}から${s.journey.to.short}へ、${who}の旅`)
  } else {
    if (`${act}${who}`.length <= 22) out.push(`${act}、${who}`)
    if (c.place && !act.includes(c.place.short) && `${c.place.short}で、${act}`.length <= 22) out.push(`${c.place.short}で、${act}`)
    if (s.end && s.end.marker === 'end' && s.end.said.length <= 14) out.push(`${s.end.said}まで`)
    if (out.length === 0) out.push(`${who}と、${c.thing?.short ?? c.place?.short ?? s.other?.short ?? '一曲ぶんの話'}`)
  }
  return out
}
const plainTitle = (k: SongKit, id: string) => { const list = headline(k); return list[hashText(`${k.h}:${k.seed}:${id}`) % list.length] }

/** 話に出てくる物。題や見せ場の象徴に使う。仮に置いた物は使わない */
export function symbolOf(k: SongKit): { ja: string; short: string; en: string } | null {
  const s = story(k)
  const own = [s.core, ...s.events].map((e) => e.thing).find((t) => t && !s.cast.some((c) => t.ja.includes(c.word)))
  const p = k.props[0]
  // 小さく置いて映せる物だけ。景色や乗り物は「見ていた」にしない
  if (own && k.props.some((x) => x.short === own.short || own.ja.includes(x.short))) return own
  return p ?? own ?? null
}
const where = (k: SongKit) => (story(k).journey ? `${story(k).journey?.from.ja}から${story(k).journey?.to.ja}まで` : k.p2.id !== k.p1.id ? `${k.p1.ja}と、${k.p2.ja}` : k.p1.ja)
const gist = (k: SongKit) => story(k).gist
const coreText = (k: SongKit) => sentenceOf(story(k).core)

/** 話の順に並べた4つの場面 */
function steps(k: SongKit, b: KeyBeats): string[] {
  const s = story(k)
  const before = s.events.filter((e) => e !== s.core && e !== s.end && e.start < s.core.start && !e.past)
  const later = s.events.filter((e) => e !== s.core && e !== s.end && e.start > s.core.start && !e.past && !e.def?.state)
  const past = s.events.find((e) => e.past)
  const lead = before[0] ?? s.core.before.find((c) => c.cast.length > 0)
  return [
    `${b.open.ja}。${past ? `昔の光の中に、${sentenceOf(past)}` : `まだ、${k.hero.short}は映さない`}`,
    lead ? `${sentenceOf(lead)}${before[1] ? `。続けて、${sentenceOf(before[1])}` : ''}` : `${k.hero.short}が、${k.p1.short}に現れる`,
    `${coreText(k)}${later[0] ? `。そのあと、${sentenceOf(later[0])}` : ''}`,
    b.endText,
  ]
}

const base = { climax: 'act' as const, tale: true }
const has2 = (k: SongKit) => (partner(k) ? 1 : 0)
const open = (k: SongKit) => (story(k).journey ? `${story(k).journey?.from.short}の景色だけで始め、ここから先へ進むと分かるようにする` : `人はまだ映さず、${k.p1.short}の空気だけを見せる`)

const DEVICES: Device[] = [
  // ------------------------------------------------------------------ 物語
  {
    ...base, id: 'tale-order', approach: 'story', endWithHero: true, fit: () => 1,
    title: (k) => plainTitle(k, 'order'),
    line: (k) => `${gist(k)}。このできごとを、起きた順に追いかける`,
    world: (k) => `${where(k)}。書いてあるできごとだけで進め、説明の字幕は入れない`,
    how: () => '起きた順に並べた、できごと',
    openTail: open, chorusLead: () => 'サビの頭が、この話でいちばん大きなできごと。',
    endTail: () => '冒頭と同じ構図で、変わったことだけが分かるようにする', flow: steps,
  },
  {
    ...base, id: 'tale-sides', approach: 'story', endWithHero: true, fit: (k) => has2(k) * 2.2 - (has2(k) ? 0 : 99),
    title: (k) => vary(k, 'sides', `${k.hero.short}の側、${partner(k)?.short ?? ''}の側`, `${partner(k)?.short ?? ''}から見た、${k.hero.short}`, `${pairName(k)}、それぞれの一曲`),
    line: (k) => `${gist(k)}。1番は${k.hero.short}の側から、2番は${partner(k)?.short ?? '相手'}の側から、同じできごとを見せる`,
    world: (k) => `${where(k)}。1番と2番で、同じ場所を反対側から撮る`,
    how: (k) => `${pairName(k)}の、2つの見え方`,
    openTail: open, chorusLead: () => 'サビで、2人の見え方が1つの画面に重なる。',
    endTail: () => '冒頭と同じ構図の中に、2つの見え方が並ぶ',
    flow: (k, b) => { const f = steps(k, b); return [f[0], `${k.hero.short}の側から。${f[1]}`, `${f[2]}。2番は、同じことを${partner(k)?.short ?? '相手'}の側から`, f[3]] },
  },
  {
    ...base, id: 'tale-behind', approach: 'story', endWithHero: true, fit: () => 0.9,
    title: (k) => vary(k, 'behind', `${doer(k)}の、すぐうしろで`, plainTitle(k, 'behind')),
    line: (k) => `${gist(k)}。カメラは${k.hero.short}のすぐうしろにいて、見ているものをいっしょに見る`,
    world: (k) => `${where(k)}。いつも${k.hero.short}の肩ごしの高さで撮り、本人より先のことは見せない`,
    how: (k) => `${k.hero.short}と同じ高さの、近いカメラ`,
    openTail: open, chorusLead: () => 'サビで初めて、カメラが前へ回りこむ。',
    endTail: () => 'カメラは、また少しだけうしろへ下がる', flow: steps,
  },
  // ------------------------------------------------------------------ 演出
  {
    ...base, id: 'tale-voice', approach: 'performance', endWithHero: true,
    // 「二人で黙っている」「眠る」話で、歌わせない
    fit: (k) => (/^(silent|sleep|whisper)$/.test(story(k).core.def?.id ?? '') ? -100 : 1.2),
    title: (k) => vary(k, 'voice', `${story(k).end?.marker === 'end' && (story(k).end?.said.length ?? 99) <= 12 ? `${story(k).end?.said}まで、歌う` : `${doer(k)}の歌`}`, story(k).core.cast.includes(k.hero) && brief(k) && story(k).core.def?.id !== 'sing' ? `歌いながら、${brief(k)}` : `${doer(k)}と、一曲`),
    line: (k) => `${k.hero.creature ? `音に合わせて動く${k.hero.short}` : `歌う${k.hero.short}の姿`}を軸に、${gist(k)}場面を、サビのたびにはさむ`,
    world: (k) => `${where(k)}。歌う場面とできごとの場面は、同じ服・同じ光でそろえる`,
    how: () => '歌う姿と、できごとの行き来',
    openTail: () => '声が入る瞬間まで、顔は見せない', chorusLead: () => 'サビは、歌声とできごとを同時に見せる。',
    endTail: () => '歌い終えた顔ではなく、できごとの結末で終わる',
    flow: (k, b) => { const f = steps(k, b); return [f[0], `${k.hero.creature ? '音に合わせて動きはじめる' : '歌いだす'}。合間に、${f[1]}`, f[2], f[3]] },
  },
  {
    ...base, id: 'tale-light', approach: 'performance', endWithHero: true, fit: (k) => (k.time.id === 'night' ? 1.4 : 0.4),
    title: (k) => vary(k, 'light', `光の中の、${doer(k)}`, `光が当たる一瞬、${brief(k) || pairName(k)}`),
    line: (k) => `${gist(k)}。その姿を、光が当たった一瞬だけ見せていく`,
    world: (k) => `${where(k)}。まわりを暗く落とし、${k.mood.color.ja}が当たった所だけを見せる`,
    how: () => '光が当たる所と、当たらない所',
    openTail: () => 'ほとんど暗いまま始め、光を1つだけ入れる', chorusLead: () => 'サビで、全体が一度に明るくなる。',
    endTail: () => '光が、ゆっくり1つにもどる', flow: steps,
  },
  {
    ...base, id: 'tale-beat', approach: 'performance', endWithHero: true, fit: (k) => (story(k).core.def?.big ? 1.3 : 0.3),
    title: (k) => vary(k, 'beat', `拍ごとに、${brief(k) || pairName(k)}`, `${brief(k) || pairName(k)}、拍に乗って`),
    line: (k) => `${gist(k)}。その動きを、足・手・顔・影に分けて、拍に合わせて切っていく`,
    world: (k) => `${where(k)}。1つのできごとを細かく分け、音の頭にそろえてつなぐ`,
    how: () => '拍に合わせて分けた、体の動き',
    openTail: () => '音が鳴る前に、止まった画を1つ置く', chorusLead: () => 'サビで、分けていた動きが1つにつながる。',
    endTail: () => '最後の音と同時に、動きが止まる', flow: steps,
  },
  // ------------------------------------------------------------------ 日常
  {
    ...base, id: 'tale-witness', approach: 'slice-of-life', endWithHero: false, fit: (k) => (symbolOf(k) && k.props.length > 0 ? 2 : -99),
    title: (k) => vary(k, 'witness', `${symbolOf(k)?.short}が見ていた、${pairName(k)}`, `${symbolOf(k)?.short}だけが知っている`, `${symbolOf(k)?.short}と、${pairName(k)}`),
    line: (k) => `${gist(k)}。その一部始終を、${symbolOf(k)?.ja}がそばで見ていたように撮る`,
    world: (k) => `${where(k)}。${symbolOf(k)?.short}を何度も手前に置き、できごとはその向こうに見せる`,
    how: (k) => `そばにある${symbolOf(k)?.short}`,
    openTail: (k) => `${symbolOf(k)?.short}を先に見せて、だれの話かはまだ言わない`, chorusLead: () => 'サビで、できごとにピントが移る。',
    endTail: (k) => `${symbolOf(k)?.short}が、最後まで画面に残る`, flow: steps,
  },
  {
    ...base, id: 'tale-gesture', approach: 'slice-of-life', endWithHero: true, fit: () => 1,
    title: (k) => vary(k, 'gesture', `${doer(k)}の、手と目`, `言葉のない、${doer(k)}`),
    line: (k) => `${gist(k)}。それを、手・目・足もとの小さな動きだけで見せる`,
    world: (k) => `${where(k)}。全身はサビまで取っておき、近い画を重ねる`,
    how: () => '手や目の、小さな動き',
    openTail: open, chorusLead: () => 'サビで初めて、全身と場所の広さを見せる。',
    endTail: () => '最後にもう一度、小さな動きにもどる', flow: steps,
  },
  {
    ...base, id: 'tale-between', approach: 'slice-of-life', endWithHero: true, fit: () => 0.8,
    title: (k) => vary(k, 'between', `${brief(k) || pairName(k)}、その前とあと`, `${doer(k)}の、長い${k.time.id === 'night' ? '夜' : '一日'}`),
    line: (k) => `${gist(k)}。その前とあとの静かな時間を、長めに見せる`,
    world: (k) => `${where(k)}。できごとの前の静けさと、あとの静けさを同じ長さで撮る`,
    how: () => 'できごとの前とあとの、静かな時間',
    openTail: open, chorusLead: () => '静けさを破って、できごとが起きる。',
    endTail: () => '何も言わない時間を、少しだけ残す', flow: steps,
  },
  // ------------------------------------------------------------------ 静止画
  {
    ...base, id: 'tale-picture', approach: 'still-anime', endWithHero: true, fit: () => 1,
    title: (k) => vary(k, 'picture', `絵本のように、${plainTitle(k, 'picture')}`, `絵でめくる、${doer(k)}`, `${doer(k)}の、紙芝居`),
    line: (k) => `${gist(k)}。1つのできごとを1枚の絵にし、めくるように見せる`,
    world: (k) => `${where(k)}。1枚に入れるできごとは1つだけにする`,
    how: () => '1枚ずつめくる絵',
    openTail: open, chorusLead: () => 'サビは、見開きいっぱいの大きな絵。',
    endTail: () => '最後の1枚を、ゆっくり引いていく', flow: steps,
  },
  {
    ...base, id: 'tale-shadow', approach: 'still-anime', endWithHero: true, fit: () => 0.8,
    title: (k) => vary(k, 'shadow', `影絵の、${doer(k)}`, `影から始まる、${doer(k)}`),
    line: (k) => `${gist(k)}。サビまでは影の形で、サビからは色のついた絵で見せる`,
    world: (k) => `${where(k)}。前半は黒い影と${k.mood.color.ja}だけ、サビで全部の色を入れる`,
    how: () => '影から色への変わり方',
    openTail: open, chorusLead: () => 'サビの頭で、影に色がつく。',
    endTail: () => '色が、また影にもどる', flow: steps,
  },
  // ------------------------------------------------------------------ ループ
  {
    ...base, id: 'tale-again', approach: 'loop', endWithHero: true, onePlace: true, fit: () => 1,
    title: (k) => vary(k, 'again', `何度でも、${brief(k) || pairName(k)}`, `くり返す、${doer(k)}`),
    line: (k) => `${gist(k)}。その動きを、終わりが始まりにつながる輪にしてくり返す`,
    world: (k) => `${k.p1.ja}だけ。カメラはほとんど動かさず、くり返すたびに光を少し変える`,
    how: () => '終わりが始まりにつながる、くり返し',
    openTail: open, chorusLead: () => 'サビで、くり返しがいちばん大きくなる。',
    endTail: () => '最初のコマにつながる形で終わる', flow: steps,
  },
  {
    ...base, id: 'tale-far', approach: 'loop', endWithHero: true, onePlace: true, fit: () => 0.8,
    title: (k) => vary(k, 'far', `遠くから見た、${doer(k)}`, `広い画の中の、${doer(k)}`),
    line: (k) => `${gist(k)}。それを、遠くに置いた動かないカメラで見つづける`,
    world: (k) => `${k.p1.ja}だけ。人は小さく、場所を大きく見せる`,
    how: () => '動かないカメラと、小さな人影',
    openTail: open, chorusLead: () => 'サビで、遠くの動きがはっきり見える。',
    endTail: () => '人がいなくなっても、少しだけ撮りつづける', flow: steps,
  },
  // ------------------------------------------------------------------ 歌詞
  {
    ...base, id: 'tale-words', approach: 'lyric-graphic', endWithHero: false, fit: () => 1,
    title: (k) => vary(k, 'words', `言葉と影の、${doer(k)}`, `文字が語る、${doer(k)}`),
    line: (k) => `${gist(k)}。人は影だけにして、歌詞の文字といっしょに見せる`,
    world: (k) => `${where(k)}。文字を置く場所を先に空け、影と物で話を進める`,
    how: () => '歌詞の文字と、影',
    openTail: () => '文字を1つだけ置いて始める', chorusLead: () => 'サビは、文字と影を同時に大きく動かす。',
    endTail: () => '最後の1行だけが残る', flow: (k, b) => shadowSteps(k, b),
  },
  {
    ...base, id: 'tale-place', approach: 'lyric-graphic', endWithHero: false, fit: () => 0.8,
    title: (k) => vary(k, 'place', `${doer(k)}がいた場所`, `${k.p1.source === 'fallback' ? 'その場所' : k.p1.short}に残った言葉`),
    line: (k) => `${gist(k)}。その場所と影だけを映し、できごとは歌詞の文字に語らせる`,
    world: (k) => `${where(k)}。人の顔は出さず、いた跡と影だけを見せる`,
    how: () => '場所に残った影と、歌詞',
    openTail: () => '場所だけを見せ、文字はまだ出さない', chorusLead: () => 'サビで、影が大きく動く。',
    endTail: () => '場所だけが、また残る', flow: (k, b) => shadowSteps(k, b),
  },
  // ------------------------------------------------------------------ 抽象
  {
    ...base, id: 'tale-lights', approach: 'abstract', endWithHero: false, fit: () => 1,
    title: (k) => vary(k, 'lights', `光になった、${doer(k)}`, `光だけで見る、${doer(k)}`),
    line: (k) => `${gist(k)}。${partner(k) ? `${k.hero.short}と${partner(k)?.short}を2つの光に` : `${k.hero.short}を1つの光に`}置きかえ、動きだけで見せる`,
    world: (k) => `何もない空間に、${k.mood.color.ja}の光。人も物も描かず、動き方だけでできごとを伝える`,
    how: (k) => (partner(k) ? '2つの光の、近づき方と離れ方' : '1つの光の、動き方'),
    openTail: () => '光を1つだけ置く', chorusLead: () => 'サビで、光の動きがいちばん大きくなる。',
    endTail: () => '光が、最初の場所にもどる', flow: (k, b) => shadowSteps(k, b),
  },
  {
    ...base, id: 'tale-colors', approach: 'abstract', endWithHero: false, fit: () => 0.8,
    title: (k) => vary(k, 'colors', `色で読む、${doer(k)}`, `色と線の、${doer(k)}`),
    line: (k) => `${gist(k)}。${partner(k) ? '2人' : k.hero.short}の動きを、色と線の動きに置きかえる`,
    world: (k) => `${k.p1.ja}の色を取り入れた、何もない空間。線の速さと向きで、できごとを伝える`,
    how: () => '線の速さと、色の重なり',
    openTail: () => '線を1本だけ引いて始める', chorusLead: () => 'サビで、線がいちばん速くなる。',
    endTail: () => '線が、1本にもどる', flow: (k, b) => shadowSteps(k, b),
  },
]

/** 人を出さない企画の、4つの場面 */
function shadowSteps(k: SongKit, b: KeyBeats): string[] {
  const s = story(k)
  return [b.open.ja, `「${sentenceOf(s.events.find((e) => e !== s.core && !e.past) ?? s.core)}」を、形と影で少しずつ見せる`, b.climax.ja, b.endText]
}

/** 人の出てこないできごと（「廃校の廊下で足音が聞こえる」）が核の曲の題 */
const BARE_TITLES: Record<string, ((s: string, k: SongKit) => string) | undefined> = {
  'tale-behind': (s, k) => `${k.hero.short}のそばで、${s}`, 'tale-voice': (s) => `${s}まで、歌う`, 'tale-light': (s) => `光が当たる一瞬、${s}`,
  'tale-beat': (s) => `拍ごとに、${s}`, 'tale-gesture': (s) => `${s}、その時の手と目`, 'tale-between': (s) => `${s}、その前とあと`, 'tale-picture': (s) => `絵でめくる、${s}`,
  'tale-shadow': (s) => `影の中で、${s}`, 'tale-again': (s) => `何度でも、${s}`, 'tale-far': (s) => `遠くで、${s}`, 'tale-words': (s) => `言葉と影で、${s}`,
  'tale-lights': (s) => `光だけで、${s}`, 'tale-colors': (s) => `色と線で、${s}`,
}
export const TALES: Device[] = DEVICES.map((d) => ({
  ...d,
  title: (k: SongKit) => {
    const { core } = story(k)
    const bare = BARE_TITLES[d.id]
    return bare !== undefined && core.cast.length === 0 && !brief(k) && core.said.length <= 14 ? bare(core.said, k) : d.title(k)
  },
}))

export const isTale = (d: Pick<Device, 'id'>) => d.id.startsWith('tale-')
export const taleById = (id: string | undefined): Device | undefined => TALES.find((d) => d.id === id)

// ---------------------------------------------------------------------------
// 要になる場面（冒頭・見せ場・最後）
// ---------------------------------------------------------------------------

/** 人を影や光に置きかえた、できごとの画 */
export function asShadow(k: SongKit, e: StoryEvent, d: Device): Line {
  const two = e.cast.length > 1 || (e.to !== null && !e.to.gone && partner(k) !== null)
  if (e.cast.length === 0 && d.approach !== 'abstract') return { ja: e.ja, en: e.en }
  if (d.approach === 'abstract') {
    const form = d.id === 'tale-colors' ? ['線', 'line'] : ['光', 'light']
    const kind = e.def?.id ?? ''
    const [a, b] = [`ひとつの${form[0]}`, `もうひとつの${form[0]}`]
    if (two && /^(chase|catchup|search)$/.test(kind)) return { ja: `${a}が、逃げる${b}を追いかける`, en: `one ${form[1]} chases another ${form[1]} as it slips away` }
    if (two && /^(part|leave|seeoff|passby|letgo)$/.test(kind)) return { ja: `重なっていた2つの${form[0]}が、ゆっくり離れていく`, en: `two overlapping ${form[1]}s slowly drift apart` }
    if (two && /^(fight|quarrel|compete)$/.test(kind)) return { ja: `2つの${form[0]}が、何度もぶつかってはじける`, en: `two ${form[1]}s collide again and again, bursting apart` }
    if (two && /^(dance|play)$/.test(kind)) return { ja: `2つの${form[0]}が、たがいのまわりを回る`, en: `two ${form[1]}s circle around each other` }
    if (two) return { ja: `2つの${form[0]}が、ゆっくり近づいて重なる`, en: `two ${form[1]}s slowly draw close and overlap` }
    if (e.def?.travel || e.def?.path) return { ja: `${a}が、奥へ向かってまっすぐ進む`, en: `a single ${form[1]} travels straight into the distance` }
    if (/^(fly|jump|climb|lookup)$/.test(kind)) return { ja: `${a}が、下から上へのぼっていく`, en: `a single ${form[1]} rises from below` }
    if (e.def?.big) return { ja: `${a}が、中心から大きくはじける`, en: `a single ${form[1]} bursts wide from the center` }
    if (e.cast.length === 0) return { ja: `小さな${form[0]}の中から、いくつもの${form[0]}が広がる`, en: `many ${form[1]}s spread out from inside a small one` }
    return { ja: `${a}が、息をするように明るくなる`, en: `a single ${form[1]} brightens as if breathing` }
  }
  const own = e.alts.find((c) => c.cast.length === 0)
  if (own) return { ja: own.ja, en: own.en }
  const who = names(e.cast)
  return { ja: `${who}の影が、${e.ja}`, en: `the shadow of ${e.cast.map((c) => c.en).join(' and ')} ${e.en}` }
}

export interface TaleBeat { line: Line; cast: CastMember[]; place: Found | null; /** 主語ではないが、同じ画に映る人（背負われている弟） */ also?: CastMember[] }

/** 最後の場面。説明に終わりが書いてあればそれを、無ければ核のできごとのすぐあとを見せる */
export function taleEnd(k: SongKit): TaleBeat {
  const s = story(k)
  const to = s.journey?.to ?? null
  if (s.end) return { line: s.end, cast: s.end.cast, also: s.end.also, place: s.end.place ?? to }
  if (s.journey) return { line: { ja: `${s.journey.to.short}に着いて、足を止める`, en: `arrives at ${s.journey.to.en} and stops` }, cast: s.core.cast, place: to }
  const after: StoryCut | undefined = s.core.after[0] ?? [...s.events].reverse().find((e) => e.after.length > 0 && !e.past)?.after[0]
  if (after) return { line: after, cast: after.cast, also: after.also, place: s.core.place }
  const trigger = s.events.find((e) => e.trigger && e.after.length > 0)?.after[0]
  if (trigger) return { line: trigger, cast: trigger.cast, place: s.core.place }
  return { line: { ja: 'ゆっくり顔を上げて、前を見る', en: 'slowly lifts the face and looks ahead' }, cast: [k.hero], place: s.core.place }
}

export function taleBeats(k: SongKit, d: Device, open: Line): KeyBeats {
  const s = story(k)
  const end = taleEnd(k)
  const noHuman = d.approach === 'abstract' || d.approach === 'lyric-graphic'
  if (noHuman) {
    const last = s.end ? asShadow(k, s.end, d) : { ...open }
    return {
      open: d.approach === 'abstract' ? { ja: d.id === 'tale-colors' ? '何もない空間に、線が1本だけ引かれる' : '何もない暗い空間に、小さな光が1つ灯る', en: d.id === 'tale-colors' ? 'a single line is drawn across an empty space' : 'one small light comes on in an empty dark space' } : open,
      climax: asShadow(k, s.core, d), end: last, endHasHero: false, endText: last.ja,
      openPlace: s.journey?.from ?? null, climaxPlace: s.core.place, endPlace: end.place, peakCast: [], endCast: [], climaxText: asShadow(k, s.core, d).ja,
    }
  }
  return {
    open, climax: s.core, end: end.line, endHasHero: end.cast.length > 0, endText: end.cast.length > 0 ? `${names(end.cast)}が、${end.line.ja}` : end.line.ja,
    ...(s.end ? { toldEnd: sentenceOf(s.end) } : {}),
    openPlace: s.journey?.from ?? null, climaxPlace: s.core.place, endPlace: end.place, peakCast: s.core.cast, endCast: end.cast, endAlso: end.also, climaxText: coreText(k),
  }
}
