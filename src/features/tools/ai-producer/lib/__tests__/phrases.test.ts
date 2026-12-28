import { describe, expect, it } from 'vitest'

import { analyze } from '../analyze'
import { buildConsult } from '../consult'
import { COMMON_TROUBLES, nearTroubles, readNote, TROUBLES } from '../fixRoutes'
import { tempoWish } from '../hints'
import { cleanInput } from '../saved'
import { createEmptyInput, type ProducerInput, type ProducerResult } from '../types'

/**
 * ふだんの日本語で書かれそうな文の試験集。
 * 「似た音の別の言葉を取り違えない」「曲の一部の話を全体に広げない」「使わなかった所を黙って捨てない」を、まとめて確かめる。
 */
const make = (aim: string, rest: Partial<ProducerInput> = {}) => analyze({ ...createEmptyInput(), stage: 'make', aim, ...rest })
const prompt = (sunoPrompt: string) => make('', { sunoPrompt })
const fix = (note: string, rest: Partial<ProducerInput> = {}) => analyze({ ...createEmptyInput(), stage: 'fix', note, ...rest })
const style = (r: ProducerResult) => r.sheet?.style ?? ''
const cues = (r: ProducerResult) => r.sheet?.cues.map((c) => c.line) ?? []
const read = (r: ProducerResult, label: string) => r.reading.find((x) => x.label === label)?.value ?? ''
const left = (r: ProducerResult, kind?: string) => r.unused.filter((u) => !kind || u.kind === kind).flatMap((u) => u.items).join('／')

describe('A. カタカナ語の取り違え', () => {
  it.each([
    ['スラップベースが気持ちいいファンク', 'slap bass'], ['スラップが効いた曲', 'slap bass'],
    ['ハンドクラップで盛り上がる曲', 'handclaps'], ['クラップが入ったR&B', 'handclaps'],
    ['トラップビートの暗い曲', 'trap'], ['トラップ', 'trap'], ['ラッパが鳴り響くマーチ', 'trumpet'], ['バロック調の優雅な曲', 'baroque'],
    ['エモい曲', 'emotional'], ['寂しい夜の曲', 'melancholic'], ['さびしい曲', 'melancholic'], ['サビしい夜の歌', 'melancholic'],
  ])('%s → %s', (aim, tag) => {
    const s = style(make(aim))
    expect(s).toContain(tag)
    expect(s).not.toMatch(/\brap\b/)
    expect(s.split(', ')).not.toContain('rock')
    expect(cues(make(aim)).join()).not.toMatch(/Chorus(?! \| Handclaps)/)
  })

  // 音の話ではない言葉。音の希望として読まず、「使っていない」に出す
  it.each([
    ['ブロックを積む子どもの曲。明るく', 'ブロック'], ['心をアンロックする曲', 'アンロック'], ['ロックダウンの日々を思い出す曲', 'ロックダウン'],
    ['テクノロジーの未来を歌う曲', 'テクノロジー'], ['ファンのための曲', 'ファン'], ['ブルーの空みたいな曲', 'ブルーの空'],
    ['ブルーライトに照らされた夜の曲', 'ブルーライト'], ['夜行バスで聴く切ない曲', '夜行バス'], ['バス停で待つ片思いの曲', 'バス停'],
    ['データベースの歌', 'データベース'], ['ベースボールの応援歌', 'ベースボール'], ['ベースキャンプから登る冒険の曲', 'ベースキャンプ'],
    ['ドラム缶を叩く音から始まる曲', 'ドラム缶'], ['ポップコーンを食べる映画デートの曲', 'ポップコーン'],
    ['メタルフレームの眼鏡をかけた先輩に恋する曲', 'メタルフレーム'], ['ソウルメイトに出会う曲', 'ソウルメイト'],
    ['タイヤがパンクした日の笑える曲', 'パンク'], ['ロックンローラーの一生を描く曲', 'ロックンローラー'], ['スクラップ工場の歌', 'スクラップ'],
    ['フォークリフトの歌', 'フォークリフト'], ['ピアノマンになりたい少年の歌', 'ピアノマン'], ['犬のトラップにかかった話', 'トラップ'],
  ])('%s：「%s」を音の希望と読まない', (aim, word) => {
    const r = make(aim)
    expect(read(r, 'ジャンル')).toBe('')
    expect(read(r, '楽器')).toBe('')
    expect(style(r)).not.toMatch(/rock|techno|funk|blues|bass|drum|pop|metal|soul|punk|folk|piano|trap/)
    expect(left(r, 'word')).toContain(word)
  })

  it('楽器の名前の一部を、別の場面と読まない', () => {
    expect(read(make('トランペットが目立つジャズ'), '場面')).toBe('')
    expect(read(make('ペットと過ごす朝の曲'), '場面')).toContain('動物')
  })
})

describe('B. 声の読み取り', () => {
  it.each([
    ['彼女に贈る歌を、男の声で', '男性'], ['女性ボーカルではなく男性', '男性'], ['女性より男性がいい', '男性'], ['おじさんの渋い声でブルース', '男性'],
    ['女性目線の失恋ソング。男性ボーカル', '男性'], ['ささやくような女性の声のバラード', '女性'],
  ])('%s → %s', (aim, who) => {
    const s = style(make(aim))
    expect(s).toMatch(who === '男性' ? /(^|[ ,])male vocals/ : /female vocals/)
    if (who === '男性') expect(s).not.toContain('female')
  })
  it.each(['少女漫画みたいな恋の歌', '男の子に向けた応援歌', '男女どちらでもいいバラード', '男子高校生に人気が出そうなロック'])('%s：声は決めない', (aim) => {
    expect(style(make(aim))).not.toMatch(/vocals/)
  })
  it('ラップの声は、だれのラップかも伝える', () => {
    expect(style(make('女性ラッパーのクールなヒップホップ'))).toContain('female rap vocals')
    expect(style(make('男のラップと女性ボーカルの曲'))).toContain('male rap verses, female sung vocals')
  })
  it('声の感じも伝える', () => {
    expect(style(make('ささやくような女性の声のバラード'))).toContain('breathy')
    expect(style(make('シャウトするロック'))).toContain('shouted')
    expect(style(make('つぶやくような歌'))).toContain('breathy')
  })
})

describe('C. 曲の途中で変わる話', () => {
  it('最初は静かで、最後のサビで爆発するロック', () => {
    const r = make('最初は静かで、最後のサビで爆発するロック')
    expect(style(r)).toMatch(/^rock/)
    expect(style(r)).not.toMatch(/peaceful|chill/)
    expect(style(r)).toContain('quiet opening building to an explosive final chorus')
    expect(cues(r)).toEqual(['[Intro | soft and quiet]', '[Verse 1 | soft and quiet]', '[Final Chorus | explosive, full band]'])
  })
  it('歌詞があれば、その見出しに入れる。書かれた行は1つも変えない', () => {
    const lyrics = '[Verse]\n夜の駅\n\n[Chorus]\n走れ\n\n[Verse]\n朝の道\n\n[Chorus]\n走れ'
    const out = make('最初は静かで、最後のサビで爆発するロック', { lyrics }).sheet!.lyrics
    expect(out.match(/explosive/g)).toHaveLength(1)
    expect(out.lastIndexOf('explosive')).toBeGreaterThan(out.indexOf('朝の道'))
    expect(out.split('\n').filter((l) => l && !l.startsWith('['))).toEqual(['夜の駅', '走れ', '朝の道', '走れ'])
  })
  it.each([
    ['切ないけど、最後は温かくなる', ['[Final Chorus | warm and cozy]'], 'melancholic'],
    ['最後だけ転調するバラード', ['[Final Chorus | Key Change]'], 'ballad'],
    ['間奏にギターソロを入れたロック', ['[Instrumental Break | Guitar Solo]'], 'rock'],
    ['静かな曲。ただしサビだけは派手に', ['[Chorus | bigger, fuller sound]'], 'peaceful'],
    ['前半はジャズ、後半はロック', ['[Verse 1 | jazz]', '[Verse 2 | rock]', '[Final Chorus | rock]'], 'jazz in the first half'],
    ['サビだけロックになる民謡', ['[Chorus | rock]'], 'folk song'],
    ['イントロは静かなピアノ、後半はEDM', ['[Intro | soft and quiet, grand piano]', '[Verse 2 | EDM festival anthem]', '[Final Chorus | EDM festival anthem]'], 'in the second half'],
  ])('%s', (aim, want, tag) => {
    const r = make(aim)
    expect(cues(r)).toEqual(want)
    expect(style(r)).toContain(tag)
    expect(r.unused).toEqual([])
  })
  it('だんだん速くなる', () => {
    expect(style(make('だんだん速くなるロック'))).toContain('gradually accelerating tempo')
  })
  it('曲の場所の話ではない「最初」「最後」「途中」は、流れと読まない', () => {
    for (const aim of ['最初のデートを思い出す甘い曲', '人生の最後に聴きたい穏やかな曲', '旅の途中で見た海の曲', '夏の終わりの切ない恋の歌']) {
      expect(read(make(aim), '流れ'), aim).toBe('')
    }
  })
  it('プロンプト欄に日本語で書いても、同じように分ける', () => {
    const r = prompt('最初は静かで、最後のサビで爆発するロック、女性ボーカル')
    expect(style(r)).not.toContain('peaceful')
    expect(cues(r)).toContain('[Final Chorus | explosive, full band]')
  })
})

describe('D. 場面・ジャンル。使わなかった所は必ず見せる', () => {
  it.each([
    ['結婚式で流す感動的な曲', '場面', '結婚式', 'emotional'], ['運動会で流れそうな元気な曲', '場面', '運動会', 'uplifting'],
    ['子ども向けの楽しい歌', '場面', '子ども', 'playful'], ['雨の日のカフェで流れるボサノバ', '場面', 'カフェ', 'bossa nova'],
    ['ホラーっぽい不気味な曲', '場面', 'ホラー', 'dark'], ['眠れる曲', '場面', '眠る前', 'peaceful'], ['作業用BGM', '場面', 'BGM', 'chill'],
    ['8ビットのゲーム音楽', 'ジャンル', 'チップチューン', 'chiptune'], ['洋楽みたいな女性ボーカルのR&B', '音の作り', '洋楽', 'R&B, female vocals'],
  ])('%s', (aim, label, value, tag) => {
    const r = make(aim)
    expect(read(r, label)).toContain(value)
    expect(style(r)).toContain(tag)
    expect(r.unused).toEqual([])
  })
  it('和風ロックは、ロックのまま和の音を足す', () => {
    expect(style(make('和風ロック'))).toMatch(/^rock, Japanese traditional influence/)
    const s = style(make('和風ロック。三味線と尺八'))
    for (const w of ['rock', 'shamisen', 'shakuhachi']) expect(s).toContain(w)
  })
  it.each([
    ['「君の名は。」みたいな疾走感のあるバンド曲', '君の名は。'], ['君の名は。みたいな疾走感のあるバンド曲', '君の名は。'],
    ['YOASOBIみたいな疾走感のある曲', 'YOASOBI'], ['「夜に駆ける」みたいな切ない曲', '夜に駆ける'],
  ])('%s：名前は使わず、使わなかったと伝える', (aim, name) => {
    const r = make(aim)
    expect(left(r, 'name')).toBe(name)
    expect(style(r)).not.toContain(name)
    expect(style(r)).toMatch(/energetic|melancholic/)
    expect(read(r, '場面')).toBe('')
  })
  it('たとえに使った言葉のあとも、黙って消さない', () => {
    expect(left(make('ミュージカルみたいに語りから歌になる'))).toContain('語りから歌になる')
    expect(style(make('スカっぽいリズムで元気な歌'))).toContain('ska')
    expect(left(make('スカートが揺れる恋の歌'))).toContain('スカート')
  })
  it('読めなかった形容も、黙って消さない', () => {
    expect(left(make('ぎらぎらしたテクノ'))).toContain('ぎらぎら')
    expect(left(make('楽しい、明るい、切ない、壮大な曲'), 'over')).toContain('壮大')
    expect(style(make('うるさくないロック'))).toContain('restrained')
    expect(style(make('うるさくないロック'))).not.toContain('high-energy')
  })
  it('しぼった言葉も、書かれたままの形で見せる', () => {
    const over = left(make('疾走感があって、楽しくて切なくて壮大なロック'), 'over')
    expect(over).toContain('切なくて')
    expect(over).not.toContain('ほろ苦い')
  })
  it('全部読めた文には、「使っていない」を出さない', () => {
    for (const aim of ['女性ボーカルの切ないバラード', 'アコギ一本の弾き語り。男の人の優しい声', 'おまかせで、かっこいい曲']) expect(make(aim).unused, aim).toEqual([])
  })
})

describe('F. 同じ言葉を2回並べない', () => {
  it.each([
    'スラップベース、スラップ、ファンク', 'バロック、チェンバロ、ハンドクラップ', 'トラップビート、女性ボーカル', '和風ロック、三味線、女性ボーカル',
    'funk, slap bass, slap bass, 105 BPM', 'ピアノ、グランドピアノ、バラード',
  ])('%s', (p) => {
    for (const r of [prompt(p), make('スラップベースのファンク、ピアノ', { sunoPrompt: p })]) {
      const parts = style(r).toLowerCase().split(', ')
      expect(new Set(parts).size, style(r)).toBe(parts.length)
    }
  })
})

describe('E. 困りごとの読み取り', () => {
  const SAID: [string, string[]][] = [
    ['声がロボットみたい', ['robotic']], ['なんか安っぽい', ['cheap']], ['音がガサガサする', ['noise']], ['ノイズが入る', ['noise']],
    ['英語の発音がカタカナっぽい', ['english']], ['ラップになってしまった', ['rap']], ['歌詞を飛ばされた', ['skipped']],
    ['同じ所を何回も繰り返す', ['repeats']], ['思ってたジャンルと違う', ['genre-off']], ['静かに終わってほしい', ['soft-ending']],
    ['最後のサビで転調してほしい', ['key-change']], ['テンポが速すぎる', ['tempo']], ['テンポが遅すぎる', ['tempo']], ['間奏が長い', ['long-break']],
    // ここから下は、自分で集めた言い方
    ['ボーカルが人間っぽくない', ['robotic']], ['AIっぽい声になる', ['robotic']], ['伴奏がしょぼい', ['cheap']], ['全体的に音がスカスカ', ['cheap']],
    ['曲の途中でザザッと音が入る', ['noise']], ['シャリシャリした音が気になる', ['noise']], ['Loveの発音がラブになってる', ['english']],
    ['早口すぎて聞き取れない', ['rap']], ['2番の歌詞が抜ける', ['skipped']], ['Bメロを飛ばしてサビに行く', ['skipped']], ['同じサビが3回も続く', ['repeats']],
    ['サビを2回連続で歌ってしまう', ['repeats']], ['ジャズにしたのにロックになる', ['genre-off']], ['ポップスを指定したのに演歌みたいになった', ['genre-off']],
    ['最後はフェードアウトがいい', ['soft-ending']], ['終わり方をしんみりさせたい', ['soft-ending']], ['最後のサビだけキーを上げたい', ['key-change']],
    ['もっとゆっくりにしたい', ['tempo']], ['BPM120って書いたのに速い', ['tempo']], ['曲がもっさりしている', ['tempo']],
    ['歌がない部分が長い', ['long-break']], ['ギターソロがいつまでも続く', ['long-break']], ['声が、毎回変わる', ['voice-changes']],
    ['転調が不自然', []], ['なんか違う', []], ['キーが高くて歌えない', []],
  ]
  it.each(SAID)('%s', (said, ids) => {
    const r = readNote(said)
    expect(r.ids).toEqual(ids)
    expect(r.unread).toEqual(ids.length > 0 ? [] : [said])
  })

  it('曲に合わせた一言を添える', () => {
    const notes = (note: string, sunoPrompt: string, lyrics = '') => fix(note, { sunoPrompt, lyrics }).steps[0].notes!.join()
    expect(notes('テンポが速すぎる', 'rock, 170 BPM, male vocals')).toContain('155〜160')
    expect(notes('テンポが遅すぎる', 'rock, 100 BPM, male vocals')).toContain('110〜115')
    expect(notes('ノイズが入る', 'lo-fi hip hop, vinyl crackle, 75 BPM')).toContain('「vinyl crackle」')
    expect(notes('声がロボットみたい', 'J-pop, vocaloid style, female vocals')).toContain('vocaloid')
    expect(notes('間奏が長い', 'rock, male vocals', '[Verse]\n夜の駅\n\n[Guitar Solo]\n\n[Chorus]\n走れ')).toContain('[Guitar Solo]')
    expect(tempoWish('もっとゆっくりにしたい')).toBe('slower')
  })
  it('当てはまる所が無ければ、一言は足さない', () => {
    const notes = fix('ノイズが入る', { sunoPrompt: 'rock, male vocals, 120 BPM' }).steps[0].notes ?? []
    expect(notes.join()).not.toMatch(/スタイル欄に「/)
  })

  it('静かなバラードの「サビが地味」に、激しい言葉を足さない', () => {
    const quiet = fix('', { troubles: ['weak-chorus'], sunoPrompt: 'バラード、静かなピアノ、女性ボーカル、70 BPM' }).sheet!
    expect(quiet.style).not.toMatch(/explosive/)
    expect(quiet.style).toContain('emotional chorus')
    const rock = fix('', { troubles: ['weak-chorus'], sunoPrompt: 'rock, energetic, male vocals, 160 BPM' }).sheet!
    expect(rock.style).toContain('explosive chorus')
    for (const p of ['バラード', '童謡、明るい', 'lo-fi hip hop, chill', 'ジャズ、おしゃれ', 'アンビエント']) {
      const { style: s, exclude } = fix('', { troubles: ['weak-chorus'], sunoPrompt: `${p}、女性ボーカル` }).sheet!
      expect(/explosive/.test(s) && /heavy drums|loud drums|drums/.test(exclude), `${p}: ${s} / ${exclude}`).toBe(false)
    }
  })
  it('ざらつきを消したいときに、ざらついた音を足さない', () => {
    const { style: s, exclude } = fix('ノイズが入る', { sunoPrompt: 'ローファイ、女性ボーカル' }).sheet!
    expect(s).not.toContain('vinyl crackle')
    expect(exclude).toContain('tape hiss')
  })
})

describe('読めなかった困りごとは、近い札から選んでもらう', () => {
  it('2〜4個を出す。もう選んである札は出さない', () => {
    for (const note of ['なんか垢抜けない', '出だしがダサい', '歌い方が淡々としている', 'リズムにノリがない', '日本語なのに外国人っぽい', 'しっくりこない', '高音がきつい']) {
      const near = nearTroubles(note)
      expect(near.length, note).toBeGreaterThanOrEqual(2)
      expect(near.length, note).toBeLessThanOrEqual(4)
      expect(new Set(near.map((t) => t.id)).size).toBe(near.length)
    }
    expect(nearTroubles('なんか垢抜けない', ['vibe']).map((t) => t.id)).not.toContain('vibe')
    expect(nearTroubles('歌い方が淡々としている').map((t) => t.id)).toContain('robotic')
  })
  it('選んだら、直し方が出て、同じ文では聞き返さない。相談文には残す', () => {
    const first = fix('なんか垢抜けない')
    const near = first.steps[0].near![0]
    const input = { ...createEmptyInput(), stage: 'fix' as const, note: 'なんか垢抜けない', troubles: [near.id], noteAnswered: near.for }
    const next = analyze(input)
    expect(next.steps[0].id).toBe(`trouble-${near.id}`)
    expect(next.steps.some((s) => s.id === 'note-unmatched')).toBe(false)
    expect(buildConsult(input, next)).toContain('なんか垢抜けない')
  })
  it('2つ読めなければ、1つずつ聞く', () => {
    const r = fix('出だしがダサい。リズムにノリがない')
    const step = r.steps.find((s) => s.id === 'note-unmatched')!
    expect(step.title).toContain('出だしがダサい')
    expect(step.notes!.join()).toContain('リズムにノリがない')
    const next = fix('出だしがダサい。リズムにノリがない', { troubles: ['long-intro'], noteAnswered: step.near![0].for })
    expect(next.steps.find((s) => s.id === 'note-unmatched')!.title).toContain('リズムにノリがない')
  })
  it('古い下書きには無い項目でも、落ちない', () => {
    expect(cleanInput({ note: 'x' }).noteAnswered).toBe('')
    expect(cleanInput({ noteAnswered: 3 }).noteAnswered).toBe('')
  })
})

describe('困りごとの札', () => {
  it('はじめに見せる札は、本当にある札だけ。id は重ならない', () => {
    const ids = TROUBLES.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of COMMON_TROUBLES) expect(ids).toContain(id)
  })
  it('直ると約束しない', () => {
    expect(JSON.stringify(TROUBLES)).not.toMatch(/必ず直|確実に|絶対に|直ります/)
  })
})

describe('G. 「〜したくない」「あまり〜ない」を、逆に読まない', () => {
  it.each([
    ['暗くしたくないR&B', 'dark'], ['暗いのは嫌だけど、しっとりしたバラード', 'dark'], ['激しくしたくないロック', 'energetic'],
    ['悲しい感じにはしたくない卒業ソング', 'melancholic'], ['静かにしたくない夜の曲', 'peaceful'],
  ])('%s → %s は入れない音へ', (aim, tag) => {
    const r = make(aim)
    expect(style(r)).not.toContain(tag)
    expect(r.sheet?.exclude ?? '').toContain(tag)
  })
  it.each([
    ['おしゃれなR&B。あんまり暗くしたくない', 'dark', 'あんまり暗くしたくない'], ['あまり暗くしたくないバラード', 'dark', 'あまり暗くしたくない'],
    ['おしゃれにしすぎたくないシティポップ', 'sleek', 'おしゃれにしすぎたくない'], ['切なくなりすぎてほしくない別れの歌', 'bittersweet', '切なくなりすぎてほしくない'],
  ])('%s → 少しならよいので、どちらの欄にも入れず、見せる', (aim, tag, shown) => {
    const r = make(aim)
    expect(style(r)).not.toContain(tag)
    expect(r.sheet?.exclude ?? '').not.toContain(tag)
    expect(left(r)).toContain(shown)
  })
  it('激しくしたくないロックに、driving や high-energy を足さない', () => {
    expect(style(make('激しくしたくないロック'))).not.toMatch(/driving|high-energy|fast/)
  })
  it('「〜のが好き」を、恋の曲と読まない', () => {
    expect(style(make('激しいのが好き。ロックで'))).not.toContain('romantic')
    expect(style(make('君のことが好きで、眠れない夜の歌'))).toContain('romantic')
  })
  it('言葉の切れはしを見せない', () => {
    expect(left(make('ゲームのラスボス戦みたいな激しい曲。オーケストラとメタルを混ぜて'))).toBe('')
    expect(left(make('演歌とEDMを混ぜた変な曲が作りたい'))).toBe('')
    expect(style(make('高速ボカロ曲。早口で'))).toContain('rapid-fire vocals')
    expect(style(make('しっとりしたバラード'))).toContain('mellow')
  })
  it.each([
    ['サビに入る前に勝手に終わっちゃう', ['too-short']], ['声が途中で別の人に変わる', ['second-half']], ['もっとプロっぽい音にしたい', ['cheap']],
    ['3分で終わらせたいのに5分になる', ['too-long']], ['曲が長すぎるので短くしたい', ['too-long']], ['短くまとめたい', ['too-long']],
    ['YouTubeに上げたら音が小さかった', ['quiet']], ['他の人の曲より小さく聞こえる', ['quiet']],
    ['ギターの音が小さい', ['balance']], ['歌声の音量が小さい', ['balance']], ['歌がない部分が長い', ['long-break']], ['もっと長くしたい', ['too-short']],
  ])('困りごと：%s', (note, ids) => {
    const r = readNote(note)
    expect(r.ids).toEqual(ids)
    expect(r.unread).toEqual([])
  })
})
