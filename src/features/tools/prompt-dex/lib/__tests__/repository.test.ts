import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BUILTIN_PROMPTS, LEGACY_ID_MAP } from '../data'
import { STORAGE_KEYS } from '../deps'
import { migrateFavoriteIds, parseImport, promptDexRepository } from '../repository'
import { normalizeEntry } from '../types'

const ids = new Set(BUILTIN_PROMPTS.map((e) => e.id))

describe('★の読み替え', () => {
  let store: Map<string, string>
  beforeEach(() => {
    store = new Map()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('まとめた12件の★は、引っ越し先の★になる', () => {
    for (const [from, to] of Object.entries(LEGACY_ID_MAP)) {
      store.set(STORAGE_KEYS.promptDexFavorites, JSON.stringify([from]))
      expect(promptDexRepository.getFavorites()).toEqual([to])
      expect(ids.has(to)).toBe(true)
    }
  })

  it('並び順を保ち、両方に付いていた★は1つにまとまる', () => {
    expect(migrateFavoriteIds(['bp-citypop-udio', 'bp-rock-band', 'bp-citypop', 'bp-trend-reggae'])).toEqual([
      'bp-citypop', 'bp-rock-band', 'bp-trend-reggae',
    ])
  })

  it('自分用や、知らない id の★も消さない', () => {
    expect(migrateFavoriteIds(['mine-1', 'constructor', '__proto__'])).toEqual(['mine-1', 'constructor', '__proto__'])
  })

  it('読むだけでは保存データを書き換えない。壊れていても落ちない', () => {
    const raw = JSON.stringify(['bp-rock-udio', 3, null])
    store.set(STORAGE_KEYS.promptDexFavorites, raw)
    expect(promptDexRepository.getFavorites()).toEqual(['bp-rock-band'])
    expect(store.get(STORAGE_KEYS.promptDexFavorites)).toBe(raw)
    store.set(STORAGE_KEYS.promptDexFavorites, '{こわれ')
    expect(promptDexRepository.getFavorites()).toEqual([])
  })
})

describe('新しい項目の読み込み', () => {
  it('8月に書き出したデータ(新しい項目なし)は、余計な項目を増やさずに読める', () => {
    const e = normalizeEntry({ id: 'u1', title: '自分の曲', prompt: 'city pop, 104 BPM' }, 'user')!
    for (const key of ['styleLong', 'exclude', 'lyricTemplate', 'settings', 'targetModel', 'checkedAt', 'bpmNumber', 'keywords'])
      expect(key in e, key).toBe(false)
  })

  it('新しい項目も、書き出して読み戻せる', () => {
    const original = BUILTIN_PROMPTS.find((e) => e.id === 'bp-fusion-hyperpop')!
    const [back] = parseImport(JSON.stringify([original]))
    expect(back).toEqual({ ...original, source: 'imported' })
  })

  it('おかしな値の設定は捨てて、残りを生かす', () => {
    const e = normalizeEntry(
      {
        id: 'x', title: 't', prompt: 'p', styleLong: 3, exclude: ' ', bpmNumber: 'fast', keywords: 'a',
        settings: { variety: 9, weirdness: -1, styleInfluence: 70, vocalGender: 'robot' },
      },
      'imported',
    )!
    expect(e.settings).toEqual({ variety: undefined, weirdness: undefined, styleInfluence: 70, instrumental: undefined, vocalGender: undefined, note: undefined })
    expect('styleLong' in e || 'exclude' in e || 'bpmNumber' in e || 'keywords' in e).toBe(false)
    expect('settings' in normalizeEntry({ id: 'x', title: 't', prompt: 'p', settings: { variety: 1.5 } }, 'user')!).toBe(false)
  })
})
