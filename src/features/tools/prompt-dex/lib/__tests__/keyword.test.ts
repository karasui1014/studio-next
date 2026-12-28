import { describe, expect, it } from 'vitest'

import { BUILTIN_PROMPTS } from '../data'
import { adviseZero, displayTerm, facetCounts, filterAndSort, parseKeyword } from '../search'
import { createEmptyFilters, type PromptFilters } from '../types'

const NONE = () => false
const filters = (over: Partial<PromptFilters>): PromptFilters => ({ ...createEmptyFilters(), ...over })
const search = (over: Partial<PromptFilters>) => filterAndSort(BUILTIN_PROMPTS, filters(over), 'recommended', NONE)
const find = (keyword: string) => search({ keyword })
const ids = (keyword: string) => find(keyword).map((e) => e.id)

describe('思いついた言葉で見つかる', () => {
  it('点検で0件だった言葉が、全部見つかる', () => {
    const words = [
      '女性ボーカル', '男性ボーカル', '女性', 'ローファイ', 'jpop', 'jポップ', 'lofi', 'Ｊ－ＰＯＰ', 'ボサノバ', 'シューゲイザー',
      '8ビット', '失恋', '卒業', 'クリスマス', 'ジャズ、夜', '失恋、夜',
    ]
    for (const w of words) expect(find(w).length, w).toBeGreaterThan(0)
  })

  it('書き方が違っても、同じ結果になる', () => {
    const same = [
      ['J-POP', 'jpop', 'JPOP', 'Ｊ－ＰＯＰ', 'j pop', 'jポップ', 'Jポップ'],
      ['Lo-fi', 'lofi', 'lo fi', 'LO-FI', 'ローファイ', 'ろーふぁい'],
      ['かわいい', 'カワイイ', '可愛い'],
      ['ジャズ 夜', 'ジャズ、夜', 'ジャズ,夜', 'ジャズ，夜', 'ジャズ　夜', 'jazz 夜'],
      ['R&B', 'Ｒ＆Ｂ', 'rnb', 'r&b'],
      ['シティポップ', 'city pop', 'CITY POP'],
    ]
    for (const [first, ...rest] of same) for (const w of rest) expect(ids(w), `${first} / ${w}`).toEqual(ids(first))
  })

  it('別の言葉の一部には当てない', () => {
    expect(ids('春')).not.toContain('bp-summer-jpop') // 青春
    expect(ids('ラップ')).not.toContain('bp-fusion-phonk') // トラップ
    expect(ids('rap')).not.toContain('bp-jpop-piano-dance') // rapid
    expect(find('女性').every((e) => e.vocal === 'female' || e.vocal === 'mixed')).toBe(true)
  })

  it('よく合うものが先に出る', () => {
    expect(find('ロック')[0].genre).toBe('ロック')
    expect(find('ジャズ')[0].title).toContain('ジャズ')
  })

  it('文のように書いても、知っている言葉を拾う', () => {
    const text = '疾走感のあるロック'
    const p = parseKeyword(text, BUILTIN_PROMPTS)
    expect(p.picked).toBe(true)
    expect(p.terms.map((t) => displayTerm(t, text))).toEqual(['疾走感', 'ロック'])
    expect(find(text).length).toBeGreaterThan(0)
    expect(ids('夜に聴きたい曲').length).toBeGreaterThan(0)
    // そのまま当たる言葉は、分けない
    expect(parseKeyword('ジャズ', BUILTIN_PROMPTS).picked).toBe(false)
  })

  it('記号だけでも落ちない', () => {
    for (const w of ['、、', '???', 'の', '曲', '(', '\\', '%', '   ']) expect(() => find(w), w).not.toThrow()
    expect(find('、、')).toHaveLength(BUILTIN_PROMPTS.length)
  })
})

describe('0件のときの案内(adviseZero)', () => {
  const advise = (over: Partial<PromptFilters>) => adviseZero(BUILTIN_PROMPTS, filters(over), NONE)

  it('言葉や条件を外す提案は、押せば書いてある件数だけ出る', () => {
    const cases: Partial<PromptFilters>[] = [
      { keyword: 'ジャズ ラップ 子ども' }, { keyword: '失恋', genre: 'EDM' }, { keyword: 'ロック', vocal: 'instrumental', bpm: 'slow' },
    ]
    for (const c of cases) {
      expect(search(c), JSON.stringify(c)).toHaveLength(0)
      const { relax, genres } = advise(c)
      expect(relax.length + genres.length, JSON.stringify(c)).toBeGreaterThan(0)
      for (const r of relax) {
        expect(r.count).toBeGreaterThan(0)
        expect(search({ ...c, ...r.patch }), r.label).toHaveLength(r.count)
      }
    }
  })

  it('見本の無い分野には近い分野を、打ち間違いには「もしかして」を出す', () => {
    expect(find('ブルース')).toHaveLength(0)
    expect(advise({ keyword: 'ブルース' }).genres.length).toBeGreaterThan(0)
    expect(advise({ keyword: 'シテイポップ' }).didYouMean).toContain('シティポップ')
    expect(advise({ keyword: 'zzzz' }).genres.length).toBeGreaterThan(0)
  })
})

describe('選択肢の件数(facetCounts)', () => {
  it('ほかの条件をかけたまま数え、選んだら必ずその件数になる', () => {
    const f = filters({ vocal: 'male' })
    for (const key of ['genre', 'emotion', 'use', 'bpm'] as const)
      for (const o of facetCounts(BUILTIN_PROMPTS, f, key, NONE)) {
        expect(search({ ...f, [key]: o.value }), `${key} ${o.value}`).toHaveLength(o.count)
      }
  })
})
