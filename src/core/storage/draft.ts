import { useCallback, useEffect, useRef, useState } from 'react'

import { onRetrySave, reportSave, useSaveState } from './saveState'

/**
 * 制作ツールの「書きかけ」を自動で残す。
 *
 * ■ なぜ作ったか
 * 制作ツールは、別の画面へ移って戻ると入力が全部消えていた。
 * 歌詞やプロンプトは書くのに時間がかかるものなので、戻ってきたら続きから始められるようにする。
 *
 * ■ 守ること
 * 端末の中（localStorage）にだけ残す。外部へは送らない。
 * 保存できない環境（プライベートブラウズなど）でも、画面はそのまま動かす。
 */

type ReadStore = Pick<Storage, 'getItem'>
type WriteStore = Pick<Storage, 'setItem' | 'removeItem'>

const PREFIX = 'studio-next:draft:'
const SUFFIX = ':v1'

/** 書きかけが止まってから保存するまでの時間（ミリ秒） */
const SAVE_DELAY = 400

export function draftKey(toolId: string): string {
  return `${PREFIX}${toolId}${SUFFIX}`
}

/** 保存キーから、どのツールの書きかけかを取り出す。書きかけのキーでなければ null */
export function draftToolId(key: string): string | null {
  if (!key.startsWith(PREFIX) || !key.endsWith(SUFFIX)) return null
  const id = key.slice(PREFIX.length, -SUFFIX.length)
  return isDraftToolId(id) ? id : null
}

/** ツールの名前として使える形か。読み込んだファイルから、ほかのキーを書かせないための確認 */
export function isDraftToolId(id: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,39}$/.test(id)
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * 保存してあった内容を、いまの入力欄の形に合わせて戻す。
 * 知っている項目だけを、型が同じときだけ使う。あとから項目が増えたり減ったりしても落ちないため。
 * （はじめの値が null の項目は、型を決めつけられないので保存値をそのまま使う）
 */
export function mergeDraft<T extends object>(initial: T, saved: unknown): T {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return initial
  const source = saved as Record<string, unknown>
  const base = initial as Record<string, unknown>
  const next: Record<string, unknown> = { ...base }
  for (const key of Object.keys(base)) {
    const value = source[key]
    if (value === undefined) continue
    const before = base[key]
    if (before === null || before === undefined) {
      next[key] = value
      continue
    }
    if (value === null || Array.isArray(before) !== Array.isArray(value)) continue
    if (typeof before === typeof value) next[key] = value
  }
  return next as T
}

export function readDraft<T extends object>(
  toolId: string, initial: T, storage: ReadStore | null = safeStorage(),
): { value: T; restored: boolean } {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(draftKey(toolId)) ?? 'null')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
      return { value: initial, restored: false }
    }
    return { value: mergeDraft(initial, saved), restored: true }
  } catch {
    return { value: initial, restored: false }
  }
}

/** 保存できたら true。容量不足などで残せなかったときは false（画面は止めない） */
export function writeDraft(
  toolId: string, value: object, storage: WriteStore | null = safeStorage(),
): boolean {
  try {
    if (!storage) return false
    storage.setItem(draftKey(toolId), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/**
 * 別のタブが書いていた書きかけを、もう1つだけ取っておく場所。
 *
 * 書きかけの箱はツールごとに1つなので、2つのタブで別の歌詞を書くと、あとから書いたほうだけが残っていた。
 * 名前は「ツール名--other」。書きかけの仲間なので、データの書き出しにも一緒に入る。
 */
export const otherDraftId = (toolId: string): string => `${toolId}--other`
export const ownerOfDraft = (id: string): { toolId: string; other: boolean } =>
  (id.endsWith('--other') ? { toolId: id.slice(0, -'--other'.length), other: true } : { toolId: id, other: false })
const OTHER_CHANGED = 'studio:other-draft'

/** このタブが最後に見た（読んだか書いた）中身。端末の中身がこれと違えば、別のタブが書いている */
const seen = new Map<string, string | null>()

function rawDraft(id: string): string | null {
  try {
    return safeStorage()?.getItem(draftKey(id)) ?? null
  } catch {
    return null
  }
}

/** 上書きする前に、別のタブが書いた分をよけておく。よけられなければ failed */
function keepOthers(toolId: string, mine: string | null, blank: string | null): 'none' | 'kept' | 'failed' {
  const theirs = rawDraft(toolId)
  if (theirs === null || !seen.has(toolId) || theirs === seen.get(toolId) || theirs === mine || theirs === blank) return 'none'
  try {
    localStorage.setItem(draftKey(otherDraftId(toolId)), theirs)
    return 'kept'
  } catch {
    return 'failed'
  }
}

/** よけた分があることを画面へ知らせる。書き終えてから呼ぶ（先に呼ぶと、まだ同じ中身なので「無い」と見える） */
const tellOther = (kept: string) => {
  if (kept === 'kept') window.dispatchEvent(new Event(OTHER_CHANGED))
}

/** 別のタブで書いていた分があるか。いま開いているものと同じなら数えない */
export function hasOtherDraft(toolId: string): boolean {
  const other = rawDraft(otherDraftId(toolId))
  return other !== null && other !== seen.get(toolId) && other !== rawDraft(toolId)
}

export function subscribeOtherDraft(onChange: () => void): () => void {
  window.addEventListener(OTHER_CHANGED, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(OTHER_CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** いまの書きかけと、別のタブの分を入れかえる。ツールの画面を閉じてから呼ぶ（開いたままだと、古い中身で書き戻すため） */
export function swapOtherDraft(toolId: string): boolean {
  const other = rawDraft(otherDraftId(toolId))
  if (other === null || held.has(toolId)) return false
  const mine = rawDraft(toolId)
  try {
    localStorage.setItem(draftKey(toolId), other)
    if (mine === null) localStorage.removeItem(draftKey(otherDraftId(toolId)))
    else localStorage.setItem(draftKey(otherDraftId(toolId)), mine)
  } catch {
    // 途中で止まったときは、いまの書きかけを元に戻す
    if (mine !== null) writeDraft(toolId, JSON.parse(mine) as object)
    return false
  }
  seen.set(toolId, other)
  window.dispatchEvent(new Event(OTHER_CHANGED))
  return true
}

export function removeOtherDraft(toolId: string): void {
  removeDraft(otherDraftId(toolId))
  window.dispatchEvent(new Event(OTHER_CHANGED))
}

export function removeDraft(toolId: string, storage: WriteStore | null = safeStorage()): void {
  try {
    storage?.removeItem(draftKey(toolId))
  } catch {
    /* 消せなくても画面は動かす */
  }
}

/**
 * 端末に残せなかった書きかけ。ページを開いている間だけ、ここで預かる。
 * 残せないまま別の画面へ移っただけで、書いたものが消えていた。戻ってきたら続きから始める。
 */
const held = new Map<string, { value: object; blank: object | null }>()

/**
 * 書きかけを残す。残せなければ預かっておき、画面全体の帯で知らせる。
 * blank は何も書いていないときの中身。別のタブが空のままなら、よけて残すまでもない。
 */
export function saveDraft(toolId: string, value: object, blank: object | null = null): boolean {
  const text = JSON.stringify(value)
  const others = keepOthers(toolId, text, blank && JSON.stringify(blank))
  const ok = others !== 'failed' && writeDraft(toolId, value)
  if (ok) {
    held.delete(toolId)
    seen.set(toolId, text)
    tellOther(others)
  } else held.set(toolId, { value, blank })
  return reportSave(draftKey(toolId), ok, 'input')
}

/** 預かっている書きかけがあればそれを、無ければ端末に残したものを返す */
export function openDraft<T extends object>(toolId: string, initial: T): { value: T; restored: boolean } {
  const kept = held.get(toolId)
  if (!kept) seen.set(toolId, rawDraft(toolId))
  return kept ? { value: kept.value as T, restored: true } : readDraft(toolId, initial)
}

/** 書きかけを捨てる。預かっている分も消す */
export function discardDraft(toolId: string): void {
  const others = keepOthers(toolId, null, null)
  held.delete(toolId)
  seen.set(toolId, null)
  removeDraft(toolId)
  tellOther(others)
  reportSave(draftKey(toolId), true, 'input')
}

onRetrySave(() => held.forEach(({ value, blank }, toolId) => void saveDraft(toolId, value, blank)))

/**
 * 入力欄の state と同じ使い方で、書きかけを自動保存する。
 *
 *   const { value: input, setValue: setInput, restored, clear } = useDraft('lyrics-review', createEmptyInput)
 *
 * - restored … 前回の続きから始まったとき true（「前回の続きです」と出すのに使う）
 * - clear    … 書きかけを消して、まっさらに戻す
 * - saveFailed … いま書いてあることを端末に残せていないとき true。
 *               知らせは画面全体の帯と「未保存」の印が出すので、ツールの中で重ねて言わない。
 *               「この端末に残っています」のような、事実と違う文を消すのに使う
 * create は毎回同じ関数を渡すこと（コンポーネントの外で定義したものなど）。
 */
export function useDraft<T extends object>(toolId: string, create: () => T) {
  const [loaded] = useState(() => openDraft(toolId, create()))
  const [value, setState] = useState<T>(loaded.value)
  const [restored, setRestored] = useState(loaded.restored)
  const saveFailed = useSaveState().unsaved.includes(draftKey(toolId))
  const latest = useRef<T>(loaded.value)
  const dirty = useRef(false)

  const flush = useCallback(() => {
    if (!dirty.current) return
    dirty.current = false
    saveDraft(toolId, latest.current, create())
  }, [toolId, create])

  const setValue = useCallback((next: T | ((prev: T) => T)) => {
    // 続けて呼ばれても取りこぼさないよう、最新の値は ref で持つ
    const resolved = typeof next === 'function' ? (next as (prev: T) => T)(latest.current) : next
    latest.current = resolved
    dirty.current = true
    setState(resolved)
  }, [])

  useEffect(() => {
    if (!dirty.current) return
    const timer = setTimeout(flush, SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [value, flush])

  // 書いた直後に画面を離れても消えないよう、離れるときに必ず残す
  useEffect(() => {
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  const clear = useCallback(() => {
    dirty.current = false
    discardDraft(toolId)
    const fresh = create()
    latest.current = fresh
    setState(fresh)
    setRestored(false)
  }, [toolId, create])

  return { value, setValue, restored, clear, saveFailed }
}
