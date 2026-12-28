import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts, readSong } from '../generate'
import { tellsMotion } from '../story/advice'
import { classOf, negative } from '../story/inflect'
import { romaji } from '../story/romaji'
import { KNOWN_VERBS } from '../story/verbs'
import { createEmptyInput, type MvIdeaInput } from '../types'

/**
 * 別の担当の「確かめ」で見つかった読み違い。書かれた例文を、そのまま試験にしている。
 * 言い方を1つ直すたびに、ほかの言い方がこわれていないかを、ここで見る。
 */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string): MvIdeaInput => ({ ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video' })
const gist = (d: string) => readSong(song(d)).story?.gist ?? null
const steps = (d: string) => (readSong(song(d)).story?.steps ?? []).map((s) => s.text)
const unused = (d: string) => readSong(song(d)).unused ?? []
const plans = (d: string) => {
  const input = song(d)
  return generateConcepts(input, CONTEXT).concepts.map((c) => ({ concept: c, shots: expandConcept(input, CONTEXT, c).shots }))
}
const lastShots = (d: string) => plans(d).map((p) => p.shots[p.shots.length - 1])
/** その文を見せているカットの英語 */
const english = (d: string, ja: string) => plans(d).flatMap((p) => p.shots).find((s) => s.scene.replace(/^見せ場: /, '').startsWith(ja))?.videoPrompt ?? ''

describe('打ち消しの続き方で止まらない（V01）', () => {
  it('辞書の全部の動詞 ×「ない・ないで・なくて・なくなって・ずに」', () => {
    const odd: string[] = []
    for (const plain of KNOWN_VERBS) {
      const stem = negative(plain).replace(/ない$/, '')
      const forms = ['ない', 'ないで', 'なくて', 'なくなって', 'なくなる'].map((x) => `${stem}${x}`)
      forms.push(plain.endsWith('する') ? `${plain.slice(0, -2)}せずに` : `${stem}ずに`)
      // 「渡せずに」。できない、の形
      if (classOf(plain) === 'godan') {
        const can = `${plain.slice(0, -1)}${'えけげせてねべめれ'['うくぐすつぬぶむる'.indexOf(plain.slice(-1))]}`
        forms.push(`${can}ずに`, `${can}ないで`, `${can}なくて`, `${can}なくなって`)
      }
      for (const form of forms) {
        const text = `少年が、駅で${form}帰る。最後は少女が笑う`
        try {
          const r = readSong(song(text))
          // 受け止めて話なしにもどした場合も、読めていないことに変わりはない
          if (r.missing.some((m) => m.includes('読み取れませんでした'))) odd.push(text)
          if (/ずにまま|undefined/.test(r.story?.gist ?? '')) odd.push(`${text} → ${r.story?.gist}`)
        } catch (e) { odd.push(`${text} !! ${String(e)}`) }
      }
    }
    expect(odd).toEqual([])
  }, 60_000)

  it('「渡せずに・渡せないで・渡せなくて」は、どれも同じ読み方', () => {
    for (const x of ['渡せずに', '渡せないで', '渡せなくて']) {
      expect(gist(`後輩が先輩に花束を${x}帰る。最後は屋上でひとり泣く`), x).toBe('後輩が先輩に花束を渡せず、帰り、最後は屋上で泣く')
    }
    expect(steps('少年が、泣きながら海に手紙を流す。渡せずにいた手紙')).toEqual(['少年が、泣きながら海に手紙を流す', '少年が、手紙を渡せないまま、立ちつくす'])
  })
})

describe('書いた人や物が、だまって消えない（V02）', () => {
  it.each([
    ['教師が生徒たちを見送る', '教師が生徒たちを見送る'],
    ['少女が黒板の落書きを見つける', '少女が黒板の落書きを見つける'],
    ['男が王女の首飾りを奪う', '男が王女の首飾りを奪う'],
    ['少女が、母の名前を呼ぶ', '少女が母の名前を呼ぶ'],
    ['娘が父の手をにぎる', '娘が父の手をにぎる'],
    ['アイドルが、ステージで最後の歌を歌う。ファンが泣きながら手を振る', 'アイドルがステージで最後の歌を歌い、ファンが泣きながら手を振る'],
  ])('%s', (d, g) => { expect(gist(d)).toBe(g); expect(unused(d)).toEqual([]) })

  it('英語でも、だれに呼びかけているかが分かる', () => {
    expect(english('少女が、母の名前を呼ぶ', '少女が、母の名前を呼ぶ')).toContain('calls out the name of the mother')
  })
  it('使えなかった言葉は、途中で切らずに見せる', () => {
    for (const d of ['少女が黒板の落書きを見つける', '男が王女の首飾りを奪う', '二人が背中合わせになる', '姉が、髪飾りと首飾りをならべて、窓を開ける']) {
      expect(unused(d).join(), d).not.toMatch(/「(首飾|髪飾|落書|背中合)」/)
    }
  })
  it('首飾りを奪われる王女も、同じ画にいる', () => {
    for (const p of plans('男が王女の首飾りを奪う')) expect(p.shots.find((s) => s.scene.startsWith('見せ場'))?.refIds).toEqual(expect.arrayContaining(['hero', 'other']))
  })
})

describe('「AではなくB」と「〜ない」（V03・V04）', () => {
  it.each([
    ['主人公は探偵ではなく怪盗。美術館から絵を盗んで、屋上から飛び降りる', '怪盗が美術館から絵を盗み、屋上から飛び降りる', /探偵|泣/],
    ['犯人は執事ではなく少女。鏡を割って逃げる', '少女が鏡を割り、逃げる', /執事|泣/],
    ['犯人は執事じゃなくて少女。鏡を割って逃げる', '少女が鏡を割り、逃げる', /執事|泣/],
  ])('%s', (d, g, no) => {
    expect(gist(d)).toBe(g)
    expect(unused(d)).toEqual([])
    for (const p of plans(d)) expect(`${p.concept.oneLiner}${p.shots.map((s) => s.scene).join()}`).not.toMatch(no)
  })
  it('「泣かない」「笑わない」を、人の名前にしない', () => {
    const d = '主人公は泣かない。笑顔で手を振って、列車を見送る。ベースのうなりが心臓に響く'
    expect(gist(d)).toBe('主人公が泣かず、笑顔で手を振り、列車を見送る')
    expect(readSong(song(d)).story?.sounds).toEqual(['ベースのうなりが心臓に響く'])
    expect(gist('主人公は笑わない')).toBe('主人公が笑わない')
    // 見送る列車の、中にはいない
    for (const p of plans(d)) expect(p.shots.map((s) => s.background).join()).not.toContain('列車の中')
  })
})

describe('旅立つ人と、残る人（V05）', () => {
  const D = '港町から都会へ出ていく少年を、幼なじみの少女が桟橋から見送る。紙テープが切れる'
  it('見送った少女は、都会へ行かない', () => {
    expect(steps(D)).toEqual(['少年が、港町から都会へ出ていく', '幼なじみの少女が、少年を桟橋から見送る', '紙テープが切れる'])
    for (const p of plans(D)) {
      const { concept: c, shots } = p
      expect(`${c.conceptTitle}${c.oneLiner}${c.ending}`).not.toMatch(/夜の街|めざす|着いて/)
      expect(shots.map((s) => s.background).join()).not.toMatch(/都会|夜の街/)
      expect(shots[shots.length - 1].scene).toContain('紙テープが切れる')
    }
  })
  it('自分で旅をする人は、着いた先で終わる', () => {
    for (const s of lastShots('港町から始まり、砂漠を越えて、雪の山にたどり着く旅人の歌')) expect(`${s.scene}｜${s.background}`).toMatch(/雪の山にたどり着く｜雪の山/)
  })
})

describe('だれが、だれに（V06）', () => {
  it.each([
    ['魔女に呪いをかけられた王子がカエルになる。村の娘にキスされて、人間に戻る', ['魔女が、王子に呪いをかける', '王子が、カエルになる', '娘が、王子にキスする', '王子が、人間に戻る']],
    ['彼女は笑わない。だけど、彼が猫のまねをすると、はじめて笑う', ['彼女が、笑わないまま、立ちつくす', '彼が、猫のまねをする', '彼女が、はじめて笑う']],
    ['ユキはハルトに告白する。ハルトは答えないで、花火を見ている', ['ユキが、ハルトに告白する', 'ハルトが、答えないまま、立ちつくす', 'ハルトが、花火を見ている']],
    ['お姫様が王子を助けに塔へ登る。ドラゴンは実は優しくて、三人で空を飛ぶ', ['お姫様が、塔へ登る', 'お姫様と王子とドラゴンが、三人で空を飛ぶ']],
    ['恋人にふられた男が、酔って電話をかける。だれも出ない', ['男が、酔って電話をかける', '電話に、だれも出ない']],
    ['母が息子を戦争に送り出す。何年も待って、ある朝、玄関に息子が立っている', ['母が、息子を戦争に送り出す', '母が、何年も待つ', 'ある朝、息子が、玄関に立っている']],
    ['ピアニストとバイオリニストが、廃墟の劇場で競い合う。最後のサビで、二人は一緒に演奏する', ['ピアニストとバイオリニストが、競い合う', 'ピアニストとバイオリニストが、一緒に演奏する']],
    ['兄が弟を助けるために、竜の城に忍び込む。サビで竜と戦い、最後は弟を背負って帰る', ['兄が、竜の城に忍び込む', '兄が、竜と戦う', '兄が、弟を背負って帰る']],
    ['雪女が人間の男に恋をする。触れると凍ってしまうので、遠くから見ているだけ', ['雪女が、男を、少し離れた所から見つめる', '雪女が、遠くから男を見ている']],
    ['ドラマーがスネアをたたき、ギタリストがソロを弾く。ステージで二人が背中合わせになる', ['ドラマーが、スネアをたたく', 'ギタリストが、ソロを弾く', 'ドラマーとギタリストが、背中合わせになる']],
  ])('%s', (d, list) => expect(steps(d)).toEqual(list))

  it('「〜ために」は、まだしていないこと。目的として1文に残す', () => {
    expect(gist('兄が弟を助けるために、竜の城に忍び込む。サビで竜と戦い、最後は弟を背負って帰る')).toContain('弟を助けるために、竜の城に忍び込み')
  })
  it('自信の無い所は、話に入れずに見せる', () => {
    expect(unused('お姫様が王子を助けに塔へ登る。ドラゴンは実は優しくて、三人で空を飛ぶ')).toEqual(['優しくて'])
    expect(unused('雪女が人間の男に恋をする。触れると凍ってしまうので、遠くから見ているだけ')).toEqual(['触れると凍ってしまうので'])
  })
  it('だれもいない席の話は、そのまま残る', () => {
    expect(steps('夜の高速を、ひとりで走る。助手席には、誰もいない')).toContain('助手席には、誰もいない')
  })
})

describe('英語が、ちがう絵にならない（V07）', () => {
  it.each([
    ['船乗りが港で手紙を読む', '船乗りが、手紙を読む', 'the sailor', /pirate/],
    ['野球部のキャプテンが、泣きながらグラウンドに礼をする', 'キャプテンが', 'the team captain', /pirate/],
    ['少年が、初日の出を見る', '少年が、初日の出を見る', 'the first sunrise of the year', /New Year’s Eve|New Year's Eve/],
    ['少女が、ひとりで嘘をつく', '少女が、目をそらして', 'tells a lie', /arrives/],
    ['サビで雨が上がり、虹がかかる。少女が走る', '雨が上がる', 'the rain stops', /climbs/],
    ['港町から始まり、砂漠を越えて、雪の山にたどり着く旅人の歌', '旅人が、港町から砂漠を越える', 'crosses the desert', /leaps/],
    ['灯台守の老人が、嵐の夜に難破船を見つける', '老人が、難破船を見つける', 'the old lighthouse keeper', /from the lighthouse keeper/],
    ['女性が、幼なじみの漁師と再会する', '女性が、幼なじみの漁師と再会する', 'the fisherman who is a childhood friend', /friend’s fisherman/],
    ['古い写真の中の母が動き出して、娘と台所で踊る', '母が、娘と踊る', 'the mother in the old photograph dances with the daughter', /photograph’s/],
    ['先生と生徒が、放課後の理科室でロケットを作る。最後に屋上から打ち上げる', '先生と生徒が、ロケットを屋上から打ち上げる', 'launches the rocket', /firework/],
    ['舞踏会で、仮面の男が王女の首飾りを奪う', '男が、王女の首飾りを奪う', 'the masked man', /mask man/],
    ['少年が、父の背中を追いかける', '少年が、父の背中を追いかける', 'runs after the father', /person in front/],
  ])('%s', (d, ja, yes, no) => { const en = english(d, ja); expect(en).toContain(yes); expect(en).not.toMatch(no) })

  it('初日の出は夜明け、年越しは夜', () => {
    for (const p of plans('少年が、初日の出を見る')) expect(p.shots[0].background).toContain('夜明け')
  })
  it('人の名前は、ローマ字にして渡す', () => {
    expect(['ユキ', 'ハルト', 'リョウタ', 'ジュン', 'ミッキ', 'アーニャ'].map(romaji)).toEqual(['Yuki', 'Haruto', 'Ryouta', 'Jun', 'Mikki', 'Anya'])
    expect(romaji('雪')).toBeNull()
    expect(english('ユキはハルトに告白する', 'ユキが、ハルトに告白する')).toMatch(/Yuki confesses .* to Haruto/)
  })
})

describe('終わりのカットにも、相手がいる（V08）', () => {
  it.each([
    ['兄が弟を助けるために、竜の城に忍び込む。サビで竜と戦い、最後は弟を背負って帰る', '弟を背負って帰る', ['hero', 'other2']],
    ['姉と妹がけんかして、妹が家を飛び出す。雨の公園で、姉が妹に傘を差し出して仲直りする', '姉と妹が、仲直りする', ['hero', 'other']],
    ['少年が、父の背中を追いかける', '父の手首を、つかむ', ['hero', 'other']],
    ['バロック調の曲。舞踏会で、仮面の男が王女の首飾りを奪う。王女は剣を抜いて男を追う', '男の手首を、つかむ', ['hero', 'other']],
    ['古い写真の中の母が動き出して、娘と台所で踊る', '母と娘が', ['hero', 'other']],
    ['嘘をつくたびに、少年の影が濃くなっていく。最後に影が少年を飲みこむ', '影が少年を飲みこむ', ['hero']],
  ])('%s', (d, scene, ids) => {
    for (const s of lastShots(d)) {
      expect(s.scene).toContain(scene)
      expect(s.refIds).toEqual(expect.arrayContaining(ids))
    }
  })
})

describe('よくある見せ場が読める（V09）', () => {
  it.each([
    ['少年が、駅で少女とキスをする', '少年が駅で少女とキスをする'],
    ['バイオリンの泣き声のような音。別れを決めた二人が、駅で最後のキスをする', '二人が別れを決め、駅で最後のキスをする'],
    ['吸血鬼の少女が、太陽の下に出たいと願う。最後は朝日を浴びて灰になる', '吸血鬼の少女が「太陽の下に出たい」と願い、最後は朝日を浴びて灰になる'],
    ['雪山の小屋で、二人の登山者が暖炉を囲む。夜が明けると、足跡だけが残っている', '二人の登山者が雪山の小屋で暖炉を囲み、夜が明けると、足跡だけが残っている'],
  ])('%s', (d, g) => expect(gist(d)).toBe(g))

  it('人が集まってくる歌の主役は、まん中で歌っている人', () => {
    const d = '最初はひとりで歌っていた路上ミュージシャンのまわりに、少しずつ人が集まってきて、最後は大合唱になる'
    expect(steps(d)).toEqual(['路上ミュージシャンのまわりに少しずつ人が集まる', '路上ミュージシャンが、みんなで声を合わせて歌う'])
    for (const p of plans(d)) expect(p.concept.oneLiner).not.toMatch(/人が大合唱/)
  })
  it('夜が明けたあとのカットは、夜ではない', () => {
    for (const s of lastShots('雪山の小屋で、二人の登山者が暖炉を囲む。夜が明けると、足跡だけが残っている')) expect(s.background).toContain('夜明け')
  })
  it('もう動きで書いてある文には、「動きで書いて」と返さない', () => {
    expect(tellsMotion('犬が、公園で少年を待つ')).toBe(true)
    for (const u of ['「首飾り」という言葉', '優しくて', 'さびしい気持ち']) expect(tellsMotion(u), u).toBe(false)
  })
})

describe('使った文を「使えていません」に出さない（V10）', () => {
  it.each([
    ['彼女に贈る歌を、男の声で', []],
    ['鬼が人間の子どもを山奥で育てる。大人になった子どもが、鬼を倒しに来る', ['大人になった']],
  ] as const)('%s', (d, left) => expect(unused(d)).toEqual(left))
})
