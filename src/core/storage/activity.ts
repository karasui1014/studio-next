import { useCallback, useEffect, useState } from 'react'

import { readJson, writeJson } from './write'

/**
 * 「続きから」のための行動記録。
 *
 * 前回の続きへすぐ戻れることが、毎日開く体験の中心にある
 * （Cursor や Arc が「前回の続き」から始まるのと同じ考え方）。
 *
 * ■ 大前提
 * 記録するのは「何を開いたか」だけで、作品の中身は保存しない。
 * すべて端末内（localStorage）に置き、外部へは送らない。
 * 制作中の曲は Phase 4 で曲データと繋ぐ。
 */

export type ActivityKind = 'song' | 'prompt' | 'tool' | 'external'

export interface Activity {
  id: string
  kind: ActivityKind
  label: string
  /** Studio内の遷移先。外部ツールなら null */
  to: string | null
  /** 外部ツールのURL */
  url: string | null
  /** 最後に触った時刻 */
  at: number
}

export const RECENT_KEY = 'studio.recent'
export const FAV_KEY = 'studio.favorites'
export const MAX_RECENT = 20
const CHANGED = 'studio:activity-changed'

function notify() {
  window.dispatchEvent(new Event(CHANGED))
}

const KINDS: ActivityKind[] = ['song', 'prompt', 'tool', 'external']

/**
 * 履歴1件の形をそろえる。使えないものは null。
 * 読み込んだファイルから来ることもあるので、行き先は「Studioの中」か http(s) だけにする。
 */
function toActivity(raw: unknown): Activity | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.label !== 'string') return null
  if (!KINDS.includes(r.kind as ActivityKind)) return null
  return {
    id: r.id,
    kind: r.kind as ActivityKind,
    label: r.label,
    to: typeof r.to === 'string' && /^\/(?!\/)/.test(r.to) ? r.to : null,
    url: typeof r.url === 'string' && /^https?:\/\//i.test(r.url) ? r.url : null,
    at: typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : 0,
  }
}

export function normalizeActivities(raw: unknown): Activity[] {
  if (!Array.isArray(raw)) return []
  return raw.map(toActivity).filter((a): a is Activity => a !== null)
}

function key(kind: ActivityKind, id: string) {
  return `${kind}:${id}`
}

// ---------------- 最近ひらいたもの ----------------

export function readRecent(): Activity[] {
  return normalizeActivities(readJson(RECENT_KEY))
}

/** 何かを開いた・使ったことを記録する。同じものは最新の1件にまとめる。 */
export function recordActivity(entry: Omit<Activity, 'at'>) {
  const list = readRecent().filter((a) => key(a.kind, a.id) !== key(entry.kind, entry.id))
  list.unshift({ ...entry, at: Date.now() })
  writeJson(RECENT_KEY, list.slice(0, MAX_RECENT), 'record')
  notify()
}

// ---------------- お気に入り ----------------

export function readFavorites(): Activity[] {
  return normalizeActivities(readJson(FAV_KEY))
}

export function isFavorite(kind: ActivityKind, id: string): boolean {
  return readFavorites().some((a) => key(a.kind, a.id) === key(kind, id))
}

/** お気に入りの登録・解除。登録後の状態を返す。 */
export function toggleFavorite(entry: Omit<Activity, 'at'>): boolean {
  const list = readFavorites()
  const k = key(entry.kind, entry.id)
  const exists = list.some((a) => key(a.kind, a.id) === k)

  writeJson(
    FAV_KEY,
    exists ? list.filter((a) => key(a.kind, a.id) !== k) : [{ ...entry, at: Date.now() }, ...list],
  )
  notify()
  return !exists
}

// ---------------- まとめて直す ----------------

/** 無くなったものを、履歴とお気に入りの両方から外す（削除した曲など） */
export function removeActivity(kind: ActivityKind, id: string) {
  const k = key(kind, id)
  const keep = (list: Activity[]) => list.filter((a) => key(a.kind, a.id) !== k)
  const recent = readRecent()
  const favorites = readFavorites()
  if (keep(recent).length !== recent.length) writeJson(RECENT_KEY, keep(recent), 'record')
  if (keep(favorites).length !== favorites.length) writeJson(FAV_KEY, keep(favorites), 'record')
  notify()
}

/** 曲名を変えたら、履歴に残っている古い名前も合わせる */
export function renameActivity(kind: ActivityKind, id: string, label: string) {
  const k = key(kind, id)
  const rename = (list: Activity[]) => list.map((a) => (key(a.kind, a.id) === k ? { ...a, label } : a))
  writeJson(RECENT_KEY, rename(readRecent()), 'record')
  writeJson(FAV_KEY, rename(readFavorites()), 'record')
  notify()
}

/**
 * 読み込んだファイルの履歴・お気に入りを、いまのものに足す。
 * 同じものは新しいほうの1件にまとめる。戻り値は、新しく増えた件数。
 */
export function mergeActivities(incoming: { recent: Activity[]; favorites: Activity[] }): {
  recent: number; favorites: number; ok: boolean
} {
  const merge = (current: Activity[], next: Activity[], max: number) => {
    const before = new Set(current.map((a) => key(a.kind, a.id)))
    const map = new Map(current.map((a) => [key(a.kind, a.id), a]))
    for (const a of next) {
      const k = key(a.kind, a.id)
      const now = map.get(k)
      if (!now || now.at < a.at) map.set(k, a)
    }
    // 数えるのは、実際に残ったものだけ（履歴は新しい20件で切るので、足したつもりで落ちるものがある）
    const list = [...map.values()].sort((a, b) => b.at - a.at).slice(0, max)
    return { list, added: list.filter((a) => !before.has(key(a.kind, a.id))).length }
  }
  const recent = merge(readRecent(), incoming.recent, MAX_RECENT)
  const favorites = merge(readFavorites(), incoming.favorites, Infinity)
  const okRecent = incoming.recent.length === 0 || writeJson(RECENT_KEY, recent.list)
  const okFavorites = favorites.added === 0 || writeJson(FAV_KEY, favorites.list)
  notify()
  return { recent: recent.added, favorites: favorites.added, ok: okRecent && okFavorites }
}

// ---------------- React から使う ----------------

/** 履歴とお気に入りを購読する。別のカードで変更されても追従する。 */
export function useActivity() {
  const [recent, setRecent] = useState<Activity[]>([])
  const [favorites, setFavorites] = useState<Activity[]>([])

  const refresh = useCallback(() => {
    setRecent(readRecent())
    setFavorites(readFavorites())
  }, [])

  useEffect(() => {
    refresh()
    window.addEventListener(CHANGED, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(CHANGED, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [refresh])

  return { recent, favorites }
}

/** 1件のお気に入り状態を扱う */
export function useFavorite(kind: ActivityKind, id: string, build: () => Omit<Activity, 'at'>) {
  const [on, setOn] = useState(false)

  const sync = useCallback(() => setOn(isFavorite(kind, id)), [kind, id])

  useEffect(() => {
    sync()
    window.addEventListener(CHANGED, sync)
    return () => window.removeEventListener(CHANGED, sync)
  }, [sync])

  const toggle = useCallback(() => {
    setOn(toggleFavorite(build()))
  }, [build])

  return { on, toggle }
}
