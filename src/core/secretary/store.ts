import { create } from 'zustand'

import { readJson, writeJson } from '@/core/storage/write'

import { idbFiles } from './avatar'
import {
  AVATAR_IDB_KEY,
  DEFAULT_SECRETARY_SETTINGS,
  normalizeMilestones,
  normalizeSettings,
  SECRETARY_KEYS,
  type SecretarySettings,
} from './types'

/**
 * AI秘書の状態。V1の `useSecretaryStore` から移植。
 *
 * ■ 保存先は端末内だけ
 * 設定は localStorage、画像は IndexedDB。どちらも外部へは送らない。
 *
 * ■ 読み込みは一度だけ
 * 画像の読み出しは非同期なので、複数の画面が同時に開いても
 * 一度しか走らないよう Promise を使い回す。
 */

interface SecretaryState {
  settings: SecretarySettings
  /** 画像のObjectURL。未設定なら null（既定のアイコンを出す） */
  avatarUrl: string | null
  celebratedMilestones: number[]
  hydrated: boolean

  hydrate: () => Promise<void>
  /** データ管理で設定を戻したあとに、画面を開き直さなくても反映させる */
  rehydrate: () => Promise<void>
  updateSettings: (patch: Partial<SecretarySettings>) => void
  setAvatar: (file: File) => Promise<void>
  removeAvatar: () => Promise<void>
  markMilestoneCelebrated: (milestone: number) => void
}

let hydratePromise: Promise<void> | null = null

/** 端末の空きが足りないなどで、まだ保存できていない変更。次に保存できたときに一緒に入れる */
let unsaved: Partial<SecretarySettings> = {}

/**
 * いま保存されている設定に、変えた項目だけを重ねる。
 * この画面が持っている設定を丸ごと書くと、別のタブで変えた名前などを古い値へ戻してしまう。
 */
function latestSettings(shown: SecretarySettings): SecretarySettings {
  const saved = readJson(SECRETARY_KEYS.settings)
  return { ...(saved ? normalizeSettings(saved) : shown), ...unsaved }
}

let watching = false

export const useSecretaryStore = create<SecretaryState>((set, get) => ({
  settings: DEFAULT_SECRETARY_SETTINGS,
  avatarUrl: null,
  celebratedMilestones: [],
  hydrated: false,

  hydrate: () => {
    if (hydratePromise) return hydratePromise
    if (!watching) {
      watching = true
      // 別のタブで変えたら、この画面の表示も合わせる
      window.addEventListener('storage', (e) => {
        if (e.key === null || e.key === SECRETARY_KEYS.settings) set({ settings: latestSettings(DEFAULT_SECRETARY_SETTINGS) })
        if (e.key === null || e.key === SECRETARY_KEYS.milestones) {
          set({ celebratedMilestones: normalizeMilestones(readJson(SECRETARY_KEYS.milestones)) })
        }
      })
    }
    hydratePromise = (async () => {
      const settings = normalizeSettings(readJson(SECRETARY_KEYS.settings))
      const celebratedMilestones = normalizeMilestones(readJson(SECRETARY_KEYS.milestones))

      let avatarUrl: string | null = null
      try {
        const blob = await idbFiles.get(AVATAR_IDB_KEY)
        if (blob) avatarUrl = URL.createObjectURL(blob)
      } catch {
        // IndexedDBが使えない環境。既定のアイコンで続行する
      }

      set({ settings, celebratedMilestones, avatarUrl, hydrated: true })
    })()
    return hydratePromise
  },

  rehydrate: () => {
    const prev = get().avatarUrl
    if (prev) URL.revokeObjectURL(prev)
    hydratePromise = null
    unsaved = {}
    return get().hydrate()
  },

  updateSettings: (patch) => {
    const settings = { ...latestSettings(get().settings), ...patch }
    set({ settings })
    unsaved = writeJson(SECRETARY_KEYS.settings, settings, 'input') ? {} : { ...unsaved, ...patch }
  },

  setAvatar: async (file) => {
    await idbFiles.set(AVATAR_IDB_KEY, file)
    const prev = get().avatarUrl
    if (prev) URL.revokeObjectURL(prev)
    set({ avatarUrl: URL.createObjectURL(file) })
  },

  removeAvatar: async () => {
    await idbFiles.remove(AVATAR_IDB_KEY)
    const prev = get().avatarUrl
    if (prev) URL.revokeObjectURL(prev)
    set({ avatarUrl: null })
  },

  markMilestoneCelebrated: (milestone) => {
    const current = [...new Set([...get().celebratedMilestones, ...normalizeMilestones(readJson(SECRETARY_KEYS.milestones))])]
    if (current.includes(milestone)) return
    const next = [...current, milestone]
    set({ celebratedMilestones: next })
    writeJson(SECRETARY_KEYS.milestones, next, 'record')
  },
}))
