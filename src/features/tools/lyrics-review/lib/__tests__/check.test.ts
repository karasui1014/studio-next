import { describe, expect, it } from 'vitest'

import { startWork } from '../document'
import { reviewLyrics } from '../review'
import { createEmptyDraft } from '../types'

/** 公開前の最後の確かめ（2026年12月28日）で足した、名札の書き方 */
const review = (text: string) => reviewLyrics(startWork(text), createEmptyDraft())
const moras = (text: string) => review(text).lines.map((l) => l.mora)

describe('歌い手の名札を、歌う言葉として数えない', () => {
  it.each([
    ['ラップ：止まらないビート', '止まらないビート'],
    ['（ラップ）走り出すリズム', '走り出すリズム'],
    ['女の子：またあしたね', 'またあしたね'],
    ['男の人：帰り道を探してた', '帰り道を探してた'],
    ['母：いってらっしゃい', 'いってらっしゃい'],
  ])('%s', (tagged, plain) => {
    expect(moras(tagged)).toEqual(moras(plain))
    expect(review(tagged).notes.map((n) => n.id)).toContain('tags')
  })

  it.each(['ラップをかいて眠る', '合唱コンクールの朝', '母の背中を見ていた', '夢：それは光'])('歌詞の言葉は、外さない：%s', (text) => {
    expect(review(text).notes.map((n) => n.id)).not.toContain('tags')
  })
})
