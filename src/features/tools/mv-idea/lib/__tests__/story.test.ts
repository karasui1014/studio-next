import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts, readSong } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

/**
 * 曲の「できごと」と「人どうしの関係」が、企画・カット・英語プロンプトの全部に入っているか。
 * 名詞だけを拾っていたころは、怪盗が消え、追いかけず、探偵がひとりで回っていた。
 */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string, o: Partial<MvIdeaInput> = {}): MvIdeaInput =>
  ({ ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video', ...o })

function read(description: string, o: Partial<MvIdeaInput> = {}, title = '') {
  const input = song(description, o)
  const context = { ...CONTEXT, songTitle: title }
  const { story, unused, missing } = readSong(input)
  const { concepts } = generateConcepts(input, context)
  const plans = concepts.map((concept) => {
    const plan = expandConcept(input, context, concept)
    return {
      concept, plan,
      text: [concept.conceptTitle, concept.oneLiner, concept.world, concept.opening3s, concept.chorusHighlight, concept.ending].join('\n'),
      cuts: plan.shots.map((s) => `${s.scene}｜${s.background}`),
      en: plan.shots.map((s) => s.videoPrompt),
      peaks: plan.shots.filter((s) => s.scene.startsWith('見せ場:')),
      last: plan.shots[plan.shots.length - 1],
    }
  })
  return { story, unused: unused ?? [], missing, plans, all: plans.map((p) => `${p.text}\n${p.cuts.join('\n')}`).join('\n') }
}
const gist = (d: string, o: Partial<MvIdeaInput> = {}) => readSong(song(d, o)).story?.gist ?? null

describe('見直しで見つかった4曲', () => {
  const DISCO = read('夜のダンスフロアで、探偵が怪盗を追いかける。ミラーボールの光とギターの歪み。最後は二人で踊る',
    { genre: 'ディスコロック', bpm: '122' }, 'ディスコでディストーション')

  it('怪盗と、追いかけることが、3案とも入る', () => {
    expect(DISCO.plans).toHaveLength(3)
    for (const p of DISCO.plans) {
      expect(p.concept.conceptTitle).toMatch(/怪盗/)
      expect(p.concept.oneLiner).toContain('追いかけ')
      expect(p.peaks[0].scene).toContain('探偵が、怪盗を追いかける')
      expect(p.peaks[0].videoPrompt).toMatch(/detective/)
      expect(p.peaks[0].videoPrompt).toMatch(/chases the phantom thief/)
      // 2人とも、参照画像を付ける
      expect(p.peaks[0].refIds).toEqual(expect.arrayContaining(['hero', 'other']))
    }
  })
  it('最後は、ふたりで踊る', () => {
    for (const p of DISCO.plans) {
      expect(p.concept.ending).toContain('二人で踊る')
      expect(p.last.scene).toContain('探偵と怪盗が、二人で踊る')
      expect(p.last.refIds).toEqual(expect.arrayContaining(['hero', 'other']))
    }
  })
  it('「ギターの歪み」は音。物のギターにも、書いていない公園にもしない', () => {
    expect(DISCO.story?.sounds).toEqual(['ギターの歪み'])
    expect(DISCO.all).not.toMatch(/ギター|弦|アンプ|公園|噴水|ブランコ/)
  })

  const SNOW = read('別れた恋人との冬の思い出。駅のホームで初雪を見上げる女性。手袋を片方だけなくした',
    { genre: 'バラード', bpm: '72', durationText: '4:10' }, '初雪')

  it('初雪を見上げるところが、3案とも見せ場になる。書いていない物は混ぜない', () => {
    for (const p of SNOW.plans) {
      expect(p.peaks[0].scene).toContain('女性が、初雪を見上げる')
      expect(p.peaks[0].videoPrompt).toContain('looks up at the first snow')
      expect(p.concept.ending).toContain('手袋を片方だけなくした')
    }
    expect(SNOW.all).not.toMatch(/猫|路地|室外機|砂時計/)
  })

  const TRIP = read('山の夜明けから始まり、灯火の港町へ旅をする少女。小さなオルゴールを持っている',
    { genre: 'J-POP', bpm: '100', durationText: '3:45' }, '灯火の旅')

  it('山から港町への向きのまま、3案とも旅をする', () => {
    for (const p of TRIP.plans) {
      expect(p.concept.oneLiner).toMatch(/山の夜明けから灯火の港町へ旅をする/)
      expect(p.concept.oneLiner).toContain('オルゴール')
      const places = p.plan.shots.map((s) => (/港町/.test(s.background) ? 2 : 1))
      expect(places[0]).toBe(1)
      expect(places[places.length - 1]).toBe(2)
      // いちど港町に着いたら、山へもどらない
      expect(places.slice(places.indexOf(2)).every((n) => n === 2)).toBe(true)
    }
  })

  const DOME = read('会社帰りの男性が、終電の中で拾ったスノードームをのぞくと、子どものころの街が見える',
    { genre: 'Lo-fi', bpm: '84', durationText: '2:50' }, 'スノードーム')

  it('のぞくと街が見えるところが、3案とも見せ場。場所は電車の中のまま', () => {
    for (const p of DOME.plans) {
      expect(p.concept.conceptTitle).toMatch(/スノードーム|子どものころの街/)
      expect(p.peaks[0].scene).toContain('スノードームの中に、子どものころの街が見える')
      const at = p.cuts.findIndex((c) => c.startsWith('見せ場:'))
      expect(p.cuts.slice(0, at).join('\n')).toContain('男性が、スノードームをのぞく')
    }
    expect(DOME.all).not.toMatch(/ホーム(?!ズ)/)
  })
})

describe('だれが、だれに、何をするか', () => {
  it.each([
    ['幼なじみの二人が、夏祭りの夜にはぐれて、神社の石段でもう一度出会う。最後は手をつないで帰る', '幼なじみの二人が夏祭りの夜にはぐれ、神社の石段でもう一度出会い、最後は手をつないで帰る'],
    ['父が娘に自転車の乗り方を教える。何度も転んで、最後は娘がひとりで坂道を走りぬける', '父が娘に自転車の乗り方を教え、娘が何度も転び、最後はひとりで坂道を走りぬける'],
    ['補欠のピッチャーが、九回裏のマウンドに立つ。ライバルを三振に取って、仲間と抱き合う', '補欠のピッチャーが九回裏のマウンドに立ち、ライバルを三振に取り、仲間と抱き合う'],
    ['怪盗が探偵に追われて、屋根の上を逃げる', null],
    ['引退するプロレスラーが、花道で娘に抱きつかれる', 'プロレスラーが引退し、娘が花道でプロレスラーに抱きつく'],
    ['少年が先輩に財布を盗まれる', '先輩が財布を少年から盗む'],
    ['夫が妻に内緒で花束を買って帰る。玄関で渡す', '夫が妻に内緒で花束を買い、帰り、玄関で妻に花束を渡す'],
    ['こわれかけのロボットが、だれもいない街で花に水をやる。最後に、一輪の花が咲く', 'こわれかけのロボットがだれもいない街で花に水をやり、最後は一輪の花が咲く'],
    ['眠るたびに、少年は夢の中の図書館へ行く。目が覚めると、枕元に知らない本が置いてある', '少年が眠ると、夢の中の図書館へ行き、目を覚ますと、枕元に知らない本が置いてある'],
    ['結婚式で娘が父に感謝の手紙を読む。父は泣きながら笑う', '娘が結婚式で父に感謝の手紙を読み、父が泣きながら笑う'],
    ['子猫が段ボール箱から逃げ出して、街を冒険する。最後は雨の中、女の子に拾われる', '子猫が段ボール箱から逃げ出し、街を冒険し、最後は女の子が雨の中、子猫を拾う'],
    ['少女がピアノを弾くと、枯れた庭に花が咲く', '少女がピアノを弾くと、枯れた庭に花が咲く'],
    ['故郷を離れる朝、母が駅で黙ってお弁当を手渡す。電車が動き出すと、涙があふれる', '主人公が故郷を離れ、母が駅で主人公に黙ってお弁当を手渡し、電車が動き出すと、涙があふれる'],
    ['時計塔の上で、怪人と少年探偵が対決する。鐘が鳴ると怪人は消える', '怪人と少年探偵が時計塔の上で対決し、鐘が鳴ると、怪人が消える'],
    ['ペンギンが空を飛ぶ練習をして、最後に崖から飛び立つ', 'ペンギンが空を飛ぶ練習をし、最後は崖から飛び立つ'],
    ['彼女が乗った飛行機を、空港の屋上から見送る', '主人公が、彼女が乗った飛行機を空港の屋上から見送る'],
    ['深夜のラジオから流れる声に、受験生の少年が救われる。翌朝、少年は手紙を書いて投函する', '受験生の少年が深夜のラジオから流れる声に救われ、翌朝、手紙を書き、投函する'],
    ['兵士が戦場で、敵の兵士に水筒を渡す。夜が明けると、相手はもういない', '兵士が戦場で敵の兵士に水筒を渡し、夜が明けると、敵の兵士の姿は、もうない'],
    ['引っ越しの荷造りをしていたら、昔の日記が出てきた。読み返しながら泣き笑いする', '主人公が荷造りしていて、昔の日記が出てきて、読み返しながら泣き笑いする'],
    ['未来の自分からメールが届く。主人公は橋の上でそれを読み、走り出す', '未来の自分からメールが届き、主人公が読み、走り出す'],
    ['クリスマスの夜、サンタの格好をした父が、眠る娘の枕元にそっとプレゼントを置く', 'サンタの格好をした父が眠る娘の枕元にそっとプレゼントを置く'],
    ['深夜のコンビニで働く青年と、毎晩来る女性の物語', '青年が働き、女性が毎晩来る'],
    ['自分をいじめていた子と、同窓会で再会する。乾杯する', '主人公が同窓会でその子と再会し、乾杯する'],
    ['少年が、改札で帰りたくないと言う', '少年が改札で「帰りたくない」と言う'],
    ['会社に遅刻しそうなサラリーマンが、満員電車に飛び乗る', 'サラリーマンが満員電車に飛び乗る'],
    ['失恋した女の子が、猫と一緒に部屋で泣いて、朝になって窓を開ける', '女の子が失恋し、猫と一緒に泣き、女の子が窓を開ける'],
    ['お母さんへ。いつもありがとうの歌', '主人公がお母さんに感謝を伝える'],
  ])('%s', (d, want) => {
    const got = gist(d)
    if (want === null) expect(got).toMatch(/探偵が.*怪盗.*追/)
    else expect(got).toBe(want)
  })

  it('ふたりが出る見せ場には、ふたりとも参照画像を付ける。遠くにいる人には付けない', () => {
    for (const d of ['父が娘に自転車の乗り方を教える', '運び屋の女が、赤い封筒を弟に渡す', '少年が子犬と河川敷を走る', '魔法が使えない魔女が、最後の一人の客のために薬を作る']) {
      for (const p of read(d).plans) expect(p.peaks[0].refIds, d).toEqual(expect.arrayContaining(['hero', 'other']))
    }
    for (const d of ['会えない恋人に、毎晩歌を送る', 'ひとり暮らしの娘が母に電話をかける']) {
      for (const p of read(d).plans) expect(p.peaks[0].refIds, d).not.toContain('other')
    }
  })

  it('歌詞だけの曲は、歌詞から話を読む', () => {
    const s = readSong(song('', { lyrics: '[Verse]\n朝の台所で母さんがおにぎりを握る\n窓の外は雪\n[Chorus]\n行ってきますと手を振った\n遠くなる背中を母さんは見ていた' })).story
    expect(s?.from).toBe('lyrics')
    expect(s?.gist).toContain('母さんがおにぎりを握り')
  })

  it('最初・サビ・最後の置き場所を守る', () => {
    const s = readSong(song('亡くなった祖母から届いた手紙を、孫娘が縁側で読む。サビで涙をこらえて笑う')).story
    expect(s?.steps.map((x) => `${x.role}:${x.text}`)).toEqual(expect.arrayContaining(['before:孫娘が、亡くなった祖母から届いた手紙を読む', 'peak:孫娘が、涙をこらえて笑う']))
  })
})

describe('言葉の取り違えと、だまって捨てないこと', () => {
  it('動詞の一部や、助詞の続きを、別の動詞と読まない', () => {
    for (const d of ['会社に遅刻しそうなサラリーマンが、満員電車に飛び乗る。でも今日は日曜日だった', '古い洋館に閉じ込められた少女が、鏡の中のもう一人の自分と入れ替わる',
      '月に住むうさぎが、地球の女の子に恋をして、流れ星に乗って会いに行く', '歌詞は別れ、曲調は明るい。空港で笑顔で手を振る二人', '電車が動き出すと、少年の涙があふれる']) {
      expect(read(d).all, d).not.toMatch(/だる|中のむ|むうさぎ|明るう|涙がふれる/)
    }
  })
  it('段ボールはボールではなく、スラップはラップではない', () => {
    expect(read('子猫が段ボール箱から逃げ出して、街を冒険する').all).not.toMatch(/(?<!段)ボール/)
    expect(gist('バス停でスラップベースを弾く男')).toBe('男がバス停でスラップベースを弾く')
  })
  it('だれもいない街に人ごみを、土に咲く花の話に花びんを出さない', () => {
    expect(read('こわれかけのロボットが、だれもいない街で花に水をやる。最後に、一輪の花が咲く').all).not.toMatch(/人ごみ|人の影が動きだす|花びん|花束/)
  })
  it('読めなかった文は、そのまま返す', () => {
    expect(readSong(song('高校生の4人が、音楽室でバンドをやる。返事は来るだろうか。でも今日は日曜日だった')).unused).toContain('でも今日は日曜日だった')
    expect(readSong(song('おばあちゃんが、公園でハトの群れをぼよぼよする')).unused).toEqual(['おばあちゃんが、公園でハトの群れをぼよぼよする'])
    expect(readSong(song('眠れる曲')).unused).toEqual([])
    // 話は読めても、入らなかったところは見せる
    expect(readSong(song('祖父の形見のカメラを持って、孫が祖父の歩いた島をめぐる。最後の一枚は自分の笑顔')).unused).toEqual(['最後の一枚は自分の笑顔'])
    // 全部入っていれば、何も言わない。ミラーボールの光は、カットのほうに出ている
    expect(readSong(song('夜のダンスフロアで、探偵が怪盗を追いかける。ミラーボールの光とギターの歪み。最後は二人で踊る')).unused).toEqual([])
    expect(readSong(song('兵士が戦場で、敵の兵士に水筒を渡す。夜が明けると、相手はもういない')).unused).toEqual([])
    expect(readSong(song('結婚式で流したい明るい曲')).story).toBeUndefined()
  })
  it('「静かに始まって爆発」「最後は温かくなる」を、画面の動きにする', () => {
    for (const p of read('最初は静かで、最後のサビで爆発する曲', { genre: 'ロック' }).plans) expect(p.peaks[0].scene).toContain('両腕を大きく広げる')
    for (const p of read('失恋の歌だけど、最後は温かい気持ちになる').plans) expect(p.concept.ending).toMatch(/笑顔になる/)
  })
  it('曲名だけにある場所を、説明の話に混ぜない', () => {
    const r = read('少女が、駅で手紙を読む', { title: 'ディスコでディストーション' })
    expect(r.all).not.toMatch(/ディスコ|ミラーボール/)
    expect(r.story?.assumed.join('')).toContain('曲名の「ディスコ」は、舞台には使っていません')
    // 説明に場所が無ければ、曲名の場所を使う
    expect(read('少女が、手紙を読む', { title: '港の灯り' }).all).toContain('港')
  })
  it('書いていないことは、決めたこととして見せる', () => {
    const s = readSong(song('少女が駅で手紙を読む')).story
    expect(s?.assumed.join('')).toContain('終わり方が書いていないので')
    expect(s?.assumed.join('')).toContain('時間帯が書いていないので')
  })
  it('英語に、読みにくい形を出さない', () => {
    const songs = ['桜が散る。新しい町で、はじめての友達ができる', 'ひとり暮らしの娘が母に電話をかける', '海賊が、仲間と嵐の海へ出る', '高校生の4人が、文化祭のステージで歌う', '少女がピアノを弾くと、枯れた庭に花が咲く']
    for (const d of songs) for (const p of read(d).plans) for (const en of p.en) expect(en, d).not.toMatch(/someone new|the who|flowers blooms|undefined|\)s|“高校生/)
  })
})

describe('どの作り方でも、同じ話', () => {
  it('ショート・静止画・低予算でも、人の出る案には見せ場がある', () => {
    const d = '夜のダンスフロアで、探偵が怪盗を追いかける。最後は二人で踊る'
    for (const [mode, durationText] of [['shorts', '0:30'], ['shorts', '0:15'], ['still-image', '3:20'], ['low-budget', '3:20'], ['lyric-video', '3:20']] as const) {
      for (const seed of [0, 1, 2]) {
        for (const p of read(d, { mode, durationText, seed }).plans) {
          if (/抽象|歌詞/.test(p.concept.approachLabel ?? '')) continue
          expect(p.cuts.join('\n'), `${mode} ${durationText} ${seed} ${p.concept.approachLabel}`).toContain('見せ場: 探偵が、怪盗を追いかける')
        }
      }
    }
  })
})

describe('同じ入力なら同じ答え', () => {
  it('2回読んでも変わらない', () => {
    const d = '夜のダンスフロアで、探偵が怪盗を追いかける。最後は二人で踊る'
    expect(JSON.stringify(readSong(song(d)))).toBe(JSON.stringify(readSong(song(d))))
  })
})
