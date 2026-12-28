import { describe, expect, it } from 'vitest'

import { castOf, setShotText } from '../edit'
import { expandConcept, generateResult, refreshDetail } from '../generate'
import { makeChatBrief } from '../handoff'
import { adoptShots, readShotsReply, REPLY_CAMERAS, REPLY_COMPOSITIONS } from '../reply'
import { createEmptyInput, type MvIdeaInput } from '../types'

const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const input: MvIdeaInput = {
  ...createEmptyInput(), title: '灯台', durationText: '1:30',
  description: '大人になったぼくが、亡くなった祖母のいた灯台にもう一度あかりをともす歌',
}
const detail = expandConcept(input, CONTEXT, generateResult(input, CONTEXT).concepts[0])
const block = (rows: string) => `どうぞ！\n===ショットここから===\n${rows}\n===ショットここまで===\nいかがですか`
const EN = "the man lights his grandmother's lamp"

describe('AIチャットで直したカットを戻す', () => {
  it('渡す文に返事の書き方が入り、渡した文だけを貼っても取り込まない', () => {
    const text = makeChatBrief(input, detail)
    expect(text).toContain('===ショットここから===')
    expect(text).not.toMatch(/undefined|NaN|\[object/)
    expect(readShotsReply(text, detail.shots)).toEqual([])
    expect(REPLY_COMPOSITIONS.join()).not.toMatch(/文字|テキスト|歌詞/)
    expect(REPLY_COMPOSITIONS.length).toBeGreaterThan(10)
    expect(REPLY_CAMERAS).toContain('固定')
  })
  it('番号・画・英語・構図・カメラを読む。書き方が少し違っても読む', () => {
    const want = { no: 2, scene: '祖母のランプに火をともす', en: EN, composition: '横顔', cameraMove: '固定' }
    expect(readShotsReply(block(`S02｜祖母のランプに火をともす｜${EN}.｜横顔｜固定`), detail.shots)).toEqual([want])
    expect(readShotsReply(block(`| **S2** | 祖母のランプに火をともす | ${EN} | 横顔 | 固定 |`), detail.shots)).toEqual([want])
    expect(readShotsReply(block('- Ｓ０２｜祖母のランプに火をともす'), detail.shots)).toEqual([{ no: 2, scene: want.scene }])
  })
  it('無い番号・表の見出し・いまと同じ行・知らない構図は使わない', () => {
    const s = detail.shots[0]
    const rows = [
      '番号｜画｜英語｜構図｜カメラ', '---|---|---', 'S999｜宇宙へ行く',
      `S01｜${s.scene.replace(/^見せ場: ?/, '')}｜same｜${s.composition}｜${s.cameraMove}`,
      'S03｜階段をのぼる｜the man climbs the stairs｜見たことのない構図｜固定',
    ].join('\n')
    expect(readShotsReply(block(rows), detail.shots)).toEqual([{ no: 3, scene: '階段をのぼる', en: 'the man climbs the stairs', cameraMove: '固定' }])
  })
  it('入れたカットだけが変わり、動画AIに渡す文に、その英語が入る。秒数は変わらない', () => {
    const rows = readShotsReply(block('S02｜錆びた歯車が、こはく色にきしむ｜a rusty gear creaks in amber light｜真俯瞰｜固定'), detail.shots)
    const { shots, names } = adoptShots(detail.shots, rows, castOf(detail))
    const next = refreshDetail(detail, { shots })
    expect(names).toEqual([])
    expect(next.shots[1]).toMatchObject({ composition: '真俯瞰', cameraMove: '固定' })
    expect(next.shots[1].imagePrompt).toContain('rusty gear creaks in amber light')
    expect(next.shots[1].imagePrompt).not.toContain('歯車')
    expect(next.shots.map((s) => [s.id, s.startSec, s.endSec])).toEqual(detail.shots.map((s) => [s.id, s.startSec, s.endSec]))
    expect(next.shots.filter((s, i) => s.scene !== detail.shots[i].scene)).toHaveLength(1)
  })
  it('見せ場の印は残り、作家の名前は外す', () => {
    const id = detail.shots[1].id
    const shots = setShotText(detail.shots, id, { scene: '見せ場: 灯台に明かりがともる' })
    const done = adoptShots(shots, [{ no: 2, scene: '新海誠風の夕焼けに灯台が光る', en: 'the lighthouse glows at dusk' }])
    expect(done.names.length).toBeGreaterThan(0)
    const s = done.shots.find((x) => x.id === id)!
    expect(s.scene).toMatch(/^見せ場: ?/)
    expect(s.scene).not.toContain('新海誠')
    expect(s.en?.[s.scene]).toBe('the lighthouse glows at dusk')
  })
})
