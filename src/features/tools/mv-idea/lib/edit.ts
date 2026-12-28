import { newId } from './deps'
import type { MvShot, MvTimelineBlock } from './types'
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

export function setShotText(shots: MvShot[], id: string, text: Partial<ShotText>): MvShot[] {
  return shots.map((s) => {
    if (s.id !== id) return s
    const next = { ...s, ...text }
    // 場面を書きかえたら、動きの欄（CSVに出る）も古いまま残さない
    if (text.scene !== undefined && text.scene !== s.scene) next.subjectMove = text.scene.replace(/^見せ場: ?/, '')
    return next
  })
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
