import { reportSave, retrySaves, type SaveKind } from './saveState'

/**
 * 端末への保存は、ここを通す。
 *
 * ■ なぜ作ったか
 * 以前は、端末の空きが足りずに保存できなかったときも、画面は何も言わなかった。
 * 「保存しました」と思って閉じると、書いた歌詞が消えていた。
 * 失敗したら必ず知らせる（何をどう知らせるかは saveState.ts と app/SaveFailedNotice.tsx）。
 */

/** 読めなかった保存データの控え。2つ目からは後ろに「:2」「:3」が付く */
const brokenKey = (key: string, n: number): string => (n === 1 ? `${key}:unreadable` : `${key}:unreadable:${n}`)

/** これから書くものと同じ形（一覧なら一覧）で読めるか。空のときは、読めないとは言わない */
function isReadable(text: string, like: unknown): boolean {
  try {
    const value: unknown = JSON.parse(text)
    if (value === null) return true
    return Array.isArray(like) ? Array.isArray(value) : typeof value === typeof like && !Array.isArray(value)
  } catch {
    return false
  }
}

/** 控えと、いま読めないままになっている中身を、古い順に */
export function readBroken(key: string, like: unknown): string[] {
  const out: string[] = []
  try {
    for (let n = 1; ; n += 1) {
      const text = localStorage.getItem(brokenKey(key, n))
      if (text === null) break
      out.push(text)
    }
    const now = localStorage.getItem(key)
    if (now && !isReadable(now, like)) out.push(now)
  } catch {
    /* 読めない環境では、知らせることも無い */
  }
  return [...new Set(out)]
}

/**
 * 読めない中身の上に書く前に、別の名前へ移しておく。
 * 端末の都合で保存データの末尾が欠けると「まだ何もありません」と見え、次に何か足した時点で元の文字が消えていた。
 * 写すのではなく移すのは、空きが少ない端末でも控えを取れるようにするため。
 */
function moveBroken(key: string, like: unknown): void {
  const text = localStorage.getItem(key)
  if (!text || isReadable(text, like)) return
  let n = 1
  for (let kept = localStorage.getItem(brokenKey(key, n)); kept !== null; kept = localStorage.getItem(brokenKey(key, n))) {
    if (kept === text) return
    n += 1
  }
  localStorage.removeItem(key)
  try {
    localStorage.setItem(brokenKey(key, n), text)
  } catch (e) {
    localStorage.setItem(key, text)
    throw e
  }
}

/**
 * 保存できたら true。できなければ知らせを出して false（画面は止めない）。
 * unit は、1つのキーに何件も入っているとき（曲など）に、どれが残せていないかを分けて覚えるための名前。
 */
export function writeJson(key: string, value: unknown, kind: SaveKind = 'action', unit = key): boolean {
  try {
    moveBroken(key, value)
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
