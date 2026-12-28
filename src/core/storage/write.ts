import { reportSave, retrySaves, type SaveKind } from './saveState'

/**
 * 端末への保存は、ここを通す。
 *
 * ■ なぜ作ったか
 * 以前は、端末の空きが足りずに保存できなかったときも、画面は何も言わなかった。
 * 「保存しました」と思って閉じると、書いた歌詞が消えていた。
 * 失敗したら必ず知らせる（何をどう知らせるかは saveState.ts と app/SaveFailedNotice.tsx）。
 */

/**
 * 保存できたら true。できなければ知らせを出して false（画面は止めない）。
 * unit は、1つのキーに何件も入っているとき（曲など）に、どれが残せていないかを分けて覚えるための名前。
 */
export function writeJson(key: string, value: unknown, kind: SaveKind = 'action', unit = key): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    return reportSave(unit, false, kind)
  }
  reportSave(key, true)
  if (unit !== key) reportSave(unit, true)
  // 曲を消したあとなど、空きができていれば、残せていなかった入力もここで入る
  retrySaves()
  return true
}

export function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}
