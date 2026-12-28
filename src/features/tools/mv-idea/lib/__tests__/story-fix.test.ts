import { describe, expect, it } from 'vitest'

import { createDraft, fixAfter, isStaleInput, toDraft, toInput } from '../../parts/draft'
import { buildConsult } from '../consult'
import { castOf } from '../edit'
import { resultToJson, resultToMarkdown } from '../export'
import { expandConcept, fixFrom, generateResult, storyForm } from '../generate'
import { createRun, loadRun, storeRun } from '../runs'
import type { StoryFix } from '../story/fix'
import { createEmptyInput, sanitizeInput, type MvIdeaInput } from '../types'

/** 読み違えた話を、書いた人がその場で直す */
const CONTEXT = { songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0, youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0 }
const THIEF = '水の都で、女探偵が仮面の怪盗と宝石をめぐってかけひきする。最後に怪盗は仮面を外す'
const input = (description: string, storyFix?: StoryFix): MvIdeaInput => ({ ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video', ...(storyFix ? { storyFix } : {}) })
const make = (description: string, fix?: StoryFix) => {
  const i = input(description, fix)
  const result = generateResult(i, CONTEXT)
  const plans = result.concepts.map((c) => expandConcept(i, CONTEXT, c))
  return { i, result, plans, gist: result.story?.gist, steps: result.story?.steps ?? [], all: JSON.stringify([result.story, result.concepts, plans]) }
}
const store = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}

describe('「直す」の欄は、読み取った内容が入った状態で開く', () => {
  it('5つの欄に、読み取った言葉がそのまま入る', () => {
    expect(storyForm(input(THIEF)).now).toEqual({ hero: '女探偵', other: '仮面の怪盗', place: '水の都', core: '女探偵が、怪盗と宝石をめぐってかけひきする', end: '怪盗が、仮面を外す' })
  })
  it('仮に置いただけの主人公や場所は、読み取ったことにしない', () => {
    expect(storyForm(input('せつなくて夜っぽい曲。シティポップ')).now).toEqual({ hero: '', other: '', place: '', core: '', end: '' })
  })
  it('変えた欄だけを直しとして残し、元と同じに戻したら直しは無くなる', () => {
    const form = storyForm(input(THIEF))
    expect(fixFrom(form, { ...form.now, hero: '老刑事' }, [])).toEqual({ hero: '老刑事' })
    expect(fixFrom(form, { ...form.now, end: '' }, [])).toEqual({ end: '' })
    expect(fixFrom(form, form.now, [])).toBeUndefined()
  })
})

describe('直した内容で、3案・カット・英語・参照画像まで作り直す', () => {
  it('主人公を変えると、前の主人公はどこにも残らない', () => {
    const r = make(THIEF, { hero: '老刑事' })
    expect(r.gist).toBe('老刑事が水の都で怪盗と宝石をめぐってかけひきし、最後は怪盗が仮面を外す')
    expect(r.all).not.toContain('女探偵')
    expect(r.all).not.toContain('female detective')
    expect(r.all).toContain('old police detective')
    expect(r.plans[0].references?.[0].name).toBe('老刑事')
  })
  it('相手を変えると、相手がする場面も入れかわる', () => {
    const r = make(THIEF, { other: '双子の妹' })
    expect(r.gist).toContain('最後は双子の妹が仮面を外す')
    expect(r.all).not.toContain('怪盗')
  })
  it('場所を変えると、前の場所は出てこない。文の中に場所があるときも同じ', () => {
    expect(make(THIEF, { place: '夜の美術館' }).all).not.toContain('水の都')
    const drive = make('夜の高速道路を、ひとりで車を走らせる女の子', { place: '海沿いの道' })
    expect(drive.gist).toBe('女の子が海沿いの道をひとりで車を走らせる')
    expect(drive.all).not.toMatch(/高速道路|highway/)
  })
  it('見せ場を書きかえると、その場面が見せ場になる', () => {
    const r = make(THIEF, { core: '怪盗を追いかけて屋根から飛び降りる' })
    expect(r.steps.find((s) => s.role === 'peak')?.text).toBe('女探偵が、怪盗を追いかける')
    expect(r.steps.some((s) => s.text.includes('屋根から飛び降りる'))).toBe(true)
    expect(r.plans[0].shots.some((s) => s.scene.startsWith('見せ場') && s.scene.includes('追いかける'))).toBe(true)
  })
  it('書きかえた場面にだけ出てきた物は、カットにも札にも残らない', () => {
    const r = make(THIEF, { core: '怪盗に古い切符を渡す' })
    expect(r.all).not.toContain('宝石')
    expect(r.result.found?.map((f) => f.label)).toEqual(expect.arrayContaining(['古い切符']))
    expect(r.result.found?.map((f) => f.label)).not.toContain('配る')
  })
  it('「駅で働く男」のような説明つきの人も、英語にする', () => {
    expect(make(THIEF, { hero: '駅で働く男' }).all).toMatch(/the man who works (hard )?at the station/)
    expect(make(THIEF, { other: '眠る娘' }).all).toContain('the daughter who sleeps')
  })
  it('空にすれば「なし」になる', () => {
    expect(make(THIEF, { end: '' }).steps.some((s) => s.role === 'end')).toBe(false)
    const alone = make('来なかった恋人を、駅前のツリーの下で待ち続ける', { other: '', core: '雪を見上げる' })
    expect(alone.plans[0].references?.some((r) => r.id === 'other')).toBe(false)
  })
  it('話が読めなかった曲でも、自分で書けば話になる', () => {
    const r = make('せつなくて夜っぽい曲。シティポップ', { hero: '花屋の店員', place: '閉店後の花屋', core: '枯れた花を捨てられない', end: '新しい種をまく' })
    expect(r.gist).toBe('花屋の店員が閉店後の花屋で枯れた花を捨てられず、最後は新しい種をまく')
    expect(r.plans.every((p) => p.shots.at(-1)?.scene.includes('新しい種をまく'))).toBe(true)
  })
  it('最後だけを書いても、最後のカットに出る', () => {
    const r = make('眠れる曲', { end: '海に向かって叫ぶ' })
    expect(r.plans.every((p) => p.shots.at(-1)?.scene.includes('海に向かって叫ぶ'))).toBe(true)
  })
  it('読めない書き方でも捨てずに、書いたとおりの場面にする', () => {
    const r = make('せつなくて夜っぽい曲', { core: 'ふにゃふにゃとけていく' })
    expect(r.gist).toBe('主人公がふにゃふにゃとけていく')
    expect(r.plans[0].shots.map((s) => s.videoPrompt).join()).toContain('the main character does exactly this: “ふにゃふにゃとけていく”')
  })
  it('ほかの場面を使わないと決められる', () => {
    const d = '来なかった恋人を、駅前のツリーの下で待ち続ける。雪が降りはじめて、後ろから名前を呼ばれる'
    expect(storyForm(input(d)).rest).toContain('雪が降りはじめる')
    expect(make(d, { off: ['雪が降りはじめる'] }).gist).not.toContain('雪')
  })
  it('本人が書きかえた場面を「使えていません」とは言わない', () => {
    expect(make('少女が、駅で手紙を読む', { core: '' }).result.unused).toEqual([])
    expect(make('山の夜明けから始まり、灯火の港町へ旅をする少女', { core: '屋上で紙飛行機を飛ばす' }).result.unused).toEqual([])
  })
  it('案の選び方は変わらず、直した文を「説明の」とは言わない', () => {
    const [a, b] = [make(THIEF), make(THIEF, { core: '怪盗と鏡の迷路を走る' })]
    expect(b.result.concepts.map((c) => c.approach)).toEqual(a.result.concepts.map((c) => c.approach))
    expect(JSON.stringify(b.result.concepts)).not.toContain('説明の「')
    expect(b.result.story?.fixed).toBe(true)
  })
  it('登場人物の欄が書いてあっても、直した人になる', () => {
    const i = { ...input('駅で手紙を読む'), characters: '少女、赤いコート', storyFix: { hero: '老人' } }
    const r = generateResult(i, CONTEXT)
    expect(r.story?.gist).toMatch(/^老人が/)
    expect(expandConcept(i, CONTEXT, r.concepts[0]).consistency.characters).toBe('老人')
  })
})

describe('直した内容を、残す・渡す', () => {
  const fix = { hero: '老刑事', end: '' }
  it('保存して開き直しても、直したまま。直しの無い古い保存も開ける', () => {
    const s = store()
    const r = make(THIEF, fix)
    const run = createRun(r.i, { ...r.result, selectedConceptId: r.result.concepts[0].id, detail: r.plans[0] }, null)
    expect(storeRun(run, s)).toBe(true)
    const back = loadRun(run.id, s)
    expect(back?.input.storyFix).toEqual(fix)
    expect(back?.result.detail?.shots[7].videoPrompt).toBe(r.plans[0].shots[7].videoPrompt)
    const old = make(THIEF)
    storeRun({ ...createRun(old.i, old.result, null), id: 'old' }, s)
    expect(loadRun('old', s)?.input.storyFix).toBeUndefined()
  })
  it('下書きを通しても消えず、直しただけでは「入力が変わった」と言わない', () => {
    const draft = toDraft(input(THIEF, fix), null, 'x')
    expect(toInput(draft).storyFix).toEqual(fix)
    expect(isStaleInput(draft, input(THIEF))).toBe(false)
    expect(toInput(createDraft()).storyFix).toBeUndefined()
  })
  it('説明が変わったら直しを外し、登場人物の欄だけなら主人公の直しだけを外す', () => {
    const before = input(THIEF, fix)
    expect(fixAfter(before, { ...before, description: '海で歌う' })).toBeUndefined()
    expect(fixAfter(before, { ...before, characters: '少年' })).toEqual({ end: '' })
    expect(fixAfter(before, { ...before, genre: 'ロック' })).toEqual(fix)
  })
  it('書き出しと、AIに相談する文に入る', () => {
    const r = make(THIEF, fix)
    const meta = { songTitle: '', createdAt: '', providerName: '' }
    expect(resultToMarkdown(r.i, r.result, meta)).toContain('## 自分で直した話\n\n- 主人公: 老刑事\n- 最後に起きること: なし')
    expect(JSON.parse(resultToJson(r.i, r.result, meta)).input.storyFix).toEqual(fix)
    const ask = buildConsult(r.i, r.result, null, '')
    expect(ask).toContain('私が直したもの')
    expect(ask).toContain('・主人公：老刑事')
  })
  it('知らない形の直しは、無いものとして扱う', () => {
    for (const bad of [null, 'x', [], { hero: 3 }, { off: 'x' }]) expect(sanitizeInput({ ...input('a'), storyFix: bad as unknown as StoryFix }).storyFix).toBeUndefined()
    expect(sanitizeInput(input('a', { core: '走る\n泣く'.padEnd(500, 'あ') })).storyFix?.core?.length).toBeLessThanOrEqual(121)
  })
})

describe('もう一人の自分は、同じ人の絵を使う', () => {
  const r = make('夢と現実のあいだの白い部屋で、もう一人の自分と向き合う')
  it('2人目の参照画像を別に作らせず、主役の画像を2人目にも使うと伝える', () => {
    for (const p of r.plans.filter((x) => x.approach !== 'abstract')) {
      expect(p.references?.filter((x) => x.role === 'character')).toHaveLength(1)
      const g = p.generations?.find((x) => x.prompt.includes('another self') && x.prompt.includes('second person'))
      expect(g?.prompt).toContain('@Image 1 is also the second person')
      expect(g?.promptJa).toContain('同じ見た目の人が2人いる')
    }
  })
  it('カットを直すときは、2人目として選べる', () => {
    expect(castOf(r.plans[0]).map((c) => c.id)).toEqual(['hero', 'other'])
  })
  it('未来の自分や幼いころの自分は、見た目が違うので別に作る', () => {
    const p = make('丘の上で、幼いころの自分と手をつなぐ').plans.find((x) => x.approach !== 'abstract')
    expect(p?.references?.filter((x) => x.role === 'character')).toHaveLength(2)
  })
})
