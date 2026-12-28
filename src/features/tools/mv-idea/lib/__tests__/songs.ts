import { createEmptyInput, type MvIdeaInput } from '../types'

/** ジャンルも感情も違う12曲（説明文はテスト用に書いたもの） */
const song = (o: Partial<MvIdeaInput>): MvIdeaInput => ({ ...createEmptyInput(), media: 'YouTube', mode: 'ai-video', ...o })

export const SONGS: MvIdeaInput[] = [
  song({ title: '灯火', description: '亡くなった祖母が毎晩ともしてくれた港町の灯台の明かりを、大人になった孫が思い出す。最後に自分が灯りをともす側になる', genre: 'バラード', mood: '切ない、あたたかい', durationText: '4:12' }),
  song({ title: 'レッドライン', description: '終電を逃した会社員がギターを抱えて屋上で叫ぶロック', genre: 'ロック', mood: '激しい、熱い', durationText: '3:05', bpm: '172' }),
  song({ title: 'まほうのクリームソーダ', description: '女子高生3人が放課後の喫茶店でクリームソーダを飲むアイドル曲', genre: 'アイドルポップ', mood: '元気、かわいい', durationText: '3:20', bpm: '132' }),
  song({ title: '午前二時の本棚', description: '眠れない夜に古本を読みながら聴くローファイ', genre: 'lofi hip hop', mood: '落ち着く', durationText: '2:40', bpm: '78' }),
  song({ title: 'NEON DIVE', description: '水没した未来都市をバイクで走り抜けるEDM', genre: 'EDM', mood: 'かっこいい、疾走感', durationText: '3:00', bpm: '128' }),
  song({ title: '雪の終着駅', description: '十年ぶりに帰郷した女が誰もいない駅で汽車を待つ演歌', genre: '演歌', mood: '哀しい', durationText: '4:30' }),
  song({ title: 'ねこのパンやさん', description: 'ねこがパンを焼いて森の動物に配る子ども向けの歌', genre: '童謡', mood: '楽しい', durationText: '1:50' }),
  song({ title: '嘘つきピエロ', description: '裏切った恋人への怒りと嫉妬を歌うダークポップ', genre: 'ボカロ', mood: '怒り、嫉妬', durationText: '2:55' }),
  song({ title: '深夜の首都高', description: '深夜の首都高を走りながら聴く曲。もう会えない人の助手席', genre: 'シティポップ', mood: 'おしゃれ、寂しい', durationText: '3:45', bpm: '108' }),
  song({ title: 'Glass Garden', description: '誰もいない温室で少女とロボットが花を育てるワルツ', genre: 'クラシック', mood: '幻想的', durationText: '2:30' }),
  song({ title: '月曜をぶっとばせ', description: '宇宙人がカラオケで優勝する爆笑コメディ。舞台は火星', genre: 'パンク', mood: '笑える', durationText: '2:20' }),
  song({ title: '祭囃子の向こう', description: '夏祭りの夜、狐のお面をつけた少年と少女が神社の石段で出会う', genre: '和ロック', mood: 'エモい', durationText: '3:50', bpm: '145' }),
]
