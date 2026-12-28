import { useSyncExternalStore } from 'react'

/**
 * 「いま保存できていないか」を、アプリ全体で1つだけ持つ。
 *
 * ■ なぜ作ったか
 * 以前は、保存に失敗するたびに合図を出し、帯がそれを受けて開くだけだった。そのため、
 * - 帯を閉じても、1文字書くたびにまた開いて、入力欄を隠した
 * - 空きができて保存できたあとも「保存できませんでした」が残り、「保存しました」と並んだ
 * - 帯を閉じると、まだ保存できていないことが、どこにも出なかった
 * 「まだ残せていないもの」を持っておけば、同じことを何度も言わず、直ったら自分から消える。
 */

/**
 * - input  … 書くそばからの自動保存。直るまで「未保存」を持ち続ける
 * - action … 押した人がいる保存（★・曲に保存する など）。押すたびに知らせる
 * - record … 開いた日や履歴の記録。書いたものは減っていないので、1回だけ知らせる
 */
export type SaveKind = 'input' | 'action' | 'record'

export interface SaveState {
  /** 開いている帯の種類。閉じていれば null */
  notice: SaveKind | null
  /** まだ残せていない入力の、保存キー */
  unsaved: readonly string[]
}

const WEIGHT: Record<SaveKind, number> = { input: 3, action: 2, record: 1 }

const START: SaveState = { notice: null, unsaved: [] }
let state = START
/** 帯が「操作」のとき、どの保存のことか。同じものが保存できたら閉じる */
let actionKey: string | null = null
let recordTold = false

const listeners = new Set<() => void>()
const retries = new Set<() => void>()

function update(next: SaveState) {
  state = next
  listeners.forEach((l) => l())
}

export const readSaveState = (): SaveState => state

export function subscribeSaveState(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useSaveState(): SaveState {
  return useSyncExternalStore(subscribeSaveState, readSaveState, readSaveState)
}

/** 保存の結果を伝える。返すのは、渡された ok のまま（if の中で使えるように） */
export function reportSave(key: string, ok: boolean, kind: SaveKind = 'action'): boolean {
  if (ok) saved(key)
  else failed(key, kind)
  return ok
}

function saved(key: string) {
  const unsaved = state.unsaved.filter((k) => k !== key)
  const settled =
    (state.notice === 'input' && unsaved.length === 0) || (state.notice === 'action' && actionKey === key)
  if (unsaved.length === state.unsaved.length && !settled) return
  update({ notice: settled ? null : state.notice, unsaved })
}

function failed(key: string, kind: SaveKind) {
  if (kind === 'record') {
    if (recordTold) return
    recordTold = true
  }
  const again = kind === 'input' && state.unsaved.includes(key)
  // 書くたびに開きなおさない。閉じたあとは、上の帯の「未保存」が知らせている
  if (again) return
  const unsaved = kind === 'input' ? [...state.unsaved, key] : state.unsaved
  const louder = state.notice === null || WEIGHT[kind] >= WEIGHT[state.notice]
  if (louder && kind === 'action') actionKey = key
  update({ notice: louder ? kind : state.notice, unsaved })
}

export function closeSaveNotice() {
  update({ ...state, notice: null })
}

export function openSaveNotice() {
  if (state.unsaved.length > 0) update({ ...state, notice: 'input' })
}

/** 空きができたかもしれないときに、残せていない入力をもう一度保存する係を登録する */
export function onRetrySave(run: () => void): () => void {
  retries.add(run)
  return () => void retries.delete(run)
}

let retrying = false

/** 残せていない入力があれば、もう一度保存してみる（曲を消したあと・別のタブから戻ったとき など） */
export function retrySaves() {
  // 保存できるとまた呼ばれるので、入れ子にしない
  if (retrying || state.unsaved.length === 0) return
  retrying = true
  try { retries.forEach((run) => run()) } finally { retrying = false }
}

/** テスト用。ページを開きなおしたときと同じ状態にする */
export function resetSaveState() {
  state = START
  actionKey = null
  recordTold = false
}
