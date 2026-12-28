import { describe, expect, it } from 'vitest'

import { SUNO_LIMITS } from '@/core/facts/suno'
import { BUILTIN_PROMPTS } from '../data'
import { applySwap, describeSwap, swapSources, swapTargets, swapVoices, type Swap } from '../swap'
import { bpmToBand, type PromptEntry } from '../types'

const get = (id: string) => BUILTIN_PROMPTS.find((e) => e.id === id)!
const styles = (e: PromptEntry) => `${e.prompt}\n${e.styleLong ?? ''}`

/** 文として壊れていないか。どの見本を、どう替えても通ること */
function expectClean(e: PromptEntry, label: string) {
  for (const text of [e.prompt, e.styleLong, e.exclude, e.lyricTemplate]) {
    if (text === undefined) continue
    expect(text.trim(), label).not.toBe('')
    expect(text, label).not.toMatch(/undefined|null|, ,|,,| {2}|\( |^,|,$/)
    // a と an の食い違い
    expect(text, label).not.toMatch(/\ba (?:electric|acoustic|organ|upbeat|energetic|intimate|instrumental)\b/i)
    expect(text, label).not.toMatch(/\ban (?:grand|slow|fast|mid|guitar|piano|brass|strings?|synth|flute|solo)\b/i)
    // 同じ言葉が続けて並んでいない
    expect(text, label).not.toMatch(/\b([a-z]{4,}) \1\b/i)
  }
  expect(e.prompt.length, label).toBeLessThanOrEqual(SUNO_LIMITS.style)
  expect((e.styleLong ?? '').length, label).toBeLessThanOrEqual(SUNO_LIMITS.style)
  for (const line of (e.lyricTemplate ?? '').split('\n').filter(Boolean)) expect(line, label).toMatch(/^\[[^[\]]+\]$/)
}

describe('BPM の差し替え', () => {
  it('数字と、速さの言葉が一緒に変わる', () => {
    const { entry, changes } = applySwap(get('bp-jpop-bright'), { bpm: 72 })
    expect(entry.prompt).toContain('slow 72 BPM')
    expect(entry.prompt).not.toContain('128')
    expect(entry.styleLong).toMatch(/^A slow, uplifting/)
    expect(entry).toMatchObject({ bpm: 'slow', bpmNumber: 72 })
    expect(changes).toEqual(['72 BPM'])
  })

  it('大きく変えたら、残った速さの言葉を知らせる', () => {
    expect(applySwap(get('bp-vocaloid-rock'), { bpm: 70 }).notes.join()).toContain('double-time')
  })

  it('同じ数字・範囲の外は、何も変えない', () => {
    const e = get('bp-citypop')
    for (const bpm of [110, 5, 999, 0]) expect(applySwap(e, { bpm }).entry).toBe(e)
  })
})

describe('声の差し替え', () => {
  it('タグ版・文章版・Vocal Gender がそろって変わる', () => {
    const { entry } = applySwap(get('bp-jpop-bright'), { voice: 'male' })
    expect(entry.prompt).toContain('clear male vocal')
    expect(styles(entry)).not.toMatch(/\bfemale\b/)
    expect(entry.settings?.vocalGender).toBe('male')
    expect(entry.vocal).toBe('male')
  })

  it('男女で歌う形にできる', () => {
    const { entry } = applySwap(get('bp-jpop-ballad'), { voice: 'duet' })
    expect(entry.prompt).toContain('duet')
    expect(entry.lyricTemplate).toContain('[Verse 1: female vocal, piano only]')
    expect(entry.settings?.vocalGender).toBeUndefined()
  })

  it('歌なしにすると、骨組みからも歌の指示が消える', () => {
    const { entry } = applySwap(get('bp-jpop-ballad'), { voice: 'instrumental' })
    expect(entry.prompt).toContain('instrumental')
    expect(`${entry.prompt}${entry.lyricTemplate}`).not.toMatch(/vocal|voice/)
    expect(entry.exclude).toMatch(/vocals/)
    expect(entry.settings?.instrumental).toBe(true)
  })

  it('歌なしの見本に声を足せて、Exclude から vocals が消える', () => {
    const { entry } = applySwap(get('bp-lofi-study'), { voice: 'female' })
    expect(entry.prompt).toContain('female vocal')
    expect(styles(entry)).not.toMatch(/instrumental/i)
    expect(entry.exclude ?? '').not.toMatch(/vocals/)
  })

  it('ジャンルの singer-songwriter は、歌なしにしても消えない', () => {
    expect(applySwap(get('bp-trend-singer-songwriter'), { voice: 'instrumental' }).entry.prompt).toMatch(/^acoustic ballad/)
  })
})

describe('楽器の入れ替え', () => {
  it('飾りの言葉ごと入れ替わり、骨組みもそろう', () => {
    const { entry } = applySwap(get('bp-jpop-bright'), { instrument: { from: 'guitar', to: 'piano' } })
    expect(entry.prompt).toContain('grand piano and punchy drums')
    expect(styles(entry)).not.toMatch(/guitar/)
  })

  it('入れ替えずに足すこともできる', () => {
    const { entry, changes } = applySwap(get('bp-fusion-phonk'), { instrument: { from: null, to: 'violin' } })
    expect(entry.prompt).toContain('violin')
    expect(changes).toHaveLength(1)
  })
})

describe('全部の見本で壊れない', () => {
  it('どの見本を、どう替えても、文が崩れず・もとの見本は変わらない', () => {
    const before = JSON.stringify(BUILTIN_PROMPTS)
    for (const e of BUILTIN_PROMPTS) {
      const swaps: Swap[] = [60, 95, 120, 170].map((bpm) => ({ bpm }))
      for (const voice of swapVoices(e)) swaps.push({ voice }, { voice, bpm: 100 })
      for (const to of swapTargets(e)) {
        swaps.push({ instrument: { from: null, to: to.key } })
        for (const from of swapSources(e)) swaps.push({ instrument: { from: from.key, to: to.key } })
      }
      for (const swap of swaps) {
        const label = `${e.id} ${JSON.stringify(swap)}`
        const { entry, changes } = applySwap(e, swap)
        if (changes.length === 0) expect(entry, label).toBe(e)
        else expect(entry.prompt, label).not.toBe(e.prompt)
        expectClean(entry, label)
        if (swap.bpm && swap.bpm !== e.bpmNumber) {
          expect(entry.bpm, label).toBe(bpmToBand(swap.bpm))
          const numbers = [...styles(entry).matchAll(/(\d+) BPM/g)].map((m) => Number(m[1]))
          expect([...new Set(numbers)], label).toEqual([swap.bpm])
        }
      }
    }
    expect(JSON.stringify(BUILTIN_PROMPTS)).toBe(before)
  })

  it('保存するときの題名で、何を変えたか分かる', () => {
    const e = get('bp-jpop-bright')
    const { title } = describeSwap(e, applySwap(e, { bpm: 140, voice: 'male' }))
    expect(title).toContain(e.title)
    expect(title).toContain('140 BPM')
  })
})
