import { describe, expect, it } from 'vitest'

import { analyze } from '../analyze'
import { readNote } from '../fixRoutes'
import { cueGuide } from '../lyrics'
import { createEmptyInput, type ProducerInput } from '../types'

/**
 * 語順・打ち消し・場所の番号の読み取り。
 * どれも、読み違えると「頼んだことの逆」になるか、黙って消えるもの。見つかった文のまま残す。
 */

const make = (aim: string, patch: Partial<ProducerInput> = {}) => analyze({ ...createEmptyInput(), stage: 'make', aim, ...patch })
const fix = (note: string, patch: Partial<ProducerInput> = {}) => analyze({ ...createEmptyInput(), stage: 'fix', note, ...patch })
const style = (aim: string) => make(aim).sheet?.style ?? ''
const exclude = (aim: string) => (make(aim).sheet?.exclude ?? '').split(', ')
const cues = (aim: string) => make(aim).sheet?.cues.map((c) => c.line) ?? []
const unused = (aim: string) => make(aim).unused.flatMap((u) => u.items)
const read = (r: ReturnType<typeof make>, label: string) => r.reading.find((x) => x.label === label)?.value ?? ''

const LYRICS = `[Verse 1]
朝の駅で

[Pre-Chorus]
息を吸って

[Chorus]
走れ走れ

[Verse 2]
夜の道で

[Pre-Chorus]
空を見て

[Chorus]
走れ走れ

[Bridge]
もう一度

[Chorus]
走れ走れ`
const heads = (aim: string, lyrics = LYRICS) => (make(aim, { lyrics }).sheet?.lyrics ?? '').split('\n').filter((l) => l.startsWith('['))

describe('「ボーカルは女性」のように、声の話が先に来る書き方', () => {
  it.each([
    ['ボーカルは女性', 'female vocals'],
    ['ボーカル：女性', 'female vocals'],
    ['声は男性', 'male vocals'],
    ['声は女性でお願いします', 'female vocals'],
    ['歌うのは女性', 'female vocals'],
    ['ボーカルは女の子', 'youthful high-pitched female vocals'],
    ['歌声は男性がいい', 'male vocals'],
    ['声は低めの男性', 'deep low-register male vocals'],
    ['声は高めの女性で', 'soaring high-register female vocals'],
    ['ボーカルは女性のジャズ', 'female vocals'],
    ['BPM128くらいのハウスで、声は低めの男性', 'deep low-register male vocals'],
    ['ボーカルはハスキーな女性', 'raspy husky female vocals'],
    ['父から娘へ贈る歌。ボーカルは女性。最初は静かで、最後のサビで爆発する', 'female vocals'],
    ['息子が父に感謝する歌、声は男性', 'male vocals'],
    ['ボーカルは男性、ジャンルはロック', 'male vocals'],
    ['メインボーカルは女性、コーラスは男性', 'female vocals'],
    ['ボーカルは女性じゃなくて男性', 'male vocals'],
    ['声は女性っぽい男性', 'male vocals'],
    ['女性目線の失恋ソング、声は男性', 'male vocals'],
    ['歌は女性、ハスキーで', 'raspy husky female vocals'],
    ['ボーカルは入れないで', 'instrumental'],
    ['ボーカルは男女ツイン', 'male and female duet vocals'],
  ])('%s', (aim, want) => {
    expect(style(aim).split(', ')).toContain(want)
  })

  it.each(['声が女性に届く歌', '女性に向けて歌う応援歌', 'ボーカルは男性じゃなくてもいい'])('%s は、声を決めずに知らせる', (aim) => {
    expect(style(aim)).not.toMatch(/male/)
    expect(unused(aim).join()).toMatch(/女性|男性/)
  })

  it('使えなかった声の話は、何のことか分かる長さで見せる', () => {
    expect(unused('子どもの声で歌う童謡')).toContain('子どもの声で歌う')
    expect(unused('メインボーカルは女性、コーラスは男性')).toContain('コーラスは男性')
    expect(unused('男性ボーカル、女性コーラス')).toContain('女性コーラス')
    expect(unused('女性の声、ただし高すぎない感じで')).toContain('高すぎない')
  })

  it('女性以外と書かれたら、女性の声を勧めない', () => {
    const r = make('声は女性じゃないほうがいい')
    expect(r.sheet!.exclude).toBe('female vocals')
    expect(r.choices.find((c) => c.field === 'singer')!.options.map((o) => o.value).join()).not.toMatch(/female|duet/)
  })
})

describe('「速くない」を、速い曲と読まない', () => {
  it.each([
    ['テンポは速くないバラード', 'テンポは速くない'], ['テンポは速くないロック', 'テンポは速くない'], ['テンポは遅くないバラード', 'テンポは遅くない'],
    ['テンポは速すぎないで', 'テンポは速すぎない'], ['遅くも速くもない曲', '遅くも速くもない'],
  ])('%s', (aim, left) => {
    expect(style(aim)).not.toMatch(/(fast|slow) tempo/)
    expect(unused(aim)).toContain(left)
  })
  it('プロンプトの欄に日本語で書いても、逆にしない', () => {
    expect(make('', { sunoPrompt: 'ロック、テンポは速くない' }).sheet!.style).not.toContain('fast tempo')
  })
  it('速めの候補を勧めない', () => {
    const { options, reason } = make('テンポは速くないロック').choices.find((c) => c.field === 'bpm')!
    expect(options.some((o) => o.label.includes('速め'))).toBe(false)
    expect(reason).toContain('速くない')
  })
  it('ふつうに書いた速さは、これまでどおり読む', () => {
    expect(style('速い曲')).toContain('fast tempo')
    expect(style('もっと速いとうれしい')).toContain('fast tempo')
    expect(style('テンポはゆっくりのバラード')).toContain('slow tempo')
  })
})

describe('転調してほしくないという話', () => {
  it.each(['転調しないでほしい', 'サビは転調しないほうがいい', '転調したくない', '転調はいらない', '転調なしにしたい', '勝手に転調してしまう', '転調をなくしたい'])('%s', (note) => {
    const r = fix(note)
    expect(readNote(note).ids).toEqual(['key-change-off'])
    expect(r.sheet?.cues.map((c) => c.line).join() ?? '').not.toContain('Key Change')
  })
  it.each(['転調させたい', '転調しない', '転調がうまくいかない'])('%s は、転調させたい話', (note) => expect(readNote(note).ids).toEqual(['key-change']))
  it('歌詞に転調の指示が残っていたら、そこを先に消してもらう', () => {
    expect(JSON.stringify(fix('転調しないでほしい', { lyrics: '[Verse]\nあ\n\n[Final Chorus | Key Change]\nい' }).steps)).toContain('[Final Chorus | Key Change] の行があります')
  })
})

describe('困っていないと書かれたことの、直し方を出さない', () => {
  it.each([
    ['ノイズはないけど、音がこもる', ['muffled']],
    ['音割れはしていないけど、サビが地味', ['weak-chorus']],
    ['ロボットっぽくはないけど、音程がずれる', ['pitch']],
    ['テンポは速くないけど、間奏が長い', ['long-break']],
    ['声はロボットっぽくないけど、滑舌が悪い', []],
    ['速くはないけど、サビが弱い', ['weak-chorus']],
    ['早口ではないけど、歌詞が聞き取れない', ['balance']],
    ['長くはないけど単調', ['monotone']],
    ['転調はないけど、サビが弱い', ['weak-chorus']],
    ['歌詞の読み間違いはないけど、早口すぎる', ['rap']],
    ['似たような曲にはなっていないけど、単調', ['monotone']],
    ['声はロボットっぽくなくて自然だけど、サビが地味', ['weak-chorus']],
  ])('%s', (note, want) => expect(readNote(note).ids).toEqual(want))

  it.each([
    ['ノイズがない音にしたい', 'noise'], ['ノイズが無くならない', 'noise'], ['歌に感情がこもっていない', 'robotic'],
    ['人間味がない', 'robotic'], ['声が聞こえない', 'balance'], ['サビに迫力がない', 'weak-chorus'],
    ['サビが地味じゃない？', 'weak-chorus'], ['テンポが速すぎないか心配', 'tempo'],
  ])('%s は、困りごとのまま', (note, id) => expect(readNote(note).ids).toEqual([id]))

  it('困っていないと読んだことを、画面で伝える', () => {
    const r = fix('ノイズはないけど、音がこもる')
    expect(read(r, '困っていない所')).toBe('ノイズはない')
    expect(JSON.stringify(fix('ノイズはない').steps[0].notes)).toContain('困っていない所と読み取りました')
  })
})

describe('「2番のサビだけ」を、全部のサビに広げない', () => {
  it.each([
    ['2番のAメロだけラップ', '[Verse 2 | rap]'],
    ['2番のサビだけ静かにしたいロック', '[Chorus 2 | soft and quiet]'],
    ['1番のサビだけ静かにする', '[Chorus 1 | soft and quiet]'],
    ['2番のサビからドラムが入る', '[Chorus 2 | drums]'],
    ['2サビからドラムが入る', '[Chorus 2 | drums]'],
    ['2番のサビのあとにギターソロ', '[Instrumental Break | Guitar Solo]'],
    ['3番のサビで転調する', '[Final Chorus | Key Change]'],
  ])('%s', (aim, want) => expect(cues(aim)).toEqual([want]))

  it('2つの場所をまとめて書いても、両方に入れる', () => {
    expect(cues('2番のAメロとBメロだけラップ')).toEqual(['[Verse 2 | rap]', '[Pre-Chorus 2 | rap]'])
    expect(cues('1番と2番のサビは静かで、最後のサビで爆発するバラード')).toEqual(['[Chorus 1 | soft and quiet]', '[Chorus 2 | soft and quiet]', '[Final Chorus | explosive, full band]'])
  })
  it('歌詞があるときは、その番号の見出しだけを変える', () => {
    expect(heads('2番のサビだけ静かにしたいロック').filter((l) => l.startsWith('[Chorus'))).toEqual(['[Chorus]', '[Chorus | soft and quiet]', '[Chorus]'])
    expect(heads('1番のサビだけ静かにする').filter((l) => l.startsWith('[Chorus'))).toEqual(['[Chorus | soft and quiet]', '[Chorus]', '[Chorus]'])
    expect(heads('2番のサビの前だけ静か').filter((l) => l.startsWith('[Pre'))).toEqual(['[Pre-Chorus]', '[Pre-Chorus | soft and quiet]'])
  })
  it('サビ始まりの曲では、頭のサビを1番に数えない', () => {
    const l = '[Chorus]\nあ\n\n[Verse]\nい\n\n[Chorus]\nう\n\n[Verse]\nえ\n\n[Chorus]\nお'
    expect(heads('1番のサビだけ静かにする', l)).toEqual(['[Chorus]', '[Verse]', '[Chorus | soft and quiet]', '[Verse]', '[Chorus]'])
  })
})

describe('「最後のサビの前」を、最後のサビと読まない', () => {
  it.each([
    ['ラスサビ前に一瞬無音になる曲', '[Breakdown | sudden stop, brief silence]'],
    ['ラスサビの前で音が止まるロック', '[Breakdown | sudden stop, brief silence]'],
    ['最後のサビ前で一度静かになるロック', '[Breakdown | soft and quiet]'],
  ])('%s', (aim, want) => {
    expect(cues(aim)).toEqual([want])
    expect(read(make(aim), '流れ')).toContain('最後のサビの前')
  })
  it('最後のサビのすぐ上に1行だけ足し、歌う行は変えない', () => {
    const { lyrics } = make('ラスサビ前に一瞬無音になる曲', { lyrics: LYRICS }).sheet!
    expect(lyrics.replace('[Breakdown | sudden stop, brief silence]\n\n', '').replace('[Breakdown | sudden stop, brief silence]\n', '')).toBe(LYRICS)
    expect(lyrics).toMatch(/\[Breakdown \| sudden stop, brief silence\]\n+\[Chorus\]\n走れ走れ$/)
  })
  it('歌詞が無いときは、見出しと入れ替えずに足すものだと伝える', () => {
    expect(cueGuide(['[Breakdown | soft and quiet]'])).not.toContain('見出しと入れ替えて使います')
    expect(cueGuide(['[Breakdown | soft and quiet]', '[Chorus 2 | drums]'])).toMatch(/見出しと入れ替えて使います。\[Breakdown .+最後のサビの見出しのすぐ上/)
    expect(cueGuide(['[Pre-Chorus | Breakdown]'])).not.toContain('すぐ上')
  })
  it('前と、最後のサビを、別々に読む', () => {
    expect(cues('大サビ前に静かになって、大サビで爆発する')).toEqual(['[Breakdown | soft and quiet]', '[Final Chorus | explosive, full band]'])
  })
})

describe('スタイル欄と「入れない音」', () => {
  it.each(['悲しすぎない別れの歌', 'ジャズっぽいけどジャズじゃない曲', '静かすぎないバラード', 'ポップすぎない大人っぽい曲'])('%s で、同じ言葉を両方に書かない', (aim) => {
    const inStyle = style(aim).split(', ')
    for (const x of exclude(aim).filter(Boolean)) expect(inStyle).not.toContain(x)
  })
  it('「〜すぎない」は入れない音にせず、使っていないと知らせる', () => {
    expect(exclude('静かすぎないバラード')).not.toContain('peaceful')
    expect(unused('静かすぎないバラード')).toContain('静かすぎない')
    expect(unused('悲しすぎない別れの歌')).toContain('悲しすぎない')
  })
  it('外した重なりは、理由を書く', () => {
    expect(make('ジャズっぽいけどジャズじゃない曲').sheet!.excludeNote).toContain('スタイル欄にも書かれているので')
  })
  it.each(['ラップは入れないでほしい、ヒップホップのビートの曲', 'ラップなしのヒップホップ', 'ラップは入れないでほしい'])('%s', (aim) => {
    const r = make(aim)
    expect(r.sheet!.exclude).toMatch(/^rap, spoken word/)
    expect(r.sheet!.excludeNote).toContain('未確認')
    expect(read(r, '入れないもの')).toBe('ラップ')
    expect(r.unused).toEqual([])
  })
  it('一部だけのラップなしは、曲全体に広げない', () => {
    expect(cues('Aメロはラップなし、サビだけラップ')).toEqual(['[Verse | sung, no rap]', '[Chorus | rap]'])
    expect(exclude('Aメロはラップなし、サビだけラップ')).not.toContain('rap')
  })
  it('「〜レス」を、入れないと読む。ほかの言葉の「レス」は拾わない', () => {
    expect(exclude('ドラムレスのアンビエント')).toContain('drums')
    expect(unused('ドラムレスのアンビエント')).toEqual([])
    for (const w of ['コードレスな雰囲気', 'エンドレスな夏の曲']) expect(exclude(w)).toEqual([''])
  })
})

describe('使っていない所の見せ方', () => {
  it('アップテンポを速さに使ったら、使っていないと言わない', () => {
    expect(style('失恋した友だちを励ますアップテンポな曲')).toContain('fast tempo')
    expect(unused('失恋した友だちを励ますアップテンポな曲')).toEqual(['友だち'])
  })
  it.each([
    ['クリスマスに恋人を待つ切ない曲', ['恋人を待つ']],
    ['祖母の四十九日に流したい、やさしい曲', ['祖母の四十九日に流したい']],
    ['悲しい歌詞なのに明るい曲調', []],
    ['ボーカルは男性、ジャンルはロック', []],
  ])('%s を、途中で切らない', (aim, want) => expect(unused(aim)).toEqual(want))
})

describe('残したいと書かれた所', () => {
  it.each([
    ['サビの前の静けさが気に入っているので残したい', 'サビの前の静けさ'],
    ['声は変えたくない。サビが地味', '声'],
    ['残したいのはAメロのピアノです', 'Aメロのピアノ'],
    ['サビのメロディは残したいけど、イントロが長い', 'サビのメロディ'],
  ])('%s', (note, want) => {
    expect(readNote(note).keeps).toEqual([want])
    expect(read(fix(note), '変えたくない所')).toBe(want)
  })
  it('受け取ったことを、手順の中でも伝える', () => {
    expect(JSON.stringify(fix('サビの前の静けさが気に入っているので残したい').steps[0].notes)).toContain('「サビの前の静けさ」は、変えたくない所')
    expect(JSON.stringify(fix('サビのメロディは残したいけど、イントロが長い').steps)).toContain('残したい「サビのメロディ」')
  })
  it('気に入っていない、を残したいと読まない', () => {
    for (const n of ['声が気に入っていない', '何も気に入らない']) expect(readNote(n).keeps).toEqual([])
  })
})

describe('途中から入る楽器と、弾き語り', () => {
  it('ピアノの弾き語りに、アコギを足さない', () => {
    expect(style('ピアノ弾き語り')).toBe('solo piano and vocals')
    const aim = '最初はピアノ弾き語り、途中からバンドが入る'
    expect(style(aim)).not.toMatch(/folk|guitar/)
    expect(cues(aim)).toContain('[Bridge | full band]')
    expect(unused(aim)).toEqual([])
  })
  it('ギターの弾き語りは、これまでどおり', () => {
    expect(style('アコギの弾き語り')).toContain('acoustic folk')
    expect(style('ギターとピアノの弾き語り')).toMatch(/acoustic folk.*grand piano/)
  })
  it('2番から入る楽器を、曲全体の楽器にしない', () => {
    const aim = 'イントロはオルゴールだけ、2番からストリングスが入るバラード'
    expect(style(aim)).not.toContain('strings')
    expect(cues(aim)).toEqual(['[Intro | music box only]', '[Verse 2 | lush strings]'])
  })
})
