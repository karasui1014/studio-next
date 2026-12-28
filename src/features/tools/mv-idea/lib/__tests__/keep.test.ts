import { afterEach, describe, expect, it } from 'vitest'

import { readSaveState, resetSaveState } from '@/core/storage/saveState'
import { createDraft, isStaleInput, toInput } from '../../parts/draft'
import { setShotText } from '../edit'
import { expandConcept, generateResult } from '../generate'
import { createRun, discardRun, listOpenable, listRuns, loadRun, openLatestOf, openRun, resetOpenRuns, saveRun, unsavedRunKey, type MvRun } from '../runs'
import { differ, hasTyping, NO_TYPING, restore, typingOf, withShotTyping, withTyping } from '../typing'
import { createEmptyInput } from '../types'

/** 2つのタブで開いた企画・残せなかった企画・書きかけた欄が、消えないか（最後の通し確認で消えたもの） */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const memory = () => {
  const box = new Map<string, string>()
  const store = {
    full: false,
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => { if (store.full) throw new Error('QuotaExceededError'); box.set(k, v) },
  }
  return store
}
const make = (songId: string | null = null): MvRun => {
  const input = { ...createEmptyInput(), description: '女の子が、海で貝がらを拾う', durationText: '3:20' }
  const result = generateResult(input, CONTEXT)
  const detail = expandConcept(result.input ?? input, CONTEXT, result.concepts[0])
  return createRun(input, { ...result, selectedConceptId: result.concepts[0].id, detail }, songId, new Date('2026-12-28T00:00:00Z'))
}
/** 1カット目の文を直した企画。at は直した時刻 */
const edited = (run: MvRun, scene: string, at: string): MvRun => {
  const detail = run.result.detail!
  return { ...run, edited: true, updatedAt: at, result: { ...run.result, detail: { ...detail, shots: setShotText(detail.shots, detail.shots[0].id, { scene }) } } }
}
const first = (run: MvRun | null) => run?.result.detail?.shots[0].scene

afterEach(() => { resetOpenRuns(); resetSaveState() })

describe('同じ企画を、2つのタブで開いたとき', () => {
  it('古いタブで直しても、新しいタブの直しを上書きしない。両方とも残る', () => {
    const store = memory()
    const run = make()
    saveRun(run, store)
    // このタブで開いたあと、別のタブが直して保存した
    const here = openRun(run.id, store)!
    const box = JSON.parse(store.getItem('studio-next:mv-idea:runs:v1')!) as MvRun[]
    const there = edited(here, '別のタブで直した文', '2026-12-28T01:00:00Z')
    store.setItem('studio-next:mv-idea:runs:v1', JSON.stringify(box.map((r) => (r.id === run.id ? there : r))))

    const kept = saveRun(edited(here, 'このタブで直した文', '2026-12-28T02:00:00Z'), store)
    expect(kept.copied).toBe(true)
    expect(kept.run.id).not.toBe(run.id)
    expect(first(loadRun(run.id, store))).toBe('別のタブで直した文')
    expect(first(loadRun(kept.run.id, store))).toBe('このタブで直した文')
    // 分けたあとは、ふつうに保存できる。増え続けない
    const again = saveRun(edited(kept.run, 'もう一度直した文', '2026-12-28T03:00:00Z'), store)
    expect(again.copied).toBe(false)
    expect(listRuns(store)).toHaveLength(2)
  })

  it('1つのタブで直し続けるだけなら、分けない', () => {
    const store = memory()
    let run = saveRun(make(), store).run
    for (const [i, t] of ['01', '02', '03'].entries()) run = saveRun(edited(run, `${i}回目`, `2026-12-28T${t}:00:00Z`), store).run
    expect(listRuns(store)).toHaveLength(1)
    expect(first(loadRun(run.id, store))).toBe('2回目')
  })
})

describe('端末がいっぱいで、企画を残せなかったとき', () => {
  it('ページを開いている間は預かり、開き直しても、直した内容のまま', () => {
    const store = memory()
    const run = saveRun(make('song-1'), store).run
    store.full = true
    const kept = saveRun(edited(run, '残せなかった文', '2026-12-28T05:00:00Z'), store)
    expect(kept.saved).toBe(false)
    expect(first(loadRun(run.id, store))).not.toBe('残せなかった文')
    expect(first(openRun(run.id, store))).toBe('残せなかった文')
    expect(first(openLatestOf('song-1', store))).toBe('残せなかった文')
    expect(readSaveState().unsaved).toContain(unsavedRunKey(run.id))
    // 「前に作った企画」からも開ける。同じ企画を2つ並べない
    expect(listOpenable(store).map((r) => [r.id, r.unsaved])).toEqual([[run.id, true]])
  })

  it('一度も残せなかった企画も、一覧から開ける', () => {
    const store = memory()
    store.full = true
    const { run } = saveRun(make(), store)
    expect(listRuns(store)).toEqual([])
    expect(listOpenable(store)[0]).toMatchObject({ id: run.id, unsaved: true })
    expect(openRun(run.id, store)?.id).toBe(run.id)
  })

  it('空きができて残せたら、「未保存」は消える。消した企画の「未保存」も残らない', () => {
    const store = memory()
    store.full = true
    const a = saveRun(make(), store).run
    const b = saveRun(make(), store).run
    store.full = false
    saveRun(openRun(a.id, store)!, store)
    expect(readSaveState().unsaved).toEqual([unsavedRunKey(b.id)])
    discardRun(b.id, store)
    expect(readSaveState().unsaved).toEqual([])
    expect(listOpenable(store).map((r) => [r.id, r.unsaved])).toEqual([[a.id, undefined]])
  })
})

describe('反映する前の、書きかけた文', () => {
  const saved = { scene: '女の子が、海で貝がらを拾う', acting: '' }

  it('書いた分だけを覚えて、重ねて戻す', () => {
    const typed = differ(saved, { ...saved, scene: '女の子が、砂に字を書く' })
    expect(Object.keys(typed)).toEqual(['scene'])
    expect(restore(saved, typed)).toEqual({ scene: '女の子が、砂に字を書く', acting: '' })
    expect(hasTyping(saved, typed)).toBe(true)
    // 元の文にもどしたら、書きかけは無い
    expect(differ(saved, { ...saved })).toEqual({})
  })

  it('元の文が別のものに変わったら、前の書きかけを重ねない', () => {
    const typed = differ(saved, { ...saved, scene: '女の子が、砂に字を書く' })
    const other = { ...saved, scene: '波が、足あとを消していく' }
    expect(restore(other, typed)).toEqual(other)
    expect(hasTyping(other, typed)).toBe(false)
  })

  it('企画ごと・カットごとに持ち、空になったら片づける', () => {
    const typed = differ(saved, { ...saved, acting: '笑う' })
    let book = withTyping({}, 'mv-1', { shots: withShotTyping(NO_TYPING, 's1', typed) })
    book = withTyping(book, 'mv-2', { look: { hair: { from: '', to: '短い髪' } } })
    expect(typingOf(book, 'mv-1').shots.s1).toEqual(typed)
    expect(typingOf(book, 'mv-2').shots).toEqual({})
    book = withTyping(book, 'mv-1', { shots: withShotTyping(typingOf(book, 'mv-1'), 's1', {}) })
    expect(Object.keys(book)).toEqual(['mv-2'])
  })

  it('こわれた形で残っていても、止まらない', () => {
    for (const bad of [null, 1, 'x', [], { a: 1 }, { a: { shots: { s: { scene: 3 } }, look: [], words: null } }]) {
      expect(typingOf(bad, 'a')).toEqual(NO_TYPING)
    }
    expect(typingOf({}, '__proto__')).toEqual(NO_TYPING)
  })

  it('書きかけは、案を出す入力には入れない。入力が変わったとも数えない', () => {
    const draft = { ...createDraft(), description: '海の歌', durationText: '3:20' }
    const used = toInput(draft)
    expect(used).not.toHaveProperty('typing')
    expect(isStaleInput({ ...draft, typing: withTyping({}, 'mv-1', { look: { hair: { from: '', to: '短い髪' } } }) }, used)).toBe(false)
  })
})
