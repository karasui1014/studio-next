import { describe, expect, it } from 'vitest'

import { analyze } from '../analyze'
import { readNote } from '../fixRoutes'
import { createEmptyInput } from '../types'

/** 公開前の最後の確かめ（2026年12月28日）で見つけた読み違い。近い形の文でも確かめる */
const make = (aim: string) => analyze({ ...createEmptyInput(), stage: 'make', aim })
const style = (aim: string) => make(aim).sheet?.style ?? ''
const left = (aim: string) => make(aim).unused.flatMap((u) => u.items)

describe('「もういい」「うんざり」も、断る言い方', () => {
  it.each([
    ['バラードはもういい、踊れる曲にしたい', /ballad/],
    ['ピアノはもう十分。明るい曲にしたい', /piano/],
    ['シンセはうんざりなので、明るい生演奏の曲', /synth/],
    ['ロックはもうお腹いっぱい。やさしい曲にしたい', /rock/],
  ])('%s', (aim, off) => {
    expect(style(aim)).not.toMatch(off)
  })

  it('「もういいよって言われた」は、断っていない', () => {
    expect(style('もういいよって言われた人の、切ないバラード')).toMatch(/ballad/)
  })
})

describe('「こう読み取りました」に、書いていない言葉を出さない', () => {
  it.each([['夜の海で踊れる曲', '海・夜'], ['子どもと歌える明るい曲', '子ども'], ['桜の下で聴く曲', '春・卒業'], ['夏の海と祭りの曲', '夏・海・祭り']])('%s → %s', (aim, scene) => {
    expect(make(aim).reading.find((r) => r.label === '場面')?.value).toBe(scene)
  })
})

describe('歌う人と場所', () => {
  it('「サビは女の子2人で歌う」の人数で、読み取りを止めない', () => {
    const r = make('Aメロは男、サビは女の子2人で歌う')
    expect(r.sheet?.style).toContain('male and female duet vocals')
    expect(r.unused).toEqual([])
  })

  it('「Aメロは男」の A を、英語の a と取りちがえて言葉を切らない', () => {
    expect(left('Aメロは男、サビは女').join('／')).not.toMatch(/(^|／)メロ/)
  })
})

describe('困りごとの読み取り', () => {
  it.each([
    ['声が男になっちゃった', 'voice-wrong'],
    ['もう少しゆっくりにしたい', 'tempo'],
    ['もっと速く', 'tempo'],
  ])('%s', (note, id) => {
    expect(readNote(note).ids).toContain(id)
  })

  it('「間奏が長すぎる。カットしたい」の後ろを、読めなかった困りごとにしない', () => {
    for (const note of ['間奏が長すぎる。カットしたい', 'イントロが長い。もう少し短くしてほしい', 'イントロが長い。早く歌に入ってほしい']) {
      expect(readNote(note).unread, note).toEqual([])
    }
    // 別の困りごとは、これまでどおり「読めなかった」と伝える
    expect(readNote('イントロが長い。犬が鳴く').unread).toEqual(['犬が鳴く'])
  })
})
