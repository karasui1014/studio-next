import { videoModel } from '@/core/facts/video'
import { buildShotList, rerollCut } from './cutting'
import { newId } from './deps'
import { deviceById, keyBeats, rankDevices, withHero, type Device, type KeyBeats } from './devices'
import { SONG_WORDS, SOURCE_LABEL, quoteEn } from './extract'
import { findMoods } from './moods'
import { matchMotifs } from './motifs'
import { neutralizeInput, neutralizeStyleText } from './names'
import { buildGenerations, buildShotPrompts, referencePrompt } from './prompts'
import { CAMERA_MOVES, COMPOSITIONS, type Phrase } from './phrases'
import { buildKit, type SongKit } from './songKit'
import { untranslatedIn } from './english'
import { applyToDetail, cleanWords, type OwnWords } from './ownWords'
import { STORY_FIELDS, hasFix, toldOf, type StoryField, type StoryFix } from './story/fix'
import { sentenceOf, type Story } from './story/story'
import { symbolOf, taleEnd } from './tales'
import { buildStructure, type Block } from './timeline'
import { colorEn } from './words'
import type {
  MvApproach, MvBudgetTier, MvConcept, MvConsistency, MvDifficulty, MvEvidence, MvIdeaInput, MvIdeaResult,
  MvIdeaSongContext, MvOrientation, MvPlanDetail, MvPlanMode, MvReference, MvShot, MvTimelineBlock, MvWords,
} from './types'
import {
  MAX_DURATION_SEC, MV_IDEA_SCHEMA_VERSION, SHORTS_DEFAULT_SEC, clampDurationSec, formatSec, parseDurationSec, sanitizeInput, sanitizeText,
} from './types'

export { neutralizeInput, neutralizeStyleText } from './names'
export { splitLyricLines } from './lyrics'
export { buildShotPrompts } from './prompts'

/**
 * 生成エンジン(端末内・決定的)。
 * 同じ入力+同じseedなら、idのほかは同じ結果を返す。外部送信は一切しない。
 *
 * 流れ：入力 → 固有名詞を外す(names) → 曲から拾う(extract) → 材料箱(songKit)
 *      → 仕掛けを選ぶ(devices) → 3案 → 構成(timeline) → カット割り(cutting)
 *      → プロンプトと1回の生成のまとまり(prompts)
 */

interface ApproachMeta {
  label: string
  difficulty: MvDifficulty
  budgetTier: MvBudgetTier
  timeEstimate: string
  suitableMedia: string[]
  visual: string
  /** 人物が主役かどうか(falseなら一貫性設定の人物欄をプロンプトへ入れない) */
  hasHumanSubject: boolean
}

export const APPROACH_META: Record<MvApproach, ApproachMeta> = {
  story: {
    label: '物語型', difficulty: 'hard', budgetTier: 'mid', timeEstimate: '2〜4日(画像→動画→編集)',
    suitableMedia: ['YouTube', 'ニコニコ動画'], visual: '人物と風景を交互に見せる短い物語', hasHumanSubject: true,
  },
  performance: {
    label: '演出型', difficulty: 'normal', budgetTier: 'low', timeEstimate: '1〜2日(AI動画中心)',
    suitableMedia: ['YouTube', 'Shorts', 'TikTok'], visual: '拍に合わせたカットと光', hasHumanSubject: true,
  },
  'lyric-graphic': {
    label: '歌詞グラフィック型', difficulty: 'easy', budgetTier: 'free', timeEstimate: '半日〜1日(背景+文字の動き)',
    suitableMedia: ['YouTube', 'Shorts'], visual: '余白に置く歌詞の動き', hasHumanSubject: false,
  },
  'still-anime': {
    label: '静止画アニメ型', difficulty: 'easy', budgetTier: 'free', timeEstimate: '1日(画像+寄り引きの編集)',
    suitableMedia: ['YouTube', 'ニコニコ動画'], visual: '一枚絵を、寄り・引き・横の動きだけで見せる', hasHumanSubject: true,
  },
  abstract: {
    label: '抽象ビジュアライザー型', difficulty: 'easy', budgetTier: 'free', timeEstimate: '半日〜1日',
    suitableMedia: ['YouTube', '作業用BGM配信'], visual: '形と光だけの動き(人物なし)', hasHumanSubject: false,
  },
  'slice-of-life': {
    label: '日常型', difficulty: 'normal', budgetTier: 'low', timeEstimate: '1〜2日',
    suitableMedia: ['YouTube', 'Instagram Reels'], visual: '小さなしぐさと、場所の気配', hasHumanSubject: true,
  },
  loop: {
    label: 'ループ映像型', difficulty: 'easy', budgetTier: 'free', timeEstimate: '半日(1〜3場面を丁寧に)',
    suitableMedia: ['YouTube(作業用BGM)', 'Shorts'], visual: 'くり返しても切れ目の分からない1場面', hasHumanSubject: true,
  },
}

/** 企画モードごとの方向性。先頭から3つが基本で、「別の3案」で順番にずらす */
const MODE_POOLS: Record<MvPlanMode, MvApproach[]> = {
  'low-budget': ['still-anime', 'loop', 'lyric-graphic', 'slice-of-life', 'abstract'],
  'ai-video': ['story', 'performance', 'slice-of-life', 'loop', 'abstract'],
  'still-image': ['still-anime', 'slice-of-life', 'lyric-graphic', 'loop'],
  'lyric-video': ['lyric-graphic', 'still-anime', 'abstract', 'performance'],
  story: ['story', 'slice-of-life', 'performance', 'still-anime'],
  shorts: ['performance', 'loop', 'lyric-graphic', 'story', 'abstract'],
  youtube: ['story', 'performance', 'still-anime', 'slice-of-life'],
}

/** 歌の無い曲では、人物の日常より、音に合わせた抽象の映像を先に出す */
function poolFor(k: SongKit): MvApproach[] {
  const pool = MODE_POOLS[k.input.mode]
  if (k.ex.genre.vocal || k.input.mode !== 'ai-video' || k.ex.genre.id === 'lofi') return pool
  return ['performance', 'story', 'abstract', 'loop', 'slice-of-life']
}

/** モードによる難易度・予算の補正 */
function adjustForMode(mode: MvPlanMode, meta: ApproachMeta): { difficulty: MvDifficulty; budgetTier: MvBudgetTier } {
  if (mode === 'low-budget') {
    return { difficulty: meta.difficulty === 'hard' ? 'normal' : meta.difficulty, budgetTier: 'free' }
  }
  if (mode === 'shorts') {
    return {
      difficulty: meta.difficulty === 'hard' ? 'normal' : 'easy',
      budgetTier: meta.budgetTier === 'mid' ? 'low' : meta.budgetTier,
    }
  }
  return { difficulty: meta.difficulty, budgetTier: meta.budgetTier }
}

/** 生成の前に必ず通す。上限・制御文字・固有名詞をここで片づける */
function prepare(input: MvIdeaInput): { input: MvIdeaInput; notes: string[] } {
  return neutralizeInput(sanitizeInput(input))
}

/** 企画の文。ショットの1本目・サビ・最後と、同じ場面を使う */
function chorusText(k: SongKit, d: Device, b: KeyBeats): string {
  const noHuman = !APPROACH_META[d.approach].hasHumanSubject
  if (b.climaxText) return `${d.chorusLead(k)}${b.climaxText}`
  return `${d.chorusLead(k)}${noHuman ? b.climax.ja : withHero(k, b.climax)}`
}

function endingText(k: SongKit, d: Device, b: KeyBeats): string {
  // 話の読めた曲は、書いてある終わり方をそのまま使っている
  if (k.story && d.tale) return `${b.endText}${b.toldEnd ? k.story.fixed ? '' : k.story.fromLyrics ? '（歌詞に書いてあるできごと）' : k.story.end?.marker === 'end' ? '（説明に書いてある終わり方）' : '（説明の最後のできごと）' : ''}。${d.endTail(k)}`
  const told = !b.toldEnd || b.end.ja.startsWith('「') ? ''
    : b.toldEnd.includes(b.end.ja) ? '（説明に書いてある終わり方）' : `（説明の「${b.toldEnd}」の場面）`
  // 説明に書いた終わり方のときは、仕掛けの決まり文句（「まだマイクのそばにいる」など）と食いちがうので足さない
  return `${b.endText}${told}。${b.toldEnd ? '冒頭と同じ構図で終わる' : d.endTail(k)}`
}

/** 第1段階: 方向性の異なる3案を生成する */
export function generateConcepts(
  input: MvIdeaInput,
  _context: MvIdeaSongContext,
): { concepts: MvConcept[]; conversionNotes: string[] } {
  const clean = prepare(input)
  return { concepts: conceptsFrom(buildKit(clean.input)), conversionNotes: clean.notes }
}

function conceptsFrom(k: SongKit): MvConcept[] {
  const pool = poolFor(k)
  const offset = k.seed % pool.length
  const shorts = k.input.mode === 'shorts'
  return [0, 1, 2].map((i) => {
    const approach = pool[(i + offset) % pool.length]
    const meta = APPROACH_META[approach]
    const ranked = rankDevices(k, approach)
    const device = ranked[k.seed % ranked.length]
    const beats = keyBeats(k, device)
    const adjusted = adjustForMode(k.input.mode, meta)
    const wish = k.input.visualStyle.trim()
    return {
      id: newId(),
      approach,
      approachLabel: meta.label,
      deviceId: device.id,
      conceptTitle: device.title(k),
      oneLiner: device.line(k),
      aim: `${k.story ? `${k.story.fixed ? '直した話' : k.story.fromLyrics ? '歌詞' : '説明'}の「${k.story.quote}」を、` : k.excerpt ? `説明の「${k.excerpt}」を、` : ''}${device.how(k)}で伝えます。届けたいのは、${k.listener}`,
      world: device.world(k),
      mainVisuals: [
        meta.visual,
        ...(approach === 'abstract' ? [] : [`${k.p1.ja}の${k.time.ja}の光`, ...(k.story && k.prop.source === 'fallback' ? [] : [`くり返し映る「${k.prop.short}」`])]),
        `画風: ${k.ex.style.ja}`,
        ...(wish ? [`希望の映像表現: ${wish}`] : []),
        ...(shorts ? ['縦型。最初の1秒に、いちばん強い画を置く'] : []),
      ],
      opening3s: `${beats.open.ja}。${device.openTail(k)}`,
      chorusHighlight: chorusText(k, device, beats),
      ending: endingText(k, device, beats),
      difficulty: adjusted.difficulty,
      budgetTier: adjusted.budgetTier,
      timeEstimate: shorts ? '半日(短い尺・カット数をしぼる)' : meta.timeEstimate,
      suitableMedia: shorts ? ['YouTube Shorts', 'TikTok', 'Instagram Reels'] : meta.suitableMedia,
    }
  })
}

// ---------------------------------------------------------------------------
// 第2段階: 詳細企画書への展開
// ---------------------------------------------------------------------------

/** 2人目の見た目が書いていないときに入れる、見本 */
const OTHER_LOOK = { ja: '主人公とはっきり見分けがつく服と髪型', en: 'clothes and a hairstyle clearly different from the main character' }
/** 「もう一人の自分」の見た目。別の人に見えると、話が変わってしまう */
const SAME_LOOK = { ja: '主人公と同じ顔・髪型・服', en: 'with exactly the same face, hairstyle and clothes as the main character' }

/**
 * 一貫性設定を組み立てる。
 * 値はどれも日本語で持ち、英語は en に別に持つ。英語を値に入れると、
 * 日本語の企画書の中に英語が混ざって読めなくなるため。
 */
function consistencyFrom(k: SongKit, approach: MvApproach): MvConsistency {
  const noHuman = !APPROACH_META[approach].hasHumanSubject
  const { hero } = k
  const typed = k.typed.hero
  // 人物が決まっていないときだけ、見本の見た目を入れる。
  // 「トレンチコートの探偵」に「シンプルな私服」を足すと、指示がぶつかるため
  const blank = hero.source === 'fallback'
  const heroName = typed || hero.ja
  const color = k.input.colorMood.trim()
  const colors = color || k.mood.color.ja
  const stage = k.typed.stage || k.p1.ja
  const en: MvWords = {
    [heroName]: k.story && !typed ? hero.en : quoteEn(hero.en, heroName, hero.motifs[0]?.ja ?? ''),
    [colors]: color ? colorEn(color) : k.mood.color.en,
    [stage]: k.p1.source === 'input' || stage !== k.p1.ja ? quoteEn(k.p1.en, stage, k.p1.motifs[0]?.ja ?? '') : k.p1.en,
  }
  for (const l of [k.mood.light, k.ex.style]) en[l.ja] = l.en
  for (const p of k.places) en[p.ja] = p.en
  for (const f of [k.p1, k.p2, k.prop, k.prop2]) en[f.ja] ??= f.en
  if (k.other) en[k.other.ja] = k.other.en
  for (const c of k.cast) en[c.ja] ??= c.en
  // 2人目がいる話では、2人目の見た目も全部のカットで同じにする
  const second = !noHuman && k.story ? k.cast[1] : undefined
  const looks = second?.double ? SAME_LOOK : OTHER_LOOK
  const other = second ? [second.ja, second.look?.ja ?? (second.creature ? '' : looks.ja)].filter(Boolean).join('、') : undefined
  if (second && other) en[other] = [second.en, second.look?.en ?? (second.creature ? '' : looks.en)].filter(Boolean).join(', ')
  return {
    characters: noHuman ? '人物なし' : heroName,
    ageRange: noHuman || !blank ? '' : '20代前後',
    hair: noHuman || !blank ? '' : '黒のミディアムヘア',
    outfit: noHuman ? '' : blank ? 'シンプルな私服1着' : typed ? '' : hero.look?.ja ?? '',
    expression: noHuman || hero.creature ? '' : '自然な表情、カメラ目線なし',
    stage,
    era: k.input.era.trim() || '現代',
    colors,
    light: k.mood.light.ja,
    lens: approach === 'still-anime' ? '平らな遠近のイラスト' : approach === 'story' ? '35mm・背景は少しぼかす' : '28〜50mm・ゆがみを少なく',
    texture: k.ex.style.ja,
    forbidden: ['実在の人物・有名人の顔', '実在のロゴ・商標', '読めない崩れた文字', k.input.avoid.trim()].filter(Boolean).join('、'),
    ...(other ? { other } : {}),
    ...(other && second?.double ? { twin: true } : {}),
    en,
  }
}

/** 一貫性設定だけを作る（画面の初期値に使う） */
export function buildConsistency(input: MvIdeaInput, approach: MvApproach): MvConsistency {
  return consistencyFrom(buildKit(prepare(input).input), approach)
}

/** 区間ごとの説明。物語の流れの4つを、その区間に当てはめる */
function summaryFor(b: Block, i: number, blocks: Block[], flow: string[], k: SongKit, d: Device, beats: KeyBeats): string {
  const strip = (s: string) => s.replace(/。$/, '')
  const abstract = d.approach === 'abstract'
  const nth = blocks.slice(0, i).filter((x) => x.kind === b.kind).length
  const tale = k.story && d.tale ? k.story : null
  const lastChorus = b.kind === 'chorus' && nth > 0 && !blocks.slice(i + 1).some((x) => x.kind === 'chorus')
  switch (b.kind) {
    case 'intro': return strip(flow[0])
    case 'verse':
      if (nth === 0) return strip(flow[1])
      if (tale && !abstract) return taleVerse(k, d)
      return abstract ? '最初の動きを、逆の向きから見せる' : `1回目と同じ流れを、別の角度と光で。${k.prop2.source === 'fallback' ? `${k.p2.short}の場面` : k.prop2.short}を加える`
    case 'pre': if (tale && !abstract) return `サビの前。${taleLead(tale)}`
      return abstract ? '動きの間かくを、少しずつせまくする' : `サビの前。画面を少しずつ近づけ、${k.p1.short}へ向かう`
    case 'chorus':
      if (nth === 0) return strip(flow[2])
      return lastChorus
        ? `${d.chorusLead(k)}1回目のサビより、広い画と明るい光で`
        : 'サビの2回目。同じ見せ場を、別の角度から'
    case 'bridge': if (tale && !abstract) return taleStill(k)
      return abstract ? 'いちばん静かな所。動きを1つだけにする' : `いちばん静かな所。${k.prop.short}を中心に、動きを減らして最後のサビをためる`
    case 'interlude': return abstract ? '色だけが、ゆっくり入れかわる' : `歌の無い所。人を急がせず、${k.p1.id === k.p2.id ? k.p1.short : `${k.p1.short}や${k.p2.short}`}の景色で息をつく`
    case 'outro': return strip(flow[3] ?? beats.endText)
  }
}

/** サビの直前。「のぞくと」のようなきっかけが書いてあれば、それを置く */
function taleLead(s: Story): string {
  const trigger = s.events.find((e) => e.trigger && e.start < s.core.start)
  if (trigger) return sentenceOf(trigger)
  const [a, b] = s.core.before.filter((c) => c.cast.length > 0)
  const lead = b ?? a
  return lead ? sentenceOf(lead) : '画面を少しずつ近づける'
}

/** 2番。できごとのあとのこと、または相手の側から見たこと */
function taleVerse(k: SongKit, d: Device): string {
  const s = k.story
  if (!s) return ''
  const later = s.events.filter((e) => e !== s.core && e !== s.end && e.start > s.core.start && !e.past && !e.def?.state)
  const other = k.other && !k.other.gone ? k.other.short : null
  if (later.length > 0) return `できごとのあと。${later.slice(0, 2).map(sentenceOf).join('。続けて、')}`
  if (other && d.id === 'tale-sides') return `同じできごとを、${other}の側から見せる`
  const trigger = s.events.find((e) => e.trigger)
  const alt = [...s.core.alts, ...s.core.after, ...(trigger?.alts ?? []), ...(trigger?.after ?? [])].find((c) => c.cast.length > 0)
  return `1番の続き。${alt ? sentenceOf(alt) : `${k.hero.short}の動きを、別の角度と光で見せる`}`
}

/** Cメロ。昔のことがあればそれを、無ければ話に出てくる物を静かに見せる */
function taleStill(k: SongKit): string {
  const past = k.story?.events.find((e) => e.past)
  if (past) return `いちばん静かな所。金色の光の中に、${sentenceOf(past)}`
  const thing = symbolOf(k)
  return `いちばん静かな所。${thing ? `${thing.short}を静かに見せて` : '動きを減らして'}、最後のサビをためる`
}

function modeLimit(input: MvIdeaInput): number | null {
  return input.mode === 'shorts' ? input.shortsSec ?? SHORTS_DEFAULT_SEC : null
}

/** BPM として使える数だけを返す */
export function readBpm(text: string): number | null {
  const n = Number(String(text ?? '').normalize('NFKC').match(/\d+(\.\d+)?/)?.[0])
  return Number.isFinite(n) && n >= 40 && n <= 300 ? n : null
}

/** 参照画像。人物・場所・小道具を先に作っておくと、別人や別の場所になりにくい */
function buildReferences(k: SongKit, d: Device, c: MvConsistency, shots: MvShot[]): MvReference[] {
  const used = new Set(shots.flatMap((s) => s.refIds ?? []))
  const third = k.places.find((p) => p.id !== k.p1.id && p.id !== k.p2.id)
  const list: { id: string; role: MvReference['role']; name: string; look?: string }[] = [
    { id: 'hero', role: 'character', name: c.characters },
    // 「もう一人の自分」は、主役の1枚をそのまま使う。別に作ると、別人になる
    ...(k.other && !k.other.double ? [{ id: 'other', role: 'character' as const, name: k.other.ja, look: k.other.look?.ja || '主人公とはっきり見分けがつく服と髪型' }] : []),
    ...k.cast.slice(2).map((c, i) => ({ id: `other${i + 2}`, role: 'character' as const, name: c.ja, look: c.look?.ja || OTHER_LOOK.ja })),
    { id: 'place1', role: 'place', name: k.p1.ja },
    { id: 'place2', role: 'place', name: k.p2.ja },
    ...(third ? [{ id: 'place3', role: 'place' as const, name: third.ja }] : []),
    { id: 'prop', role: 'prop', name: k.prop.ja },
  ]
  if (d.approach === 'abstract') return []
  return list.filter((r) => used.has(r.id) || (r.id === 'hero' && k.other?.double === true && used.has('other'))).map((r) => ({
    id: r.id, role: r.role, name: r.name,
    ...referencePrompt(r.role, r.name, c, r.look, r.role === 'place' ? k.time.ja : ''),
  }))
}

function assetFor(approach: MvApproach, s: MvShot): string {
  if (approach === 'still-anime') return 'このカット用のイラスト1枚'
  if (approach === 'lyric-graphic') return '背景1枚(文字は編集で載せる)'
  if (s.singing) return '参照画像と、曲の音声の切り出し'
  return s.refIds?.length ? '参照画像(人物・場所など)' : '最初のコマの画像1枚'
}

/** 必要素材(全体)を組み立てる */
function buildRequiredAssets(input: MvIdeaInput, approach: MvApproach, detail: Pick<MvPlanDetail, 'shots' | 'references' | 'generations'>): string[] {
  const assets = [`音源(仕上げ済みのWAV/MP3)${input.title.trim() ? `: 「${input.title}」` : ''}`]
  const refs = detail.references ?? []
  if (refs.length > 0) assets.push(`参照画像 ${refs.length}枚: ${refs.map((r) => r.name).join('、')}`)
  if (approach === 'still-anime') assets.push(`場面の絵 約${detail.shots.length}枚(生成または手描き)`)
  else assets.push(`動画クリップ ${detail.generations?.length ?? 0}本(1本に1〜6カット。カットは全部で${detail.shots.length})`)
  if (detail.shots.some((s) => s.singing)) assets.push('歌うカット用に切り出した、曲の音声')
  assets.push('曲名を出すための文字素材(文字は編集で載せる)')
  if (input.lyrics.trim() || input.timedLyrics?.trim()) assets.push('字幕用の歌詞テキスト')
  if (input.availableAssets.trim()) assets.push(`手持ち素材: ${input.availableAssets.trim()}`)
  assets.push('※素材はすべて権利を確認できるもの(自作・生成・商用可ライセンス)だけを使う')
  return assets
}

/** 制作チェックリスト */
function buildChecklist(input: MvIdeaInput, approach: MvApproach, detail: Pick<MvPlanDetail, 'shots' | 'references' | 'generations' | 'durationSec' | 'orientation'>): string[] {
  const tool = videoModel(input.videoModelId ?? '')?.name ?? input.videoAiTool.trim()
  const refs = detail.references ?? []
  const gens = detail.generations ?? []
  const list = ['「人物・色・画風の設定」を決める。ここが決まると、別人になりにくくなります']
  if (refs.length > 0) list.push(`参照画像を${refs.length}枚作る(${refs.map((r) => r.name).join('、')})。手の指は拡大して数える`)
  if (approach === 'still-anime') {
    list.push(`場面の絵を${detail.shots.length}枚作り、ショット番号を付けて保存する`)
  } else {
    list.push(`まず1本だけ${tool ? `${tool}で` : ''}作り、画風と動きを確かめる`)
    list.push(`残りを、まとまりごとに${gens.length}本作る`)
    if (gens.some((g) => g.singing)) list.push('歌うカットは、曲の音声を渡して別に作る')
  }
  list.push(
    '曲を置き、サビの頭のカットを1拍目に合わせてから、前後をうめる',
    '全部つないで、人物が続く所・同じ構図が続く所が無いか、音を消して見る',
  )
  if (approach === 'lyric-graphic') list.push('ショットごとの「表示する歌詞」を編集ソフトで載せる')
  else if (input.lyrics.trim() || input.timedLyrics?.trim()) list.push('字幕の歌詞を載せる。顔に重なる所は、反対側へ動かす')
  list.push(
    '実在の人物・ロゴ・権利の分からない素材が映っていないか確かめる',
    `${detail.orientation === 'vertical' ? '縦型(9:16)' : '横型(16:9)'}・${formatSec(detail.durationSec)}で書き出し、${input.media.trim() || '公開先'}へ上げる`,
    '使ったAIの名前は、映像ではなく概要欄に書く。AIで作ったことの申告も、公開先の画面で確かめる',
  )
  return list
}

/** 大写しにする物。仮に置いた物は、曲の話と関係がないので使わない */
const symbol = (k: SongKit) => (k.story ? symbolOf(k)?.short ?? `${k.hero.short}の横顔` : k.prop.short)

function buildThumbnailIdeas(k: SongKit, d: Device, b: KeyBeats): string[] {
  const noHuman = !APPROACH_META[d.approach].hasHumanSubject
  return [
    `サビの「${b.climaxText ?? (noHuman ? b.climax.ja : withHero(k, b.climax))}」を1枚にし、${k.input.title.trim() ? `曲名「${k.input.title}」` : '曲名'}を大きく載せる`,
    d.approach === 'abstract'
      ? `${k.mood.color.ja}の形を真ん中に1つだけ置き、まわりを空ける`
      : `${k.p1.ja}を広く見せ、${noHuman && !k.story ? k.prop.short : k.story?.other && !k.story.other.gone ? `${k.hero.short}と${k.story.other.short}` : k.hero.short}を小さく置く。空いた所に曲名`,
    `${symbol(k)}の大写しに、短い言葉を1つだけ(例：歌詞のいちばん強い一語)`,
  ]
}

function buildShortsIdeas(shots: MvShot[], timeline: MvTimelineBlock[], k: SongKit): string[] {
  const no = (s: MvShot) => `S${String(s.no).padStart(2, '0')}`
  const chorus = timeline.find((b) => b.kind === 'chorus')
  const inChorus = shots.filter((s) => chorus && s.startSec >= chorus.startSec && s.endSec <= chorus.endSec)
  const peak = inChorus[0] ?? shots[0]
  const end = inChorus[inChorus.length - 1] ?? shots[shots.length - 1]
  return [
    `${no(peak)}〜${no(end)}（${formatSec(peak.startSec)}〜${formatSec(end.endSec)}）を縦に切り出し、${no(peak)}を最初の1秒に置く`,
    `${no(shots[0])}（冒頭）から${no(peak)}（サビの見せ場）へ直接つなぎ、変わる前と後だけで見せる`,
    `${k.story ? symbolOf(k)?.short ?? k.hero.short : k.prop.short}の出るカットだけを集めて、15〜20秒にまとめる`,
    '最後のカットが最初のカットにつながる形で切ると、くり返し見てもらいやすくなります',
  ]
}

function buildEditNotes(bpm: number | null, approach: MvApproach, timeline: MvTimelineBlock[], shots: MvShot[]): string[] {
  const average = (kind: 'chorus' | 'verse') => {
    const spans = timeline.filter((b) => b.kind === kind)
    const list = shots.filter((s) => spans.some((b) => s.startSec >= b.startSec && s.endSec <= b.endSec))
    return list.length > 0 ? Math.round((list.reduce((t, s) => t + s.endSec - s.startSec, 0) / list.length) * 10) / 10 : null
  }
  const chorus = average('chorus')
  const verse = average('verse')
  const notes: string[] = []
  if (bpm) {
    const bar = Math.round((240 / bpm) * 100) / 100
    notes.push(`BPM ${bpm}：1小節は約${bar}秒。秒は整数に丸めてあるので、編集のときに拍の頭へ少しずらして合わせる`)
  } else notes.push('BPM を入れると、小節に合わせたカットの長さになります')
  if (chorus !== null && verse !== null) notes.push(`1カットの長さは、Aメロが平均${verse}秒、サビが平均${chorus}秒`)
  notes.push(
    'つなぎ方：サビは拍でパッと切る。それ以外は0.3秒だけ重ねる。終わりに入る所だけ約1秒かけて重ねる',
    'サビの直前に0.2〜0.4秒だけ止める（または暗くする）と、見せ場が立ちます',
  )
  if (approach !== 'still-anime') notes.push('AI動画は、頭が止まりがちで後半が崩れやすいので、長めに作って良い所だけを使う')
  notes.push('色の調整は、最後に全部のカットへ同じ設定をかけてそろえる')
  return notes
}

/** 第2段階: 選んだ企画案を詳細企画書へ展開する */
export function expandConcept(
  input: MvIdeaInput,
  _context: MvIdeaSongContext,
  concept: MvConcept,
): MvPlanDetail {
  const clean = prepare(input).input
  const k = buildKit(clean)
  const device = deviceFor(k, concept)
  const beats = keyBeats(k, device)
  const approach = device.approach
  const bpm = readBpm(clean.bpm)

  const full = clampDurationSec(parseDurationSec(clean.durationText))
  const structure = buildStructure(full, k.ex.lyrics, bpm, modeLimit(clean))
  const durationSec = structure.blocks[structure.blocks.length - 1].endSec
  const orientation: MvOrientation = clean.orientation || (clean.mode === 'shorts' ? 'vertical' : 'horizontal')

  const consistency = consistencyFrom(k, approach)
  const flow = device.flow(k, beats)
  const timeline: MvTimelineBlock[] = structure.blocks.map((b, i) => ({
    id: newId(), label: b.label, startSec: b.startSec, endSec: b.endSec, kind: b.kind,
    summary: summaryFor(b, i, structure.blocks, flow, k, device, beats),
  }))
  const raw = buildShotList({
    kit: k, device, beats, blocks: structure.blocks, offsetSec: structure.offsetSec, totalSec: durationSec, bpm, consistency,
  })
  const references = buildReferences(k, device, consistency, raw)
  for (const r of references) {
    const f = [...k.cast, k.hero, k.other, ...k.places, k.p2, k.prop].find((x) => x?.ja === r.name)
    if (f && consistency.en) consistency.en[r.name] ??= k.story ? f.en : quoteEn(f.en, f.ja, f.motifs[0]?.ja ?? '')
  }

  const notes = [...structure.notes]
  if (k.hero.source !== 'fallback' && !k.typed.hero && !k.hero.creature && APPROACH_META[approach].hasHumanSubject) {
    notes.push(`「${k.hero.ja}」の髪型・服・年齢を「人物・色・画風の設定」に書くと、カットごとに別人になりにくくなります`)
  }

  const base: MvPlanDetail = {
    conceptTitle: concept.conceptTitle,
    overview: '',
    aim: concept.aim,
    audience: k.listener,
    world: concept.world,
    colorAndLight: `色: ${consistency.colors} / 光: ${consistency.light}`,
    characters: consistency.characters,
    stage: consistency.stage,
    storyFlow: flow,
    opening3s: concept.opening3s,
    chorusHighlight: concept.chorusHighlight,
    lastScene: concept.ending,
    orientation,
    durationSec,
    timeline,
    shots: raw.map((s) => ({ ...s, assets: assetFor(approach, s) })),
    requiredAssets: [],
    difficulty: concept.difficulty,
    timeEstimate: concept.timeEstimate,
    budgetTier: concept.budgetTier,
    editNotes: [],
    thumbnailIdeas: buildThumbnailIdeas(k, device, beats),
    shortsIdeas: [],
    checklist: [],
    consistency,
    approach,
    modelId: clean.videoModelId ?? '',
    songOffsetSec: structure.offsetSec,
    references,
    notes,
    mood: { ja: k.mood.ja, en: k.mood.en },
  }
  return countedTexts(clean, k, device, concept.oneLiner, refreshDetail(base))
}

function deviceFor(k: SongKit, concept: Pick<MvConcept, 'approach' | 'deviceId'>): Device {
  // 古い保存データには仕掛けの id が無いので、同じ方向性の先頭を使う
  return deviceById(concept.deviceId) ?? rankDevices(k, concept.approach)[0]
}

// ---------------------------------------------------------------------------
// 直したあとの組み直し（ショット編集・一貫性設定・動画AIの変更）
// ---------------------------------------------------------------------------

/** 既存ショットの記述を保ったまま、一貫性設定をプロンプトへ再反映する */
export function reapplyConsistency(shot: MvShot, consistency: MvConsistency, approach?: MvApproach): MvShot {
  return { ...shot, ...buildShotPrompts(shot, consistency, approach) }
}

/**
 * ショット・一貫性設定・動画AIを変えたあとに呼ぶ。
 * プロンプトと「1回の生成」のまとまりを作り直す。場面や歌詞など、利用者が直した文は変えない。
 */
export function refreshDetail(
  detail: MvPlanDetail,
  change: { shots?: MvShot[]; consistency?: MvConsistency; modelId?: string; words?: OwnWords } = {},
): MvPlanDetail {
  const consistency = change.consistency ?? detail.consistency
  const modelId = change.modelId ?? detail.modelId ?? ''
  const shots = (change.shots ?? detail.shots).map((s) => reapplyConsistency(s, consistency, detail.approach))
  const changed = change.consistency !== undefined
  const references = (detail.references ?? []).map((ref) => {
    // 自分で入れた英語は、最後にもう一度当てる。ここでは、当てる前の文に戻してから組み直す
    const { promptRaw, ...rest0 } = ref
    const r: MvReference = promptRaw === undefined ? ref : { ...rest0, prompt: promptRaw }
    if (!changed) return r
    const name = r.id === 'hero' && consistency.characters.trim() ? consistency.characters.trim() : r.name
    if (r.id === 'other' && consistency.other?.trim()) {
      const [who, ...rest] = consistency.other.split('、')
      return { ...r, name: who.trim() || r.name, ...referencePrompt(r.role, who.trim() || r.name, consistency, rest.join('、')) }
    }
    return r.id.startsWith('other') ? r : { ...r, name, ...referencePrompt(r.role, name, consistency) }
  })
  const generations = buildGenerations(shots, consistency, references, {
    modelId, approach: detail.approach, orientation: detail.orientation, songOffsetSec: detail.songOffsetSec, mood: detail.mood,
  })
  const groupOf = new Map(generations.flatMap((g) => g.shotNos.map((no) => [no, g.no] as const)))
  const next: MvPlanDetail = {
    ...detail,
    consistency,
    modelId,
    references,
    // 曲そのものの長さ（区間の終わり）を基準にする。のばしたカットを戻したら、長さも戻る
    durationSec: Math.max(detail.timeline[detail.timeline.length - 1]?.endSec ?? 0, Math.ceil(shots[shots.length - 1]?.endSec ?? 0)) || detail.durationSec,
    characters: consistency.characters.trim() || detail.characters,
    colorAndLight: `色: ${consistency.colors} / 光: ${consistency.light}`,
    shots: shots.map((s) => ({ ...s, genGroup: groupOf.get(s.no) })),
    generations,
  }
  // この企画に出てくる言葉だけを使う。端末に残した言葉の全部を、企画に付けて持ち歩かない
  const words = cleanWords(change.words ?? detail.words)
  if (Object.keys(words).length === 0) { delete next.words; return next }
  const left = new Set(untranslatedIn(next).map((x) => x.word))
  return applyToDetail(next, Object.fromEntries(Object.entries(words).filter(([ja]) => left.has(ja))))
}

/** 企画書の文のうち、カットの数や秒数を書いている所。直したあとに古い数が残らないよう、まとめて作り直す */
function countedTexts(input: MvIdeaInput, k: SongKit, d: Device, oneLiner: string, detail: MvPlanDetail): MvPlanDetail {
  const count = detail.generations?.length ?? 0
  return {
    ...detail,
    overview: `${oneLiner}。${formatSec(detail.durationSec)}・${detail.orientation === 'vertical' ? '縦型' : '横型'}で、カットは${detail.shots.length}、`
      + `${d.approach !== 'still-anime' ? `動画AIで作るのは${count}回です` : `絵は${detail.shots.length}枚です(動画AIは使いません)`}。`,
    requiredAssets: buildRequiredAssets(input, d.approach, detail),
    checklist: buildChecklist({ ...input, videoModelId: detail.modelId ?? input.videoModelId }, d.approach, detail),
    editNotes: buildEditNotes(readBpm(input.bpm), d.approach, detail.timeline, detail.shots),
    shortsIdeas: detail.shots.length > 0 ? buildShortsIdeas(detail.shots, detail.timeline, k) : [],
  }
}

/**
 * 画面で直したあとに呼ぶ。refreshDetail に加えて、企画書の文の中の数（カット数・生成の回数・
 * 「S12〜S15を切り出す」など）も作り直す。直した文には、ほかと同じく固有名詞の置き換えをかける。
 */
export function editPlan(
  input: MvIdeaInput,
  concept: Pick<MvConcept, 'approach' | 'deviceId' | 'oneLiner'>,
  detail: MvPlanDetail,
  change: { shots?: MvShot[]; consistency?: MvConsistency; modelId?: string },
): MvPlanDetail {
  const clean = prepare(input).input
  const k = buildKit(clean)
  let { shots } = change
  let consistency = change.consistency
  if (consistency) {
    const before = detail.consistency
    const next = { ...consistency }
    for (const key of ['characters', 'ageRange', 'hair', 'outfit', 'expression', 'era', 'colors', 'light', 'lens', 'texture', 'forbidden'] as const) {
      next[key] = neutralizeStyleText(sanitizeText(next[key], 300)).text
    }
    if (next.other !== undefined) next.other = neutralizeStyleText(sanitizeText(next.other, 300)).text
    // 色は、辞書に無くても色味だけは英語で伝えられる
    if (next.colors !== before.colors) next.en = { ...next.en, [next.colors]: next.en?.[next.colors] ?? colorEn(next.colors) }
    // 光は1カットずつに書いてある。まとめて変えたいときのために、元の設定と同じ所だけ入れかえる
    if (next.light !== before.light) {
      shots = (shots ?? detail.shots).map((s) => (s.light === before.light ? { ...s, light: next.light } : s))
    }
    consistency = next
  }
  const next = refreshDetail(detail, { ...change, ...(shots ? { shots } : {}), ...(consistency ? { consistency } : {}) })
  return countedTexts(clean, k, deviceFor(k, concept), concept.oneLiner, next)
}

/** ショット1件だけを、曲の材料から選び直す。turn を1つずつ増やすと、次の候補になる */
export function rerollShot(input: MvIdeaInput, detail: MvPlanDetail, concept: Pick<MvConcept, 'approach' | 'deviceId'>, shotId: string, turn: number): MvPlanDetail {
  const index = detail.shots.findIndex((s) => s.id === shotId)
  if (index === -1) return detail
  const k = buildKit(prepare(input).input)
  const next = rerollCut(k, deviceFor(k, concept), detail.shots, index, turn)
  return refreshDetail(detail, { shots: detail.shots.map((s, i) => (i === index ? next : s)) })
}

/**
 * ショット1件の構図とカメラだけを変える(場面は変えない)。
 * 曲の入力が手元に無いとき用。場面ごと選び直すときは rerollShot を使う。
 */
export function regenerateShot(
  shot: MvShot,
  approach: MvApproach,
  consistency: MvConsistency,
  seedOffset: number,
): MvShot {
  const human = shot.subject === 'human' || shot.subject === 'animal'
  const c = COMPOSITIONS
  const m = CAMERA_MOVES
  const comps: Phrase[] = human ? [c.medium, c.bust, c.backView, c.fullBody, c.profile, c.lowAngle] : [c.wideEstablish, c.objectFront, c.throughFrame, c.lowWide, c.topDown, c.sideWide]
  const cams: Phrase[] = [m.fixed, m.slowDollyIn, m.pan, m.slowDollyOut, m.tilt]
  const at = <T,>(list: T[], n: number) => list[((n % list.length) + list.length) % list.length]
  const n = Math.trunc(Number(seedOffset) || 0)
  let composition = at(comps, shot.no + n).ja
  let cameraMove = at(cams, shot.no + n).ja
  if (composition === shot.composition) composition = at(comps, shot.no + n + 3).ja
  if (cameraMove === shot.cameraMove) cameraMove = at(cams, shot.no + n + 2).ja
  return reapplyConsistency({ ...shot, composition, cameraMove }, consistency, approach)
}

/** 拾った言葉。話が読めた曲では、人と物の呼び名を、話で使っているものにそろえる */
function foundIn(k: SongKit): MvEvidence[] {
  const list = k.ex.evidence.map((e) => ({ id: e.id, kind: e.kind, label: e.label, sourceLabel: SOURCE_LABEL[e.source], word: e.word }))
  if (!k.story) return list
  const label = k.story.fromLyrics ? SOURCE_LABEL.lyrics : SOURCE_LABEL.description
  const people = k.cast.filter((c) => c.source !== 'fallback')
  const props = new Map(k.props.map((p) => [p.id, p.ja]))
  return [
    ...people.map((c) => {
      const same = list.find((e) => e.kind === 'who' && (e.id === c.id || e.label === c.ja))
      return same ? { ...same, label: c.ja } : { id: c.id, kind: 'who' as const, label: c.ja, sourceLabel: SOURCE_LABEL[c.source] ?? label, word: c.word }
    }),
    ...list.filter((e) => e.kind !== 'who' && e.kind !== 'act').map((e) => ({ ...e, label: props.get(e.id) ?? e.label })),
    ...list.filter((e) => e.kind === 'act' && k.story?.events.some((x) => !x.past && x.plain.startsWith(e.word.slice(0, 2)) && e.word.length >= 2)),
  ].filter((e, i, all) => all.findIndex((x) => x.id === e.id && x.label === e.label) === i)
}

/** 読み取りが途中で止まったときの知らせ。画面でも同じ言葉を使う */
export const UNREADABLE = 'この文は読み取れませんでした。書き方を変えてください'

/** 拾えなかったもの。話のほうで使えたものは、「無い」と言わない */
function missingIn(k: SongKit): string[] {
  const s = k.story
  if (!s) return [...(k.storyFailed ? [UNREADABLE] : []), ...k.ex.missing]
  const used = s.events.map((e) => `${e.ja}${e.where}${e.place?.ja ?? ''}${e.thing?.ja ?? ''}`).join('。') + s.cast.map((c) => c.ja).join('。')
  const unread = k.ex.unread.filter((w) => !used.includes(w))
  return [
    ...(unread.length > 0 ? [`「${unread.join('」「')}」は、場所か物か分からなかったので使っていません。場所なら「舞台」に入れてください`] : []),
    ...(k.p1.source === 'fallback' ? ['場所が書いていないので、仮の場所で組んでいます。「舞台」に入れると、その場所の企画になります'] : []),
    ...(k.hero.source === 'fallback' ? ['だれの話かが書いていないので、「主人公」として組んでいます。「登場人物」に入れると、その人の企画になります'] : []),
    ...(k.ex.moodNote ? [k.ex.moodNote] : []),
  ]
}

/** 話が読めなかった曲の説明で、場所・物・感情・曲の種類・流れのどれにも使えなかった文 */
function leftoverIn(input: MvIdeaInput): string[] {
  const known = new RegExp(`${SONG_WORDS}|テンポ|リズム|ビート|ギター|ピアノ|ドラム|ベース|(最後|サビ|最初|冒頭|イントロ|ラスト|舞台|主人公)(は|で|に|の|:|：)`)
  return input.description.normalize('NFKC').split(/[。！!？?\n]+/).map((t) => t.trim())
    // 「プロレスラーが花道で倒れこむ」。言葉は拾えても、できごとのほうは使えていない
    // 「漫才コンビが、解散ライブで最後のネタをやる」。曲の作りを言う言葉が混じっていても、だれかが何かをする文なら、使えていないと伝える
    .filter((t) => (/^[^、]{2,16}(が|は)、.*[をにで].*[うくすつぬむぶるぐただ]$/.test(t) && !new RegExp(SONG_WORDS).test(t.split('、')[0])) || t.length >= 4 && !known.test(t) && (/[をがにで].*[うくすつぬむぶるぐただ]$/.test(t) || (matchMotifs(t).length === 0 && findMoods(t).length === 0)))
}

/** 曲そのものを言う言葉と、文をつなぐ言葉。画面に出なくても、「使えていない」とは言わない */
const NOT_SEEN = new RegExp(`${SONG_WORDS}|^(歌詞|曲調|主人公|主役|途中|最後|最初|冒頭|今回|毎日|毎晩|毎朝|自分|感じ|気分|雰囲気|世界観|イメージ|イントロ|サビ|メロ|ラスト|テンポ|リズム|ビート|ギター|ピアノ|ドラム|ベース|部分|場面|様子|瞬間|全体|年後|日後|人前|本当|何度|大好|応援|格好|彼女|彼氏|相手|[0-9一二三四五六七八九十百何数]+[年日回人度]|高校最後|今日|今夜)$`)
/** 「毎日河川敷を」「ある日同じ」。漢字が続いて、2つの言葉がくっついて見えるところを切りはなす */
const cutKanji = (t: string) => t.replace(/毎[日朝晩夜週年]|ある[日朝夜]/g, '　')

/** 3案の文と、カットの場面を、全部つないだもの */
function shownText(k: SongKit): string {
  const context = {} as MvIdeaSongContext
  return generateConcepts(k.input, context).concepts
    .map((c) => JSON.stringify(c) + expandConcept(k.input, context, c).shots.map((s) => s.scene + s.background).join('')).join('')
}

/**
 * 話は読めたのに、企画のどこにも出てこない言葉（「無口な父」の無口、「最後の一枚は自分の笑顔」の笑顔）。
 * 書いた人には大事な言葉かもしれないので、だまって落とさずに見せる。
 */
function leftoverWords(k: SongKit, unused: string[]): string[] {
  const s = k.story
  if (!s || s.fromLyrics) return []
  // 「首飾り」を「首飾」、「落書き」を「落書」と途中で切らない。話を読んだときの名詞の切れ目を使う
  const nouns = [...new Set(s.nouns.map((n) => n.head))].sort((a, b) => b.length - a.length)
  const words = (t: string): string[] => {
    const own = nouns.filter((n) => t.includes(n))
    const plain = cutKanji(t).match(/[一-龯々]{2,}|[ァ-ヴー]{2,}/g) ?? []
    return [...new Set([...plain.map((w) => own.find((n) => n.startsWith(w) && n.length > w.length) ?? w), ...own.filter((n) => !plain.some((w) => w.includes(n) || n.includes(w)))])]
  }
  // 直して使わなくなった言葉は、「使えていない」とは言わない
  const said = [s.replaced ?? '', s.gist, ...s.events.flatMap((e) => [e.when, sentenceOf(e), e.said, e.thing?.ja ?? '', e.place?.ja ?? '', e.place?.word ?? '', ...e.cast.map((c) => c.ja), e.to?.ja ?? '']),
    ...s.cast.map((c) => c.ja), ...s.sounds, ...unused, ...foundIn(k).flatMap((f) => [f.label, f.word]), ...k.places.map((p) => p.ja), k.time.ja, k.input.genre, k.input.mood].join('\n')
  let shown: string | null = null
  const out: string[] = []
  for (const sentence of k.input.description.normalize('NFKC').split(/[。！!？?\n]+/).map((t) => t.trim()).filter(Boolean)) {
    const lost = words(sentence).filter((w) => !NOT_SEEN.test(w) && !said.includes(w) && !s.settled.includes(w))
    if (lost.length === 0) continue
    // ミラーボールの光のように、場所の景色として出ている言葉もある。3案の文とカットを全部見る
    shown ??= shownText(k)
    const gone = lost.filter((w) => !shown?.includes(w))
    if (gone.length === 0) continue
    // 文の半分以上が使えていなければ、文ごと見せる
    if (sentence.length <= 24 && !s.events.some((e) => sentence.includes(e.plain.slice(0, -1)))) out.push(sentence)
    else out.push(...(gone.length === words(sentence).length ? [sentence] : gone.map((w) => `「${w}」という言葉`)))
  }
  return [...new Set(out)]
}

/**
 * 読み取った話と、使えなかった部分、こちらで決めたこと。
 * 話を直したあとは、直す前から使えていなかった部分だけを出す。本人が書きかえた場面を「使えていません」と言わないため。
 */
function storyIn(k: SongKit): Pick<MvIdeaResult, 'story' | 'unused'> {
  const now = readStoryOf(k)
  if (!k.before) return now
  const before = new Set(readStoryOf(k.before).unused)
  const own = `${k.input.storyFix?.core ?? ''}${k.input.storyFix?.end ?? ''}`.normalize('NFKC')
  return { ...now, unused: now.unused?.filter((u) => before.has(u) || own.includes(u)) }
}

function readStoryOf(k: SongKit): Pick<MvIdeaResult, 'story' | 'unused'> {
  const s = k.story
  if (!s && k.storyFailed) return { unused: k.input.description.normalize('NFKC').split(/[。！!？?\n]+/).map((t) => t.trim()).filter(Boolean) }
  if (!s) return { unused: leftoverIn(k.input) }
  const assumed: string[] = []
  const last = taleEnd(k)
  // 「最後は夜明け」とだけ書いた人に「終わり方が書いていない」と言わない。時間や場所は使っていて、足りないのは動きだけ
  const wroteLast = /(最後|ラスト|終わり|おわり|エンディング)(に|は|で|が)/.test(k.input.description)
  // 「最後は、みんなで歌う」だけのとき。最後にすることは書いてあって、見せ場に使っている
  if (!s.end) assumed.push(`${s.core.marker === 'end' ? 'そのあとの様子は書いていないので' : wroteLast ? '最後に何をするかは書いていないので' : '終わり方が書いていないので'}、「${last.cast.length > 0 ? `${last.cast.map((c) => c.short).join('と')}が、` : ''}${last.line.ja}」で終わらせています`)
  if (k.titlePlaces.length > 0) assumed.push(`曲名の「${k.titlePlaces.join('」「')}」は、舞台には使っていません。使うときは「場所や物を足す」から足せます`)
  const guessed = k.places.filter((p) => p.id.startsWith('free:') && k.ex.unread.some((w) => p.ja.includes(w)))
  if (guessed.length > 0) assumed.push(`「${guessed.map((p) => p.ja).join('」「')}」は、場所として読みました`)
  for (const p of k.places) {
    const acts = s.events.filter((e) => e.assumed && e.place?.id === p.id)
    if (acts.length > 0) assumed.push(`「${acts.map((e) => e.said).join('」「')}」場面の場所は書いていないので、「${p.ja}」にしています`)
  }
  if (k.time.source === 'fallback') assumed.push(`時間帯が書いていないので、「${k.time.ja}」にしています`)
  if (s.journey && k.ex.timeEnd === null) assumed.push(`着いた先の時間帯は、「${k.timeEnd.ja}」にしています`)
  const roleOf = (e: Story['core']): NonNullable<MvIdeaResult['story']>['steps'][number]['role'] =>
    e === s.core && e !== s.end ? 'peak' : e === s.end ? 'end' : e.past ? 'past' : e.start < s.core.start ? 'before' : 'then'
  return {
    story: { gist: s.gist, steps: s.events.map((e) => ({ text: `${e.when ? `${e.when}、` : ''}${sentenceOf(e)}`, role: roleOf(e) })), sounds: s.sounds, assumed, from: s.fromLyrics ? 'lyrics' : 'description', ...(s.fixed ? { fixed: true } : {}) },
    // 「日曜日」と「でも今日は日曜日だった」のように、同じ所を2回言わない
    unused: [...s.unused, ...leftoverWords(k, s.unused)].filter((u, i, all) => !all.some((x, j) => j !== i && (x.length > u.length || (x === u && j < i)) && x.includes(u.replace(/^「(.+)」という言葉$/, '$1')))),
  }
}

/** この曲から拾ったものを、画面の札の形で返す（案を出す前の確認にも使える） */
export function readSong(input: MvIdeaInput): Pick<MvIdeaResult, 'story' | 'unused'> & { found: MvEvidence[]; missing: string[]; guesses: MvEvidence[] } {
  const k = buildKit(prepare(input).input)
  return {
    found: foundIn(k),
    missing: missingIn(k),
    guesses: (k.story ? [k.p1] : [k.p1, k.p2, k.prop, k.prop2]).filter((f, i, all) => f.source === 'fallback' && all.findIndex((x) => x.id === f.id) === i)
      .map((f) => ({ id: f.id, kind: f.kind as MvEvidence['kind'], label: f.ja, sourceLabel: SOURCE_LABEL.fallback, word: '' })),
    ...storyIn(k),
  }
}

/** 「読み取った話」を直す欄の中身 */
export interface StoryForm {
  /** いまの内容（直していれば、直したあと） */
  now: Record<StoryField, string>
  /** 説明から読み取ったまま */
  read: Record<StoryField, string>
  /** 見せ場と最後のほかに、読み取った場面。使わないと決められる */
  rest: string[]
  off: string[]
}

export function storyForm(input: MvIdeaInput): StoryForm {
  const { input: clean } = prepare(input)
  const k = buildKit({ ...clean, storyFix: undefined })
  const s = k.story
  const read = {
    hero: k.hero.source === 'fallback' ? '' : k.hero.ja, other: k.other?.ja ?? '', place: k.p1.source === 'fallback' ? '' : k.p1.ja,
    core: s ? toldOf(s.core) : '', end: s?.end ? toldOf(s.end) : '',
  }
  const fix = clean.storyFix ?? {}
  return {
    read,
    now: { hero: fix.hero ?? read.hero, other: fix.other ?? read.other, place: fix.place ?? read.place, core: fix.core ?? read.core, end: fix.end ?? read.end },
    rest: [...new Set((s?.events ?? []).filter((e) => e !== s?.core && e !== s?.end && !e.inside).map(toldOf))],
    off: fix.off ?? [],
  }
}

/** 欄の中身から、直した所だけを取り出す。何も変えていなければ undefined（読み取りのまま） */
export function fixFrom(form: Pick<StoryForm, 'read'>, now: Record<StoryField, string>, off: string[]): StoryFix | undefined {
  const fix: StoryFix = off.length > 0 ? { off } : {}
  for (const k of STORY_FIELDS) if (now[k].trim() !== form.read[k].trim()) fix[k] = now[k].trim()
  return hasFix(fix) ? fix : undefined
}

/** 実行結果(第1段階)を組み立てる */
export function generateResult(input: MvIdeaInput, context: MvIdeaSongContext): MvIdeaResult {
  const { concepts, conversionNotes } = generateConcepts(input, context)
  return { schemaVersion: MV_IDEA_SCHEMA_VERSION, concepts, conversionNotes, input: sanitizeInput(input), ...readSong(input) }
}

/** 尺の上限(UIの注意書きで参照する) */
export const DURATION_LIMIT_SEC = MAX_DURATION_SEC

