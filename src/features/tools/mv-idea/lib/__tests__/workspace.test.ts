import { describe, expect, it } from 'vitest'

import { SUNO_SEQUENCE } from '@/core/facts/suno'
import { copyShot, dropShot, fitToSong, lengthGap, sectionDrift, setShotSeconds, setShotText, shotsBySection, swapShot } from '../edit'
import { formatJst, isoJst, resultToJson, resultToMarkdown } from '../export'
import { editPlan, expandConcept, generateResult, readSong, rerollShot } from '../generate'
import { makeChatBrief, makeImagePromptsText, makeSongNote, makeSunoSequenceBrief, splitForSequence } from '../handoff'
import { searchMotifs } from '../motifPick'
import { removeNames } from '../names'
import { createRun, deleteRun, latestRunOf, listRuns, loadRun, MAX_RUNS, oldEditedRuns, RUNS_KEY, storeRun, type MvRun } from '../runs'
import { createEmptyInput, shotSeconds, validateInput, type MvIdeaInput, type MvPlanDetail } from '../types'
import { createDraft, isStaleInput, toDraft, toInput, withSong } from '../../parts/draft'
import { SONGS } from './songs'

const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const base = (o: Partial<MvIdeaInput> = {}): MvIdeaInput => ({
  ...createEmptyInput(), title: '灯火', description: '港町の灯台で、孫が亡くなった祖母を思い出す。最後に自分が灯りをともす', genre: 'バラード',
  mood: '切ない', durationText: '4:12', mode: 'ai-video', lyrics: '[Verse]\n港の風が窓をたたく\n[Chorus]\n灯火よ 消えないで', ...o,
})
const open = (input: MvIdeaInput, at = 0) => {
  const result = generateResult(input, CONTEXT)
  const concept = result.concepts[at]
  return { input, result, concept, detail: expandConcept(result.input ?? input, CONTEXT, concept) }
}
const memory = (limit = Infinity) => {
  const box = new Map<string, string>()
  return {
    getItem: (k: string) => box.get(k) ?? null,
    setItem: (k: string, v: string) => { if (v.length > limit) throw new Error('QuotaExceededError'); box.set(k, v) },
  }
}
const inOrder = (d: { shots: MvPlanDetail['shots'] }) => {
  let at = 0
  d.shots.forEach((s, i) => { expect(s.no).toBe(i + 1); expect(s.startSec).toBe(at); at = s.endSec })
}

describe('カットの手直し', () => {
  const { input, concept, detail } = open(base())

  it('入れかえても、区間と歌詞は曲の場所に残る', () => {
    const i = detail.shots.findIndex((s, n) => n > 0 && s.lyricText && s.block !== detail.shots[n - 1].block)
    expect(i).toBeGreaterThan(0)
    const next = swapShot(detail.shots, detail.shots[i].id, 'up')
    expect(next[i - 1].id).toBe(detail.shots[i].id)
    expect(next[i - 1].block).toBe(detail.shots[i - 1].block)
    expect(next.map((s) => s.lyricText)).toEqual(detail.shots.map((s) => s.lyricText))
    inOrder({ shots: next })
    expect(swapShot(detail.shots, detail.shots[0].id, 'up')).toBe(detail.shots)
  })

  it('秒を変えるとずれを知らせ、合わせ直すとサビの頭と曲の長さが戻る', () => {
    expect(sectionDrift(detail.timeline, detail.shots)).toEqual([])
    const long = setShotSeconds(detail.shots, detail.shots[0].id, shotSeconds(detail.shots[0]) + 4)
    expect(sectionDrift(detail.timeline, long)[0].cutSec - sectionDrift(detail.timeline, long)[0].songSec).toBe(4)
    expect(lengthGap(detail.timeline, long)).toBe(4)
    const back = fitToSong(detail.timeline, long)
    expect(sectionDrift(detail.timeline, back)).toEqual([])
    expect(lengthGap(detail.timeline, back)).toBe(0)
    inOrder({ shots: back })
  })

  it('1つの区間を全部消しても、合わせ直せば曲の長さに戻る。最後の1カットは消えない', () => {
    for (const label of [detail.timeline[0].label, detail.timeline[1].label]) {
      let shots = detail.shots
      for (const s of shots.filter((x) => x.block === label)) shots = dropShot(shots, s.id)
      const back = fitToSong(detail.timeline, shots)
      expect(sectionDrift(detail.timeline, back), label).toEqual([])
      expect(lengthGap(detail.timeline, back), label).toBe(0)
    }
    let shots = detail.shots
    for (const s of detail.shots) shots = dropShot(shots, s.id)
    expect(shots).toHaveLength(1)
  })

  it('直したあと、件数の文と「まとめて作る」が新しいカットに合う', () => {
    const shots = copyShot(dropShot(detail.shots, detail.shots[3].id), detail.shots[0].id)
    const next = editPlan(input, concept, detail, { shots: dropShot(shots, shots[5].id) })
    expect(next.overview).toContain(`${next.shots.length}`)
    // 歌うカットは1つだけで作るので、並びは前後することがある
    expect(next.generations!.flatMap((g) => g.shotNos).sort((a, b) => a - b)).toEqual(next.shots.map((s) => s.no))
    expect(shotsBySection(next.timeline, next.shots).reduce((n, s) => n + s.shots.length, 0)).toBe(next.shots.length)
  })

  it('動画AIを変えると、1回の長さがその動画AIの上限に収まる', () => {
    const next = editPlan({ ...input, videoModelId: 'kling-4.5-preview' }, concept, detail, { modelId: 'kling-4.5-preview' })
    expect(next.generations!.length).toBeLessThan(detail.generations!.length)
    expect(next.shots.map((s) => s.scene)).toEqual(detail.shots.map((s) => s.scene))
  })

  it('場面を書きかえると、プロンプトにも入る。1カットの作り直しは、ほかのカットを変えない', () => {
    const edited = editPlan(input, concept, detail, { shots: setShotText(detail.shots, detail.shots[2].id, { scene: '孫が、祖母の日記を閉じる' }) })
    expect(edited.shots[2].imagePrompt).toContain('孫が、祖母の日記を閉じる')
    const rolled = rerollShot(input, detail, concept, detail.shots[2].id, 1)
    expect(rolled.shots[2].scene).not.toBe(detail.shots[2].scene)
    expect(rolled.shots.filter((_, i) => i !== 2).map((s) => s.scene)).toEqual(detail.shots.filter((_, i) => i !== 2).map((s) => s.scene))
  })

  it('曲に書いていない傘は、雨の曲でなければ出てこない', () => {
    for (let at = 0; at < 3; at++) {
      const one = open(base(), at)
      const text = [1, 2, 3, 4, 5, 6].map((t) => rerollShot(one.input, one.detail, one.concept, one.detail.shots[0].id, t).shots[0].scene)
      expect([...text, ...one.detail.shots.map((s) => s.scene), ...one.detail.timeline.map((b) => b.summary)].join()).not.toContain('傘')
    }
  })
})

describe('作った企画の保存', () => {
  const made = (n: number, change: Partial<MvRun> = {}): MvRun => {
    const { input, result, concept, detail } = open(base())
    const at = new Date(Date.UTC(2026, 11, 1, 0, n))
    return { ...createRun(input, { ...result, selectedConceptId: concept.id, detail }, null, at), ...change }
  }

  it('保存して開くと、プロンプトも編集した中身も元に戻る', () => {
    const store = memory()
    const run = made(0, { songId: 's1' })
    expect(storeRun(run, store)).toBe(true)
    const back = loadRun(run.id, store)!
    expect(back.result.detail!.shots.map((s) => s.imagePrompt)).toEqual(run.result.detail!.shots.map((s) => s.imagePrompt))
    expect(back.result.detail!.generations).toEqual(run.result.detail!.generations)
    expect(latestRunOf('s1', store)?.id).toBe(run.id)
    expect(latestRunOf('s2', store)).toBeNull()
  })

  it('10件を超えたら、手で直したものを残して古いものから外す', () => {
    const store = memory()
    const edited = made(0, { edited: true })
    storeRun(edited, store)
    for (let n = 1; n <= MAX_RUNS + 2; n++) storeRun(made(n), store)
    const list = listRuns(store)
    expect(list).toHaveLength(MAX_RUNS)
    expect(list.some((r) => r.id === edited.id)).toBe(true)
    deleteRun(edited.id, store)
    expect(listRuns(store)).toHaveLength(MAX_RUNS - 1)
  })

  it('直した企画は、11件目を直しても自動で消えず、古いものを知らせる', () => {
    const store = memory()
    const at = (n: number) => new Date(2026, 0, 1 + n).toISOString()
    for (let n = 0; n < MAX_RUNS; n++) storeRun({ ...made(n), edited: true, updatedAt: at(n) }, store)
    expect(oldEditedRuns(listRuns(store))).toEqual([])
    const oldest = listRuns(store)[MAX_RUNS - 1]
    storeRun({ ...made(MAX_RUNS), edited: true, updatedAt: at(MAX_RUNS) }, store)
    expect(listRuns(store)).toHaveLength(MAX_RUNS + 1)
    expect(oldEditedRuns(listRuns(store)).map((r) => r.id)).toEqual([oldest.id])
    // 見ただけの案は、直した企画を押し出さない。いま見ているものは残る
    const seen = { ...made(MAX_RUNS + 1), updatedAt: at(MAX_RUNS + 1) }
    storeRun(seen, store)
    storeRun({ ...made(MAX_RUNS + 2), updatedAt: at(MAX_RUNS + 2) }, store)
    expect(listRuns(store).filter((r) => r.edited)).toHaveLength(MAX_RUNS + 1)
    expect(listRuns(store).some((r) => r.id === seen.id)).toBe(false)
  })

  it('入りきらなければ false を返し、前の保存を壊さない', () => {
    const store = memory(60_000)
    const first = made(0)
    expect(storeRun(first, store)).toBe(true)
    expect(storeRun(made(1), store)).toBe(false)
    expect(loadRun(first.id, store)).not.toBeNull()
  })

  it('壊れたデータや知らない形があっても落ちず、消しもしない', () => {
    const store = memory()
    store.setItem(RUNS_KEY, '{こわれた')
    expect(listRuns(store)).toEqual([])
    store.setItem(RUNS_KEY, JSON.stringify([null, 3, { id: 'x' }, { id: 'future', input: {}, result: { v: 9 } }, { id: 'bad', input: {}, result: { concepts: [{ id: 'c', conceptTitle: '題' }], detail: { shots: [null] } } }]))
    expect(listRuns(store).map((r) => r.id)).toEqual(['bad'])
    expect(loadRun('future', store)).toBeNull()
    expect(loadRun('bad', store)?.result.detail).toBeUndefined()
    storeRun(made(1), store)
    expect(JSON.parse(store.getItem(RUNS_KEY)!)).toHaveLength(6)
  })
})

describe('ほかの道具に渡す文', () => {
  it('Suno の Sequence の上限に収まるように分け、カットを落とさない', () => {
    for (const song of SONGS) {
      const { input, detail } = open(song)
      const parts = splitForSequence(detail)
      expect(parts.every((p) => p.length > 0 && p.length <= SUNO_SEQUENCE.shots)).toBe(true)
      expect(parts.flat().map((s) => s.id)).toEqual(detail.shots.map((s) => s.id))
      const text = makeSunoSequenceBrief(input, detail)
      expect(text).toContain('Visual credits')
      expect(text).not.toMatch(/undefined|NaN|\[object/)
    }
  })

  it('作家名や作品名は、AIに渡す文に残らない', () => {
    const { input, detail } = open(base({ visualStyle: '新海誠風' }))
    for (const text of [makeChatBrief(input, detail), makeSunoSequenceBrief(input, detail), makeSongNote(detail), makeImagePromptsText(detail.shots)]) {
      expect(text).not.toContain('新海誠')
      expect(text).not.toMatch(/undefined|NaN|\[object/)
    }
  })

  it('日時は、端末の設定にかかわらず日本時間で書く', () => {
    const at = new Date('2026-12-28T15:05:00Z')
    expect(formatJst(at)).toBe('2026年12月29日 0:05（日本時間）')
    expect(isoJst(at)).toBe('2026-12-29T00:05:00+09:00')
    const { input, result, detail } = open(base())
    const meta = { songTitle: '灯火', createdAt: formatJst(at), exportedAt: formatJst(at), providerName: '端末の中' }
    expect(resultToMarkdown(input, { ...result, detail }, meta)).toContain('日本時間')
    expect(JSON.parse(resultToJson(input, { ...result, detail }, meta)).exportedAt).toMatch(/\+09:00$/)
  })
})

describe('入力欄と企画の切り分け', () => {
  it('歌詞だけでも始められる。どちらも無ければ知らせる', () => {
    expect(validateInput(base({ title: '', description: '', genre: '', mood: '' }))).toEqual([])
    expect(validateInput(base({ description: '', lyrics: '' }))).toHaveLength(1)
    const { result } = open(base({ title: '', description: '', genre: '', mood: '' }))
    expect(JSON.stringify(result.concepts)).not.toContain('「」')
  })

  it('案を出したあとに入力を変えたときだけ、古いと知らせる', () => {
    const draft = toDraft(base(), null, null)
    const used = toInput(draft)
    expect(isStaleInput(draft, used)).toBe(false)
    expect(isStaleInput({ ...draft, description: '海辺の喫茶店' }, used)).toBe(true)
    // 札・別の3案・動画AIは結果の側で変えるので、数えない
    expect(isStaleInput({ ...draft, seed: 3, motifOff: ['sea'], videoModelId: 'kling-4.5-preview' }, used)).toBe(false)
    expect(isStaleInput({ ...draft, shortsSec: 30 }, used)).toBe(false)
    // 保存して読み直した入力と比べても、変わったことにならない
    expect(isStaleInput(toDraft(JSON.parse(JSON.stringify(used)), 's1', 'r1'), used)).toBe(false)
  })

  it('別の曲を読み込むと、前の曲の説明や札は残らない。同じ曲なら残る', () => {
    const song = { id: 'b', title: '別の曲', genre: 'ロック', mood: '熱い', lyrics: '走れ', sunoPrompt: 'rock, BPM: 172' } as Parameters<typeof withSong>[1]
    const before = { ...createDraft(), description: '前の曲の話', motifOff: ['sea'], songId: 'a' }
    const next = withSong(before, song)
    expect([next.description, next.motifOff, next.bpm, next.songId]).toEqual(['', [], '172', 'b'])
    expect(withSong({ ...next, description: '書き足した' }, song).description).toBe('書き足した')
  })
})

describe('札に足す言葉をさがす', () => {
  it('言葉の一部でも見つかり、もう札にあるものは出ない', () => {
    const hits = searchMotifs('観覧車', 'place', new Set())
    expect(hits.length).toBeGreaterThan(0)
    expect(searchMotifs('観覧車', 'place', new Set(hits.map((m) => m.id)))).toEqual([])
    expect(searchMotifs('', 'nature', new Set()).every((m) => m.kind === 'nature')).toBe(true)
  })
})

describe('説明の読み取りで見つかった取り違え', () => {
  const read = (description: string, o: Partial<MvIdeaInput> = {}) => {
    const { found, missing } = readSong(base({ title: '', lyrics: '', mood: '', genre: '', description, ...o }))
    return { who: found.filter((f) => f.kind === 'who').map((f) => f.label), acts: found.filter((f) => f.kind === 'act').map((f) => f.label), missing: missing.join() }
  }
  it('「孫が亡くなった祖母を」の主役は孫。「祖母が亡くなった日」の祖母は主役にしない', () => {
    expect(read('港町の灯台で、孫が亡くなった祖母を思い出す').who[0]).toBe('孫')
    expect(read('祖母が亡くなった日の、海辺の話').missing).toContain('だれの話か')
  })
  it('仕事の人や2人組を主役にできる', () => {
    expect(read('深夜のコンビニで働く店員が、常連のおじいさんを待っている').who[0]).toBe('店員')
    expect(read('郵便配達員が、雪の村へ手紙を届ける').who[0]).toBe('郵便配達員')
    expect(read('ありがとうを伝える結婚式の歌。父と娘').who[0]).toBe('父と娘')
    expect(read('坂道の途中で、右手が冷たい。相手が見えない').who).toEqual([])
  })
  it('観覧車に乗る話を、車の運転にしない', () => {
    expect(read('女の子が、ひとりで観覧車に乗る').acts).toEqual(['乗りこむ'])
  })
  it('別れの歌詞だけの曲を「楽しさ」で組まない', () => {
    const { missing } = read('', { lyrics: '夜のバスに揺られて\n君の街を出ていく\nさよなら さよなら また春に' })
    expect(missing).not.toContain('楽しさ')
    expect(missing).toContain('切なさ')
  })
})

describe('プロンプトの言葉', () => {
  it('出したくないものの欄に、日本語が混ざらない。手で書いた文は、名前だけを外す', () => {
    const { detail } = open(base({ avoid: '涙' }))
    for (const s of detail.shots) expect(s.negativePrompt).not.toMatch(/[ぁ-んァ-ヶ一-龯]/)
    const done = removeNames('店員が、新海誠風の空を見上げる')
    expect(done.text).toBe('店員が、空を見上げる')
    expect(done.names).toEqual(['新海誠'])
  })
})
