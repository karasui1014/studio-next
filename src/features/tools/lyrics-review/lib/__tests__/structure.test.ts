import { describe, expect, it } from 'vitest'

import {
  classifyLine,
  classifyLines,
  findChorusSections,
  isChorusLabel,
  parseHeadingLine,
  parseLyricsStructure,
  sectionLabelForLine,
} from '../structure'
import { structureNotes, withEstimatedHeadings } from '../tags'

describe('parseHeadingLine', () => {
  it('英語の見出しを正規化して認識する', () => {
    expect(parseHeadingLine('[Intro]')).toBe('Intro')
    expect(parseHeadingLine('[Verse]')).toBe('Verse')
    expect(parseHeadingLine('[Verse 2]')).toBe('Verse 2')
    expect(parseHeadingLine('[Pre-Chorus]')).toBe('Pre-Chorus')
    expect(parseHeadingLine('[Chorus]')).toBe('Chorus')
    expect(parseHeadingLine('[Bridge]')).toBe('Bridge')
    expect(parseHeadingLine('[Outro]')).toBe('Outro')
    expect(parseHeadingLine('Chorus:')).toBe('Chorus')
  })

  it('日本語の見出しを認識する', () => {
    expect(parseHeadingLine('Aメロ')).toBe('Aメロ')
    expect(parseHeadingLine('Bメロ')).toBe('Bメロ')
    expect(parseHeadingLine('サビ')).toBe('サビ')
    expect(parseHeadingLine('【サビ】')).toBe('サビ')
    expect(parseHeadingLine('サビ2')).toBe('サビ 2')
    expect(parseHeadingLine('間奏')).toBe('間奏')
    expect(parseHeadingLine('イントロ')).toBe('Intro')
  })

  it('歌詞の本文行は見出しとして扱わない', () => {
    expect(parseHeadingLine('サビの前で君が笑った')).toBeNull()
    expect(parseHeadingLine('夜の街を歩いた')).toBeNull()
    expect(parseHeadingLine('')).toBeNull()
  })
})

describe('isChorusLabel', () => {
  it('サビ系ラベルを判定する(Pre-Chorusは含まない)', () => {
    expect(isChorusLabel('Chorus')).toBe(true)
    expect(isChorusLabel('サビ')).toBe(true)
    expect(isChorusLabel('サビ 2')).toBe(true)
    expect(isChorusLabel('Pre-Chorus')).toBe(false)
    expect(isChorusLabel('Verse')).toBe(false)
  })
})

describe('parseLyricsStructure(見出しあり)', () => {
  const lyrics = ['[Verse]', '一行目', '二行目', '', '[Chorus]', 'サビの行', 'サビの行'].join('\n')

  it('明示された構造を読み取る', () => {
    const structure = parseLyricsStructure(lyrics)
    expect(structure.explicit).toBe(true)
    expect(structure.sections).toHaveLength(2)
    expect(structure.sections[0]).toMatchObject({ label: 'Verse', estimated: false, startLine: 1, endLine: 2 })
    expect(structure.sections[1]).toMatchObject({ label: 'Chorus', estimated: false, startLine: 5, endLine: 6 })
    expect(structure.headingLineIndexes).toEqual([0, 4])
  })

  it('行→セクションの対応を返す', () => {
    const structure = parseLyricsStructure(lyrics)
    expect(sectionLabelForLine(structure, 1)).toBe('Verse')
    expect(sectionLabelForLine(structure, 5)).toBe('Chorus')
    expect(sectionLabelForLine(structure, 3)).toBe('') // 空行
  })
})

describe('parseLyricsStructure(見出しなし=推定)', () => {
  it('繰り返しブロックをサビと推定し、推定フラグを立てる', () => {
    const lyrics = ['Aの一行目', 'Aの二行目', '', 'くりかえしの行', 'もうひとつの行', '', 'Bの一行目', 'Bの二行目', '', 'くりかえしの行', 'もうひとつの行'].join('\n')
    const structure = parseLyricsStructure(lyrics)
    expect(structure.explicit).toBe(false)
    expect(structure.sections.every((s) => s.estimated)).toBe(true)
    const chorusSections = findChorusSections(structure)
    expect(chorusSections).toHaveLength(2)
    expect(chorusSections[0].startLine).toBe(3)
    expect(structure.sections[0].label).toBe('Aメロ')
  })

  it('繰り返しが無い場合はA→B→サビの定型で推定する', () => {
    const lyrics = ['一番目のブロック', '', '二番目のブロック', '', '三番目のブロック'].join('\n')
    const structure = parseLyricsStructure(lyrics)
    expect(structure.explicit).toBe(false)
    expect(structure.sections.map((s) => s.label)).toEqual(['Aメロ', 'Bメロ', 'サビ'])
  })

  it('ブロックがひとつだけならVerseとして扱う', () => {
    const structure = parseLyricsStructure('一行だけの歌詞')
    expect(structure.sections).toHaveLength(1)
    expect(structure.sections[0]).toMatchObject({ label: 'Verse', estimated: true })
  })
})

describe('Suno で使われる角かっこの書き方', () => {
  it('指示の付いた見出しを読み取る', () => {
    expect(parseHeadingLine('[Verse 1: soft female vocal]')).toBe('Verse 1')
    expect(parseHeadingLine('[Verse 1 - whisper]')).toBe('Verse 1')
    expect(parseHeadingLine('[Final Chorus]')).toBe('Final Chorus')
    expect(parseHeadingLine('[Post-Chorus]')).toBe('Post-Chorus')
    expect(parseHeadingLine('[Chorus x2]')).toBe('Chorus')
    expect(parseHeadingLine('[Female Verse 2]')).toBe('Verse 2')
    expect(parseHeadingLine('[Refrain]')).toBe('Refrain')
    for (const solo of ['[Guitar Solo]', '[Break]', '[Drop]', '[Build]', '[Instrumental]']) expect(parseHeadingLine(solo)).toBe('間奏')
  })

  it('全角のかっこ・全角の英字・コロンも読む', () => {
    expect(parseHeadingLine('（サビ）')).toBe('サビ')
    expect(parseHeadingLine('［サビ］')).toBe('サビ')
    expect(parseHeadingLine('Ａメロ')).toBe('Aメロ')
    expect(parseHeadingLine('サビ：')).toBe('サビ')
    expect(parseHeadingLine('【1番】')).toBe('1番')
    expect(parseHeadingLine('2番Aメロ')).toBe('Aメロ 2')
    expect(parseHeadingLine('サビ（1番）')).toBe('サビ 1')
  })

  it('知らない言葉でも、角かっこだけの行は歌詞にしない', () => {
    for (const line of ['[Whispered]', '[Rain sounds]', '[静かに]', '[Female Vocal]', '[End]', '[Verse 1][male vocal]']) {
      expect(classifyLine(line).type).not.toBe('lyric')
    }
  })

  it('かっこの無い英語は、見出しと言い切れるものだけ', () => {
    expect(classifyLine('Break').type).toBe('lyric')
    expect(classifyLine('Drop the beat').type).toBe('lyric')
    expect(classifyLine('(oh yeah)').type).toBe('lyric')
    expect(classifyLine('【光】の街').type).toBe('lyric')
  })

  it('見出しと同じ行に歌詞があるときは、歌うところだけを数える', () => {
    const info = classifyLine('[Chorus] 光る街で')
    expect(info.type).toBe('lyric')
    expect(info.heading?.label).toBe('Chorus')
    expect(info.sung).toHaveLength('[Chorus] 光る街で'.length)
    expect(info.sung.trim()).toBe('光る街で')
  })

  it('かっこの閉じ忘れを見つける', () => {
    expect(classifyLine('[Verse 2')).toMatchObject({ type: 'heading', broken: true })
    expect(classifyLine('Chorus]')).toMatchObject({ type: 'heading', broken: true })
    expect(classifyLine('[Verse 2]').broken).toBe(false)
  })

  it('（サビ）と書いた曲でも、サビを見つける', () => {
    const structure = parseLyricsStructure('（Aメロ）\n一\n\n（サビ）\n二')
    expect(findChorusSections(structure)).toHaveLength(1)
    expect(structureNotes(structure).some((n) => n.id === 'no-chorus')).toBe(false)
  })

  it('見出しより前の歌詞も数え落とさない', () => {
    expect(parseLyricsStructure('出だしの行\n[Verse]\n次の行').sections.map((s) => s.label)).toEqual(['冒頭', 'Verse'])
  })

  it('サビのあとは2番に戻ると推定する', () => {
    const chorus = '走れ走れ\n止まるな'
    const text = ['あの日の夢\n遠い声', '近づく足音\n鳴る鐘', chorus, '二度目の朝\n遠い空', '歩く音\n鳴る風', chorus].join('\n\n')
    expect(parseLyricsStructure(text).sections.map((s) => s.label)).toEqual(['Aメロ', 'Bメロ', 'サビ', 'Aメロ 2', 'Bメロ 2', 'サビ 2'])
  })
})

describe('AIの返事や歌詞カードから貼った見出し', () => {
  it.each([
    ['**[Verse 1]**', 'Verse 1'], ['**Verse 1**', 'Verse 1'], ['### サビ', 'サビ'], ['> [Chorus]', 'Chorus'], ['<サビ>', 'サビ'],
    ['《サビ》', 'サビ'], ['■サビ', 'サビ'], ['―サビ―', 'サビ'], ['1サビ', 'サビ 1'], ['コーラス', 'Chorus'], ['プレコーラス', 'Pre-Chorus'],
    ['（間奏 8小節）', '間奏'], ['【Aメロ】（女性ボーカル）', 'Aメロ'],
  ])('%s は見出し', (line, label) => {
    expect(classifyLine(line)).toMatchObject({ type: 'heading', heading: { label } })
  })

  it.each([
    'サビで待ってる', 'コーラスが聞こえる', '《サビで待ってる》', '**光る街**', '- 雨が降る', '★ドロップ★', '【光】の街',
    '歌を歌おう', '作詞 するのは僕だ', 'Music is my life', '#推し活', '2026',
  ])('%s は歌詞のまま', (line) => {
    expect(classifyLine(line).type).toBe('lyric')
  })

  it.each(['【セリフ】', '【語り】', '【男】'])('%s は歌わない指示', (line) => {
    expect(classifyLine(line).type).toBe('direction')
  })

  it.each(['作詞：からすい', '作詞・作曲：からすい', 'Lyrics: Karasui', 'タイトル：夜の歌', '© 2026 karasui', '1.', '※くり返し'])('%s は歌わない行', (line) => {
    expect(classifyLine(line).type).toBe('note')
  })

  it('カウントダウンの数字は歌詞。1行だけの番号は歌わない行', () => {
    expect(classifyLines(['3', '2', '1', '飛べ']).map((l) => l.type)).toEqual(['lyric', 'lyric', 'lyric', 'lyric'])
    expect(classifyLines(['1', '夜の街', '', '2', '朝の街']).map((l) => l.type)).toEqual(['note', 'lyric', 'blank', 'note', 'lyric'])
  })
})

describe('構成の気づき', () => {
  const notes = (text: string) => structureNotes(parseLyricsStructure(text))

  it('見出しを英語にしても、ラップ・楽器・歌い手・くり返しを落とさない', () => {
    const heads = ['【ラップ】', '【ギターソロ】', '【女性サビ】', '【サビ（×2）】', '【Aメロ】（女性ボーカル）']
    const style = notes(heads.map((h) => `${h}\n歌う`).join('\n')).find((n) => n.id === 'headings-style')!
    expect(style.fix?.edits.map((e) => e.text)).toEqual(['[Rap Verse]', '[Guitar Solo]', '[Chorus: female vocal]', '[Chorus x2]', '[Verse: female vocal]'])
  })

  it('英語にすると言葉が落ちる見出しは、変えずに残して知らせる', () => {
    const style = notes('【笛ソロ】\n\n【サビ】\n歌う').find((n) => n.id === 'headings-style')!
    expect(style.fix?.edits.map((e) => e.index)).toEqual([2])
    expect(style.detail).toContain('笛ソロ')
  })

  it('数えていない行を、黙って捨てずに知らせる', () => {
    expect(notes('作詞：からすい\n\n[Verse 1]\n歌う').find((n) => n.id === 'skipped')?.lines).toEqual([0])
  })

  it('英語の見出しがそろっていれば、何も言わない', () => {
    expect(notes('[Intro]\n\n[Verse 1]\n一\n\n[Chorus]\n二\n\n[Guitar Solo]\n\n[Outro]\n三')).toEqual([])
  })

  it('日本語の見出しは、英語の形にそろえられる（歌詞は変えない）', () => {
    const [note] = notes('【1番Aメロ】\n一\n\nサビ\n二\n\n（間奏）\n\n落ちサビ：\n三')
    expect(note.id).toBe('headings-style')
    expect(note.fix?.edits.map((e) => e.text)).toEqual(['[Verse 1]', '[Chorus]', '[Instrumental]', '[Chorus: stripped-down]'])
  })

  it('閉じ忘れは、書いてあったかっこの形で閉じる', () => {
    expect(notes('[Verse 1: soft\n一')[0].fix?.edits).toEqual([{ index: 0, text: '[Verse 1: soft]' }])
    expect(notes('サビ】\n一')[0].fix?.edits).toEqual([{ index: 0, text: '【サビ】' }])
  })

  it('推定した見出しを足しても、歌詞は1文字も変わらない', () => {
    const text = '一\n二\n\n三\n四\n\n五\n六'
    const out = withEstimatedHeadings(parseLyricsStructure(text))
    expect(out).toBe('[Verse 1]\n一\n二\n\n[Pre-Chorus]\n三\n四\n\n[Chorus]\n五\n六')
    expect(withEstimatedHeadings(parseLyricsStructure('[Verse]\n一'))).toBe('[Verse]\n一')
  })
})
