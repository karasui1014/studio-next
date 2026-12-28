import { describe, expect, it } from 'vitest'

import { untranslated, untranslatedIn } from '../english'
import { expandConcept, generateConcepts } from '../generate'
import { labelEn } from '../story/label'
import { createEmptyInput, type MvIdeaInput } from '../types'

const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const plan = (over: Partial<MvIdeaInput>) => {
  const input: MvIdeaInput = { ...createEmptyInput(), durationText: '3:20', mode: 'ai-video', ...over }
  return expandConcept(input, CONTEXT, generateConcepts(input, CONTEXT).concepts[0])
}

describe('英語にできなかった所を見つける', () => {
  it('引用のまま残った日本語を、書いた順に1回ずつ返す', () => {
    expect(untranslated('the girl opens “薬箪笥”, then closes “薬箪笥” near “蔵”')).toEqual(['薬箪笥', '蔵'])
    expect(untranslated('the girl plays the piano')).toEqual([])
    expect(untranslated('the girl says “I love you”')).toEqual([])
  })
  it('引用の外に出てしまった日本語も見のがさない', () => {
    expect(untranslated('the girl in the 蔵')).toEqual(['蔵'])
  })
  it('歌う言葉と、横に添えた色の言葉は、わざと日本語のまま。数えない', () => {
    expect(untranslated('The character sings along with it: “会いたいよ”')).toEqual([])
    expect(untranslated('Color: warm amber and orange (“夕焼け色”). Style: anime')).toEqual([])
  })
  it('辞書に無い物を書くと、どのカットに残っているかまで分かる', () => {
    const left = untranslatedIn(plan({ description: '少女が、蔵で古い薬箪笥を開ける' }))
    expect(left.map((x) => x.word).join()).toMatch(/薬箪笥/)
    expect(left[0].shots.length).toBeGreaterThan(0)
  })
  it('ふつうの言葉だけの話なら、何も残らない', () => {
    expect(untranslatedIn(plan({ description: 'バンドのメンバーがケンカして解散する。一年後、同じスタジオでまた音を鳴らす' }))).toEqual([])
    expect(untranslatedIn(plan({ description: '少女が、駅で手紙を読む', lyrics: '[Verse]\n会いたいよ\n[Chorus]\n空へ' }))).toEqual([])
  })
})

describe('場所の短い呼び名を英語にする', () => {
  it('全部訳せたときだけ返す', () => {
    expect(labelEn('古いライブハウス')).toMatch(/old/)
    expect(labelEn('薬箪笥の間')).toBeNull()
  })
})
