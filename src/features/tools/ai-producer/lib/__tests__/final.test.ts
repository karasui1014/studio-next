import { describe, expect, it } from 'vitest'

import { analyze } from '../analyze'
import { nearTroubles, readNote, TROUBLES } from '../fixRoutes'
import { createEmptyInput, type ProducerInput, type ProducerResult } from '../types'

/** 仕上げの通し確認（2026年12月28日）で、会員さん役の人が見つけた読み違い。同じ形の別の文でも起きないことを確かめる */
const make = (aim: string, rest: Partial<ProducerInput> = {}) => analyze({ ...createEmptyInput(), stage: 'make', aim, ...rest })
const style = (r: ProducerResult) => r.sheet?.style ?? ''
const exclude = (r: ProducerResult) => r.sheet?.exclude ?? ''
const cues = (r: ProducerResult) => r.sheet?.cues.map((c) => c.line).join('／') ?? ''
const left = (r: ProducerResult) => r.unused.flatMap((u) => u.items)

describe('いやだと書いたものを、スタイル欄に入れない', () => {
  // [書かれた言葉, スタイル欄に出てはいけない英語, 入れない音に出る英語]
  const WORDS: [string, RegExp, string][] = [
    ['EDM', /EDM|supersaw/, 'EDM'], ['R&B', /R&B/, 'R&B'], ['K-POP', /K-pop/, 'K-pop'], ['Lo-fi', /lo-fi|Rhodes/, 'lo-fi'],
    ['ロック', /rock/, 'rock'], ['演歌', /enka/, 'enka'], ['ピアノ', /piano/, 'piano'], ['トランペット', /trumpet/, 'trumpet'], ['しっとり', /mellow/, 'mellow'],
  ]
  const DENIALS = [
    'は入れたくない', 'は使いたくない', 'はいや', 'はいやだから', 'はいやなので', 'はイヤ', 'はやだ', 'は嫌い', 'は嫌いなので', 'はきらい', 'は苦手', 'は苦手なので',
    'は好きじゃない', 'は好きではない', 'は好きじゃないです', 'はあまり好きじゃない', 'は好みじゃない', '以外で', 'じゃなくて', 'ではなく', 'なしで', 'はなしで', '抜きで',
    'は避けたい', 'は禁止', 'は要らない', 'はいらない', 'は不要', 'はちょっと', 'はちょっと苦手', 'はやめて', 'は飽きた', 'は合わない', 'はNG', 'は無理', 'っぽいのはいや',
  ]
  it.each(WORDS)('「%s」を断る言い方は、どれも逆に読まない', (word, inStyle, off) => {
    for (const denial of DENIALS) {
      const r = make(`${word}${denial}。明るい曲にしたい`)
      expect(style(r), `${word}${denial}`).not.toMatch(inStyle)
      expect(style(r), `${word}${denial}`).toContain('uplifting')
      expect(exclude(r).split(', '), `${word}${denial}`).toContain(off)
      expect(exclude(r), `${word}${denial}`).not.toContain('romantic')
    }
  })

  it('「暗いのはいやだから、明るい」の明るさを、打ち消し合うからと外さない', () => {
    for (const aim of ['暗いのはいやだから、明るいバラード', '暗いのがきらい。明るいバラード', '暗い感じはやだ。明るいバラードで', '暗い曲は好きじゃない。明るいバラード']) {
      const r = make(aim)
      expect(style(r), aim).toContain('emotional ballad, uplifting')
      expect(style(r), aim).not.toMatch(/\bdark\b/)
      expect(left(r), aim).toEqual([])
    }
  })

  it('断った声を、2人の声と読まない', () => {
    for (const aim of ['女の人の声はいや。男の人の声で', '女性ボーカルは苦手。男性ボーカルで', '女の声は好きじゃない。男性の声で', '男性の声で。サビで女性が歌うのはいや']) {
      const r = make(aim)
      expect(style(r), aim).toContain('male vocals')
      expect(style(r), aim).not.toMatch(/female|duet/)
      expect(exclude(r), aim).toContain('female vocals')
    }
  })

  it.each([
    ['しっとりしすぎず、最後は泣ける曲', 'mellow', 'しっとりしすぎず'], ['暗すぎるのはいや。静かな曲', 'dark', '暗すぎるのはいや'],
    ['激しくしすぎず、明るい曲', 'energetic', '激しくしすぎず'],
  ])('「%s」は、足しもせず、入れない音にもしない', (aim, tag, shown) => {
    const r = make(aim)
    expect(style(r)).not.toContain(tag)
    expect(exclude(r)).not.toContain(tag)
    expect(left(r)).toEqual([shown])
  })

  it.each([
    ['明るいのは嫌いじゃない', 'uplifting'], ['ピアノが好き。静かな曲', 'grand piano'], ['EDMが好き。明るい曲', 'EDM'], ['ギターがいやってほど鳴る曲', 'guitar'],
    ['いやなことを忘れる明るい曲', 'uplifting'], ['ピアノにいやされる静かな曲', 'grand piano'], ['きらいになれない恋のバラード', 'romantic'],
    ['好きじゃないと言えない切ないバラード', 'romantic'], ['R&Bが苦手じゃない人向けのR&B', 'R&B'], ['ピアノをちょっとだけ入れた静かな曲', 'grand piano'],
  ])('「%s」は、断っていない', (aim, tag) => {
    expect(style(make(aim))).toContain(tag)
    expect(exclude(make(aim)).split(', ')).not.toContain(tag)
  })

  it('「EDMが好き」を、甘い雰囲気にしたいとは読まない', () => {
    expect(style(make('EDMが好き。明るい曲'))).not.toContain('romantic')
    expect(style(make('好きな人に会いたい曲'))).toContain('romantic')
  })
})

describe('場所ごとに歌う人がちがう曲', () => {
  it.each([
    ['ラップまじりのヒップホップ。男性の低い声、Aメロはラップ、サビは女性が歌う。BPM90', 'deep low-register male rap verses, female sung vocals', 'Chorus | female vocals'],
    ['1番は女性、2番は男性が歌うデュエット曲。バラード', 'male and female duet vocals', '[Verse 1 | female vocals]／[Verse 2 | male vocals]'],
    ['Aメロは男性の声、サビは女性の声。ポップス', 'male and female duet vocals', 'Chorus | female vocals'],
    ['前半は女性、後半は男性が歌うロック', 'male and female duet vocals', 'female vocals'],
    ['ラップは男性、歌は女性。ヒップホップ', 'male rap verses, female sung vocals', ''],
  ])('「%s」を、1人の声にしない', (aim, voice, cue) => {
    const r = make(aim)
    expect(style(r)).toContain(voice)
    expect(cues(r)).toContain(cue)
    expect(r.sheet!.settings.map((s) => s.label)).not.toContain('Vocal Gender')
    expect(left(r).join()).not.toMatch(/女性|男性/)
  })

  it.each([
    ['サビは女性コーラス、メインは男性ボーカル', 'male vocals'], ['女性ボーカルより男性ボーカルがいい。サビは盛り上がる', 'male vocals'],
    ['女性目線の歌詞で、男性が歌う。サビは切なく', 'male vocals'], ['女性ボーカル、ハモリは男性', 'female vocals'], ['サビは女性が歌う。ロック', 'female vocals'],
  ])('「%s」は、2人の声ではない', (aim, voice) => {
    expect(style(make(aim)).split(', ')).toContain(voice)
    expect(style(make(aim))).not.toContain('duet')
  })

  it('声を選び直したら、もう1人の声の指示は残さない', () => {
    const r = make('1番は女性、2番は男性が歌うバラード', { singer: 'female', quality: 'clear' })
    expect(style(r)).toContain('female vocals')
    expect(cues(r)).not.toContain('male vocals')
  })
})

describe('「だけ」「なし」と書いた人に、定番の楽器を足さない', () => {
  it.each([
    ['ピアノだけのバラード。女性ボーカル', 'emotional ballad, female vocals, grand piano, intimate spacious mix'],
    ['アコギ一本の弾き語り。男性ボーカル。ドラムなし', 'acoustic folk, male vocals, fingerstyle acoustic guitar, organic natural recording'],
    ['アコギ1本で、切ないフォーク', 'acoustic folk, melancholic, fingerstyle acoustic guitar, organic natural recording'],
  ])('%s', (aim, expected) => {
    const r = make(aim)
    expect(style(r)).toBe(expected)
    expect(r.sheet!.styleNotes.join()).toContain('ほかの楽器は足していません')
  })

  it('「ドラムなし」なら、軽い打楽器も足さない', () => {
    expect(style(make('ドラムなしのボサノバ'))).not.toMatch(/drum|percussion/)
    expect(style(make('ドラムなしのフォーク'))).not.toMatch(/drum|percussion/)
  })

  it('曲の一部の「だけ」は、曲全体に広げない', () => {
    expect(style(make('サビだけピアノだけになるロック'))).toContain('driving electric guitar')
  })
})

describe('足さなかった雰囲気を、黙って捨てない', () => {
  const sunoPrompt = 'acoustic folk, hopeful, gentle male vocals, 86 BPM, strummed acoustic guitar, piano'
  it('狙いの雰囲気を1つ足し、残りは理由を出す', () => {
    const r = make('切ないけど笑える曲にしたい', { sunoPrompt })
    expect(style(r)).toContain('bittersweet')
    expect(r.unused).toEqual([expect.objectContaining({ kind: 'over', items: ['遊び心'], reason: expect.stringContaining('hopeful') })])
  })
  it('雰囲気の欄に書いたときも、足さなかった分の理由を出す', () => {
    const r = make('', { sunoPrompt, mood: 'ちょっと切ないけど笑える' })
    expect(style(r)).toContain('bittersweet')
    expect(left(r)).toEqual(['遊び心'])
  })
  it('近い言葉があって足さないときも、「足りないものは無かった」とは言わない', () => {
    const r = make('元気な曲', { sunoPrompt })
    expect(style(r)).toBe(sunoPrompt)
    expect(r.sheet!.styleNotes.join()).not.toContain('足りないものは無かった')
    expect(left(r)).toEqual(['前向き'])
  })
  it('もう書いてあるなら、今までどおり「足りないものは無かった」', () => {
    const r = make('希望のある曲', { sunoPrompt })
    expect(r.sheet!.styleNotes).toEqual(['足りないものは無かったので、何も変えていません。'])
    expect(r.unused).toEqual([])
  })
})

describe('使っていない所の言葉を、途中で切らない', () => {
  it.each([['激しいのはちょっと。ゆったりした曲'], ['ちょっと切ないけど笑える'], ['昔好きだった人の歌'], ['ずっと一緒の曲'], ['きっと大丈夫と思える曲']])('%s', (aim) => {
    for (const item of left(make(aim))) {
      expect(item).not.toMatch(/[っッ]$/)
      expect(item).not.toBe('昔好')
    }
  })
})

it('「あったかい」は「あたたかい」と同じ', () => {
  expect(style(make('あったかい曲がいい'))).toBe(style(make('あたたかい曲がいい')))
  expect(left(make('あったかい曲がいい'))).toEqual([])
})

describe('できた曲を直すときの読み違い', () => {
  it.each([
    ['ギターソロがいらない', ['cut-solo']], ['ギターソロを消したい', ['cut-solo']], ['ソロの部分はカットしたい', ['cut-solo']],
    ['勝手にギターソロが入ってしまう', ['cut-solo']], ['間奏をなくしたい', ['cut-solo']],
    // 音の大きさの話は、これまでどおり「楽器が大きい」
    ['ギターがいらない', ['balance']], ['ギターの音が大きすぎる', ['balance']], ['ソロがうるさい', ['balance']], ['間奏が長い', ['long-break']],
    ['ハモリがうるさくて主メロが聞こえない', ['balance']],
    ['サビが2回しか来ない', ['more-chorus']], ['サビが1回だけで終わる', ['more-chorus']], ['サビをもっと増やしたい', ['more-chorus']],
    ['サビが3回も続いてくどい', ['repeats']], ['同じ所を何度も歌う', ['repeats']],
    ['1番と2番のメロディを同じにしたい', ['same-melody']], ['1番と2番でメロディが違う', ['same-melody']], ['2番のメロディが1番と違うのを直したい', ['same-melody']],
    ['1番と2番が同じで飽きる', ['monotone']],
  ])('%s', (note, ids) => {
    const r = readNote(note)
    expect(r.ids).toEqual(ids)
    expect(r.unread).toEqual([])
  })

  it.each([
    ['もう少し短くしたい。3分くらい', ['too-long']], ['短くしたい。2分半ぐらいがいい', ['too-long']], ['3分くらいで。もう少し短くしたい', ['too-long']],
    ['もう少し長くしたい、4分くらい', ['too-short']], ['テンポをもうちょっと上げたい、130くらい', ['tempo']], ['テンポが遅い。120くらいまで上げたい', ['tempo']],
  ])('数字は、前に書いた希望の続き：%s', (note, ids) => {
    const r = readNote(note)
    expect(r.ids).toEqual(ids)
    expect(r.unread).toEqual([])
  })

  it('数字だけのときは決めつけずに、近い札を選んでもらう', () => {
    expect(readNote('3分くらいにしたい')).toMatchObject({ ids: [], unread: ['3分くらいにしたい'] })
    expect(nearTroubles('3分くらいにしたい').map((t) => t.id)).toContain('too-long')
  })

  const fix = (over: Partial<ProducerInput>) => analyze({ ...createEmptyInput(), stage: 'fix', ...over })

  it('書かれた数字を、直し方の一言に使う', () => {
    expect(fix({ note: 'テンポをもうちょっと上げたい、130くらい' }).steps[0].notes!.join()).toContain('目標は 130 BPM')
    expect(fix({ note: 'もう少し短くしたい。3分くらい' }).steps[0].notes!.join()).toContain('「3分」')
  })

  it('曲を作り直す直しを先に、音の仕上げを後にする', () => {
    const order = (troubles: string[]) => fix({ troubles }).steps.filter((s) => s.id.startsWith('trouble-')).map((s) => s.id.slice(8))
    expect(order(['quiet', 'balance', 'ending', 'voice-wrong'])).toEqual(['voice-wrong', 'ending', 'balance', 'quiet'])
    expect(order(['pitch', 'robotic', 'muffled'])).toEqual(['robotic', 'pitch', 'muffled'])
    expect(order(['quiet', 'long-intro', 'noise', 'voice-changes'])).toEqual(['voice-changes', 'long-intro', 'noise', 'quiet'])
  })

  it('Cover で曲ごと作り直す手は、続きや終わりだけを直す手より前にある', () => {
    const at = (id: string) => TROUBLES.findIndex((t) => t.id === id)
    const covers = TROUBLES.filter((t) => t.attempts[0].feature === 'cover').map((t) => at(t.id))
    const extend = TROUBLES.filter((t) => t.attempts[0].feature === 'extend').map((t) => at(t.id))
    expect(Math.max(...covers)).toBeLessThan(Math.min(...extend))
    expect(TROUBLES.at(-1)!.id).toBe('quiet')
  })

  it('WAV は Pro 以上だけ。無料の人には MP3 と言う', () => {
    const how = (plan: ProducerInput['plan']) => fix({ plan, troubles: ['quiet'] }).steps[0].how[0]
    expect(how('free')).toContain('MP3')
    expect(how('free')).not.toMatch(/WAV で書き出し、/)
    expect(how('pro')).toContain('WAV で書き出し、')
    expect(how('premier')).toContain('WAV で書き出し、')
    expect(how('')).toContain('MP3')
    // 手順の中身が同じなら、「プランのために替えた」とは言わない
    expect(fix({ plan: 'free', troubles: ['quiet'] }).steps[0].title).toBe('作り直さずに、マスタリングで大きさを整える')
  })
})
