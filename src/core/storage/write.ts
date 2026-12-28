/**
 * 端末への保存は、ここを通す。
 *
 * ■ なぜ作ったか
 * 以前は、端末の空きが足りずに保存できなかったときも、画面は何も言わなかった。
 * 「保存しました」と思って閉じると、書いた歌詞が消えていた。
 * 失敗したら必ず知らせ、画面の側（app/SaveFailedNotice.tsx）で帯を出す。
 */

export const SAVE_FAILED = 'studio:save-failed'

/** 保存できたら true。できなければ知らせを出して false（画面は止めない） */
export function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    reportSaveFailed()
    return false
  }
}

export function reportSaveFailed(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SAVE_FAILED))
}

export function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}
