import { describe, expect, it } from 'vitest'

import { draftKey, mergeDraft, readDraft, removeDraft, writeDraft } from '../draft'

function memoryStorage(seed: Record<string, string> = {}) {
  const m = new Map(Object.entries(seed))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    size: () => m.size,
  }
}

const initial = { lyrics: '', bpm: 0, tags: [] as string[], songId: null as string | null, open: false }

describe('書きかけの自動保存', () => {
  it('残したものが、そのまま戻る', () => {
    const s = memoryStorage()
    const value = { lyrics: '夜の海', bpm: 96, tags: ['夜'], songId: 'song-1', open: true }
    expect(writeDraft('lyrics-review', value, s)).toBe(true)
    expect(readDraft('lyrics-review', initial, s)).toEqual({ value, restored: true })
  })

  it('何も無ければ、はじめの値から始まる', () => {
    expect(readDraft('lyrics-review', initial, memoryStorage())).toEqual({ value: initial, restored: false })
  })

  it('ツールごとに別々に残る', () => {
    const s = memoryStorage()
    writeDraft('mv-idea', { lyrics: 'MVのほう' }, s)
    expect(readDraft('lyrics-review', initial, s).restored).toBe(false)
  })

  it('壊れた保存データでも落ちない', () => {
    for (const broken of ['{', '[]', '"文字"', '12', 'null']) {
      const s = memoryStorage({ [draftKey('x')]: broken })
      expect(readDraft('x', initial, s)).toEqual({ value: initial, restored: false })
    }
  })

  it('型が変わった項目・知らない項目は使わず、増えた項目ははじめの値になる', () => {
    const merged = mergeDraft(initial, { lyrics: 5, bpm: 120, tags: 'x', old: 'むかしの項目' })
    expect(merged).toEqual({ ...initial, bpm: 120 })
    expect('old' in merged).toBe(false)
  })

  it('保存できない環境でも例外を出さない', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded') }, removeItem: () => undefined }
    expect(writeDraft('x', initial, full)).toBe(false)
    expect(writeDraft('x', initial, null)).toBe(false)
  })

  it('消すと、はじめからになる', () => {
    const s = memoryStorage()
    writeDraft('x', { lyrics: 'あ' }, s)
    removeDraft('x', s)
    expect(s.size()).toBe(0)
  })
})
