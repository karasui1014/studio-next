import { describe, expect, it } from 'vitest'

import { CONSULT_GOALS, consultText, readLyricsReply } from '../consult'
import { adoptText, changesOf, replaceLines, revertLine, startWork, workText } from '../document'
import { reviewLyrics } from '../review'
import { createEmptyDraft } from '../types'

const SONG = '[Verse 1]\n雨の駅で待っている\n傘はもういらない\n\n[Chorus]\n走れ 夜を越えて\n\n[Verse 2]\n君の声を探してる\n\n[Chorus]\n走れ 夜を越えて'
const adopt = (text: string, from = startWork(SONG)) => adoptText(from, text)

describe('AIが直した歌詞を戻す', () => {
  it('どの頼み方でも、返事の書き方を入れて渡す。渡した文だけを貼っても、取り込まない', () => {
    const draft = { ...createEmptyDraft(), lyrics: SONG }
    const review = reviewLyrics(startWork(SONG), draft, {})
    for (const g of CONSULT_GOALS) {
      const text = consultText(review, draft, g.id, [])
      expect(text).toContain('===歌詞ここから===')
      expect(readLyricsReply(text)).toBeNull()
      expect(readLyricsReply(`${text}\n了解です\n===歌詞ここから===\n${SONG}\n===歌詞ここまで===`)).toBe(SONG)
    }
  })
  it('渡した文と同じ拍数が付いて返ってきたら外す。数字で始まる歌詞は、そのまま', () => {
    expect(readLyricsReply('===歌詞ここから===\n[Verse]\n9　雨の駅で待つ\n12　傘はもういらない\n===歌詞ここまで===')).toBe('[Verse]\n雨の駅で待つ\n傘はもういらない')
    expect(readLyricsReply('===歌詞ここから===\n10年前の駅\n雨が降る\n===歌詞ここまで===')).toBe('10年前の駅\n雨が降る')
  })
  it('変わった行だけが差し替わり、1行ずつ元に戻せる', () => {
    const next = adopt(SONG.replace('傘はもういらない', '傘はもう置いていく').replaceAll('走れ 夜を越えて', '走れ 夜の向こうへ'))
    expect(changesOf(next, SONG)).toEqual([
      { from: [2], before: '傘はもういらない', after: '傘はもう置いていく' },
      { from: [5, 11], before: '走れ 夜を越えて', after: '走れ 夜の向こうへ' },
    ])
    expect(workText(revertLine(next, SONG, 2))).toContain('傘はもういらない')
  })
  it('同じ歌詞が返ってきたら、何も変わらない。空の行の増減も、変えたことにしない', () => {
    expect(changesOf(adopt(SONG), SONG)).toEqual([])
    expect(changesOf(adopt(SONG.replace(/\n\n/g, '\n')), SONG)).toEqual([])
    expect(changesOf(adopt(SONG.replaceAll(']\n', ']\n\n')), SONG)).toEqual([])
  })
  it('行が増えても減っても、ほかの行はずれない', () => {
    const more = adopt(SONG.replace('傘はもういらない', '傘はもう\nいらないから'))
    expect(changesOf(more, SONG)).toEqual([{ from: [2], before: '傘はもういらない', after: '傘はもう\nいらないから' }])
    const less = adopt(SONG.replace('\n傘はもういらない', ''))
    expect(changesOf(less, SONG)).toEqual([{ from: [2], before: '傘はもういらない', after: '' }])
    expect(workText(revertLine(less, SONG, 2))).toBe(SONG)
  })
  it('全部書き直されても、返ってきた歌詞がそのまま残る', () => {
    const text = '[Intro]\n新しい朝\n\n[Chorus]\n歌え\n歌え\nもう一度\n\n[Outro]\nさよなら'
    const sung = (t: string) => t.split('\n').filter((l) => l.trim())
    expect(sung(workText(adopt(text)))).toEqual(sung(text))
    expect(sung(workText(adopt(text, startWork('一行だけ'))))).toEqual(sung(text))
  })
  it('先に直していた行があっても、元の行番号はそのまま', () => {
    const work = replaceLines(startWork(SONG), new Map([[1, '雨の駅で\n待っている']]))
    const next = adopt(workText(work).replace('君の声を探してる', '君の歌を探してる'), work)
    expect(changesOf(next, SONG).map((c) => c.from)).toEqual([[1], [8]])
  })
})
