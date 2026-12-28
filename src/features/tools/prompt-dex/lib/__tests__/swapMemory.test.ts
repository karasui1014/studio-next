import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { recallSwap, rememberSwap } from '../swapMemory'

describe('差し替えを覚える', () => {
  let store: Map<string, string>
  beforeEach(() => {
    store = new Map()
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('同じ1枚なら戻り、ほかの見本には移らない', () => {
    const swap = { bpm: 133, voice: 'male' as const, instrument: { from: null, to: 'violin' } }
    rememberSwap('a', swap)
    expect(recallSwap('a')).toEqual(swap)
    expect(recallSwap('b')).toEqual({})
    rememberSwap('a', {})
    expect(store.size).toBe(0)
  })

  it('壊れた値では、何も変えていない状態になる', () => {
    const key = (rememberSwap('a', { bpm: 100 }), [...store.keys()][0])
    for (const text of ['{', 'null', '3', '{"id":"a"}', '{"id":"a","swap":{"bpm":"x","voice":"toString","instrument":5}}', '{"id":"a","swap":{"bpm":9999}}']) {
      store.set(key, text)
      expect(recallSwap('a'), text).toEqual({})
    }
  })
})
