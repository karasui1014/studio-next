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
