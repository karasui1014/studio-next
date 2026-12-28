import type { Song, SongStatus } from '@/core/storage/songs'

/**
 * 一覧に出す、更新した日。
 * 今年でない日には年を付ける（去年の12月29日が「12月29日」と、あしたの日付のように見えていた）。
 * 「昨日」は、24時間前ではなく、日付が変わったかどうかで決める。
 */
export function updatedText(iso: string, now: Date = new Date()): string {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const d = new Date(t)
  const midnight = (v: Date) => new Date(v.getFullYear(), v.getMonth(), v.getDate()).getTime()
  const day = Math.round((midnight(now) - midnight(d)) / 86400000)
  if (day === 0) return '今日'
  if (day === 1) return '昨日'
  if (day > 1 && day < 7) return `${day}日前`
  const year = d.getFullYear() === now.getFullYear() ? '' : `${d.getFullYear()}年`
  return `${year}${d.getMonth() + 1}月${d.getDate()}日`
}

/** 進み具合で絞るボタン。曲が少ないうちや、全部が同じ進み具合のときは、出さない */
export function statusFilters(songs: Song[], order: readonly { id: SongStatus }[]): { id: SongStatus; count: number }[] {
  const list = order.map(({ id }) => ({ id, count: songs.filter((s) => s.status === id).length })).filter((v) => v.count > 0)
  return songs.length > 6 && list.length > 1 ? list : []
}
