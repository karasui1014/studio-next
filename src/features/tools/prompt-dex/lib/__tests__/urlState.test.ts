import { describe, expect, it } from 'vitest'

import { buildProducerSearchQuery } from '../search'
import { createEmptyFilters } from '../types'
import { activeFilterKeys, createDexState, hasDexParams, readUrl, writeUrl, type DexState } from '../urlState'

const read = (s: string) => readUrl(new URLSearchParams(s))
const write = (s: DexState, now = '') => writeUrl(s, new URLSearchParams(now)).toString()

describe('検索条件と URL', () => {
  it('書いて読むと、同じ条件に戻る', () => {
    const state: DexState = {
      ...createDexState(),
      filters: { ...createEmptyFilters(), keyword: '失恋、R&B 100%', genre: '昭和歌謡・演歌', vocal: 'female', bpm: 'slow', owner: 'mine', favoritesOnly: true },
      sort: 'bpm', openId: 'bp-enka', view: 'check',
    }
    expect(read(write(state))).toEqual(state)
  })

  it('何も選んでいなければ URL を汚さず、ほかの画面の項目は残す', () => {
    expect(write(createDexState())).toBe('')
    expect(write(createDexState(), 'song=s1&q=old')).toBe('song=s1')
    expect(hasDexParams(new URLSearchParams('song=s1'))).toBe(false)
    expect(hasDexParams(new URLSearchParams('song=s1&q=a'))).toBe(true)
  })

  it('知らない値は「指定なし」にする', () => {
    expect(read('vocal=robot&bpm=x&owner=me&sort=constructor&view=z&fav=yes')).toEqual(createDexState())
  })

  it('AIプロデューサーが作る行き先を、そのまま読める', () => {
    const url = buildProducerSearchQuery({ genre: 'rock', bpm: '150', aim: '切ない曲' })
    expect(url).toMatch(/^\/prompts\?/)
    const { filters } = read(url.split('?')[1])
    expect(filters).toMatchObject({ genre: 'ロック', bpm: 'fast' })
    expect(activeFilterKeys(filters)).toContain('genre')
  })
})
