import { describe, expect, it } from 'vitest'

import { BUILTIN_PROMPTS } from '../data'
import { asideText, filterAndSort, parseKeyword } from '../search'
import { applySwap, describeSwap, type Swap } from '../swap'
import { createEmptyFilters } from '../types'
import { applyForm, entryFromForm, formFromEntry, formFromSample } from '../userEntries'

/** 仕上げの点検（会員さん役の3人）で見つかった所 */

const find = (keyword: string) => filterAndSort(BUILTIN_PROMPTS, { ...createEmptyFilters(), keyword }, 'recommended', () => false)
const wanted = (keyword: string) => parseKeyword(keyword).terms.map((t) => t.shown ?? t.label)
const refused = (keyword: string) => parseKeyword(keyword).excluded.map((t) => t.shown ?? t.label).sort()
const has = (word: string) => (e: (typeof BUILTIN_PROMPTS)[number]) => [...e.instruments, ...e.tags].some((w) => w.includes(word))

describe('いらない音の書き方', () => {
  it.each([
    'ドラムが入らない曲', 'ドラムの入らない曲', 'ドラムが鳴らない曲', 'ドラムが全然入らない曲', 'ドラムを入れたくない', 'ドラムを入れてほしくない', 'ドラムが一切入っていない曲',
  ])('「%s」は、ドラム入りの見本を出さない', (keyword) => {
    expect(refused(keyword)).toEqual(['ドラム'])
    // 「ドラムなし」は前から正しく読めている。同じ見本になればよい
    expect(find(keyword).map((e) => e.id)).toEqual(find('ドラムなし').map((e) => e.id))
    expect(find(keyword).some((e) => e.instruments.includes('ドラム'))).toBe(false)
    expect(asideText(parseKeyword(keyword).asides).join()).toContain('「ドラム」に当たる見本は、外しています')
  })

  it('並べた楽器は、全部外す', () => {
    for (const keyword of ['ピアノもギターも使わない曲', 'ピアノとギターは使わない曲', 'ピアノやギターが入っていない曲']) {
      expect(refused(keyword), keyword).toEqual(['ギター', 'ピアノ'])
      expect(find(keyword).some((e) => has('ピアノ')(e) || has('ギター')(e)), keyword).toBe(false)
    }
  })

  it('打ち消しではないもの、片方だけのものは、逆に読まない', () => {
    expect(wanted('ピアノもギターも使う曲')).toEqual(['ピアノ', 'ギター'])
    expect(wanted('ドラムが入らないと寂しい')).toContain('ドラム')
    expect([wanted('ピアノも使って、ギターは使わない'), refused('ピアノも使って、ギターは使わない')]).toEqual([['ピアノ'], ['ギター']])
    // 「ピアノと、ギターなし」とも読めるので、前のピアノは外さない
    expect(wanted('ピアノとギターなし')).toEqual(['ピアノ'])
  })
})

describe('幅のある速さ', () => {
  const bpms = (keyword: string) => find(keyword).map((e) => e.bpmNumber ?? 0)
  it.each([
    ['BPM170〜190', 170, 190], ['BPM170～190', 170, 190], ['BPM 170-190', 170, 190], ['170〜190BPM', 170, 190], ['BPM170から190', 170, 190],
    ['BPM170以上', 170, 240], ['BPM90以下のバラード', 40, 90], ['BPM120台', 120, 129], ['テンポ120〜130くらい', 120, 130], ['BPM100より遅い曲', 40, 99],
  ])('%s', (keyword, low, high) => {
    const got = bpms(keyword)
    expect(got.length).toBeGreaterThan(0)
    expect(Math.min(...got)).toBeGreaterThanOrEqual(low)
    expect(Math.max(...got)).toBeLessThanOrEqual(high)
  })
  it('間の見本が、1つも抜けない', () => {
    const all = BUILTIN_PROMPTS.filter((e) => e.bpmNumber! >= 170 && e.bpmNumber! <= 190).length
    expect(bpms('BPM170〜190')).toHaveLength(all)
  })
  it('年代や、1つだけの数字は、これまでどおり', () => {
    expect(wanted('80〜90年代')).not.toContain('80〜90')
    expect(find('BPM128').every((e) => Math.abs(e.bpmNumber! - 128) <= 5)).toBe(true)
  })
})

describe('話し言葉の気持ち', () => {
  it.each([['あったかい', '温かい'], ['あったかい曲', '温かい'], ['心温まる', '温かい'], ['穏やか', '落ち着く'], ['すがすがしい', '爽やか'], ['しんみり', '悲しい']])('「%s」は「%s」と同じ見本', (keyword, same) => {
    const ids = (k: string) => find(k).map((e) => e.id).sort()
    expect(ids(same).length).toBeGreaterThan(0)
    expect(ids(keyword)).toEqual(ids(same))
  })
  it.each(['はげしい', '胸きゅん', 'アゲアゲ', '儚い'])('「%s」で、0件にならない', (keyword) => {
    expect(find(keyword).length).toBeGreaterThan(0)
  })
})

describe('差し替えたあとの「写して自分用に直す」', () => {
  const sample = BUILTIN_PROMPTS.find((e) => e.bpmNumber && e.vocal === 'female' && has('ピアノ')(e))!
  const swap: Swap = { bpm: 86, voice: 'male' }

  it('画面に見えている、差し替えたあとの文が入る', () => {
    const swapped = applySwap(sample, swap)
    const form = formFromSample(sample, swap)
    expect(form.prompt).toBe(swapped.entry.prompt)
    expect(form.prompt).toContain('86 BPM')
    expect(form.vocal).toBe('male')
    expect(form).toMatchObject(describeSwap(sample, swapped))
  })

  it('保存すると、「自分用に保存」を押したときと同じものになる', () => {
    const swapped = applySwap(sample, swap)
    const at = new Date('2026-12-28T03:00:00Z')
    const viaForm = entryFromForm(formFromSample(sample, swap), swapped.entry, at)
    const direct = entryFromForm({ ...formFromEntry(swapped.entry), ...describeSwap(sample, swapped) }, swapped.entry, at)
    expect({ ...viaForm, id: '' }).toEqual({ ...direct, id: '' })
    expect(viaForm.bpmNumber).toBe(86)
    expect(viaForm.settings?.vocalGender ?? 'male').toBe('male')
  })

  it('何も差し替えていなければ、これまでどおり', () => {
    expect(formFromSample(sample)).toEqual({ ...formFromEntry(sample), title: `${sample.title}（自分用）` })
    expect(formFromSample(sample, {})).toEqual(formFromSample(sample))
  })

  it('自分用を差し替えてから「編集する」でも、差し替えたあとの文を直せる', () => {
    const mine = entryFromForm(formFromSample(sample), sample)
    const now = applySwap(mine, swap).entry
    const saved = applyForm(now, formFromEntry(now))
    expect(saved.id).toBe(mine.id)
    expect(saved.prompt).toBe(now.prompt)
    expect(saved.bpmNumber).toBe(86)
  })
})

describe('「ドラムなし」で、ドラムの鳴る見本を残さない', () => {
  // 「ドラム」と書いていなくても、キックや 808、four-on-the-floor の見本では鳴っている
  it.each(['ドラムなし', 'ドラムが入らない曲', 'ドラムの入っていない静かな曲'])('%s', (keyword) => {
    const found = find(keyword)
    expect(found.length).toBeGreaterThan(0)
    for (const e of found) expect(e.prompt, e.title).not.toMatch(/\b(drums?|kick|808|four-on-the-floor|breakbeat|hi-hats?)\b/i)
  })

  it('「ドラムンベース以外」は、ドラムを全部外す話ではない', () => {
    expect(find('ドラムンベース以外').some((e) => /drum/i.test(e.prompt))).toBe(true)
  })
})
