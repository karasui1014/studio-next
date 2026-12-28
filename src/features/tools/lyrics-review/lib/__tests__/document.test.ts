import { describe, expect, it } from 'vitest'

import { mergeDraft } from '@/core/storage/draft'

import { changesOf, pendingCount, pendingKey, replaceLines, revertLine, startWork, workText } from '../document'
import { cleanReadings, readReadings, READINGS_KEY, writeReadings } from '../readingStore'
import { barsPerLine, isRapGenre, secondsText, singingSeconds } from '../tempo'
import { activeConditions, createEmptyDraft, isReviewWork, loadSong, splitPhrases } from '../types'

const SOURCE = '一行目\n二行目　うしろ\n三行目'

describe('直している途中の歌詞', () => {
  it('変えた行だけが差し替わり、ほかの行は元のまま', () => {
    const next = replaceLines(startWork(SOURCE), new Map([[1, '二行目\nうしろ']]))
    expect(workText(next)).toBe('一行目\n二行目\nうしろ\n三行目')
    expect(next.map((l) => l.from)).toEqual([0, 1, 1, 2])
  })

  it('行を分けたあとに別の行を直しても、行がずれない', () => {
    const split = replaceLines(startWork(SOURCE), new Map([[1, '二行目\nうしろ']]))
    const next = replaceLines(split, new Map([[3, '三行目を直した']]))
    expect(changesOf(next, SOURCE)).toEqual([
      { from: [1], before: '二行目　うしろ', after: '二行目\nうしろ' },
      { from: [2], before: '三行目', after: '三行目を直した' },
    ])
  })

  it('元に戻すと、分けた行も1行に戻る', () => {
    const split = replaceLines(startWork(SOURCE), new Map([[1, '二行目\nうしろ']]))
    expect(workText(revertLine(split, SOURCE, 1))).toBe(SOURCE)
  })

  it('同じ直しは1つにまとまる', () => {
    const source = '歌おう\n空\n歌おう'
    const next = replaceLines(startWork(source), new Map([[0, 'うたおう'], [2, 'うたおう']]))
    expect(changesOf(next, source)).toEqual([{ from: [0, 2], before: '歌おう', after: 'うたおう' }])
  })
})

describe('端末から戻した途中の歌詞', () => {
  it('そのまま使える形だけを受け取る', () => {
    expect(isReviewWork({ source: SOURCE, lines: startWork(SOURCE) })).toBe(true)
    expect(isReviewWork(null)).toBe(false)
    expect(isReviewWork({ source: SOURCE, lines: startWork('一行だけ') })).toBe(false)
    expect(isReviewWork({ source: SOURCE, lines: [{ from: 2, text: 'x' }] })).toBe(false)
    expect(isReviewWork({ source: SOURCE, lines: 'x' })).toBe(false)
  })

  it('はじめは歌詞が空で、レビューも始まっていない', () => {
    expect(createEmptyDraft()).toMatchObject({ lyrics: '', work: null, songId: null })
  })

  it('区切りは、改行・読点・カンマ', () => {
    expect(splitPhrases('夜風、海\n空, 夜風')).toEqual(['夜風', '海', '空'])
  })
})

describe('行の書きかけ', () => {
  it('前の版で残した下書き（書きかけや小節の項目が無い）も、そのまま開ける', () => {
    const { pending: _pending, bars: _bars, ...old } = { ...createEmptyDraft(), lyrics: '夜の街', bpm: '90' }
    const opened = mergeDraft(createEmptyDraft(), JSON.parse(JSON.stringify(old)))
    expect(opened).toMatchObject({ lyrics: '夜の街', bpm: '90', bars: '', pending: {} })
    expect(pendingCount(startWork('夜の街'), opened.pending)).toBe(0)
  })

  it('ほかの行を2行に分けても、書きかけは同じ行に残る', () => {
    const lines = startWork('一行目です\n二行目です')
    const pending = { [pendingKey(lines[1])]: '二行目を直し中' }
    const after = replaceLines(lines, new Map([[0, '一行\n目です']]))
    expect(pendingCount(after, pending)).toBe(1)
    expect(pending[pendingKey(after[2])]).toBe('二行目を直し中')
  })

  it('もう無い行の書きかけは数えない', () => {
    expect(pendingCount(startWork('別の歌'), { '0|前の歌': '直し中' })).toBe(0)
  })
})

describe('曲一覧から曲を読み込む', () => {
  const song = { id: 'b', title: '次の曲', genre: 'バラード', lyrics: '一\r\n二' }
  const before = { ...createEmptyDraft(), lyrics: '前', songId: 'a', bpm: '180', bars: '2', keepPhrases: '明日', avoidWords: '空', confirmed: ['x|y'] }

  it('別の曲なら、前の曲の条件を持ちこさない', () => {
    expect(loadSong(before, song)).toMatchObject({ lyrics: '一\n二', title: '次の曲', songId: 'b', bpm: '', bars: '', keepPhrases: '', avoidWords: '', confirmed: [], work: null, pending: {} })
  })

  it('同じ曲の読み直しや、先に条件だけ書いていたときは、条件を残す', () => {
    expect(loadSong({ ...before, songId: 'b' }, song)).not.toHaveProperty('bpm')
    expect(loadSong({ ...before, songId: null, lyrics: '' }, song)).not.toHaveProperty('keepPhrases')
  })

  it('いま効いている条件を、短い言葉で並べる', () => {
    expect(activeConditions(createEmptyDraft())).toEqual([])
    expect(activeConditions({ ...createEmptyDraft(), bpm: '180', keepPhrases: '明日' })).toEqual(['BPM180', '残したい表現'])
  })
})

describe('直した読みの保存', () => {
  const store = () => {
    const data = new Map<string, string>()
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  }

  it('覚えて、次に読み出せる', () => {
    const s = store()
    expect(writeReadings({ 宿命: 'さだめ' }, s)).toBe(true)
    expect(s.getItem(READINGS_KEY)).toBe('{"宿命":"さだめ"}')
    expect(readReadings(s)).toEqual({ 宿命: 'さだめ' })
  })

  it('壊れた内容や、かなでない読みは使わない', () => {
    expect(cleanReadings({ 空: 'そら', 海: '海', 山: 3, 川: 'カワ' })).toEqual({ 空: 'そら', 川: 'かわ' })
    expect(cleanReadings(['x'])).toEqual({})
    expect(readReadings({ getItem: () => '{' })).toEqual({})
  })

  it('保存できない環境でも止まらない', () => {
    expect(writeReadings({}, { setItem: () => { throw new Error('full') } })).toBe(false)
  })
})

describe('歌う長さの目安', () => {
  it('1行を2小節として数える', () => {
    expect(singingSeconds([12, 12, 0], '120')).toBe(8)
    expect(singingSeconds([12, 40], '120')).toBe(16)
    expect(singingSeconds([12], '')).toBeNull()
  })

  it('速い曲と、4小節を選んだときは、4小節として数える', () => {
    expect(barsPerLine('129')).toBe(2)
    expect(barsPerLine('130')).toBe(4)
    expect(barsPerLine('180', '2')).toBe(2)
    expect(barsPerLine('')).toBe(2)
    expect(singingSeconds([12], '120', false, '4')).toBe(8)
  })

  it('10秒きざみの日本語にする', () => {
    expect(secondsText(8)).toBe('10秒')
    expect(secondsText(120)).toBe('2分')
    expect(secondsText(131)).toBe('2分10秒')
  })
})

describe('ジャンルからラップを見分ける', () => {
  it.each(['ラップ', 'ジャパニーズラップ', 'ロックラップ', '女性ラッパーの曲', 'トラップ', 'フューチャートラップ', 'ドリル', 'ヒップホップ', 'hip-hop', 'melodic rap', 'trap beat, rap'])('%s はラップ', (genre) => {
    expect(isRapGenre(genre)).toBe(true)
  })
  it.each(['スラップベースのファンク', 'ハンドクラップの明るいポップ', 'クラップ多めのEDM', 'スクラップ＆ビルド', 'トラップビートのバラード', 'ラップなしのR&B', 'ラップではなく歌もの', 'バロックポップ', 'ローファイ・ヒップホップ', 'ジャズ', ''])('%s はラップにしない', (genre) => {
    expect(isRapGenre(genre)).toBe(false)
  })
})
