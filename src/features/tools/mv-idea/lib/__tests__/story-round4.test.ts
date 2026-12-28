import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts, readSong } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

/**
 * 4回目の仕上げで見つかった読み違い。
 * その文だけでなく、同じ種類の言い方（複合の助詞・かなの混ざった名詞・AとBのあいだ・もう一人の自分・受け身・年れい）ごとに確かめる。
 */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string): MvIdeaInput => ({ ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video' })
const read = (d: string) => readSong(song(d))
const gist = (d: string) => read(d).story?.gist ?? ''
const peak = (d: string) => read(d).story?.steps.find((s) => s.role === 'peak')?.text ?? ''
const steps = (d: string) => (read(d).story?.steps ?? []).map((s) => s.text)
const plans = (d: string) => { const input = song(d); return generateConcepts(input, CONTEXT).concepts.map((c) => expandConcept(input, CONTEXT, c)) }
const english = (d: string) => plans(d).flatMap((p) => [...p.shots.flatMap((s) => [s.imagePrompt, s.videoPrompt]), ...(p.generations ?? []).map((g) => g.prompt), ...(p.references ?? []).map((r) => r.prompt)]).join('\n')
const JA = /[ぁ-んァ-ヶ一-龯々]/

describe('運営者が見つけた5つの読み違い', () => {
  it('「〜をめぐって」は助詞の仲間。していることは「かけひき」', () => {
    const d = '水の都で、女探偵が仮面の怪盗と宝石をめぐってかけひきする。最後に怪盗は仮面を外す'
    expect(gist(d)).toBe('女探偵が水の都で怪盗と宝石をめぐってかけひきし、最後は怪盗が仮面を外す')
    const en = english(d)
    expect(en).toContain('the female detective')
    expect(en).toContain('over the jewel')
    expect(en).not.toMatch(JA)
  })
  it('車を運転する「女の子」は、小さな子どもにしない', () => {
    const en = english('夜の高速道路を、ひとりで車を走らせる女の子')
    expect(en).toContain('the young woman')
    expect(en).not.toMatch(/little girl/)
    expect(en).not.toMatch(JA)
  })
  it('「落ちこぼれ」を途中で切らない', () => {
    const d = '落ちこぼれのパイロットが、嵐を抜けて雲の上に出る'
    expect(gist(d)).toMatch(/^落ちこぼれのパイロットが/)
    expect(english(d)).toContain('the washed-out pilot')
    expect(english(d)).not.toMatch(JA)
  })
  it('「夢と現実のあいだの白い部屋」が場所、「もう一人の自分」が相手', () => {
    const d = '夢と現実のあいだの白い部屋で、もう一人の自分と向き合う'
    expect(gist(d)).toBe('主人公が夢と現実のあいだの白い部屋でもう一人の自分と向き合う')
    const en = english(d)
    expect(en).toContain('the white room between dreams and reality')
    expect(en).toContain('another self')
    expect(en).not.toMatch(JA)
  })
  it('名前を呼ぶのは、来なかった恋人。主人公は、呼ばれてふり返る', () => {
    const d = '来なかった恋人を、駅前のツリーの下で待ち続ける。雪が降りはじめて、後ろから名前を呼ばれる'
    expect(steps(d).at(-1)).toBe('主人公が、後ろから恋人に名前を呼ばれて、ふり返る')
    expect(steps(d).join()).not.toMatch(/主人公が、名前を呼ぶ/)
    const en = english(d)
    expect(en).toMatch(/hears the lover who never came call their name from behind and turns around/)
    expect(en).toContain('the snow begins to fall')
    expect(en).not.toMatch(JA)
  })
  it('自分の名前は、その人の名前', () => {
    expect(english('ロボットが、自分の名前を見つける')).toContain('its own name')
    expect(english('少女が、自分の名前を思い出す')).toContain('her own name')
  })
})

describe('同じ種類の、ほかの言い方', () => {
  it.each([
    ['最後の夏をかけて、ピッチャーが腕を振る', 'ピッチャーが最後の夏をかけて腕を振る', 'with the last summer at stake'],
    ['軽音部の四人が、解散をかけて最後のステージに立つ', '軽音部の四人が解散をかけて最後のステージに立つ', 'at stake'],
    ['宝の地図をめぐって、海賊たちが争う', '海賊たちが宝の地図をめぐって争う', 'fights over the treasure map'],
    ['夕日を背に、二人の侍が向かい合う', '二人の侍が夕日を背に向かい合う', 'the setting sun behind them'],
    ['たいまつを手に、少女が洞窟の奥へ進む', '少女がたいまつを手に洞窟の奥へ進む', 'with the torch in hand'],
    ['思い出をメロディーにのせて、祖母に届ける', '主人公が思い出をメロディーにのせて祖母に届ける', 'carried on the melody'],
    ['子どもたちに囲まれて、ピエロが風船をふくらませる', 'ピエロが子どもたちに囲まれて風船をふくらませる', 'surrounded by the group of children'],
    ['月明かりに照らされて、狼が遠吠えする', '狼が月明かりに照らされて遠吠えする', 'lit by the moonlight'],
  ])('複合の助詞：%s', (d, want, en) => {
    expect(gist(d)).toBe(want)
    expect(english(d)).toContain(en)
    expect(english(d)).not.toMatch(JA)
  })
  it('同じ形でも、動きなら動きとして読む', () => {
    expect(peak('少年が、水をかけて火を消す')).toMatch(/水をかけ/)
    expect(peak('旅人が、世界をめぐって歌を集める')).toMatch(/世界をめぐ/)
  })
  it.each([
    ['引きこもりの少年が、窓ごしに月と話す', 'the reclusive boy'],
    ['泣き虫の勇者が、魔王に立ち向かう', 'the hero who cries easily'],
    ['とんがり帽子の魔法使いが、忘れ物を届けに来る', 'the pointed-hat wizard'],
    ['怖がりのおばけが、人間の子どもと友だちになる', 'the timid ghost makes friends with the human child'],
    ['ならず者たちが、酒場であばれる', 'the group of ruffians'],
  ])('かなの混ざった名詞：%s', (d, en) => expect(english(d)).toContain(en))
  it.each([
    ['生と死のはざまで、亡き母に会う', '生と死のはざま', 'between life and death'],
    ['昼と夜の境目で、影の男に手をつかまれる', '昼と夜の境目', 'between day and night'],
  ])('AとBのあいだ：%s', (d, place, en) => {
    expect(gist(d)).toContain(place)
    expect(english(d)).toContain(en)
  })
  it.each([
    ['雨の夜、別れた彼女に後ろから声をかけられる', '彼女が、後ろから主人公に声をかける'],
    ['先生に名前を呼ばれて、教室を飛び出す', '主人公が、先生に名前を呼ばれて、ふり返る'],
    ['卒業式の日、好きだった先輩にボタンを渡される', '卒業式の日、先輩が、ボタンを主人公に渡す'],
    ['雨宿りの軒下で、知らない人に傘を差し出される', '知らない人が、傘を主人公に差し出す'],
    ['剣と魔法の世界で、見習い騎士がドラゴンに認められる', 'ドラゴンが、騎士を認める'],
    ['鏡に映った自分に、背中を押される', '鏡に映った自分が、主人公の背中を、そっと押す'],
  ])('受け身は、した人とされた人を取りちがえない：%s', (d, want) => expect(peak(d)).toBe(want))
  it('何をされたかが説明の中に書いてあれば、その場面も見せる', () => {
    expect(steps('財布を盗まれた青年が、泥棒を追いかける')).toEqual(['青年が、財布を盗まれる', '青年が、泥棒を追いかける'])
    expect(english('財布を盗まれた青年が、泥棒を追いかける')).toContain('has his wallet stolen')
    expect(steps('バンドを追い出されたギタリストが、路上で弾きつづける')[0]).toBe('ギタリストが、バンドを追い出される')
  })
  it.each([
    ['町の本屋で働く女の子が、手紙を書く', 'the young woman'],
    ['居酒屋でビールを飲む男の子', 'the young man'],
  ])('大人のことをする人は、大人にする：%s', (d, en) => {
    expect(english(d)).toContain(en)
    expect(english(d)).not.toMatch(/little (girl|boy)|the (girl|boy)\b/)
  })
  it('幼いと書いてあれば、小さな子どものまま', () => {
    expect(english('幼い女の子が、雪の中で母を待つ')).toContain('the little girl')
    expect(english('雨の日のカフェで本を読む女の子')).not.toContain('little girl')
  })
  it('していないこと・夢の中のことを、本当のできごとにしない', () => {
    expect(steps('彼女に渡すはずだった指輪を、海に投げる')).toEqual(['主人公が、彼女に渡すはずだった指輪を海に投げる'])
    expect(steps('だれかに追いかけられる夢を、毎晩見る')).toEqual(['主人公が、だれかに追いかけられる夢を毎晩見る'])
  })
})

describe('自分で書いて試して見つけた読み違い', () => {
  it('「三日もう一度」を「三日む」と読まない。組の1人だけが動くときは、その1人にする', () => {
    const d = 'うさぎとかめが、もう一度競走する。最後はかめがうさぎを待つ'
    expect(gist(d)).toBe('うさぎとかめがもう一度競走し、最後はかめがうさぎを待つ')
    expect(gist('うさぎとかめが、三日もう一度競走する')).not.toContain('三日み')
  })
  it('「花屋を開く」の花屋は、店のこと。人としての花屋はそのまま', () => {
    expect(english('魔王が、花屋を開く')).toContain('opens the flower shop')
    expect(plans('魔王が、花屋を開く')[0].references?.some((r) => r.id === 'other')).toBe(false)
    expect(english('花屋が、少女に花を渡す')).toContain('the florist gives the flowers to the girl')
  })
  it('していないことは、動きのうしろに添える', () => {
    expect(english('少女が、傘をささずに歩く')).toContain('walks, without holding up an umbrella')
    expect(english('少女が、だれにも言わずに町を出る')).toContain('leaves the town without telling anyone')
  })
  it('立ち上がる・外へ出る・うめる・演奏を続ける', () => {
    expect(english('ボクサーが、もう一度立ち上がる')).toContain('stands up once more')
    expect(english('男が、外へ出る')).toContain('goes outside')
    expect(english('宇宙飛行士が、手紙を砂にうめる')).toContain('buries the letter in the sand')
    expect(english('バンドが、停電の中で演奏を続ける')).toContain('keeps playing')
  })
  it('かなで始まる仕事の名前を、「師」だけに切らない', () => {
    expect(gist('からくり師が、海で時計を直す')).toBe('からくり師が海で時計を直す')
    expect(gist('町のあめ細工職人が、子どもに龍をわたす')).toContain('あめ細工職人')
  })
  it('電話ボックスは場所。スマホを出さない', () => {
    const p = plans('少女が、電話ボックスで受話器を置く')
    expect(JSON.stringify(p)).not.toContain('スマホ')
    expect(p[0].references?.map((r) => r.name)).toContain('電話ボックス')
  })
})
