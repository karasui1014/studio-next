import { describe, expect, it } from 'vitest'

import { extractSong } from '../extract'
import { expandConcept, generateConcepts, generateResult, readSong } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

/** 見直しで見つかった「言葉の拾い間違い」。二度と起きないように、書き方ごとに確かめる */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string, o: Partial<MvIdeaInput> = {}): MvIdeaInput =>
  ({ ...createEmptyInput(), description, durationText: '3:00', mode: 'ai-video', ...o })
const found = (description: string, o: Partial<MvIdeaInput> = {}) => readSong(song(description, o)).found
const labels = (description: string, kind: string, o: Partial<MvIdeaInput> = {}) =>
  found(description, o).filter((f) => f.kind === kind).map((f) => f.label)
const text = (input: MvIdeaInput) => generateConcepts(input, CONTEXT).concepts
  .map((c) => [c.conceptTitle, c.oneLiner, c.world, c.opening3s, c.chorusHighlight, c.ending].join('\n')).join('\n')

describe('言葉の拾い間違いをしない', () => {
  it('「短パン」「パンツ」は、食べるパンではない', () => {
    for (const d of ['短パンの少年が夏休みに虫取りをする', '駅伝の選手が走る応援歌。パンツの丈や短パンの色も青でそろえる']) {
      expect(labels(d, 'prop'), d).toEqual([])
    }
    expect(labels('パンを焼く少年', 'prop')).toEqual(['パン'])
  })

  it.each(['雪が舞う港で船を見送る', '桜が舞い、少女が笑う', '枯葉が舞う並木道を歩く', '雪の舞う駅', '舞う花びらの下で待つ'])('「%s」を、踊る曲と読まない', (d) => {
    expect(labels(d, 'act')).not.toContain('踊る')
  })
  it('人が舞うときは、踊る曲と読む', () => {
    expect(labels('月の下で少女が舞う', 'act')).toContain('踊る')
    expect(labels('雪の中で踊り子が舞う', 'act')).toContain('踊る')
  })

  it('歌詞のリボンが、マフラーに変わらない', () => {
    const lyrics = '[Verse]\n朝の駅前 リボンを結び直して\n走りだす'
    expect(labels('', 'prop', { lyrics })).toContain('リボン')
    expect(text(song('', { lyrics }))).not.toContain('マフラー')
  })

  it('文の主語になっている生きもの・人を、主役にする', () => {
    const hero = (d: string) => extractSong(song(d)).hero.ja
    expect(hero('かたつむりが、もっと大きなおうちをさがして雨上がりの庭を旅する童謡')).toBe('かたつむり')
    expect(hero('満月の夜、竹林で女侍がかつての師匠と刀を交える')).toBe('女侍')
    expect(hero('女騎士がドラゴンと戦う')).toBe('女騎士')
    expect(hero('くまの親子がはちみつをさがす')).toBe('くまの親子')
    expect(hero('もぐらが、夜に動きだす')).toBe('もぐら')
    // 曲名の言葉と文字の位置が重なっても、主役を落とさない
    expect(extractSong(song('新人の美容師が、はじめて髪を切る', { title: '美容師の春' })).hero.ja).toBe('美容師')
  })

  it.each([
    ['雨の日の図書館で勉強する', '雨の日の図書館'], ['夏の日の海辺で告白する', '夏の日の海辺'], ['晴れの日の屋上で昼寝する', '晴れの日の屋上'],
    ['雨の日の公園で待つ', '雨の日の公園'], ['冬の朝の台所で母が味噌汁を作る', '冬の朝の台所'],
  ])('「%s」の場所を「%s」と読む', (d, label) => {
    expect(labels(d, 'place')[0]).toBe(label)
    expect(text(song(d))).not.toMatch(/(^|[^雨晴れ夏冬春秋雪の])日の(図書館|海辺|屋上|公園)/m)
  })

  it('行けない・入れない場所を、舞台にしない', () => {
    expect(labels('教室に行けない中学生が、保健室のベッドで天井を見ている', 'place')).toEqual(['保健室'])
    expect(labels('故郷へ帰れない男が駅で酒を飲む', 'place')).toEqual(['駅'])
  })
})

describe('時刻の読み方', () => {
  it.each([['冬の朝、父の背中を追いかけた', '朝', '冬'], ['夏の夜、花火を見上げる', '夜', '夏'], ['秋の夜に手紙を書く', '夜', '秋']])('「%s」から、時刻と季節の両方を拾う', (d, time, season) => {
    expect(extractSong(song(d)).time.ja).toBe(time)
    expect(labels(d, 'time')).toEqual(expect.arrayContaining([time, season]))
  })

  it('昼や朝の曲に、夜の仕掛けを選ばない', () => {
    for (const d of ['晴れの日の屋上で昼寝する', '夏の日の海辺で告白する', '冬の朝、父の背中を追いかけた', '夏休みに虫取りをする少年']) {
      for (const seed of [0, 1, 2, 3, 4]) {
        for (const mood of ['', '孤独', '切ない']) {
          expect(text(song(d, { seed, mood })), `${d} ${seed}`).not.toMatch(/夜から|真っ暗|暗やみ|画面の9割は暗い/)
        }
      }
    }
  })
})

describe('仮に置いたものを、曲に書いてあるように見せない', () => {
  const GARAGE = 'ガレージで寄せ集めのバンドが、文化祭の前の夜に最後の練習をする'
  it('仮の場所や小道具は題に使わず、「仮に決めている所」に出し、外すと別のものになる', () => {
    for (const d of [GARAGE, '雪が舞う港で船を見送る', '女騎士がドラゴンと戦う', '美容師が髪を切る', 'いい感じの曲']) {
      for (const seed of [0, 1, 2, 3]) {
        const result = generateResult(song(d, { seed }), CONTEXT)
        const guesses = result.guesses ?? []
        for (const g of guesses) for (const c of result.concepts) expect(c.conceptTitle, d).not.toContain(g.label)
      }
    }
    const before = generateResult(song(GARAGE), CONTEXT).guesses ?? []
    const place = before.find((g) => g.kind === 'place')
    expect(place).toBeDefined()
    if (!place) return
    const after = generateResult(song(GARAGE, { motifOff: [place.id] }), CONTEXT).guesses ?? []
    expect(after.map((g) => g.id)).not.toContain(place.id)
    expect(after.some((g) => g.kind === 'place')).toBe(true)
  })

  it('いる場所を主役の舞台にし、日にちを言うだけの場所は舞台にしない', () => {
    expect(labels(GARAGE, 'place')[0]).toBe('ガレージ')
    expect(text(song(GARAGE))).not.toMatch(/文化祭へ|文化祭を出て|文化祭にいた/)
  })

  it('場所か物か分からない言葉は、使っていないと知らせる', () => {
    expect(readSong(song('スケボーパークで友達と笑う')).missing.join('')).not.toContain('undefined')
    // 話の中で使えた言葉は「使っていない」と言わず、使えなかった言葉だけを知らせる
    const used = readSong(song('アトラクションに少女が乗る'))
    expect(used.missing.join('')).not.toContain('「アトラクション」')
    expect(used.story?.gist).toContain('アトラクション')
    expect(readSong(song('アトラクションで流れる明るい曲')).missing.join('')).toContain('「アトラクション」')
  })
})

describe('説明に書いた終わり方', () => {
  const last = (d: string, o: Partial<MvIdeaInput> = {}) => {
    const input = song(d, o)
    const { concepts } = generateConcepts(input, CONTEXT)
    const detail = expandConcept(input, CONTEXT, concepts[0])
    return { ending: concepts[0].ending, shot: detail.shots[detail.shots.length - 1] }
  }
  it('書かれた動作と逆の動きを見せない', () => {
    const { ending, shot } = last('満月の夜、竹林で女侍が刀を交える。最後に刀を鞘におさめて歩き去る')
    expect(ending).toContain('女侍が、刀を鞘におさめて歩き去る')
    expect(shot.scene).toContain('刀を鞘におさめて歩き去る')
    expect(shot.scene).not.toContain('構える')
  })
  it('心の動きは、見て分かる動作に置きかえる', () => {
    const { shot } = last('かたつむりが庭を旅する童謡。最後は自分のおうちがいちばんだと気づく', { genre: '童謡', mood: 'やさしい' })
    expect(shot.scene).toMatch(/^かたつむりが、はっと顔を上げて/)
  })
  it('ほかの人が主語の終わり方に、主役の名前を足さない', () => {
    expect(last('少年が駅で待つ。最後は母が手をふる').shot.scene).not.toMatch(/少年が、母が/)
  })
})
