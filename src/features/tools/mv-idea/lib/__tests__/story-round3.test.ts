import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts, readSong } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

/**
 * 3回目の仕上げで見つかった読み違い。
 * 「だれの話か」「何が山か」「英語になっているか」の3つを、書かれた文のまま確かめる。
 */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string): MvIdeaInput => ({ ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video' })
const story = (d: string) => readSong(song(d)).story
const gist = (d: string) => story(d)?.gist ?? null
const peak = (d: string) => story(d)?.steps.find((s) => s.role === 'peak')?.text ?? null
const steps = (d: string) => (story(d)?.steps ?? []).map((s) => s.text)
const unused = (d: string) => (readSong(song(d)).unused ?? []).join(' / ')
const plans = (d: string) => {
  const input = song(d)
  return generateConcepts(input, CONTEXT).concepts.map((c) => expandConcept(input, CONTEXT, c))
}
const shots = (d: string) => plans(d).flatMap((p) => p.shots)
/** 動画AIと画像AIに渡す英語。ここに日本語が残ると、その言葉は絵にならない */
const english = (d: string) => plans(d).flatMap((p) => [...p.shots.flatMap((s) => [s.imagePrompt, s.videoPrompt]), ...(p.generations ?? []).map((g) => g.prompt), ...(p.references ?? []).map((r) => r.prompt)]).join('\n')
const JA = /[ぁ-んァ-ヶ一-龯々]/

describe('名詞の説明の中の人を、主役にしない', () => {
  it('「祖母のいた灯台」は灯台の説明。ともすのは「ぼく」', () => {
    const d = '大人になったぼくが、亡くなった祖母のいた灯台にもう一度あかりをともす'
    expect(peak(d)).toMatch(/^主人公が、/)
    expect(peak(d)).toContain('あかりをともす')
    expect(gist(d)).not.toMatch(/祖母が/)
    // 祖母の灯台だったことは、話のいちばん大事なところなので落とさない
    expect(gist(d)).toContain('祖母のいた灯台')
    expect(english(d)).toMatch(/the lighthouse where the (late )?grandmother used to be/)
    expect(steps(d).join()).not.toMatch(/灯台に[むみ]/)
  })
  it.each([
    ['君がくれたギターを弾く', '主人公が、', '君がくれたギター'],
    ['父の残した船で海へ出る', '主人公が、', '父の残した船'],
    ['母が好きだった花を、妹が供える', '妹が、', '母が好きだった花'],
    ['彼がくれた傘をさして、雨の交差点をわたる', '主人公が、', '彼がくれた傘'],
    ['祖父が作ったブランコに、孫娘がゆられている', '孫娘が、', '祖父が作ったブランコ'],
    ['兄の残したバイクに、弟がまたがる', '弟が、', '兄の残したバイク'],
    ['君の好きだった歌を、駅前でひとり歌う', '主人公が、', '君の好きだった歌'],
    ['彼女の忘れた手袋を、駅員が拾う', '駅員が、', '彼女の忘れた手袋'],
    ['あの子が笑っていた教室で、ひとり机に伏せる', '主人公が、', '教室'],
    ['友達が転校する日、校門で渡せなかった手紙をにぎりしめる', '主人公が、', '手紙'],
  ])('%s', (d, hero, whose) => {
    expect(peak(d)).toMatch(new RegExp(`^${hero}`))
    expect(gist(d)).toContain(whose)
  })
  it('主語が2つある文では、外側の人が主役のまま', () => {
    expect(peak('少女が拾った手紙を、少年が読む')).toMatch(/^少年が、/)
    expect(peak('初雪を見上げる女性。')).toMatch(/^女性が、/)
  })
})

describe('音楽の人と物を英語にする', () => {
  it.each([
    'バンドのメンバーがケンカして解散する。一年後、同じスタジオでまた音を鳴らす',
    'ドラマーがスティックを落とし、ボーカルがマイクを差し出す',
    'DJがレコードを回すと、フロアの全員が跳ぶ',
    '指揮者が指揮棒を振り上げ、合唱部の歌声がホールに響く',
    '古いアンプから、父のギターの音が鳴る',
    '少女が、祖母の口ずさんだメロディを口ずさむ',
    '直ったラジオから、亡くなった祖母の歌声が流れる',
    'ギタリストの弦が切れる。それでも観客が歌ってくれる',
    '合唱部の部長が、声を失う。仲間が代わりに歌う',
    '解散したバンドのボーカルが、ひとりでステージに立つ',
  ])('%s', (d) => {
    expect(story(d)).toBeTruthy()
    expect(english(d).split('\n').filter((l) => JA.test(l))).toEqual([])
  })
  it('役の名前が、ローマ字にならない', () => {
    expect(english('ドラマーがスティックを落とし、ボーカルがマイクを差し出す')).not.toMatch(/Bokaru/)
    expect(english('ドラマーがスティックを落とし、ボーカルがマイクを差し出す')).toMatch(/the lead singer/)
  })
  it('口ずさむのは、祖母のメロディ', () => {
    expect(english('少女が、祖母の口ずさんだメロディを口ずさむ')).toMatch(/hums .*melody.*grandmother/)
  })
})

describe('音や声のできごとを、見せ場にする', () => {
  it.each([
    ['直ったラジオから、亡くなった祖母の歌声が流れる', 'ラジオから祖母の歌声が流れる', /radio/],
    ['古いアンプから、父のギターの音が鳴る', 'アンプから父のギターの音が鳴る', /amp/],
    ['指揮者が指揮棒を振り上げ、合唱部の歌声がホールに響く', '合唱部の歌声がホールに響く', /hall/],
    ['古いピアノから、だれかの弾くメロディが聞こえる', 'ピアノから', /piano/],
  ])('%s', (d, ja, en) => {
    expect(steps(d).join().replace(/古い|直った|亡くなった|、/g, '')).toContain(ja)
    expect(english(d)).toMatch(en)
  })
  it('曲の音の説明は、いままでどおり音として扱う', () => {
    const r = readSong(song('少年が夜の街を走る。ギターの歪みとベースのうなりが心臓に響く'))
    expect(r.story?.steps.find((s) => s.role === 'peak')?.text).toMatch(/少年が、/)
    expect(r.story?.sounds.join()).toMatch(/ギターの歪み/)
  })
})

describe('気持ちの動詞を読む', () => {
  it('「ほしがる」', () => {
    const d = '海辺の町で、人魚が人間の声をほしがる'
    expect(peak(d)).toMatch(/^人魚が、.*人間の声/)
    expect(shots(d).map((s) => s.scene).join()).not.toMatch(/スマホ|ポケット|自転車|イヤホン/)
    expect(english(d)).toMatch(/longing for the human voice/)
  })
  it.each([
    ['猫が人間になりたいと願う', /become a human/],
    ['田舎の少年が都会のロックスターにあこがれる', /the country boy/],
    ['ペンギンが空にあこがれる', /the sky/],
    ['少年は、約束を信じて駅で待つ', /believes in the promise and waits/],
    ['老人が妻の名前を忘れる。妻は毎日、名前を教える', /unable to remember/],
    ['旅人が、分かれ道で迷う', /unsure which way/],
    ['王様が、本当の友達をほしがる', /longing for the true friend/],
  ])('%s', (d, en) => {
    expect(story(d)).toBeTruthy()
    expect(english(d)).toMatch(en)
  })
  it('なりたかった、は、なった、ではない', () => {
    expect(gist('少年は、ヒーローになりたかった。今は、息子の前でマントをつける')).not.toMatch(/ヒーローになり、/)
  })
})

describe('いちばんの山を選ぶ', () => {
  it.each([
    ['毎朝、少女が庭の種に水をやる。ある朝、花が咲く', /花が咲く/],
    ['捨てられた子犬が、雨の中で飼い主を待つ。やがて、少年が傘を差しかける', /傘を差し/],
    ['雨が上がり、町に虹がかかる', /虹がかかる/],
    ['好きだと言えずに卒業した', /「好きだ」と言えない/],
    ['放課後の教室。好きだと言えずに卒業した。十年後、同窓会で再会する', /「好きだ」と言えない/],
  ])('%s', (d, want) => {
    expect(peak(d)).toMatch(want)
  })
})

describe('話が読めなくても、主役に合わない動きを出さない', () => {
  it.each([
    ['人魚のバラード', /スマホ|イヤホン|自転車|階段|ポケット|歩|走/],
    ['江戸の侍のロック', /スマホ|イヤホン|自転車|ポケット|車|電車/],
    ['猫のワルツ', /スマホ|イヤホン|自転車|ポケット|両手|服/],
  ])('%s', (d, never) => {
    const mine = shots(d).filter((s) => s.subject === 'human' || s.subject === 'animal')
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.map((s) => s.subjectMove).filter((t) => never.test(t))).toEqual([])
  })
})

describe('使えなかった所を、だまって捨てない', () => {
  it.each([
    ['ドラゴンが、空を飛ぶことを忘れた少女を背中に乗せる', /空を飛ぶことを忘れた/],
    ['会社をクビになった男が、公園でハトにパンをやる', /会社をクビになった/],
  ])('%s', (d, want) => {
    expect(unused(d)).toMatch(want)
  })
})

/** 自分で新しく作った文。例に無い言い方でも、だれが何をする話かを取りちがえない */
describe('新しく作った文でも、主役と見せ場が合う', () => {
  it.each([
    ['盲導犬が、引退の日に主人の膝で眠る', /^盲導犬が、引退の日に主人の膝で眠る$/, /the guide dog sleeps on the lap of the master/],
    ['蛍が、消えかけた街灯のまわりを飛ぶ', /^蛍が、消えかけた街灯のまわりを飛ぶ$/, /the firefly flies/],
    ['ラジオDJが、最後の放送でリクエスト曲をかける', /^ラジオDJが、/, /during the last broadcast/],
    ['指揮者がタクトを下ろすと、会場が静まりかえる', /^会場が静まりかえる$/, /the venue falls silent/],
    ['声を失った歌手が、手話で最後の歌を届ける', /^歌手が、手話で最後の歌を届ける$/, /in sign language/],
    ['人形が、持ち主の涙をふく', /^人形が、持ち主の涙をふく$/, /the doll wipes away the tears of the owner/],
    ['レコードの針を落とすと、亡き父の口笛が聞こえる', /^亡き父の口笛が聞こえる$/, /of the late father/],
    ['バスの運転手が、毎朝手を振る少年に会釈をする', /^運転手が、少年に会釈をする$/, /bows the head politely to the boy/],
    ['上司に怒られた新入社員が、帰り道にたい焼きを買う', /^新入社員が、.*たい焼きを買う$/, /the fish-shaped cake/],
    ['漫才コンビが、解散ライブで最後のネタをやる', /^漫才コンビが、最後のネタをやる$/, /the comedy duo/],
    ['廃校の音楽室で、誰も弾いていないピアノが鳴り出す', /^ピアノが鳴り出す$/, /the piano starts to ring out/],
    ['オルゴールのふたを開けると、幼いころの自分が踊っている', /^幼いころの自分が、踊っている$/, /the child they used to be dances/],
    ['母の日に、ひとり暮らしの娘が母に電話をかける', /^娘が、母に電話をかける$/, /the daughter who lives alone calls the mother/],
    ['地下鉄で毎日すれ違う二人が、ある日同じ本を読んでいることに気づく', /同じ本を読んでいることに気づいて/, /suddenly aware of reading the same book/],
    ['巨人が、小さな村を津波から守る', /^巨人が、小さな村を津波から守る$/, /from the tsunami/],
  ])('%s', (d, want, en) => {
    expect(peak(d)).toMatch(want)
    expect(english(d)).toMatch(en)
  })
  it('文をつなぐところが、日本語として崩れない', () => {
    expect(gist('月から来た姫が、地上の青年と踊って月へ帰る')).toBe('姫が月から来て、青年と踊り、月へ帰る')
    expect(gist('猫になりたい')).toBe('主人公が猫になりたいと願う')
    // 曲をどう使いたいか、は話ではない
    expect(gist('雨の日のカフェで流したい、おしゃれな曲')).toBeNull()
  })
  it.each([
    ['二人が同じ夢を見る', /同じ夢/],
    ['主人公は、小さくなる背中を見ている', /^(?!.*背中をなる)/],
    ['老夫婦が、昔踊ったジャズ喫茶で、もう一度ワルツを踊る', /昔踊ったジャズ喫茶/],
    ['彼女が乗った飛行機を、空港の屋上から見送る', /彼女が乗った飛行機/],
  ])('書いた言葉が残る：%s', (d, want) => {
    expect(gist(d)).toMatch(want)
  })
  it('使えていない所を、2回言わない', () => {
    const list = readSong(song('付き合って五年の二人が、鍋を囲んで別れ話をする')).unused ?? []
    expect(list).toEqual(['付き合って五年の'])
  })
})

describe('仕上げの最後に初めて読ませた文', () => {
  it.each([
    ['絶交した友達から、誕生日に無言電話がかかってくる', /^友達から無言電話がかかる$/, /the silent phone call rings/],
    ['冬眠から覚めた熊が、春の川で魚をとる', /^熊が、魚をとる$/, /the bear catches a fish/],
    ['ハムスターが、夜中にかごから脱走する', /かごから脱走する$/, /slips away from the basket/],
    ['海賊船の少年が、星を頼りに宝島を目指す', /星を頼りに宝島を目指す$/, /guided by the stars/],
    ['彼女が海に向かって叫ぶ', /海に向かって叫ぶ$/, /shouts .*toward the sea/],
    ['会えない夜、彼女が受話器を持ったまま眠る', /受話器を持つ$/, /the phone receiver/],
    ['人間に化けたタヌキが、縁日で恋をする', /^タヌキが、胸に手を当てて、そっと笑う$/, /newly in love/],
    ['ベーシストが、弦の切れたベースで弾き続ける', /弦の切れたベースで弾き続ける$/, /the bass that snapped/],
    ['シンガーが、書きかけの歌詞を海に投げ捨てる', /書きかけの歌詞を海に投げ捨てる$/, /the half-written lyrics/],
    ['町の鼓笛隊が、雨の中を行進する', /行進する$/, /marching band from the town marches/],
    ['盗賊の娘が、王子の命を助ける', /王子の命を助ける$/, /the life of the prince/],
    ['祖母の葬式で、孫が下手なハーモニカを吹く', /^孫が、下手なハーモニカを吹く$/, /the grandchild plays/],
    ['友達から電話がかかってくる', /友達からの電話に出る$/, /./],
  ])('%s', (d, want, en) => {
    expect(peak(d)).toMatch(want)
    expect(english(d)).toMatch(en)
    expect(english(d)).not.toMatch(JA)
  })
  it('読めなかった部分は、使えていない所に出る', () => {
    expect(unused('火星に取り残された宇宙飛行士が、地球に手紙を書く')).toMatch(/火星に取り残された/)
    expect(unused('泣き虫の勇者が、だれも倒せなかった魔王に立ち向かう')).toMatch(/だれも倒せなかった/)
  })
  it('前は使えなかった説明も、読めるようになったものは話に入る', () => {
    expect(steps('余命を告げられた彼女が、最後の旅行で海に向かって笑う')).toContain('彼女が、余命を告げられる')
    expect(english('友達の少ない少年が、ギターと出会う')).toContain('the friendless boy')
  })
})

describe('英語の形が崩れない', () => {
  it.each([
    ['亡くなった祖母の手紙を読む', /reads the letter of the late grandmother/],
    ['直ったラジオから、亡くなった祖母の歌声が流れる', /the singing voice of the late grandmother drifts out of the repaired radio/],
    ['路上ライブの少年に、通りがかりの女性が千円札を渡す', /the passing woman gives/],
  ])('%s', (d, want) => {
    expect(english(d)).toMatch(want)
    // 「亡くなった」を2回言わない。副詞（slowly）を過去形にしない
    expect(english(d)).not.toMatch(/slowlied|late singing voice|fades into the light/)
    expect(english(d)).not.toMatch(JA)
  })
})
