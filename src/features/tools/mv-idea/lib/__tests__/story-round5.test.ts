import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts } from '../generate'
import { buildKit } from '../songKit'
import { createEmptyInput, type MvIdeaInput } from '../types'

/**
 * 5回目の仕上げ。約150本の話を自分で書いて読ませ、見つかった読み違いを直した。
 * 見るのは2つ。できごとの英語（だれが・何を・どこへ・どんな）が合っているか。書いた場面が、3つの企画すべてに出ているか。
 */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string): MvIdeaInput => ({ ...createEmptyInput(), description, durationText: '3:30', mode: 'ai-video' })
/** 「だれ＞相手: 英語」の形で、できごとを並べる */
const told = (d: string): string[] => (buildKit(song(d)).story?.events ?? [])
  .map((e) => `${e.cast.map((p) => p.en).join(' + ')}${e.to ? ` > ${e.to.en}` : ''}: ${e.en}`)
const plans = (d: string) => { const input = song(d); return generateConcepts(input, CONTEXT).concepts.map((c) => expandConcept(input, CONTEXT, c)) }

describe('ものや場所のようすを、落とさない・人のことにしない', () => {
  it.each([
    ['男が燃える家に飛びこむ', 'the man: dives into the burning house'],
    ['漁師が沈んだ船を見つける', 'the fisherman: finds the sunken ship'],
    ['少女が光る石を拾う', 'the girl: picks up the glowing stone'],
    ['少女が枯れた花に水をやる', 'the girl: waters the withered flowers'],
    ['老人が閉まった店の前に立つ', 'the old man: stands in front of the closed shop'],
    ['青年が割れた鏡を見つめる', 'the young man: looks at the broken mirror'],
    ['旅人が荒れ果てた町にたどり着く', 'the traveler: arrives at the desolate town'],
    ['時計職人が止まった塔の時計を直す', 'the clockmaker: works carefully on the stopped clock of the tower'],
    ['少年が動かないロボットを直す', 'the boy > the motionless robot: works carefully on the motionless robot'],
    ['郵便局員が、宛先のない手紙を開ける', 'the postal worker: opens the unaddressed letter'],
    ['妹が死んだ兄の歌を歌う', 'the younger sister: sings the song of the late older brother'],
    ['バレリーナが、けがをした足で舞台に立つ', 'the ballerina: stands on the stage on the injured feet'],
  ])('%s', (d, want) => { expect(told(d)).toContain(want) })
  it('消えたのは男で、刑事ではない', () => { expect(told('刑事が消えた男を追う')).toEqual(['the detective > the man: chases the man']) })
  it('「けがをした日」は、日のようすではなく、できごと', () => { expect(told('少年が、けがをした日に、海へ行く').join()).toMatch(/the boy: heads for the sea/) })
})

describe('「それを」「〜のは」「全員で」を、正しい人と物に結ぶ', () => {
  it('「それを巻いて走る」。走る相手は、マフラーではない', () => {
    const got = told('おばあさんが、孫のためにマフラーを編む。冬の朝、孫がそれを巻いて走っていく')
    expect(got).toContain('the grandchild: wraps the scarf around the neck')
    expect(got.at(-1)).toBe('the grandchild: runs')
  })
  it.each([
    ['王様が、宝石を海に投げる。人魚がそれを拾う', 'the mermaid: picks up the jewel'],
    ['少女が風船を見つける。それをそっと空へ放つ', 'the girl: gently throws the balloon into the sky'],
    ['夏祭りの夜、浴衣の少女が下駄を落とす。それを拾った少年と、花火を見上げる', 'the boy: picks up the wooden sandals'],
    ['真っ先に駆けつけたのは、幼なじみだった', 'the childhood friend: rushes over before anyone else'],
    ['クラス全員で合唱を練習する', 'everyone in the class: practices the chorus'],
    ['村人全員で橋を直す', 'all the villagers: works carefully on the bridge'],
    ['先生が、クラスのみんなで歌う', 'the teacher > everyone in the class: sings with everyone in the class'],
    ['時計職人が塔の時計を直す。町の人たちが集まる', 'the townspeople: gathers'],
    ['少年が歌う。まわりの人が立ち止まる', 'the people nearby: stops'],
    ['老人が倒れる。まわりのみんなが駆けよる', 'everyone nearby > the old man: runs up to the old man'],
  ])('%s', (d, want) => { expect(told(d)).toContain(want) })
  it('時計を直すのは職人で、町の人は空を見上げるだけ', () => {
    expect(told('時計職人が止まった塔の時計を直す。町の人が空を見上げる')).toEqual([
      'the clockmaker: works carefully on the stopped clock of the tower', 'the townspeople: looks up at the sky'])
  })
})

describe('送る・助ける・包む・加わる・向ける', () => {
  it.each([
    ['兄が妹を駅まで送る', 'the older brother > the younger sister: walks the younger sister to the station'],
    ['消防士が、火事の家から犬を助ける', 'the firefighter > the dog: rescues the dog from the burning house'],
    ['母が、花束を白い紙で包む', 'the mother: wraps the bouquet with the white paper'],
    ['少年が落ち葉の山に飛びこむ', 'the boy: dives into the big pile of fallen leaves'],
    ['子どもたちが順番に鐘を鳴らす', 'the group of children: rings the bell one after another'],
    ['少女が、地球に向けて手紙を書く', 'the girl: writes a letter to the Earth'],
    ['少女が、母に向けて歌を送る', 'the girl > the mother: sends the song to the mother'],
    ['写真家が、少女にカメラを向ける', 'the photographer > the girl: points the camera at the girl'],
    ['猫が開いた窓から出ていく', 'the cat: slips out through the open window'],
    ['画家がクジラを描く。クジラが壁から泳ぎ出す', 'the whale: swims out of the wall'],
    ['ロボットが、初めて花を育てる。芽が出た日に、電池が切れる', ': the battery runs out'],
    ['絵描きの少年が、目の見えない少女に海の絵を描く', 'the painter boy > the blind girl: draws a picture of the sea'],
    ['少年が、流れ星に、病気の妹が元気になることを願う', 'the boy: closes the eyes and makes a wish on the shooting star for the sick younger sister to get well'],
  ])('%s', (d, want) => { expect(told(d)).toContain(want) })
  it('「子ども向けの歌」の子どもは、画面に出る人ではない', () => {
    expect(told('子ども向けの明るい歌。うさぎが森で踊る')).toEqual(['the rabbit: dances'])
  })
  it('タクシーが走るときは、運転手が自分の足で走らない', () => {
    expect(told('雨の夜、タクシー運転手が泣いている女の人を乗せる。海が見える場所まで走って、朝日を見せる'))
      .toContain('the taxi driver: drives to the spot overlooking the sea')
  })
})

describe('書いた場面は、3つの企画すべてに出る', () => {
  it.each([
    'おじいさんが、古いピアノを広場まで運ぶ。子どもたちが順番に弾く',
    '宇宙飛行士が、故郷の星をのぞく。小さな手紙を星に送る',
    '少年が、砂浜に倒れている人魚を見つける。海まで抱えて走る',
    '高校生のバンドが、だれもいない体育館をステージに変える',
    '猟師が、わなにかかった狼を助ける。冬の夜、狼が猟師を吹雪から守る',
    '盗賊が、王の城を奪う。王女は城を取り戻すために旅に出る',
  ])('%s', (d) => {
    const events = (buildKit(song(d)).story?.events ?? []).filter((e) => !e.aside)
    expect(events.length).toBeGreaterThan(0)
    for (const plan of plans(d)) {
      const all = plan.shots.map((s) => s.videoPrompt).join('\n')
      for (const e of events) expect(all).toContain(e.en)
    }
  })
})

describe('場所が書いていないときは、話の中身から舞台を決める', () => {
  const stage = (d: string) => { const k = buildKit(song(d)); return k.p2.id === k.p1.id ? k.p1.ja : `${k.p1.ja} → ${k.p2.ja}` }
  it.each([
    ['画家がクジラを描く', /^(アトリエ|屋根裏部屋)$/],
    ['時計職人が止まった塔の時計を直す。町の人が空を見上げる', /^時計塔 → 町$/],
    ['雪女が人間の男を好きになる', /^(雪原|小さな村)$/],
    ['猟師が、わなにかかった狼を助ける', /森$/],
    ['囚人が牢屋から逃げ出す', /^牢屋の中$/],
    ['バレリーナが、けがをした足で舞台に立つ', /^劇場$/],
    ['指揮者がタクトを下ろすと、会場が静まりかえる', /^劇場$/],
    ['男が燃える家に飛びこむ', /^燃える家$/],
    ['少女が手紙を読む。クラスのみんなが泣く', /^教室$/],
    ['若い夫婦が、山のふもとに小さなパン屋を開く', /^山のふもと → 小さなパン屋$/],
    ['高校生のバンドが、だれもいない体育館をステージに変える', /^だれもいない体育館 → ステージ/],
    ['廃校になった小学校で、昔のクラスメイトが集まる', /^廃校になった小学校$/],
    ['祖母が、毎日ひとりで小さな駄菓子屋を守っている。閉店の日、子どもたちが花束を持ってくる', /^駄菓子屋$/],
  ])('%s', (d, want) => { expect(stage(d)).toMatch(want) })
  it('曲名の場所を舞台に使っているときは、「使っていません」と言わない', () => {
    const titled = (title: string, d: string) => buildKit({ ...song(d), title }).titlePlaces
    expect(titled('時計塔の夜', '時計職人が、止まった塔の時計を直す。町の人が空を見上げる。')).toEqual([])
    expect(titled('時計塔の夜', '少女が、駅で手紙を読む。')).toEqual(['時計塔'])
  })
  it('止まった時計の話で、歯車を回さない', () => {
    for (const plan of plans('時計職人が、止まった塔の時計を直す。町の人が空を見上げる。'))
      expect(plan.shots.map((s) => JSON.stringify(s)).join('\n')).not.toMatch(/歯車が、かみ合って|gears mesh/)
  })
  it('写真や絵の中の場所には、行かない', () => {
    expect(stage('少年が、海の写真を見つめる')).not.toMatch(/海/)
    expect(stage('絵描きの少年が、目の見えない少女に海の絵を描く')).toMatch(/^(アトリエ|屋根裏部屋)$/)
  })
  it('空に向けて歌う人は、空に立っていない', () => { expect(stage('少女が空に向けて手をのばす')).not.toMatch(/空/) })
  it('場所を書いてあれば、書いたほうがいつも勝つ', () => {
    expect(stage('画家が、海辺の町でクジラを描く')).toMatch(/海辺の町/)
    expect(stage('先生が、駅のホームで生徒を見送る')).toMatch(/駅のホーム/)
  })
})

describe('英語の形', () => {
  const lines = (d: string) => plans(d).flatMap((p) => p.shots.map((s) => s.videoPrompt)).join('\n')
  it('同じようすを、2回つけない（the small small house）', () => {
    for (const d of ['少女が森の中に小さな家を建てる', '若い夫婦が、山のふもとに小さなパン屋を開く', 'おじいさんが、古い灯台を孫にゆずる']) {
      expect(lines(d)).not.toMatch(/\b(small|old|big|young|little|broken|empty)( \w+)? \1\b/i)
    }
  })
  it('手に持てないもの（場所・空・車・人）を、手に持たせない', () => {
    const held = (d: string) => lines(d).split('\n').filter((x) => /(holds?|holding|in (the|both|one) hands?|on the palm)/i.test(x)).join('\n')
    expect(held('少年が海を見つける')).not.toMatch(/(holds?|holding) (up )?the sea|the sea in (the|both) hands?/)
    expect(held('工場の跡地で、男が古い車を見つける')).not.toMatch(/(holds?|holding) (up )?the old car|the old car in (the|both) hands?/)
    expect(held('雨上がりの街で、女の子が虹を見つける')).not.toMatch(/(holds?|holding) (up )?the rainbow|the rainbow in (the|both) hands?/)
    expect(held('警察官が、公園で迷子の男の子を見つける')).not.toMatch(/the lost boy in (the|both|one) hands?/)
  })
  it('主語を2つ重ねない（the girl the hand …）', () => {
    for (const d of ['駅のホームで、毎朝すれ違う二人。ある日、女の子が落とした定期を男の子が拾う', '夏祭りの夜、浴衣の少女が下駄を落とす。それを拾った少年と、花火を見上げる', '少女が踊る。町じゅうの人が笑顔になる']) {
      expect(lines(d)).not.toMatch(/Motion: the (girl|boy|yukata-clad girl|people of the whole town) (the|a|an) /)
    }
  })
  it('二人がするときは、動詞も二人の形', () => {
    expect(lines('双子の姉妹が、別々の船に乗る。同じ月を見上げる')).toMatch(/twin sisters (ride|look)s? /)
    expect(lines('駅のホームで、毎朝すれ違う二人。ある日、女の子が落とした定期を男の子が拾う')).toMatch(/passes by each other every morning/)
  })
})
