import { afterEach, describe, expect, it, vi } from 'vitest'

import { UNREADABLE, expandConcept, generateResult } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

/** 読み取りの途中で思わぬことが起きても、画面を無反応にしない */
vi.mock('../story/story', async (load) => ({
  ...(await load<typeof import('../story/story')>()),
  readStory: () => { throw new TypeError('試験用の失敗') },
}))
afterEach(() => vi.restoreAllMocks())

describe('話を読む途中で失敗したとき', () => {
  it('話なしで3案を出し、読めなかったことと、使えていない文を伝える', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const context = { songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0, youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0 }
    const input: MvIdeaInput = { ...createEmptyInput(), description: '少年が、駅で手紙を読む。最後は笑う', durationText: '3:20', mode: 'ai-video' }
    const r = generateResult(input, context)
    expect(r.concepts).toHaveLength(3)
    expect(r.story).toBeUndefined()
    expect(r.missing?.[0]).toBe(UNREADABLE)
    expect(r.unused).toEqual(['少年が、駅で手紙を読む', '最後は笑う'])
    for (const c of r.concepts) expect(expandConcept(input, context, c).shots.length).toBeGreaterThan(3)
    expect(log).toHaveBeenCalled()
  })
})
