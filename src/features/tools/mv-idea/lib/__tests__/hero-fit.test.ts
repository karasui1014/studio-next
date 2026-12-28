import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const moves = (description: string) => {
  const input: MvIdeaInput = { ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video' }
  return generateConcepts(input, CONTEXT).concepts
    .flatMap((c) => expandConcept(input, CONTEXT, c).shots)
    .filter((s) => s.subject === 'human' || s.subject === 'animal').map((s) => s.subjectMove)
}

describe('主役に合わない動きを出さない', () => {
  it.each([
    ['人魚のせつないバラード', /スマホ|イヤホン|自転車|ポケット|靴/],
    ['竜のロック', /スマホ|イヤホン|自転車|ポケット|靴|傘/],
    ['江戸の侍のロック', /スマホ|イヤホン|自転車|電車/],
    ['犬の元気な歌', /スマホ|イヤホン|自転車|ポケット|ドアノブ/],
  ])('%s', (d, never) => {
    const all = moves(d)
    expect(all.length).toBeGreaterThan(0)
    expect(all.filter((m) => never.test(m))).toEqual([])
  })
  it('書いた人が自分で書いた物は外さない', () => {
    expect(moves('人魚が、海の底でスマホを拾う').join()).toMatch(/スマホ/)
  })
})

describe('場所や物を仮に決めるときも、主役のいる世界から選ぶ', () => {
  const all = (description: string) => {
    const input: MvIdeaInput = { ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video' }
    return generateConcepts(input, CONTEXT).concepts.flatMap((c) => expandConcept(input, CONTEXT, c).shots.map((s) => `${s.scene}${s.background}`)).join('\n')
  }
  it.each([
    ['人魚のせつないバラード', /草原|駅|ベランダ|古い写真|スマホ|村の道|いすに/],
    ['江戸の侍のロック', /トンネル|室外機|街灯|駅|くつひも/],
    ['竜のロック', /トンネル|ベランダ|駅|自転車/],
    ['猫のワルツ。のんびりした曲', /自転車|手すりにひじ|腰かけ/],
  ])('%s', (d, never) => { expect(all(d)).not.toMatch(never) })
  it('舞台を書いた曲では、書いた場所のまま', () => {
    expect(all('人魚が、駅のホームで歌う')).toMatch(/駅/)
  })
})
