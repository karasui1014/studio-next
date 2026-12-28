import { localDay } from '@/core/entitlement/trial'

/** 書き出しから何日たったか（カレンダーの日で数える） */
export function daysSinceExport(iso: string, now = new Date()): number {
  const day = (d: Date) => Date.parse(`${localDay(d)}T00:00:00Z`)
  return Math.max(0, Math.round((day(now) - day(new Date(iso))) / 86_400_000))
}

/** 「今日」「3日前」「11月2日（56日前）」 */
export function exportAgo(iso: string, now = new Date()): string {
  const days = daysSinceExport(iso, now)
  if (days === 0) return '今日'
  if (days === 1) return '昨日'
  if (days < 14) return `${days}日前`
  const d = new Date(iso)
  return `${d.getMonth() + 1}月${d.getDate()}日（${days}日前）`
}
