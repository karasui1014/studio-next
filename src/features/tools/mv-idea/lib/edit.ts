import { endsFor, playKind, playsFor } from './cutting'
import { newId } from './deps'
import { matchMotifs } from './motifs'
import { COMPOSITIONS as C } from './phrases'
import type { MvPlanDetail, MvShot, MvTimelineBlock } from './types'
import { shotSeconds } from './types'

/**
 * 画面からのカットの手直し。どれも新しい配列を返し、元の配列は変えない。
 *
 * ■ 曲の側は動かさない
 * サビが始まる時刻は曲で決まっている。1カットをのばすと、後ろのカットが全部ずれて
 * サビの頭に合わなくなるので、
 *  - どの区間が何秒ずれたかを出す（sectionDrift）
 *  - 区間ごとに秒数をならして、曲に合わせ直す（fitToSong）
 * を用意する。timeline（曲の区間）は書きかえない。
 */

export const MIN_CUT_SEC = 1
export const MAX_CUT_SEC = 45

/** 番号と時刻を、先頭から振り直す。秒は整数でそろえる */
function relay(shots: MvShot[]): MvShot[] {
  let at = 0
  return shots.map((s, i) => {
    const len = Math.max(MIN_CUT_SEC, Math.round(shotSeconds(s)))
    const startSec = at
    at += len
    return { ...s, no: i + 1, startSec, endSec: at }
  })
}

/**
 * 前後のカットと入れかえる。
 * 区間と歌詞は曲の時刻に付いているものなので、場所に残して、映像の中身だけを入れかえる。
 */
export function swapShot(shots: MvShot[], id: string, direction: 'up' | 'down'): MvShot[] {
  const i = shots.findIndex((s) => s.id === id)
  const j = direction === 'up' ? i - 1 : i + 1
  if (i === -1 || j < 0 || j >= shots.length) return shots
  const place = (s: MvShot, at: MvShot): MvShot => ({ ...s, block: at.block, lyricText: at.lyricText })
  const next = [...shots]
  next[i] = place(shots[j], shots[i])
  next[j] = place(shots[i], shots[j])
  return relay(next)
}

/** すぐ後ろに同じカットを足す。歌詞まで写すと同じ行が2回出るので、写さない */
export function copyShot(shots: MvShot[], id: string): MvShot[] {
  const i = shots.findIndex((s) => s.id === id)
  if (i === -1) return shots
  const copy: MvShot = { ...shots[i], id: newId(), lyricText: undefined }
  return relay([...shots.slice(0, i + 1), copy, ...shots.slice(i + 1)])
}

/** 消す。最後の1カットは消さない。歌詞は、同じ区間のとなりのカットへ移す */
export function dropShot(shots: MvShot[], id: string): MvShot[] {
  const i = shots.findIndex((s) => s.id === id)
  if (i === -1 || shots.length <= 1) return shots
  const gone = shots[i]
  const next = shots.filter((s) => s.id !== id)
  if (gone.lyricText) {
    const near = [i - 1, i].find((n) => next[n]?.block === gone.block)
    if (near !== undefined) {
      const words = near < i ? [next[near].lyricText, gone.lyricText] : [gone.lyricText, next[near].lyricText]
      next[near] = { ...next[near], lyricText: words.filter(Boolean).join(' / ') }
    }
  }
  return relay(next)
}

export function setShotSeconds(shots: MvShot[], id: string, seconds: number): MvShot[] {
  const len = Math.min(MAX_CUT_SEC, Math.max(MIN_CUT_SEC, Math.round(seconds)))
  if (!Number.isFinite(len)) return shots
  return relay(shots.map((s) => (s.id === id ? { ...s, endSec: s.startSec + len } : s)))
}

/** 利用者が書きかえられる項目 */
export type ShotText = Pick<MvShot, 'scene' | 'composition' | 'cameraMove' | 'acting' | 'endState' | 'lyricText'>

// ---------------------------------------------------------------------------
// だれが出るカットか
// ---------------------------------------------------------------------------

/** そのカットに出る人。hero と other は参照画像がある人、someone は通りすがりの人など */
export type Cast = 'none' | 'hero' | 'other' | 'both' | 'someone'
/** ref は参照画像の id。3人目からは other2, other3 … */
export interface CastPerson { id: 'hero' | 'other'; name: string; ref?: string }

/** この企画に出てくる人。名前は「人物・色・画風の設定」と参照画像から取る */
export function castOf(detail: Pick<MvPlanDetail, 'consistency' | 'references'>): CastPerson[] {
  const hero = detail.consistency.characters.trim()
  if (!hero || hero === '人物なし') return []
  // 「もう一人の自分」には、自分の参照画像が無い（主役の1枚を使う）
  const twin: CastPerson[] = detail.consistency.twin && detail.consistency.other ? [{ id: 'other', name: detail.consistency.other.split('、')[0], ref: 'other' }] : []
  const others = (detail.references ?? []).filter((r) => /^other\d*$/.test(r.id))
  return [{ id: 'hero', name: hero }, ...twin, ...others.map((r) => ({ id: 'other' as const, name: r.name, ref: r.id }))]
}

export function castOfShot(shot: Pick<MvShot, 'subject' | 'refIds'>): Cast {
  if (shot.subject !== 'human' && shot.subject !== 'animal') return 'none'
  const hero = shot.refIds?.includes('hero') ?? true
  const other = shot.refIds?.some((r) => r.startsWith('other')) ?? false
  return hero && other ? 'both' : hero ? 'hero' : other ? 'other' : 'someone'
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 「帰省した孫、20代」なら「帰省した孫」と「孫」で探す */
function namesOf(p: CastPerson): string[] {
  const full = p.name.split(/[、,。（(\n]/)[0].trim()
  const tail = full.match(/[一-龯々]+$|[ァ-ヴー]+$|[^の]+$/)?.[0] ?? ''
  return [...new Set([full, full.split('の').pop() ?? '', tail])].filter(Boolean)
}

/** 主役のほかの人のうち、その文に名前が出てくる人の参照画像。1人しかいなければ、その人 */
function otherRefs(scene: string, people: CastPerson[]): string[] {
  const others = people.filter((p) => p.id === 'other')
  const named = others.filter((p) => namesOf(p).some((n) => scene.includes(n)))
  return (named.length > 0 ? named : others.slice(0, 1)).map((p) => p.ref ?? 'other')
}

/** 書いた文から、だれが出るかを読む。分からないときは null（いまのままにする） */
export function readCast(scene: string, people: CastPerson[]): Cast | null {
  const text = scene.replace(/^見せ場: ?/, '')
  // 「孫の手紙」は物の話なので、「孫が」「孫を」のように書かれているときだけ、出る人とみなす
  const on = (n: string) => new RegExp(`(^|[^一-龯々])${escaped(n)}(たち|さん|ちゃん|くん)?(が|は|も|を|に|と|へ|で|、|。|$)`).test(text)
  const hero = people.some((p) => p.id === 'hero' && (namesOf(p).some(on) || on('主人公')))
  const other = people.some((p) => p.id === 'other' && namesOf(p).some(on))
  if (hero || other) return hero && other ? 'both' : hero ? 'hero' : 'other'
  if (/(だれ|誰|人)も(い|映ら|写ら|出)|人影(の|が)な|無人の/.test(text)) return 'none'
  const someone = matchMotifs(text).some((m) => m.motif.kind === 'who' && !m.absent && /^(たち|さん)?(が|は|も)/.test(text.slice(m.index + m.word.length)))
  return someone ? 'someone' : null
}

/** 自動で入れた文か。利用者が書いた文は、勝手に変えない */
const isAuto = (s: MvShot, v: string | undefined) => !v || (s.en !== undefined && Object.hasOwn(s.en, v))

/** 出る人・場面・構図が変わったあと、参照・演技・終わりの状態を合わせ直す */
function refit(before: MvShot, next: MvShot, cast: Cast, creature: boolean, keep: { acting: boolean; endState: boolean }, cast2: CastPerson[] = []): MvShot {
  if (before.subject === 'abstract') return next
  const human = cast !== 'none'
  const out: MvShot = { ...next }
  const isPerson = (x: string) => x === 'hero' || /^other\d*$/.test(x)
  const others = cast === 'both' || cast === 'other' ? otherRefs(next.scene, cast2) : []
  const people = [...(cast === 'both' || cast === 'hero' ? ['hero'] : []), ...(cast === 'both' || cast === 'other' ? (others.length > 0 ? others : ['other']) : [])]
  if (cast !== castOfShot(before) || (cast2.length > 2 && next.scene !== before.scene && others.length > 0)) {
    out.refIds = [...people, ...(before.refIds ?? []).filter((x) => !isPerson(x))]
    out.subject = !human ? 'place' : creature && cast === 'hero' ? 'animal' : 'human'
    if (!human) out.singing = undefined
  }
  const action = out.subjectMove
  const words = { ...out.en }
  if (!keep.endState && isAuto(before, before.endState)) {
    const ends = endsFor(action, !human ? 'none' : out.subject === 'animal' ? 'animal' : 'human', { singing: out.singing })
    if (!ends.some((e) => e.ja === before.endState)) {
      const end = ends[before.no % ends.length]
      out.endState = end.ja
      words[end.ja] = end.en
    }
  }
  if (!keep.acting && isAuto(before, before.acting)) {
    if (!human || out.subject === 'animal' || out.singing) out.acting = undefined
    else if (!before.acting || playKind(action, out.composition) !== playKind(before.subjectMove, before.composition)) {
      const plays = playsFor(action, out.composition)
      const play = plays[before.no % plays.length]
      out.acting = play.ja
      words[play.ja] = play.en
    }
  }
  out.en = words
  return out
}

/**
 * 文を直す。場面を書きかえたら、出る人の参照画像・演技・終わりの状態も、新しい文に合わせる。
 * cast を渡すと、文から読まずに、その人が出るカットにする。
 */
export function setShotText(shots: MvShot[], id: string, text: Partial<ShotText>, people: CastPerson[] = [], cast?: Cast): MvShot[] {
  const creature = shots.some((s) => s.subject === 'animal' && s.refIds?.includes('hero'))
  return shots.map((s) => {
    if (s.id !== id) return s
    const next = { ...s, ...text }
    const changed = text.scene !== undefined && text.scene !== s.scene
    // 場面を書きかえたら、動きの欄（CSVに出る）も古いまま残さない
    if (changed) next.subjectMove = next.scene.replace(/^見せ場: ?/, '')
    const now = castOfShot(s)
    const who = cast ?? (changed ? readCast(next.scene, people) ?? now : now)
    if (!changed && who === now && next.composition === s.composition) return next
    const wrote = (key: 'acting' | 'endState') => key in text && (text[key] || undefined) !== (s[key] || undefined)
    return refit(s, next, who, creature, { acting: wrote('acting'), endState: wrote('endState') }, people)
  })
}

// ---------------------------------------------------------------------------
// 動画AIが1回で作れる長さ
// ---------------------------------------------------------------------------

/** 動画AIが1回で作れる長さより長いカット */
export const tooLong = (shots: MvShot[], maxSec: number): MvShot[] => shots.filter((s) => Math.round(shotSeconds(s)) > maxSec)

/**
 * 長すぎるカットを、上限に収まる数に分ける。
 * 同じ画が続くと切れ目が目立つので、2つ目からは構図を変える。合計の秒数は変えないので、曲とはずれない。
 */
export function splitShot(shots: MvShot[], id: string, maxSec: number): MvShot[] {
  const i = shots.findIndex((s) => s.id === id)
  if (i === -1) return shots
  const shot = shots[i]
  const total = Math.round(shotSeconds(shot))
  const count = Math.max(2, Math.ceil(total / maxSec))
  if (total < count * MIN_CUT_SEC) return shots
  const list = (shot.subject === 'human' || shot.subject === 'animal' ? [C.bust, C.fullBody, C.profile]
    : shot.subject === 'object' ? [C.objectMacro, C.objectFront, C.topDown]
      : shot.subject === 'abstract' ? [C.fullTexture, C.abstractCenter, C.horizonMinimal] : [C.scenery, C.lowWide, C.throughFrame]).filter((c) => c.ja !== shot.composition)
  const plain = shot.scene.replace(/^見せ場: ?/, '')
  const again = `${plain}（別の角度から）`
  const sceneEn = shot.en?.[shot.scene]
  let at = shot.startSec
  const parts = Array.from({ length: count }, (_, n): MvShot => {
    const startSec = at
    at = shot.startSec + Math.round((total * (n + 1)) / count)
    const base: MvShot = { ...shot, startSec, endSec: at, ...(n < count - 1 ? { transition: '次へは、0.3秒だけ重ねる' } : {}) }
    if (n === 0) return base
    const next: MvShot = {
      ...base, id: newId(), scene: again, composition: list[(n - 1) % list.length].ja, lyricText: undefined, editMemo: '',
      en: { ...shot.en, ...(sceneEn ? { [again]: `${sceneEn}, seen from another angle` } : {}) },
    }
    return refit(shot, next, castOfShot(shot), shot.subject === 'animal', { acting: false, endState: true })
  })
  return relay([...shots.slice(0, i), ...parts, ...shots.slice(i + 1)])
}

/** 同じ区間のカットをまとめる */
export function shotsBySection(timeline: MvTimelineBlock[], shots: MvShot[]): { block: MvTimelineBlock; shots: MvShot[] }[] {
  return timeline.map((block) => ({ block, shots: shots.filter((s) => s.block === block.label) }))
}

export interface Drift {
  label: string
  /** 曲の中で始まる時刻と、いまのカットで始まる時刻 */
  songSec: number
  cutSec: number
}

/** 曲の区間の頭と、カットの頭がずれている所 */
export function sectionDrift(timeline: MvTimelineBlock[], shots: MvShot[]): Drift[] {
  const out: Drift[] = []
  for (const { block, shots: list } of shotsBySection(timeline, shots)) {
    // 曲の頭の区間を全部消したときは、次の区間が0秒から始まるのが正しい
    if (list.length > 0 && list[0].no > 1 && Math.abs(list[0].startSec - block.startSec) >= 0.5) {
      out.push({ label: block.label, songSec: block.startSec, cutSec: list[0].startSec })
    }
  }
  return out
}

/** 曲の長さとの差（秒）。プラスなら長い */
export function lengthGap(timeline: MvTimelineBlock[], shots: MvShot[]): number {
  const song = timeline[timeline.length - 1]?.endSec ?? 0
  return Math.round((shots[shots.length - 1]?.endSec ?? 0) - song)
}

/** 区間ごとに秒数をならして、曲の区間に合わせ直す。カットの数と順番は変えない */
export function fitToSong(timeline: MvTimelineBlock[], shots: MvShot[]): MvShot[] {
  const sections = shotsBySection(timeline, shots)
  // カットを全部消した区間の時間は、前の区間（無ければ次の区間）が受け持つ
  const targets = new Map<string, number>()
  let waiting = 0
  let last: string | null = null
  for (const { block, shots: list } of sections) {
    const len = Math.round(block.endSec - block.startSec)
    if (list.length === 0) {
      if (last) targets.set(last, (targets.get(last) ?? 0) + len)
      else waiting += len
      continue
    }
    targets.set(block.label, len + waiting)
    waiting = 0
    last = block.label
  }
  const lengths = new Map<string, number>()
  for (const { block, shots: list } of sections) {
    const target = targets.get(block.label)
    if (target === undefined) continue
    const sec = list.map((s) => Math.max(MIN_CUT_SEC, Math.round(shotSeconds(s))))
    let diff = target - sec.reduce((a, b) => a + b, 0)
    while (diff !== 0) {
      // のばすときは短いカットから、縮めるときは長いカットから、1秒ずつ
      let at = 0
      for (let i = 1; i < sec.length; i++) if (diff > 0 ? sec[i] < sec[at] : sec[i] > sec[at]) at = i
      if (diff < 0 && sec[at] <= MIN_CUT_SEC) break
      sec[at] += diff > 0 ? 1 : -1
      diff += diff > 0 ? -1 : 1
    }
    list.forEach((s, i) => lengths.set(s.id, sec[i]))
  }
  return relay(shots.map((s) => ({ ...s, endSec: s.startSec + (lengths.get(s.id) ?? shotSeconds(s)) })))
}
