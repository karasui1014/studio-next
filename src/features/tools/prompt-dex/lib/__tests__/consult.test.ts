import { describe, expect, it } from 'vitest'

import { consultText, formFromReply, readStyleReply } from '../consult'
import { BUILTIN_PROMPTS } from '../data'
import { entryFromForm } from '../userEntries'

const block = (name: string, body: string) => `===${name}ここから===\n${body}\n===${name}ここまで===`

describe('見本を元に、ほかのAIと作る', () => {
  it('どの見本でも、スタイルと頼みごとが入る。渡した文だけを貼っても取り込まない', () => {
    for (const e of BUILTIN_PROMPTS) {
      const text = consultText(e, '')
      expect(text).toContain(e.prompt)
      expect(text).toContain('まだ決めていません')
      expect(text).not.toMatch(/undefined|\[object/)
      expect(readStyleReply(text)).toBeNull()
    }
    expect(consultText(BUILTIN_PROMPTS[0], '夏の終わりの歌')).toContain('■ 私が作りたい曲\n夏の終わりの歌')
  })
  it('スタイルと、入れたくない音を読む。改行はつなぎ、「なし」は空にする', () => {
    expect(readStyleReply(`${block('スタイル', 'J-pop,\n96 BPM')}\n${block('入れたくない音', 'なし')}`)).toEqual({ prompt: 'J-pop, 96 BPM', exclude: '' })
    expect(readStyleReply(block('スタイル', 'J-pop'))).toEqual({ prompt: 'J-pop' })
    expect(readStyleReply(block('入れたくない音', 'metal'))).toBeNull()
  })
  it('自分用の入力欄に入れる形にする。見本は変えず、声も合わせる', () => {
    const e = BUILTIN_PROMPTS.find((x) => x.vocal === 'female' && x.styleLong && x.exclude)!
    const before = JSON.stringify(e)
    const prompt = 'soul ballad, 72 BPM, warm male vocal, grand piano'
    const form = formFromReply(e, {}, { prompt })
    expect(form).toMatchObject({ prompt, vocal: 'male', styleLong: '', exclude: e.exclude })
    expect(form.title).toContain('AIと直した版')
    expect(formFromReply(e, {}, { prompt: 'soul', exclude: '' }).exclude).toBe('')
    expect(entryFromForm(form, e)).toMatchObject({ source: 'user', vocal: 'male', bpmNumber: 72 })
    expect(JSON.stringify(e)).toBe(before)
  })
})
