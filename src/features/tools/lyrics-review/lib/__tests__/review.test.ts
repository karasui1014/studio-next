import { describe, expect, it } from 'vitest'

import { diffText } from '../compare'
import { CONSULT_GOALS, consultText } from '../consult'
import { replaceLines, startWork, workText } from '../document'
import { openTokens } from '../misreadGroups'
import { firstStep, openMisreads, reviewLyrics, type LyricsReview } from '../review'
import { createSampleDraft } from '../sample'
import { createEmptyDraft, type ReviewInput } from '../types'

const review = (lyrics: string, input: Partial<ReviewInput> = {}, readings = {}): LyricsReview =>
  reviewLyrics(startWork(lyrics), { ...createEmptyDraft(), ...input }, readings)

/** ボタンを押すと歌詞に入る文を、全部集める */
function allProposals(r: LyricsReview): string[] {
  const out: string[] = []
  for (const l of r.long) if (l.plan) out.push(`${l.plan.first}／${l.plan.second}`)
  for (const m of r.misreads) {
    for (const at of m.at) {
      const line = r.lines[at.line]
      for (const c of m.candidates) out.push(openTokens(line.text, line.reading!, [at.token], c.reading))
    }
  }
  for (const n of r.notes) for (const e of n.fix?.edits ?? []) out.push(e.text)
  return out
}

describe('日本語を壊す提案を出さない（前の版で実際に出ていたもの）', () => {
  const cases: [string, string, Partial<ReviewInput>?][] = [
    ['光の使いすぎ', '光って消えた街の灯\n光が差す窓\n光ってる海\n光ってるスマホ\n君の光になりたい'],
    ['愛', '愛してると言えなくて\n愛してると書いて消した\n愛しい日々\n愛されたいだけ\n愛の歌'],
    ['心', '安心したくて\n中心から外れた\n心が鳴る\n熱心なふり\n初心に帰る'],
    ['おれ', '僕は歩く\n僕は走る\nたおれても起き上がる\nあふれる想い\nしおれた花'],
    ['彷徨う', '夜の街を彷徨って\n彷徨う影\nあしたのひる\n音だった'],
    ['長い行', '夜の高速　灯りが流れる　君を迎えにいく途中で笑った\nこんなにもひろがるせかいのまんなかであなたにであえたかがやくみらい\nつながるみちがながいからかがやくほしをみあげてあるいていくんだずっと'],
    ['見出し', '[Verse 1: male rap, fast flow]\n光る街\n\n[Intro: distorted guitar riff]\n\n[Final Chorus]\n歌おう'],
    ['サビ3回', `${'[Chorus]\n夢の中で会おう\n夢の中で会おう\nずっと待ってる\n\n'.repeat(3)}`],
    ['避けたい語', '涙がこぼれた\n涙を拭いた', { avoidWords: '涙' }],
  ]
  const banned = [
    'グラスって', 'コーヒーしい', 'カーテンの揺れ', '細い雨音', 'た僕', 'し僕', 'さまよいって', 'さまよいう',
    'ひろが／る', 'かが／やく', 'つなが／る', 'なが／い', '[Verse 一', '水たまり、', 'あしたんだ', 'ひるんだ', 'だったまま',
  ]
  it.each(cases)('%s', (_, lyrics, input) => {
    for (const bpm of ['', '180']) {
      const text = allProposals(review(lyrics, { bpm, ...input })).join('\n')
      for (const word of banned) expect(text).not.toContain(word)
    }
  })

  it('直し案は、行を分けるか、語をかなにするだけ。ほかの文字は増えも減りもしない', () => {
    const lyrics = createSampleDraft().lyrics
    const r = review(lyrics)
    for (const l of r.long) {
      if (l.plan) expect(l.plan.first + l.plan.second).toBe(r.lines[l.index].text.replace(/[\s　、]/g, ''))
    }
  })
})

describe('1番と2番のずれ', () => {
  const lyrics = '[Verse 1]\n雨が降る\n君を待つ\n\n[Verse 2]\nどうしようもないくらいに風が吹く\n君を待つ'

  it('同じ種類のまとまりを、行の順にくらべる', () => {
    const r = review(lyrics)
    expect(r.comparisons).toHaveLength(1)
    const [c] = r.comparisons
    expect(c.diffs).toHaveLength(1)
    expect(diffText(c.diffs[0], r.sections[c.base].name, r.sections[c.other].name))
      .toBe('Verse 1の1行目は5拍、Verse 2の1行目は17拍。12拍多い')
    expect(r.diffCount).toBe(1)
  })

  it('1拍の差は知らせない', () => {
    expect(review('[Verse 1]\n雨が降る\n\n[Verse 2]\n雪が積もる').diffCount).toBe(0)
  })

  it('行数が違うときは、行をくらべない', () => {
    const [c] = review('[Verse 1]\n雨が降る\n君を待つ\n\n[Verse 2]\n長い長い夜を越えて歩く').comparisons
    expect(c).toMatchObject({ sameCount: false, baseCount: 2, otherCount: 1, diffs: [] })
  })

  it('同じ歌詞のサビは、くらべる対象にしない', () => {
    expect(review('[Chorus]\n歌おう\n\n[Chorus]\n歌おう').comparisons).toEqual([])
  })

  it('読みを直すと、ずれも数え直す', () => {
    const text = '[Verse 1]\n宿命\n\n[Verse 2]\nさだめ'
    expect(review(text).lines[1].mora).toBe(4)
    expect(review(text, {}, { 宿命: 'さだめ' }).lines[1].mora).toBe(3)
  })
})

describe('長めの行', () => {
  // 25拍。BPM120（2小節で16拍）では長く、BPM60（32拍）なら収まる
  const long = '夜の街を歩きながら君のことを考えていた'

  it('テンポで目安が変わる', () => {
    expect(review(long, { bpm: '120' }).long).toHaveLength(1)
    expect(review(long, { bpm: '60' }).long).toHaveLength(0)
    expect(review(long, { bpm: '１２０' }).long).toHaveLength(1)
  })

  it('速い曲は1行を4小節として見る。小節の数は選べる', () => {
    expect(review(long, { bpm: '150' }).long).toHaveLength(0)
    expect(review(long, { bpm: '150', bars: '2' }).long).toHaveLength(1)
    expect(review(long, { bpm: '120', bars: '4' }).long).toHaveLength(0)
  })

  it('BPM140・170・190でも、ふつうの長さの行を「長め」と言わない', () => {
    const usual = '君に会いたくて走り出した\n夏の終わりの風が吹いた\n忘れたくない夜がある'
    for (const bpm of ['140', '170', '190']) expect(review(usual, { bpm }).long, bpm).toEqual([])
  })

  it('ラップは目安を広げる。ローファイ・ヒップホップは広げない', () => {
    expect(review(long, { genre: 'ラップ' }).limit).toBe(36)
    expect(review(long, { genre: 'ヒップホップ' }).limit).toBe(36)
    expect(review(long, { genre: 'ローファイ・ヒップホップ' }).limit).toBe(24)
    expect(review(`[Verse 1: male rap]\n${long}`).long).toHaveLength(0)
  })

  it('分け方が決められない行も、黙って捨てずに知らせる', () => {
    const r = review('I want to stay with you until the morning light and never let you go away from here again tonight')
    expect(r.long).toHaveLength(1)
    expect(r.long[0].plan).toBeNull()
  })

  it('空白を最優先にして、半分に近い所で分ける', () => {
    const r = review('夜の高速　灯りが流れる　君を迎えにいく途中で笑った')
    expect(r.long[0].plan).toMatchObject({ first: '夜の高速　灯りが流れる', second: '君を迎えにいく途中で笑った', moras: [15, 17] })
  })

  it('空白が無ければ、語＋助詞のうしろで分ける', () => {
    expect(review('24時間営業のコンビニの帰り道で僕はひとりで考えていた').long[0].plan)
      .toMatchObject({ first: '24時間営業のコンビニの帰り道で', second: '僕はひとりで考えていた' })
  })

  it('くり返しのサビは1つにまとめ、全部の場所を持つ', () => {
    const block = '[Chorus]\n夜の街を歩きながら君のことを考えていた\n歌おう\n\n'
    const r = review(block.repeat(3), { bpm: '120' })
    expect(r.long).toHaveLength(1)
    expect(r.long[0].same).toHaveLength(3)
  })

  it('残したい表現をふくむ行には、直す候補を出さない', () => {
    const r = review('夜の高速　灯りが流れる　明日を迎えにいく途中で笑った', { keepPhrases: '夜の高速、海' })
    expect(r.long[0].plan).toBeNull()
    expect(r.misreads).toEqual([])
  })
})

describe('読めない漢字で、語を歌詞から消さない', () => {
  it('読めない語にはボタンを出さず、読みを書いてもらう', () => {
    const r = review('唖然として見てた')
    const item = r.misreads.find((m) => m.surface.includes('唖'))!
    expect(item).toMatchObject({ reason: 'unknown', candidates: [] })
    expect(r.unknownCount).toBe(1)
    expect(firstStep(r, [])).toMatchObject({ goto: 'misread' })
  })

  it('空の読みや漢字まじりの読みが来ても、行は変わらない', () => {
    const line = review('夜空に蝶が舞う').lines[0]
    const at = line.reading!.tokens.findIndex((t) => t.surface.includes('蝶'))
    for (const bad of ['', '　', '蝶', 'chou']) expect(openTokens(line.text, line.reading!, [at], bad)).toBe('夜空に蝶が舞う')
  })

  it('推定の読みは、ボタンにしない', () => {
    for (const m of review('癌腫と疫癘と齟齬の街').misreads) {
      if (m.reason === 'guess' || m.reason === 'unknown') expect(m.candidates, m.surface).toEqual([])
    }
  })

  it('AIへの相談文では、読めない語を「こう読む」と言い切らない', () => {
    const r = review('唖然として見てた')
    const text = consultText(r, createEmptyDraft(), CONSULT_GOALS[0].id, [])
    expect(text).toContain('読みが分からず')
    expect(text).not.toContain('唖然＝')
  })
})

describe('読み違いしそうな語', () => {
  it('同じ語は1つにまとめ、選んだ読みでかなに開ける', () => {
    const r = review('明日を待つ\n明日になれば')
    const item = r.misreads.find((m) => m.surface === '明日')!
    expect(item.at).toHaveLength(2)
    expect(item.candidates.map((c) => c.reading)).toContain('あす')
    const line = r.lines[0]
    expect(openTokens(line.text, line.reading!, [item.at[0].token], 'あす')).toBe('あすを待つ')
  })

  it('読みだけ直した語は「歌詞はまだ漢字」と知らせる', () => {
    const r = review('宿命を超えて', {}, { 宿命: 'さだめ' })
    expect(r.misreads[0]).toMatchObject({ surface: '宿命', current: 'さだめ', reason: 'fixed' })
  })

  it('（　）の書きそえは、かな1つにまとめる', () => {
    const r = review('宇宙（そら）を見上げて')
    const line = r.lines[0]
    expect(openTokens(line.text, line.reading!, [r.misreads[0].at[0].token], 'そら')).toBe('そらを見上げて')
  })

  it('行の頭に [ ] があっても、正しい位置をかなにする', () => {
    const r = review('[Chorus] 明日の空')
    const line = r.lines[0]
    const item = r.misreads.find((m) => m.surface === '明日')!
    expect(openTokens(line.text, line.reading!, [item.at[0].token], 'あした')).toBe('[Chorus] あしたの空')
    expect(line.mora).toBe(6)
  })

  it('「合っている」と答えた語は出さない', () => {
    const r = review('明日を待つ')
    expect(openMisreads(r, [])).toHaveLength(1)
    expect(openMisreads(r, [r.misreads[0].key])).toHaveLength(0)
  })
})

describe('言葉の使い方', () => {
  it('同じサビのくり返しは1回と数える', () => {
    expect(review('[Chorus]\n夢の中で会おう\n夢の中で会おう\nずっと待ってる\n\n'.repeat(3)).repeated).toEqual([])
  })

  it('「光」と「光って」は別の語、「心」と「安心」も別の語', () => {
    expect(review('光って消えた街\n光が差す窓\n光ってる海\n光ってるスマホ\n君の光になりたい').repeated).toEqual([])
    expect(review('安心したくて\n中心から外れた\n心が鳴る\n熱心なふり\n初心に帰る').repeated).toEqual([])
  })

  it('同じ語が4行以上に出てきたら、場所を知らせる', () => {
    const [hit] = review('夢を見ていた\n夢の続きを\n夢が覚めても\n夢を追いかけて').repeated
    expect(hit).toEqual({ word: '夢', lines: [0, 1, 2, 3] })
  })

  it('一人称の混ざりを見つける。僕とぼくは同じ人', () => {
    expect(review('僕は歩いていた\n私は立ち止まった').firstPersons.map((p) => p.person)).toEqual(['僕', '私'])
    const same = review('僕は歩いていた\nぼくの声').firstPersons
    expect(same).toHaveLength(1)
    expect(same[0].spellings).toEqual(['僕', 'ぼく'])
  })

  it('単語の中の「おれ」「わたし」「君」は数えない', () => {
    const r = review('たおれても起き上がる\nしおれた花\n橋をわたして\n私立の門\n諸君に告ぐ')
    expect(r.firstPersons).toEqual([])
    expect(r.secondPersons).toEqual([])
  })

  it('使いたくない言葉と曲名が、どこにあるかを出す', () => {
    const r = review('[Verse]\n涙がこぼれた\n\n[Chorus]\n眠らない街で', { avoidWords: '涙、海', title: '眠らない街' })
    expect(r.avoid).toEqual([{ word: '涙', lines: [1] }, { word: '海', lines: [] }])
    expect(r.title).toEqual({ word: '眠らない街', lines: [4], inChorus: true })
  })
})

describe('行末の韻', () => {
  it('まとまりごとに、響きのそろった行に印を付ける', () => {
    const r = review('[Verse]\n終電を逃した駅のホーム\n冷めたコーヒーを飲みほす\n返信のない画面の光')
    expect(r.sections[0].rhymes).toEqual([{ label: 'おう', kind: 'vowel', numbers: [1, 2], tails: ['ほーむ', 'ほす'] }])
    expect(r.lines[3].rhyme).toBeNull()
  })

  it('違う名詞どうしの同じ終わりは韻、同じ活用の終わりは「同じ言葉」', () => {
    expect(review('[Verse]\n毛布に包まって書いたリリック\n誰の真似でもない俺のロジック').sections[0].rhymes[0].kind).toBe('vowel')
    expect(review('[Verse]\n街を歩いていた\n君を探していた').sections[0].rhymes[0].kind).toBe('same-word')
  })
})

describe('まとめと「まずここから」', () => {
  it('同じ歌詞なら、必ず同じ答え', () => {
    const d = createSampleDraft()
    expect(JSON.stringify(review(d.lyrics, d))).toBe(JSON.stringify(review(d.lyrics, d)))
  })

  it('見本は、ずれ・長い行・読みの分かれる語・韻が全部出る', () => {
    const d = createSampleDraft()
    const r = review(d.lyrics, d)
    expect(r.diffCount).toBeGreaterThan(0)
    expect(r.long[0].plan).not.toBeNull()
    expect(openMisreads(r, []).map((m) => m.surface)).toEqual(expect.arrayContaining(['明日', '描いた', '1人']))
    expect(r.sections[0].rhymes.length).toBeGreaterThan(0)
    expect(firstStep(r, []).goto).toBe('compare')
  })

  it('かっこの閉じ忘れがあれば、最初に知らせる', () => {
    expect(firstStep(review('[Verse 1\n雨が降る'), []).title).toContain('角かっこ')
  })

  it('指摘が無い歌詞でも、行ごとの読みは必ず出る', () => {
    const r = review('さくらのはなが ひらくころ\nちいさなこえで うたってた')
    expect(firstStep(r, []).goto).toBe('lines')
    expect(r.lines.map((l) => l.mora)).toEqual([12, 12])
  })

  it('歌う音の無い行（♪・…）は数えない', () => {
    expect(review('雨が降る\n♪\n…').sungCount).toBe(1)
  })
})

describe('AIに相談する文', () => {
  const d = createSampleDraft()
  const r = review(d.lyrics, d)

  it('歌詞と、数えて分かったことが入る', () => {
    const text = consultText(r, { ...d, keepPhrases: '夜風' }, 'fix', [])
    expect(text).toContain('Verse 1の3行目は14拍、Verse 2の3行目は30拍。16拍多い')
    expect(text).toContain('14　返信のない画面の光')
    expect(text).toContain('[Verse 1]')
    expect(text).toContain('「夜風」')
    expect(text).not.toMatch(/undefined|null|NaN/)
  })

  it('目的ごとに、お願いする中身が変わる', () => {
    expect(new Set(CONSULT_GOALS.map((g) => consultText(r, d, g.id, []))).size).toBe(CONSULT_GOALS.length)
  })
})

describe('直しを入れたあと', () => {
  it('2行に分けると、長い行の指摘が消える', () => {
    const d = createSampleDraft()
    const before = review(d.lyrics, d)
    const [l] = before.long
    const next = replaceLines(startWork(d.lyrics), new Map([[l.index, `${l.plan!.first}\n${l.plan!.second}`]]))
    const after = reviewLyrics(next, d)
    expect(after.long).toEqual([])
    expect(workText(next).split('\n')).toHaveLength(d.lyrics.split('\n').length + 1)
  })
})
