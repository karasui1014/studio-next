import {
  BPM_BANDS, createEmptyFilters, SORT_LABELS, VOCAL_OPTIONS,
  type PromptFilters, type SortKey,
} from './types'

/**
 * 検索の条件を URL に持たせる（/prompts?q=失恋&vocal=female）。
 *
 * 以前は別の画面へ移ると条件が全部消えていた。URL にあれば、戻る・再読み込み・「続きから」のどれでも同じ画面になる。
 * ほかの画面が付けた項目（曲の id を入れる song など）は、消さずに残す。
 */

export type DexView = 'find' | 'check'

export interface DexState {
  filters: PromptFilters
  sort: SortKey
  /** くわしく開いている1枚 */
  openId: string | null
  /** find＝さがす ／ check＝効き目を見る */
  view: DexView
}

const TEXT_KEYS = [
  ['q', 'keyword'], ['genre', 'genre'], ['subgenre', 'subgenre'], ['emotion', 'emotion'],
  ['use', 'use'], ['vocal', 'vocal'], ['bpm', 'bpm'], ['service', 'service'], ['tag', 'tag'],
] as const

const OWN_KEYS = [...TEXT_KEYS.map(([k]) => k), 'owner', 'fav', 'sort', 'id', 'view']

export function createDexState(): DexState {
  return { filters: createEmptyFilters(), sort: 'recommended', openId: null, view: 'find' }
}

/** URL は手で書き換えられるので、知らない値は「指定なし」として読む */
export function readUrl(params: URLSearchParams): DexState {
  const state = createDexState()
  for (const [name, key] of TEXT_KEYS) state.filters[key] = (params.get(name) ?? '').slice(0, 200)
  if (!VOCAL_OPTIONS.some((v) => v.value === state.filters.vocal)) state.filters.vocal = ''
  if (!BPM_BANDS.some((b) => b.value === state.filters.bpm)) state.filters.bpm = ''
  const owner = params.get('owner')
  if (owner === 'mine' || owner === 'builtin') state.filters.owner = owner
  state.filters.favoritesOnly = params.get('fav') === '1'
  const sort = params.get('sort')
  if (sort && Object.hasOwn(SORT_LABELS, sort)) state.sort = sort as SortKey
  state.openId = params.get('id') || null
  if (params.get('view') === 'check') state.view = 'check'
  return state
}

export function writeUrl(state: DexState, current: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const next = new URLSearchParams(current)
  for (const key of OWN_KEYS) next.delete(key)
  for (const [name, key] of TEXT_KEYS) {
    const value = state.filters[key]
    if (key === 'keyword' ? value.trim() : value) next.set(name, value)
  }
  if (state.filters.owner) next.set('owner', state.filters.owner)
  if (state.filters.favoritesOnly) next.set('fav', '1')
  if (state.sort !== 'recommended') next.set('sort', state.sort)
  if (state.openId) next.set('id', state.openId)
  if (state.view === 'check') next.set('view', 'check')
  return next
}

/** この工房の条件が1つでも付いた URL か */
export function hasDexParams(params: URLSearchParams): boolean {
  return OWN_KEYS.some((k) => params.has(k))
}

/** 検索・絞り込みが1つでも効いているか（並び順は数えない） */
export function activeFilterKeys(filters: PromptFilters): (keyof PromptFilters)[] {
  const empty = createEmptyFilters()
  return (Object.keys(empty) as (keyof PromptFilters)[]).filter((k) =>
    k === 'keyword' ? filters.keyword.trim() !== '' : filters[k] !== empty[k])
}

const LAST_KEY = 'studio-next:prompt-dex:last-view'

/**
 * メニューから入り直したときのための控え。タブを閉じるまでだけ覚える。
 * 何日も前の条件が残っていると、かえって「見本が減った」ように見えるため。
 */
export function rememberView(search: string): void {
  try {
    if (search) sessionStorage.setItem(LAST_KEY, search)
    else sessionStorage.removeItem(LAST_KEY)
  } catch {
    /* 覚えられなくても使える */
  }
}

export function lastView(): string {
  try {
    return sessionStorage.getItem(LAST_KEY) ?? ''
  } catch {
    return ''
  }
}
