/**
 * 日替わりの選び方。
 *
 * 毎日書き足さなくても毎日ちがうものが出るように、日付から決める。
 * 同じ日なら何度開いても同じ（乱数は使わない）。日付は端末の現地時間で見る。
 */

/** その日の通し番号。日付が変われば必ず1つ進む */
export function dayNumber(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

/** YYYY-MM-DD（端末の現地時間） */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * 一覧から count 件を、日ごとにずらして選ぶ。
 *
 * 前の日の続きから取るので、件数が count の2倍以上あれば2日続けて同じものは出ない。
 * 端まで来たら先頭に戻る。
 */
export function pickOfDay<T>(list: T[], count: number, now: Date = new Date()): T[] {
  if (list.length === 0) return []
  const start = (dayNumber(now) * count) % list.length
  return Array.from({ length: Math.min(count, list.length) }, (_, i) => list[(start + i) % list.length])
}
