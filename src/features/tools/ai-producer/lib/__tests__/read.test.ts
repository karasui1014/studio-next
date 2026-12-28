import { describe, expect, it } from 'vitest'

import { applyCues, readLyrics, suggestHeadings } from '../lyrics'
import { findBpm, formatBpm, parseBpmField, readPrompt, readText } from '../read'
import { GENRES, MOODS } from '../vocab'

describe('言葉の読み取り', () => {
  it('工房のジャンル30種を、英語でも日本語でもすべて読める', () => {
    expect(GENRES).toHaveLength(30)
    for (const g of GENRES) {
      expect(readText(g.tag).genres.map((x) => x.id), g.tag).toContain(g.id)
      expect(readText(g.label).genres.length, g.label).toBeGreaterThan(0)
    }
  })

  it('工房のムード20種を、英語でも日本語でもすべて読める', () => {
    expect(MOODS).toHaveLength(20)
    for (const m of MOODS) {
      expect(readText(m.tag).moods.map((x) => x.id), m.tag).toContain(m.id)
      expect(readText(m.ja[0]).moods.map((x) => x.id), m.ja[0]).toContain(m.id)
    }
  })

  it('英語は、別の単語の一部を拾わない', () => {
    expect(readText('dark trap, 808').voice).toBeNull()
    expect(readText('organic, breakfast').hasInstrument).toBe(false)
    expect(readText('fast arpeggios').tempoWord).toBe(false)
    expect(readText('popular').genres).toEqual([])
    expect(readText('vocal chops').voice).toBeNull()
  })

  it('日本語は、別の言葉の一部を拾わない', () => {
    expect(readText('大切な人に、親切な手紙').moods).toEqual([])
    expect(readText('ブロックを積む').genres).toEqual([])
    expect(readText('愛犬の歌').moods).toEqual([])
  })

  it('打ち消した言葉は、指定ではなく「入れたくないもの」にする', () => {
    const r = readText('暗くしない。ドラムなし')
    expect(r.moods).toEqual([])
    expect(r.unwanted).toEqual(expect.arrayContaining(['dark', 'drums']))
    expect(readText('piano, no drums').unwanted).toEqual(['drums'])
    expect(readText('no vocals').unwanted).toEqual([])
    // 「静かなくらし」の「なく」は打ち消しではない
    expect(readText('静かなくらし').moods.map((m) => m.id)).toEqual(['peaceful'])
  })

  it('日本語のプロンプトを、役割ごとの英語にする', () => {
    const r = readPrompt('疾走感のあるロック、力強い男性ボーカル、エレキギター、BPM180')
    expect(r.japanese).toBe(true)
    expect(r.voice?.singer).toBe('male')
    expect(r.bpm).toEqual({ min: 180, max: 180 })
    expect(r.tokens.map((t) => t.text)).toEqual(expect.arrayContaining(['rock', 'energetic', 'powerful soaring male vocals', 'electric guitar']))
    expect(r.untranslated).toEqual([])
  })

  it('間に言葉が入っても、だれの声かを読む', () => {
    expect(readText('女性の優しい声で').voice).toMatchObject({ singer: 'female', quality: 'gentle' })
    expect(readText('男の子のかわいい声').voice?.singer).toBe('boy')
    expect(readText('男性デュエットで').voice?.singer).toBe('male')
    expect(readText('男女デュエットで').voice?.singer).toBe('duet')
    expect(readText('こぶしをきかせて').voice).toMatchObject({ singer: null, quality: 'vibrato' })
  })

  it('場面を取り違えない', () => {
    const labels = (t: string) => readText(t).scenes.map((s) => s.label)
    expect(labels('満員電車で')).not.toContain('ドライブ')
    expect(labels('青春の歌、海外旅行')).toEqual([])
    expect(labels('車で聴く')).toContain('ドライブ')
  })

  it('BPM を、書き方が違っても読む', () => {
    expect(parseBpmField('110bpm')).toEqual({ min: 110, max: 110 })
    expect(parseBpmField('１２０〜１２８')).toEqual({ min: 120, max: 128 })
    expect(parseBpmField('はやめ')).toBeNull()
    expect(findBpm('80年代の曲')).toBeNull()
    expect(formatBpm({ min: 120, max: 128 })).toBe('120-128 BPM')
  })

  it('英語で書いた文章と、カンマ区切りの単語を見分ける', () => {
    expect(readPrompt('Start as an intimate ballad. The chorus opens wide with bright brass stabs.').form).toBe('prose')
    expect(readPrompt('city pop, nostalgic, 104 BPM').form).toBe('tags')
    expect(readPrompt('  ').form).toBe('empty')
  })
})

describe('歌詞の構成', () => {
  it('行全体が角かっこの行は、知らない言葉でも歌詞から外す', () => {
    const r = readLyrics('[Guitar Solo]\n[なぞの指示]\n走り出せ\n[Chorus | Drop]\n負けないで')
    expect(r.lines).toEqual(['走り出せ', '負けないで'])
  })

  it('かっこの無い見出しは、行がそれだけのときに限る', () => {
    expect(readLyrics('サビ\nそばにいて').sections[0].kind).toBe('chorus')
    expect(readLyrics('サビしがりやな 夜もある').lines).toHaveLength(1)
    // 合いの手は歌詞
    expect(readLyrics('(ねえ 聞いて)').lines).toHaveLength(1)
  })

  it('くり返す一行を見つける', () => {
    expect(readLyrics('ずっと ずっと そばにいて\n空\nずっと ずっと そばにいて').hook).toBe('ずっと ずっと そばにいて')
    expect(readLyrics('きみが好き きみが好き\nあのね\nきみが好き きみが好き').hook).toBe('きみが好き')
    expect(readLyrics('ひとつめ\nふたつめ').hook).toBeNull()
  })

  it('見出しの案は、歌う行を一字も変えない', () => {
    const src = '朝が来た\n窓をあける\n\nそばにいて\n離れないで\n\n夜が来た\n窓をしめる\n\nそばにいて\n離れないで'
    const out = suggestHeadings(src)!
    expect(readLyrics(out).lines).toEqual(readLyrics(src).lines)
    expect(readLyrics(out).sections.map((s) => s.kind)).toEqual(['verse', 'chorus', 'verse', 'chorus'])
    expect(suggestHeadings('一行だけ')).toBeNull()
  })

  it('指示は見出しの行にだけ足し、二重には足さない', () => {
    const src = '[Verse]\nあ\n[Chorus]\nい'
    const cue = [{ kind: 'chorus' as const, where: 'all' as const, add: 'Drop', why: '' }]
    const once = applyCues(src, cue).text
    expect(once).toBe('[Verse]\nあ\n[Chorus | Drop]\nい')
    expect(applyCues(once, cue).text).toBe(once)
  })

  it('サビの手前の見出しが無ければ、サビ前の2行の上に足す。短い歌詞には足さない', () => {
    const cue = [{ kind: 'pre' as const, where: 'all' as const, add: 'Breakdown', why: '' }]
    expect(applyCues('[Verse]\nあ\nい\nう\nえ\n[Chorus]\nお', cue).text)
      .toBe('[Verse]\nあ\nい\n[Pre-Chorus | Breakdown]\nう\nえ\n[Chorus]\nお')
    expect(applyCues('[Verse]\nあ\n[Chorus]\nお', cue)).toMatchObject({ text: '[Verse]\nあ\n[Chorus]\nお', unplaced: cue })
  })
})
