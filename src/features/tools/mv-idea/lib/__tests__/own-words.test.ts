import { describe, expect, it } from 'vitest'

import { untranslatedIn } from '../english'
import { resultToMarkdown } from '../export'
import { expandConcept, generateResult, refreshDetail } from '../generate'
import { makeSunoSequenceBrief } from '../handoff'
import { applyWords, changeWords, cleanWords, readWords, tidyEnglish, WORDS_KEY } from '../ownWords'
import { createRun, loadRun, storeRun } from '../runs'
import { createEmptyInput } from '../types'

/** 英語にできなかった言葉に、自分で英語を入れる */
const CONTEXT = { songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0, youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0 }
const store = (first: Record<string, string> = {}) => {
  const m = new Map(Object.entries(first))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}
const input = { ...createEmptyInput(), description: 'せつなくて夜っぽい曲', durationText: '3:00', mode: 'ai-video' as const, storyFix: { hero: 'からくり師', core: 'ふにゃふにゃとけていく' } }
const result = generateResult(input, CONTEXT)
const plan = expandConcept(input, CONTEXT, result.concepts[0])
const WORDS = { からくり師: 'clockwork craftsman', ふにゃふにゃとけていく: 'melts away softly' }

describe('文の中への入れ方', () => {
  it.each([
    ['the man (“からくり師”) walks', { からくり師: 'clockwork craftsman' }, 'the clockwork craftsman walks'],
    ['the man (“からくり師”) walks', { からくり師: 'Ken' }, 'Ken walks'],
    ['waves at “先生の犬” and runs', { 先生の犬: "teacher's dog" }, "waves at the teacher's dog and runs"],
    ['waves at the “犬”', { 犬: 'the dog' }, 'waves at the dog'],
    ['“犬” runs. “犬” sleeps', { 犬: 'the dog' }, 'The dog runs. The dog sleeps'],
    ['Motion: “からくり師” slowly turns', { からくり師: 'clockwork craftsman' }, 'Motion: the clockwork craftsman slowly turns'],
    ['Setting: “花屋”, night', { 花屋: 'flower shop' }, 'Setting: flower shop, night'],
    ['she does exactly this: “とける”', { とける: 'melts away' }, 'she melts away'],
    ['she does exactly this: “とける”', { とける: 'slow melting' }, 'she does exactly this: slow melting'],
  ])('%s', (prompt, words, want) => { expect(applyWords(prompt, words)).toBe(want) })
  it('歌う言葉と、長い引用の一部は変えない', () => {
    for (const t of ['The character sings along with it: “犬”. x', 'x “犬と歩く” y']) expect(applyWords(t, { 犬: 'dog' })).toBe(t)
  })
})

describe('1回入れたら、全部のカットに入る', () => {
  const done = refreshDetail(plan, { words: WORDS })
  it('残っていた日本語が無くなり、カット・参照画像・まとめ・Suno用の全部に入る', () => {
    expect(untranslatedIn(plan).map((x) => x.word)).toEqual(expect.arrayContaining(Object.keys(WORDS)))
    expect(untranslatedIn(done)).toEqual([])
    expect(done.shots.map((s) => s.videoPrompt).join()).toContain('Motion: the clockwork craftsman melts away softly')
    expect(done.references?.[0].prompt).toContain('clockwork craftsman')
    expect(done.generations?.map((g) => g.prompt).join()).toContain('clockwork craftsman melts away softly')
    expect(makeSunoSequenceBrief(input, done)).not.toMatch(/“[^”]*(からくり師|とけていく)/)
  })
  it('カットを直しても、動画AIを変えても残り、消せば元の文に戻る', () => {
    expect(untranslatedIn(refreshDetail(done, { modelId: 'minimax-h3' }))).toEqual([])
    expect(untranslatedIn(refreshDetail(done, { consistency: done.consistency }))).toEqual([])
    const back = refreshDetail(done, { words: {} })
    expect(back.words).toBeUndefined()
    expect(back.references).toEqual(plan.references)
    expect(back.shots.map((s) => s.videoPrompt)).toEqual(plan.shots.map((s) => s.videoPrompt))
  })
  it('空なら今までどおり。使わない言葉は、企画に付けて持ち歩かない', () => {
    expect(refreshDetail(plan, { words: { 関係ない: 'nothing' } }).words).toBeUndefined()
    expect(untranslatedIn(refreshDetail(plan, { words: {} }))).toEqual(untranslatedIn(plan))
  })
  it('保存して開き直しても入っていて、企画書にも書き出す', () => {
    const s = store()
    const run = createRun(input, { ...result, selectedConceptId: result.concepts[0].id, detail: done }, null)
    storeRun(run, s)
    expect(untranslatedIn(loadRun(run.id, s)!.result.detail!)).toEqual([])
    expect(resultToMarkdown(input, run.result, { songTitle: '', createdAt: '', providerName: '' })).toContain('- からくり師 → clockwork craftsman')
  })
})

describe('端末に残して、次の曲でも使う', () => {
  it('足す・書きかえる・消す', () => {
    const s = store()
    expect(changeWords({ 女探偵: 'female detective' }, [], s)).toEqual({ words: { 女探偵: 'female detective' }, saved: true })
    changeWords({ 猫: 'cat' }, [], s)
    changeWords({ 女探偵: 'lady detective' }, [], s)
    expect(readWords(s)).toEqual({ 猫: 'cat', 女探偵: 'lady detective' })
    expect(changeWords({}, ['猫'], s).words).toEqual({ 女探偵: 'lady detective' })
  })
  it('別のタブで足した言葉を消さない', () => {
    const s = store()
    const mine = readWords(s)
    changeWords({ 犬: 'dog' }, [], s)
    expect(mine).toEqual({})
    expect(changeWords({ 猫: 'cat' }, [], s).words).toEqual({ 犬: 'dog', 猫: 'cat' })
  })
  it('こわれた保存や、知らない形では落ちない', () => {
    for (const raw of ['{', '[]', '3', 'null', '"x"']) expect(readWords(store({ [WORDS_KEY]: raw }))).toEqual({})
    expect(cleanWords({ 犬: 3, 猫: 'ねこ', bird: 'bird', 鳥: ' “bird”\n. ' })).toEqual({ 鳥: 'bird' })
    expect(tidyEnglish('ｃａｔ')).toBe('cat')
  })
  it('残せなかったときは、残せなかったと返す', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('full') } }
    expect(changeWords({ 猫: 'cat' }, [], full)).toEqual({ words: { 猫: 'cat' }, saved: false })
  })
})
