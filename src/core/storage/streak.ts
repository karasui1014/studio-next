import { writeJson } from './write'

/**
 * 連続利用日数。
 *
 * Studio の成功指標は「訪問数」ではなく「連続して開いた日数」なので、
 * それをいちばん簡単な形で記録する。保存するのは日付だけで、外部には送らない。
 */

const KEY = 'studio.visits'
const MAX_DAYS = 400

function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function read(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function write(days: string[]): boolean {
  return writeJson(KEY, days.slice(-MAX_DAYS), 'record')
}

/** 開いた日の記録をそのまま返す（書き出し用） */
export function readVisits(): string[] {
  return read()
}

/**
 * 読み込んだファイルの記録を足す。日付なので、合わせて並べ直せばよい。
 * 戻り値は、新しく増えた日数。
 */
export function mergeVisits(raw: unknown): { added: number; ok: boolean } {
  if (!Array.isArray(raw)) return { added: 0, ok: true }
  const days = new Set(read())
  const before = days.size
  for (const d of raw) {
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) days.add(d)
  }
  if (days.size === before) return { added: 0, ok: true }
  return { added: days.size - before, ok: write([...days].sort()) }
}

/** 今日きた記録を残し、連続日数と通算日数を返す */
export function recordVisit(): { streak: number; total: number } {
  const days = read()
  const today = dateKey(new Date())

  if (days[days.length - 1] !== today) {
    days.push(today)
    write(days)
  }

  // 今日から1日ずつ遡り、途切れるまで数える
  const set = new Set(days)
  const cursor = new Date()
  let streak = 0
  while (set.has(dateKey(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }

  return { streak, total: days.length }
}

/**
 * 記録を足さずに、いまの連続日数だけを読む。
 *
 * ■ なぜ「昨日」からも数え始めるのか
 * `recordVisit` はホーム画面でしか呼ばれない。ホームを経由せず
 * 直接この画面を開いた日は、今日の記録がまだ無い。
 * そこを厳密に「今日から」と数えると、実際には途切れていない連続日数が
 * 0に見えてしまう。起点を今日または昨日に許すことでそれを防ぐ（V1と同じ扱い）。
 */
export function currentStreak(now = new Date()): number {
  const days = new Set(read())
  if (days.size === 0) return 0

  const cursor = new Date(now)
  if (!days.has(dateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
    if (!days.has(dateKey(cursor))) return 0
  }

  let streak = 0
  while (days.has(dateKey(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}
