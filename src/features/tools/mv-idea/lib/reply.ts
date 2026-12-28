import { readReply } from '@/core/handoff/reply'
import { CAMERA_MOVES, COMPOSITIONS } from './phrases'
import { setShotText, type CastPerson } from './edit'
import { removeNames } from './names'
import { isEnglish, tidyEnglish } from './ownWords'
import type { MvShot } from './types'

/**
 * AIチャットで直してもらったカットを、ショット表に戻す。
 * 英語も一緒に書いてもらうので、辞書に無い場面でも、動画AIに渡す文まで英語でそろう。
 */
export const REPLY_NAME = 'ショット'

const ja = (list: Record<string, { ja: string }>) => [...new Set(Object.values(list).map((x) => x.ja))]
/** 画面に文字を描かせる構図は、頼む一覧に入れない */
export const REPLY_COMPOSITIONS = ja(COMPOSITIONS).filter((c) => !/文字|テキスト|歌詞/.test(c))
export const REPLY_CAMERAS = ja(CAMERA_MOVES)

export interface ShotReply {
  no: number
  scene: string
  en?: string
  composition?: string
  cameraMove?: string
}

const cellsOf = (line: string) => line.split(/[｜|]/).map((c) => c.replace(/\*\*/g, '').trim()).filter(Boolean)

/** 返事から、直したカットを読む。ショット表に無い番号と、いまと同じ内容の行は入れない */
export function readShotsReply(reply: string, shots: readonly MvShot[]): ShotReply[] {
  const text = readReply(reply, REPLY_NAME)
  if (text === null) return []
  const rows = new Map<number, ShotReply>()
  for (const line of text.split('\n')) {
    const [head, scene, ...rest] = cellsOf(line)
    const no = Number(head?.normalize('NFKC').match(/^[-・\s]*S?\s*0*(\d{1,3})$/i)?.[1])
    const shot = shots.find((s) => s.no === no)
    if (!shot || !scene) continue
    const en = rest.map(tidyEnglish).find(isEnglish)
    const composition = rest.find((c) => REPLY_COMPOSITIONS.includes(c))
    const cameraMove = rest.find((c) => REPLY_CAMERAS.includes(c))
    const now = shot.scene.replace(/^見せ場: ?/, '')
    if (scene === now && (!composition || composition === shot.composition) && (!cameraMove || cameraMove === shot.cameraMove)) continue
    rows.set(no, { no, scene, ...(en ? { en } : {}), ...(composition ? { composition } : {}), ...(cameraMove ? { cameraMove } : {}) })
  }
  return [...rows.values()].sort((a, b) => a.no - b.no)
}

/** 直したカットを入れる。人や作品の名前は、手で書いたときと同じように外す */
export function adoptShots(shots: MvShot[], rows: readonly ShotReply[], people: CastPerson[] = []): { shots: MvShot[]; names: string[] } {
  const names = new Set<string>()
  const clean = (t: string) => {
    const done = removeNames(t)
    done.names.forEach((n) => names.add(n))
    return done.text
  }
  let next = shots
  for (const row of rows) {
    const shot = next.find((s) => s.no === row.no)
    if (!shot) continue
    const scene = `${shot.scene.match(/^見せ場: ?/)?.[0] ?? ''}${clean(row.scene)}`
    const en = row.en ? clean(row.en) : ''
    next = setShotText(next, shot.id, {
      scene, ...(row.composition ? { composition: row.composition } : {}), ...(row.cameraMove ? { cameraMove: row.cameraMove } : {}),
    }, people)
    if (en) next = next.map((s) => (s.id === shot.id ? { ...s, en: { ...s.en, [scene]: en } } : s))
  }
  return { shots: next, names: [...names] }
}
