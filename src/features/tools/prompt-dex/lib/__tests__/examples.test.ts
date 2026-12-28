import { describe, expect, it } from 'vitest'

import { BUILTIN_PROMPTS } from '../data'
import { exampleWords, SEARCH_EXAMPLE } from '../examples'
import { markChanges } from '../marks'
import { filterAndSort } from '../search'
import { createEmptyFilters } from '../types'

describe('検索の例', () => {
  it('どの月でも、押した言葉と入力欄の例は必ず見つかる', () => {
    const words = new Set([SEARCH_EXAMPLE, ...Array.from({ length: 12 }, (_, i) => exampleWords(i + 1)).flat()])
    for (const keyword of words) {
      const hits = filterAndSort(BUILTIN_PROMPTS, { ...createEmptyFilters(), keyword }, 'recommended', () => false)
      expect(hits.length, keyword).toBeGreaterThan(0)
    }
  })

  it('同じ言葉が2回並ばない', () => {
    for (let m = 1; m <= 12; m++) expect(new Set(exampleWords(m)).size).toBe(exampleWords(m).length)
  })
})

describe('変わった言葉の印(markChanges)', () => {
  it('変わった言葉だけに印が付き、つなげると元の文に戻る', () => {
    const after = 'bright J-pop, slow 70 BPM, clear male vocal'
    const parts = markChanges('bright J-pop, upbeat 128 BPM, clear female vocal', after)
    expect(parts.filter((p) => p.changed).map((p) => p.text)).toEqual(['slow', '70', 'male'])
    expect(parts.map((p) => p.text).join('')).toBe(after)
    expect(markChanges(after, after)).toEqual([{ text: after, changed: false }])
  })
})
