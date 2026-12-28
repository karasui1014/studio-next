import { SINGING_LABEL, videoModel } from '@/core/facts/video'
import { quoted, toEnglish } from './words'
import {
  formatSec,
  type MvApproach, type MvConsistency, type MvGeneration, type MvOrientation, type MvReference, type MvShot, type MvTimelineBlock,
} from './types'

/**
 * プロンプトを組み立てる。使い道が違うので3つに分ける。
 *  1. 画像用 … 最初のコマ。構図・レンズ・場面・人物・光・色・画風
 *  2. 画像から動画用 … 動き・演技・カメラ1つ・終わりの状態だけ（絵に描いてあることは書き直さない）
 *  3. まとめ用 … いまの動画AIに1回で頼む形。参照の役割 → 全体を1文 → 時刻ごと → 音と字幕
 * どれも日本語版を並べ、何を頼んでいるのかが読めるようにする。
 */

type PromptShot = Pick<MvShot, 'composition' | 'cameraMove' | 'subjectMove' | 'background' | 'light'>
  & Partial<Pick<MvShot, 'scene' | 'lyricText' | 'subject' | 'lens' | 'acting' | 'endState' | 'singing' | 'refIds' | 'en'>>

export type ShotPrompts = Pick<MvShot, 'imagePrompt' | 'videoPrompt' | 'negativePrompt' | 'imagePromptJa' | 'videoPromptJa'>

/** 空・記号だけの値を除外する(プロンプトに無意味な言葉を混ぜないため) */
function meaningful(value: string | undefined): string {
  const t = String(value ?? '').trim()
  if (!t || /^[-—ーｰ–]+$/.test(t) || t === '人物なし') return ''
  return t
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
/** 文の終わりをそろえる。空の文は消える */
const sentence = (s: string) => (s ? `${cap(s.trim()).replace(/[.。、,\s]+$/, '')}.` : '')
const line = (label: string, value: string) => (value ? `${label}: ${value.replace(/[.\s]+$/, '')}.` : '')
const jaLine = (label: string, value: string) => (value ? `${label}：${value.replace(/[。\s]+$/, '')}。` : '')
const joined = (parts: string[]) => parts.filter(Boolean).join(' ')
const plainScene = (s: string | undefined) => String(s ?? '').replace(/^見せ場: ?/, '')

/** 場面を英語で。日本語を書き直したときは古い英語を使わず、引用で渡す */
export function sceneEn(shot: PromptShot, c: MvConsistency): string {
  const scene = String(shot.scene ?? '').trim()
  if (scene && shot.en && Object.hasOwn(shot.en, scene)) return shot.en[scene]
  return toEnglish(plainScene(scene) || shot.subjectMove, shot.en, c.en)
}

/** 主役の見た目。すべてのカットで同じ文を入れて、別人になるのを防ぐ */
function characterText(c: MvConsistency, ja: boolean): string {
  const values = [c.characters, c.ageRange, c.hair, c.outfit, c.expression].map(meaningful)
  if (!values[0]) return ''
  return ja ? values.filter(Boolean).join('、') : values.filter(Boolean).map((v) => toEnglish(v, c.en)).join(', ')
}

/** 2人目の人が出るカットか */
const hasOther = (shot: PromptShot) => shot.refIds?.includes('other') ?? false

function eraText(c: MvConsistency): string {
  const era = meaningful(c.era)
  return era && era !== '現代' ? era : ''
}

const isHuman = (shot: PromptShot, c: MvConsistency) =>
  shot.subject === 'human' || shot.subject === 'animal' || (shot.subject === undefined && meaningful(c.characters) !== '')

/** 主役が出るカットか。通りすがりの人や相手役に、主役の見た目を付けないために見る（古い保存には refIds が無い） */
const hasHero = (shot: PromptShot) => shot.refIds === undefined || shot.refIds.includes('hero')

/** ネガティブ欄があるモデル用。長い定型文は効きにくいので、よくある失敗だけにしぼる */
function negativeFor(shot: PromptShot, c: MvConsistency): string {
  return [
    'blurry, low quality, watermark, subtitles, logo',
    isHuman(shot, c) ? 'extra fingers, fused hands, distorted face' : '',
    shot.lyricText ? 'any rendered text, letters, typography' : '',
    // 英語の欄に日本語が混ざらないよう、決まった言葉は英語にする（辞書に無い言葉は引用のまま）
    ...meaningful(c.forbidden).split(/[、,]/).map((w) => toEnglish(w, c.en)),
  ].filter(Boolean).join(', ')
}

export function buildShotPrompts(shot: PromptShot, c: MvConsistency, approach?: MvApproach): ShotPrompts {
  const en = (v: string | undefined) => toEnglish(meaningful(v), shot.en, c.en)
  const abstract = shot.subject === 'abstract' || approach === 'abstract'
  const heroIn = isHuman(shot, c) && hasHero(shot) && !abstract
  const otherIn = isHuman(shot, c) && hasOther(shot) && !abstract && meaningful(c.other) !== ''
  const background = meaningful(shot.background) || meaningful(c.stage)
  const light = meaningful(shot.light) || meaningful(c.light)
  const roomForText = shot.lyricText && approach === 'lyric-graphic'

  const imagePrompt = joined([
    sentence([en(shot.composition), en(shot.lens)].filter(Boolean).join(', ')),
    sentence(sceneEn(shot, c)),
    line('Setting', [en(background), en(eraText(c))].filter(Boolean).join(', ')),
    heroIn ? line('Character', characterText(c, false)) : '',
    otherIn ? line(heroIn ? 'Second character' : 'Character', en(c.other)) : '',
    abstract ? 'Only shapes, light and color; no people and no recognizable objects.' : '',
    line('Light', en(light)),
    line('Color', en(c.colors)),
    line('Style', en(c.texture)),
    roomForText ? 'Keep the empty area clean and simple; lyrics are added later in editing.' : '',
  ])
  const imagePromptJa = [
    jaLine('構図', [shot.composition, shot.lens].filter(Boolean).join('、')),
    jaLine('場面', plainScene(shot.scene) || shot.subjectMove),
    jaLine('場所', [background, eraText(c)].filter(Boolean).join('、')),
    heroIn ? jaLine('人物', characterText(c, true)) : '',
    otherIn ? jaLine(heroIn ? '2人目' : '人物', meaningful(c.other)) : '',
    abstract ? '形と光と色だけ。人や物は出さない。' : '',
    jaLine('光', light),
    jaLine('色', c.colors),
    jaLine('画風', c.texture),
    roomForText ? '空けた所はすっきりさせる（歌詞は編集で載せる）。' : '',
  ].filter(Boolean).join('')

  const still = approach === 'still-anime'
  const motionEn = still
    ? 'the drawing itself stays still; only light, dust and hair move very slightly'
    : sceneEn(shot, c)
  const motionJa = still ? '絵は止めたまま。光・空気・髪だけを、ほんの少し動かす' : plainScene(shot.scene) || shot.subjectMove
  const videoPrompt = joined([
    line('Motion', motionEn),
    shot.singing ? 'The mouth moves in time with the attached song.' : '',
    still ? '' : line('Performance', en(shot.acting)),
    line('Camera', en(shot.cameraMove)),
    still ? '' : line('Ending', en(shot.endState)),
  ])
  const videoPromptJa = [
    jaLine('動き', motionJa),
    shot.singing ? '添付した曲に合わせて口を動かす。' : '',
    still ? '' : jaLine('演技', meaningful(shot.acting)),
    jaLine('カメラ', shot.cameraMove),
    still ? '' : jaLine('終わり', meaningful(shot.endState)),
  ].filter(Boolean).join('')

  return { imagePrompt, videoPrompt, negativePrompt: negativeFor(shot, c), imagePromptJa, videoPromptJa }
}

// ---------------------------------------------------------------------------
// 1回の生成にまとめる
// ---------------------------------------------------------------------------

/** 動画AIがまだ決まっていないとき、1回の長さはここまで（どの主力モデルでも作れる長さ） */
export const UNDECIDED_MAX_SEC = 15
export const UNDECIDED_MIN_SEC = 4
/** 1カットの長さの上限。選んだ動画AIが1回で作れる長さまで。動画AIを使わない企画には無い */
export function cutLimit(modelId: string | undefined, approach?: MvApproach): { sec: number; name: string } | null {
  if (approach === 'still-anime') return null
  const model = videoModel(modelId ?? '')
  return { sec: model?.maxSec ?? UNDECIDED_MAX_SEC, name: model?.name ?? '' }
}

/** 1回の中に入れるカットの上限。多すぎると、どれかが飛ばされやすい */
const MAX_CUTS = 6

const secondsOf = (s: Pick<MvShot, 'startSec' | 'endSec'>) => Math.max(1, Math.ceil(s.endSec - s.startSec - 0.001))

/** となり合うショットを、区間ごとに、同じくらいの長さで分ける */
function groupShots(shots: MvShot[], maxSec: number): MvShot[][] {
  const groups: MvShot[][] = []
  let run: MvShot[] = []
  const singers: MvShot[][] = []
  const flush = () => {
    if (run.length === 0) return
    const total = run.reduce((s, x) => s + secondsOf(x), 0)
    const pieces = Math.max(Math.ceil(total / maxSec), Math.ceil(run.length / MAX_CUTS))
    const target = total / pieces
    let current: MvShot[] = []
    let len = 0
    for (const s of run) {
      const sec = secondsOf(s)
      const full = len + sec > maxSec || current.length >= MAX_CUTS
      // 目標の長さに近いほうで区切る。最後に短い切れはしが残らないようにする
      const better = len > 0 && len + sec / 2 > target
      if (current.length > 0 && (full || better)) { groups.push(current); current = []; len = 0 }
      current.push(s)
      len += sec
    }
    if (current.length > 0) groups.push(current)
    run = []
  }
  let block: string | undefined
  for (const s of shots) {
    // 歌うカットは音声を渡して作るので、ほかのカットと混ぜない。
    // あいだの景色は、同じ区間でまとめて1本にする（編集で分けて置く）
    if (s.singing) { singers.push([s]); continue }
    if (s.block !== block) { flush(); block = s.block }
    run.push(s)
  }
  flush()
  return [...groups, ...singers].sort((a, b) => a[0].no - b[0].no)
}

const MINIMAX_CAMERA: [RegExp, string][] = [
  [/固定/, '[static]'], [/ズーム|ドリー/, '[zoom]'], [/横/, '[pan]'],
]

export interface GenerationOptions {
  modelId?: string
  approach?: MvApproach
  orientation?: MvOrientation
  songOffsetSec?: number
  timeline?: MvTimelineBlock[]
  /** 全体を1文で言うときの、感情の英語・日本語 */
  mood?: { ja: string; en: string }
}

export function buildGenerations(
  shots: MvShot[],
  c: MvConsistency,
  references: MvReference[],
  o: GenerationOptions = {},
): MvGeneration[] {
  // 静止画を編集で動かす企画では、動画AIを使わない
  if (o.approach === 'still-anime') return []
  const model = videoModel(o.modelId ?? '')
  const maxSec = model?.maxSec ?? UNDECIDED_MAX_SEC
  const minSec = model?.minSec ?? UNDECIDED_MIN_SEC
  const offset = o.songOffsetSec ?? 0
  const ratio = o.orientation === 'vertical' ? '9:16' : '16:9'

  return groupShots(shots, maxSec).map((group, gi) => {
    const singing = group.some((s) => s.singing)
    // 「もう一人の自分」が出るカットには、主役の画像を渡す
    const twinIn = c.twin === true && group.some((s) => s.refIds?.includes('other'))
    const used = references.filter((r) => group.some((s) => s.refIds?.includes(r.id)) || (twinIn && r.id === 'hero'))
    const refs = used.map((r, i) => ({ tag: `@Image ${i + 1}`, refId: r.id, name: r.name }))
    const first = group[0]
    const last = group[group.length - 1]
    const lines: string[] = []
    const linesJa: string[] = []
    let t = 0
    const spare = Math.max(0, minSec - group.reduce((s, x) => s + secondsOf(x), 0))
    group.forEach((s, i) => {
      const sec = Math.min(maxSec, secondsOf(s)) + (i === group.length - 1 ? spare : 0)
      const camera = toEnglish(s.cameraMove, s.en, c.en)
      const tag = model?.id === 'minimax-h3' ? MINIMAX_CAMERA.find(([re]) => re.test(s.cameraMove))?.[1] ?? '' : ''
      const span = `${t}–${t + sec}s`
      lines.push(joined([
        `${span}:`,
        sentence([toEnglish(s.composition, s.en, c.en), camera].filter(Boolean).join(', ')),
        tag,
        sentence(sceneEn(s, c)),
        s.acting ? sentence(toEnglish(s.acting, s.en, c.en)) : '',
        i > 0 && s.background !== group[i - 1].background ? line('Setting', toEnglish(s.background, s.en, c.en)) : '',
        i === group.length - 1 && s.endState ? line('Ends as', toEnglish(s.endState, s.en, c.en)) : '',
      ]))
      linesJa.push([
        `${t}〜${t + sec}秒：`,
        `${s.composition}、カメラは「${s.cameraMove}」。`,
        `${plainScene(s.scene).replace(/。$/, '')}。`,
        s.acting ? `${s.acting}。` : '',
        i > 0 && s.background !== group[i - 1].background ? jaLine('場所', s.background) : '',
        i === group.length - 1 && s.endState ? jaLine('終わり', s.endState) : '',
      ].join(''))
      t += sec
    })

    const roleEn = (r: MvReference) => (r.role === 'character' ? 'the character' : r.role === 'place' ? 'the location' : 'the prop')
    const roleJa = (r: MvReference) => (r.role === 'character' ? '人物' : r.role === 'place' ? '場所' : '小道具')
    const refEn = used.map((r, i) => `@Image ${i + 1} is ${roleEn(r)}: ${toEnglish(r.name, c.en)}.`).join(' ')
    const refJa = used.map((r, i) => `@Image ${i + 1} は${roleJa(r)}（${r.name}）。`).join('')
    const heroAt = used.findIndex((r) => r.id === 'hero') + 1
    const twinEn = twinIn && heroAt > 0 ? ` @Image ${heroAt} is also the second person: ${toEnglish(meaningful(c.other), c.en)}. Two people with one identical look.` : ''
    const twinJa = twinIn && heroAt > 0 ? `@Image ${heroAt} は2人目（${meaningful(c.other)}）にも使う。同じ見た目の人が2人いる。` : ''
    const abstract = o.approach === 'abstract'
    const overallEn = joined([
      sentence(`${o.mood ? `a ${o.mood.en} ` : 'a '}${abstract ? 'abstract sequence' : group.length > 1 ? `sequence of ${group.length} cuts` : 'single shot'}, ${abstract ? 'shapes and light only' : toEnglish(first.background, first.en, c.en)}`)
        .replace(/^A ([aeiou])/i, (_, v: string) => `An ${v}`),
      line('Style', toEnglish(c.texture, c.en)),
      line('Light and color', [toEnglish(first.light, first.en, c.en), toEnglish(c.colors, c.en)].filter(Boolean).join('; ')),
      abstract || used.some((r) => r.role === 'character') || !group.some((s) => (s.subject === 'human' || s.subject === 'animal') && hasHero(s))
        ? '' : line('Character', characterText(c, false)),
    ])
    const overallJa = [
      `${o.mood ? `${o.mood.ja}のある、` : ''}${abstract ? '形と光だけの映像' : `${first.background}の場面`}。`,
      jaLine('画風', c.texture),
      jaLine('光と色', [first.light, c.colors].filter(Boolean).join('、')),
    ].join('')

    const from = offset + first.startSec
    const to = offset + last.endSec
    const lyric = group.map((s) => s.lyricText).filter(Boolean).join(' / ')
    const soundEn = singing
      ? `@Audio 1 is the song. The character sings along with it${lyric ? `: ${quoted(lyric)}` : ''}. Use only this audio. No subtitles, no on-screen text.`
      : 'Sound: only the natural sounds of the scene. No background music. No subtitles, no on-screen text.'
    const soundJa = singing
      ? `@Audio 1 は曲の音声。それに合わせて歌う${lyric ? `（「${lyric}」）` : ''}。音はこの音声だけ。字幕や画面の文字は入れない。`
      : '音：その場の自然な音だけ。BGMは入れない。字幕や画面の文字も入れない。'

    const total = group.reduce((s, x) => s + secondsOf(x), 0)
    const notes: string[] = []
    if (singing) {
      notes.push(`曲の${formatSec(from)}〜${formatSec(to)}を切り出し、音声（@Audio 1）として渡します`)
      if (!model) notes.push('口が曲に合うモデルを選んでください（いまの第一候補は Muse Video 2 です）')
      else if (model.singing !== 'good') {
        notes.push(`${model.name} の歌の口合わせは「${SINGING_LABEL[model.singing]}」です。${model.singingNote || '短い長さで試してから進めてください'}`)
        if (model.singing === 'no') notes.push('このカットだけ別のモデル（Muse Video 2 など）で作るか、後ろ姿に変えてください')
      }
    }
    if (group.some((s, i) => i > 0 && s.no !== group[i - 1].no + 1)) {
      notes.push('あいだに歌うカットが入ります。1本で作ってから、編集で切り分けて置いてください')
    }
    if (total > maxSec) {
      notes.push(`このカットは${total}秒ですが、${model ? `${model.name} が` : '多くのモデルが'}1回で作れるのは${maxSec}秒までです。${total - maxSec}秒足りなくなるので、カットを分けてください`)
    }
    if (spare > 0) notes.push(`${model ? `${model.name} は` : '多くのモデルは'}最短${minSec}秒なので、${t}秒で作って前から${total}秒を使います`)

    return {
      no: gi + 1,
      startSec: first.startSec,
      endSec: last.endSec,
      lengthSec: t,
      block: first.block ?? '',
      shotNos: group.map((s) => s.no),
      singing,
      refs,
      prompt: [`${refEn}${twinEn}`, overallEn, ...lines, soundEn, `Aspect ratio ${ratio}.`].filter(Boolean).join('\n'),
      promptJa: [`${refJa}${twinJa}`, overallJa, ...linesJa, soundJa, `画面の比率は${ratio}。`].filter(Boolean).join('\n'),
      notes,
    }
  })
}

/** 参照画像のプロンプト。人物は白い背景の全身、場所は人のいない広い画にする */
export function referencePrompt(
  role: MvReference['role'], name: string, c: MvConsistency, look = '', timeJa = '',
): Pick<MvReference, 'prompt' | 'promptJa'> {
  const n = toEnglish(name, c.en)
  const style = toEnglish(c.texture, c.en)
  if (role === 'character') {
    const full = look || characterText(c, true)
    const fullEn = look ? [n, toEnglish(look, c.en)].join(', ') : characterText(c, false)
    return {
      prompt: `Character reference sheet on a plain light gray background: front, side and back views, full body, standing relaxed, same outfit in every view. Character: ${fullEn}. Style: ${style}. No text.`,
      promptJa: `人物の設定画。うすい灰色の無地の背景に、正面・横・後ろの全身を並べる。自然に立ち、服はどれも同じ。人物：${look ? `${name}、${look}` : full}。画風：${c.texture}。文字は入れない。`,
    }
  }
  if (role === 'place') {
    return {
      prompt: `Wide view of the location with no people: ${n}${timeJa ? `, ${toEnglish(timeJa, c.en)}` : ''}. Clear layout, eye level. Color: ${toEnglish(c.colors, c.en)}. Style: ${style}. No text.`,
      promptJa: `だれもいない場所の広い画：${name}${timeJa ? `（${timeJa}）` : ''}。位置関係が分かる、目の高さ。色：${c.colors}。画風：${c.texture}。文字は入れない。`,
    }
  }
  return {
    prompt: `Single object centered on a plain light gray background: ${n}. Whole shape visible, soft even light. Style: ${style}. No text.`,
    promptJa: `うすい灰色の無地の背景に、物をひとつだけ真ん中に置く：${name}。全体の形が見える、やわらかい光。画風：${c.texture}。文字は入れない。`,
  }
}

