import { describe, expect, it } from 'vitest'

import { compareStyles as by, COMPARE_EXAMPLE, splitStyle } from '../compareStyle'

describe('句に分ける(splitStyle)', () => {
  it('カンマ・改行・読点・and で分け、つながった言葉は切らない', () => {
    expect(splitStyle('city pop, clean guitar and punchy drums\nwarm bass、エレピ')).toEqual([
      'city pop', 'clean guitar', 'punchy drums', 'warm bass', 'エレピ',
    ])
    expect(splitStyle('drum and bass, call and response')).toEqual(['drum and bass', 'call and response'])
    expect(splitStyle(' , ,, piano, Piano ')).toEqual(['piano'])
  })
})

describe('効き目の確認(compareStyles)', () => {
  it('残った・一部だけ・見当たらない・足された に分ける', () => {
    const r = by(COMPARE_EXAMPLE.written, COMPARE_EXAMPLE.shown)
    expect(r.kept.map((k) => k.written)).toEqual(['city pop', 'clean guitar', 'warm electric piano', 'smooth female vocal'])
    expect(r.partial.map((k) => k.written)).toEqual(['groovy 110 BPM', 'funky electric bass', 'nostalgic 80s night vibe'])
    expect(r.missing).toEqual(['tasteful sax'])
    expect(r.added).toEqual(['lush strings'])
  })

  it('大文字・ハイフン・複数形・言い方の違いは「残った」にする', () => {
    const r = by('J-Pop, mid-tempo, female vocals, 128 BPM, R&B, drum and bass', 'Japanese pop, mid tempo, Female Vocal, 128bpm, rhythm and blues, drum & bass')
    expect(r.missing).toEqual([])
    expect(r.partial).toEqual([])
    expect(r.kept).toHaveLength(6)
    expect(r.kept[0].note).toContain('言い方')
    expect(r.kept[1].note).toBeUndefined()
  })

  it('BPM の数字だけ変わったときは、数字を添えて「一部だけ」にする', () => {
    expect(by('upbeat 128 BPM', '132 bpm').partial[0].note).toBe('速さの数字が 128 から 132 に変わっています')
  })

  it('飾りの言葉だけが同じものを「残った」と言わない', () => {
    const r = by('warm strings', 'warm bass')
    expect(r.missing).toEqual(['warm strings'])
    expect(r.added).toEqual(['warm bass'])
    const e = by('electric guitar, synth pop', 'electric piano, dance pop')
    expect(e.kept).toEqual([])
  })

  it('長い文が短い句に分かれていても、対応を見つける', () => {
    const r = by('A cinematic piano ballad at 68 BPM for winter', 'cinematic, piano ballad, 68 BPM')
    expect(r.partial[0].missing).toEqual(['winter'])
    expect(r.added).toEqual([])
  })

  it('同じ文なら identical。片方だけ日本語なら、比べられないと分かる', () => {
    expect(by('bright pop, synth', 'Bright pop, synth').identical).toBe(true)
    expect(by('bright pop, synth', 'bright pop').identical).toBe(false)
    expect(by('切ないピアノ', 'sad piano').languageGap).toBe(true)
    expect(by('切ないピアノ', '切ないピアノ').kept).toHaveLength(1)
  })

  it('空でも落ちない', () => {
    expect(by('', '')).toMatchObject({ kept: [], partial: [], missing: [], added: [], languageGap: false })
    expect(by('piano', '').missing).toEqual(['piano'])
  })
})

describe('打ち消し', () => {
  it('「無し」と「有り」が逆になったら、残ったことにしない', () => {
    for (const [mine, theirs] of [['no drums, soft piano', 'drums, soft piano'], ['drums, soft piano', 'soft piano, no drums']]) {
      const r = by(mine, theirs)
      expect(r.kept.map((k) => k.written)).toEqual(['soft piano'])
      expect([...r.partial, ...r.added], mine).toEqual([])
      expect(r.missing).toHaveLength(1)
      expect(r.opposite).toEqual([{ written: r.missing[0], shown: r.missing[0] === 'drums' ? 'no drums' : 'drums' }])
      expect(r.identical).toBe(false)
    }
  })

  it('打ち消し方の言い方が違うだけなら、残ったとみなす', () => {
    const r = by('no drums', 'without drums')
    expect(r.kept).toHaveLength(1)
    expect(r.opposite).toEqual([])
    // 違う音の話は、反対とは言わない
    expect(by('soft piano', 'no loud drums').opposite).toEqual([])
  })
})
