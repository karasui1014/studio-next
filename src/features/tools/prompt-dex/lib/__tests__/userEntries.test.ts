import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BUILTIN_PROMPTS } from '../data'
import { STORAGE_KEYS } from '../deps'
import { promptDexRepository as repo } from '../repository'
import { applySwap, describeSwap } from '../swap'
import {
  applyForm, createEntryForm, entryFromForm, formFromEntry, formFromSample, isFormEmpty, readBpm, readVocal, validateForm,
} from '../userEntries'

const NOW = new Date('2026-12-28T03:00:00Z')
const form = (over = {}) => ({ ...createEntryForm(), title: '自分の夜曲', prompt: 'city pop, 104 BPM, soft female vocal', ...over })

describe('入力から自分用プロンプトを作る', () => {
  it('題名とスタイルだけで貯められ、声と速さは本文から読む', () => {
    expect(validateForm(form())).toEqual({})
    expect(Object.keys(validateForm(createEntryForm()))).toEqual(['title', 'prompt'])
    const e = entryFromForm(form(), undefined, NOW)
    expect(e).toMatchObject({ title: '自分の夜曲', genre: '未分類', vocal: 'female', bpm: 'mid', bpmNumber: 104, source: 'user' })
    expect('exclude' in e || 'styleLong' in e).toBe(false)
  })

  it('本文から読めないものは、決めつけない', () => {
    const e = entryFromForm(form({ prompt: 'warm piano' }), undefined, NOW)
    expect(e.vocal).toBe('')
    expect(e.bpm).toBe('')
    expect(readVocal('instrumental lo-fi')).toBe('instrumental')
    expect(readVocal('male and female duet vocals')).toBe('mixed')
    expect(readVocal('女性ボーカルの切ない曲')).toBe('female')
    expect(readBpm('ＢＰＭ１２８')).toBe(128)
    expect(readBpm('BPM 999')).toBeUndefined()
  })

  it('編集しても id・作った日・見本から引き継いだ設定は残る', () => {
    const sample = BUILTIN_PROMPTS[0]
    const copied = entryFromForm(formFromSample(sample), sample, NOW)
    expect(copied.id).not.toBe(sample.id)
    expect(copied.source).toBe('user')
    expect(copied.title).toContain(sample.title)

    const edited = applyForm(copied, { ...formFromEntry(copied), title: '直した', styleLong: '' }, new Date('2026-12-29T00:00:00Z'))
    expect(edited).toMatchObject({ id: copied.id, createdAt: copied.createdAt, title: '直した' })
    expect('styleLong' in edited).toBe(false)
    expect(edited.updatedAt > copied.updatedAt).toBe(true)
  })

  it('本文から消えた言葉の説明は、引き継がない', () => {
    const sample = BUILTIN_PROMPTS.find((e) => e.id === 'bp-jpop-bright')!
    const swapped = applySwap(sample, { instrument: { from: 'guitar', to: 'piano' } })
    const saved = entryFromForm({ ...formFromEntry(swapped.entry), ...describeSwap(sample, swapped) }, swapped.entry, NOW)
    expect(saved.successPoints.join()).not.toContain('electric guitar')
    expect(saved.prompt).toBe(swapped.entry.prompt)
  })

  it('空の入力かどうかが分かる', () => {
    expect(isFormEmpty(createEntryForm())).toBe(true)
    expect(isFormEmpty({ ...createEntryForm(), memo: 'a' })).toBe(false)
  })
})

describe('保存', () => {
  let store: Map<string, string>
  let full = false
  const KEY = STORAGE_KEYS.promptDexUser
  beforeEach(() => {
    store = new Map()
    full = false
    const localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new Error('QuotaExceededError')
        store.set(k, v)
      },
      removeItem: (k: string) => { store.delete(k) },
    }
    vi.stubGlobal('localStorage', localStorage)
    vi.stubGlobal('window', { localStorage })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('足す・書き換える・消す', () => {
    const a = entryFromForm(form({ title: 'A' }), undefined, NOW)
    const b = entryFromForm(form({ title: 'B' }), undefined, NOW)
    expect(repo.putUserEntry(a) && repo.putUserEntry(b)).toBe(true)
    expect(repo.getUserEntries().map((e) => e.title).sort()).toEqual(['A', 'B'])
    repo.putUserEntry({ ...a, title: 'A2' })
    expect(repo.getUserEntries().map((e) => e.title).sort()).toEqual(['A2', 'B'])
    expect(repo.removeUserEntry(b.id)).toBe(true)
    expect(repo.getUserEntries().map((e) => e.title)).toEqual(['A2'])
  })

  it('8月までの保存データ・読めない項目・知らない項目を、消さずに残す', () => {
    const old = { id: 'u-old', title: '8月の曲', prompt: 'lo-fi, 80 BPM', myNote: '残してほしい' }
    const strange = { id: 5, なにか: true }
    store.set(KEY, JSON.stringify([old, strange]))
    expect(repo.getUserEntries()).toHaveLength(1)
    const e = repo.getUserEntries()[0]
    repo.putUserEntry(applyForm(e, { ...formFromEntry(e), title: '直した' }, NOW))
    const raw = JSON.parse(store.get(KEY)!) as unknown[]
    expect(raw[0]).toMatchObject({ id: 'u-old', title: '直した', prompt: 'lo-fi, 80 BPM', myNote: '残してほしい' })
    expect(raw[1]).toEqual(strange)
  })

  it('声や BPM が入っていない古いデータは、本文から読める分だけ補う', () => {
    store.set(KEY, JSON.stringify([{ id: 'a', title: 'A', prompt: 'lo-fi, 80 BPM' }, { id: 'b', title: 'B', prompt: 'soft male vocal' }]))
    expect(repo.getUserEntries()[0]).toMatchObject({ bpmNumber: 80, bpm: 'mid', vocal: '' })
    expect(repo.getUserEntries()[1]).toMatchObject({ bpm: '', vocal: 'male' })
  })

  it('壊れた保存データは、控えを取ってから新しく始める', () => {
    store.set(KEY, '{こわれ')
    expect(repo.putUserEntry(entryFromForm(form(), undefined, NOW))).toBe(true)
    expect(repo.getUserEntries()).toHaveLength(1)
    expect([...store.values()]).toContain('{こわれ')
  })

  it('保存できなかったら false を返し、前の中身は残る', () => {
    repo.putUserEntry(entryFromForm(form(), undefined, NOW))
    const before = store.get(KEY)
    full = true
    expect(repo.putUserEntry(entryFromForm(form({ title: '入らない' }), undefined, NOW))).toBe(false)
    expect(repo.removeUserEntry(repo.getUserEntries()[0].id)).toBe(false)
    expect(repo.saveFavorites(['a'])).toBe(false)
    expect(store.get(KEY)).toBe(before)
  })
})
