import { describe, expect, it } from 'vitest'

import { startWork } from '../document'
import { readLine } from '../reading'
import { READINGS_KEY, readReadings, saveReadings } from '../readingStore'
import { firstStep, reviewLyrics } from '../review'
import { createEmptyDraft } from '../types'

/** 仕上げの点検（会員さん役の3人）で見つかった所 */

const kana = (text: string): string => readLine(text).tokens.map((t) => t.reading).join('')
const review = (lyrics: string) => reviewLyrics(startWork(lyrics), createEmptyDraft())
const note = (lyrics: string, id: string) => review(lyrics).notes.find((n) => n.id === id)

describe('「あの日君が」のように、1字の語が2つ続く行', () => {
  it.each([
    ['あの日君が笑った', 'あのひきみがわらった'], ['あの日僕は泣いた', 'あのひぼくはないた'], ['あの日私は', 'あのひわたしは'],
    ['あの時君は若かった', 'あのとききみはわかかった'], ['その時僕は', 'そのときぼくは'], ['会えない日君を思う', 'あえないひきみをおもう'],
    ['あの街君と歩いた', 'あのまちきみとあるいた'], ['あの人今どこに', 'あのひといまどこに'], ['この手君に', 'このてきみに'],
    ['あの日夢を見た', 'あのひゆめをみた'], ['青い空雲ひとつない', 'あおいそらくもひとつない'],
  ])('%s', (text, want) => { expect(kana(text)).toBe(want) })

  it('2字で1つの言葉は、分けない', () => {
    expect(kana('あの時計が止まる')).toBe('あのとけいがとまる')
    expect(kana('その時間が好き')).toBe('そのじかんがすき')
    expect(kana('あの青空')).toBe('あのあおぞら')
    expect(kana('その涙声')).toBe('そのなみだごえ')
    expect(kana('あの初恋')).toBe('あのはつこい')
    expect(kana('君の心音')).toBe('きみのしんおん')
  })
})

describe('恋って・〜用の', () => {
  it.each([
    ['恋って難しい', 'こいってむずかしい'], ['これが恋って気づいた', 'これがこいってきづいた'], ['恋ってさ', 'こいってさ'],
    ['子ども用のカレー', 'こどもようのかれー'], ['大人用の傘', 'おとなようのかさ'], ['用もないのに', 'ようもないのに'], ['言葉を用いる', 'ことばをもちいる'],
  ])('%s', (text, want) => { expect(kana(text)).toBe(want) })
})

describe('読み違いしそうな語', () => {
  it('うしろに漢字が続く「明日」も、確かめる語に入る', () => {
    for (const line of ['明日世界が終わるなら', '明日会える', '明日笑いたい', '明日、君に会う', '今日明日のこと']) {
      expect(review(line).misreads.map((m) => m.surface)).toContain('明日')
    }
  })
  it('熟語の一部は、これまでどおり入れない', () => {
    expect(review('明後日の約束').misreads.map((m) => m.surface)).not.toContain('明日')
    expect(review('放課後の校庭').misreads.map((m) => m.surface)).not.toContain('後')
  })
})

describe('歌い手や歌い方の名札', () => {
  it.each([
    '女：ねえ聞こえる', '男:ねえ聞こえる', '（女性）ねえ聞こえる', '（コーラス）ねえ聞こえる', 'ねえ聞こえる（女性）', 'A：ねえ聞こえる', 'Female: ねえ聞こえる', '♪女：ねえ聞こえる',
  ])('%s は、名札を拍に入れない', (text) => {
    const r = review(`[Verse]\n${text}`)
    expect(r.lines[1].mora).toBe(readLine('ねえ聞こえる').mora)
    expect(r.notes.map((n) => n.id)).toContain('tags')
  })

  it('歌う言葉かもしれないものは、数えたままにする', () => {
    for (const text of ['夢：それは光', '（みんな）歌おう', '（ラララ）', '私は：言った', '（ふたり）ずっと', '女の子は笑う', '男なら泣くな']) {
      const r = review(`[Verse]\n${text}`)
      expect(r.notes.map((n) => n.id)).not.toContain('tags')
      expect(r.lines[1].mora).toBe(readLine(text).mora)
    }
  })

  it('名札だけの行は歌わない行になり、[ ] に直せる', () => {
    const lyrics = '[Verse]\n（女性）\nねえ聞こえる'
    expect(review(lyrics).lines[1].type).toBe('direction')
    expect(note(lyrics, 'tags')?.fix?.edits).toEqual([{ index: 1, text: '[female vocal]' }])
  })

  it('直すと、歌詞の言葉は1文字も変わらず、同じ人が続く所では指示をくり返さない', () => {
    const edits = note('[Verse]\n女：ねえ聞こえる\n女：ここにいるよ\n男：聞こえてる', 'tags')?.fix?.edits
    expect(edits?.map((e) => e.text)).toEqual(['[female vocal]\nねえ聞こえる', 'ここにいるよ', '[male vocal]\n聞こえてる'])
  })

  it('「（静かに）」だけの行は、これまでどおり（　）の指示として知らせる', () => {
    const ids = review('[Verse]\n（静かに）\nねえ聞こえる').notes.map((n) => n.id)
    expect(ids).toContain('paren-direction')
    expect(ids).not.toContain('tags')
  })
})

describe('「【1番】【Aメロ】」の見出し', () => {
  it('番号は [Verse 1] に移し、【1番】の行だけが残らない', () => {
    const n = note('【1番】\n【Aメロ】\n朝の光\n【サビ】\n走り出せ\n【2番】\n【Aメロ】\n夜の街', 'headings-style')
    expect(n?.fix?.edits.map((e) => e.text)).toEqual(['', '[Verse 1]', '[Chorus]', '', '[Verse 2]'])
    expect(n?.detail).toContain('【1番】')
  })
  it('移せないときは残し、残したことを言う', () => {
    const n = note('【1番】\n【イントロ】\n【サビ】\n走り出せ', 'headings-style')
    expect(n?.fix?.edits.some((e) => e.index === 0)).toBe(false)
    expect(n?.detail).toContain('「【1番】」は、そのまま残します')
  })
})

describe('「まずここから」の題', () => {
  it('いちばん長い行でないときは、いちばん長いと言わない', () => {
    const lyrics = '[Verse]\nそうだ\nいまだ\nゆけ\nかがやくほしをみあげて\n\n[Chorus]\nこんなにもひろがるせかいで\nあなたにであえたみらいに\nつながるみちをゆくから'
    const step = firstStep(review(lyrics), [])
    expect(step.title).toBe('まわりより長い行を歌ってみる')
    expect(step.text).toContain('かがやくほしをみあげて')
  })
})

describe('2つのタブで直した読み', () => {
  const store = () => {
    const data = new Map<string, string>()
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  }
  it('あとから直したタブが、先に直した読みを消さない', () => {
    const s = store()
    saveReadings([{ key: '宿命', reading: 'さだめ' }], s)
    saveReadings([{ key: '宇宙', reading: 'そら' }], s)
    expect(readReadings(s)).toEqual({ 宿命: 'さだめ', 宇宙: 'そら' })
    saveReadings([{ key: '宿命', reading: null }], s)
    expect(readReadings(s)).toEqual({ 宇宙: 'そら' })
  })
  it('残せなかった直しも、画面では使える', () => {
    const full = { getItem: (k: string) => (k === READINGS_KEY ? '{"宿命":"さだめ"}' : null), setItem: () => { throw new Error('full') } }
    expect(saveReadings([{ key: '宇宙', reading: 'そら' }], full)).toEqual({ ok: false, readings: { 宿命: 'さだめ', 宇宙: 'そら' } })
  })
})
