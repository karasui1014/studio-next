import { describe, expect, it } from 'vitest'

import { VIDEO_MODELS, videoModel } from '@/core/facts/video'
import { buildConsult } from '../consult'
import { expandConcept, generateResult } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const make = (over: Partial<MvIdeaInput>, open = false) => {
  const input: MvIdeaInput = { ...createEmptyInput(), title: '灯台', description: '大人になったぼくが、亡くなった祖母のいた灯台にもう一度あかりをともす', durationText: '3:20', ...over }
  const result = generateResult(input, CONTEXT)
  const detail = open ? expandConcept(input, CONTEXT, result.concepts[1]) : null
  return { input, result: { ...result, selectedConceptId: open ? result.concepts[1].id : undefined }, detail }
}

describe('AIに相談する文', () => {
  it('曲の説明・読み取った話・使えなかった所・3つの案・頼みごとが入る', () => {
    const { input, result } = make({})
    const text = buildConsult(input, result, null, '')
    expect(text).toContain(input.description)
    expect(text).toContain('見せ場：主人公が、亡くなった祖母のいた灯台にもう一度あかりをともす')
    expect(text).toContain('大人になった')
    for (const c of result.concepts) expect(text).toContain(c.oneLiner)
    expect(text).toContain('この曲だけの企画を3案、ショット表の形で')
  })
  it('案を選んだあとは、その案と、曲の区切りを渡す', () => {
    const { input, result, detail } = make({}, true)
    const text = buildConsult(input, result, detail, '')
    expect(text).toContain('■ いま選んでいる案')
    expect(text).toContain(result.concepts[1].conceptTitle)
    expect(text).not.toContain('■ 手元のツールが出した案')
    expect(text).toContain('■ 曲の区切り')
  })
  it('歌詞があるときだけ、歌詞の見出しと「書き替えない」が入る', () => {
    const plain = make({})
    expect(buildConsult(plain.input, plain.result, null, '')).not.toMatch(/■ 歌詞|歌詞は、書き替えないで/)
    const sung = make({ lyrics: '[Verse]\n灯りをともす' })
    expect(buildConsult(sung.input, sung.result, null, '')).toMatch(/■ 歌詞\n\[Verse\]\n灯りをともす[\s\S]*歌詞は、書き替えないで/)
  })
  it.each(VIDEO_MODELS.map((m) => m.id))('動画AIの決まりを、事実の表のとおりに書く：%s', (id) => {
    const { input, result } = make({})
    const m = videoModel(id)!
    const text = buildConsult(input, result, null, id)
    expect(text).toContain(`${m.minSec}〜${m.maxSec}秒`)
    // 分からない数を、知っているように書かない
    expect(text).toContain(m.refs === null ? '参照画像の数：確認できていません' : `数：${m.refs}まで`)
  })
  it('話が読めない曲では、だれの話かをまとめてもらう', () => {
    const { input, result } = make({ title: '', description: '夏っぽい爽やかな曲' })
    expect(result.story).toBeUndefined()
    expect(buildConsult(input, result, null, '')).toMatch(/まず、この曲がだれの、どんな話なのか/)
  })
  it('空の項目や、英語の内部の値を出さない', () => {
    const { input, result, detail } = make({ mode: 'still-image' }, true)
    const text = buildConsult(input, result, detail, '')
    expect(text).not.toMatch(/undefined|null|：\n|still|horizontal|vertical/)
  })
})
