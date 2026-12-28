/**
 * 「いつ確かめた情報か」を扱う。
 *
 * Suno や動画AIは数か月で変わる。確認日を必ず一緒に出し、
 * 日がたったら画面が自分から「古いかもしれません」と言うようにする。
 * （2026年8月の情報が、12月まで「最新」と表示され続けていた反省から）
 */

/** これより日がたった確認日には、注意を添える */
export const STALE_AFTER_DAYS = 90

/** YYYY-MM-DD を端末の現地時間の日付として読む。形が違う・存在しない日付なら null */
function parseDay(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(y, mo - 1, d)
  return date.getMonth() === mo - 1 && date.getDate() === d ? date : null
}

export function daysSince(iso: string, now: Date = new Date()): number | null {
  const day = parseDay(iso)
  if (!day) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((today.getTime() - day.getTime()) / 86_400_000)
}

/** 確認日が読めないものも「古い」とみなす（確かめていない情報を新しく見せないため） */
export function isStale(iso: string, now: Date = new Date(), limit = STALE_AFTER_DAYS): boolean {
  const days = daysSince(iso, now)
  return days === null || days > limit
}

/** 2026年12月28日 */
export function formatChecked(iso: string): string {
  const day = parseDay(iso)
  return day ? `${day.getFullYear()}年${day.getMonth() + 1}月${day.getDate()}日` : ''
}
