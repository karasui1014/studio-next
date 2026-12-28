import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts, readSong } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

/** 公開前の最後の確かめ（2026年12月28日）で見つけた読み違い。直した文だけでなく、近い形の文でも確かめる */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string): MvIdeaInput => ({ ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video' })
const gist = (d: string) => readSong(song(d)).story?.gist ?? ''
const steps = (d: string) => readSong(song(d)).story?.steps.map((s) => s.text) ?? []
const shots = (d: string) => generateConcepts(song(d), CONTEXT).concepts.slice(0, 1).flatMap((c) => expandConcept(song(d), CONTEXT, c).shots)
const english = (d: string) => shots(d).map((s) => `${s.imagePrompt}\n${s.videoPrompt}`).join('\n')

describe('話の中の人を、取りちがえない', () => {
  it('「彼女は…。ぼくは…」の、ぼくと彼女は別の人', () => {
    const s = steps('彼女は図書館で本を読む。ぼくは彼女に会いに行く')
    expect(s.some((x) => x.startsWith('彼女が') && x.includes('本を読む'))).toBe(true)
    expect(s.some((x) => /^彼女が、(彼女|会い)/.test(x))).toBe(false)
  })

  it('「引っ越すって友だちから電話が来て」。引っ越すのは友だち', () => {
    expect(gist('女の子が、引っ越すって友だちから電話が来て、泣く')).not.toMatch(/女の子が(、)?引っ越/)
  })

  it('同じ動きでも、する人が違えば、だまって消さない', () => {
    expect(gist('彼女が笑って、男の子も笑う')).toBe('彼女が笑い、男の子が笑う')
    expect(gist('母が手を振って、娘も手を振る')).toBe('母が手を振り、娘が手を振る')
    // 同じ人が同じことをするなら、できごとは1つのまま
    expect(steps('少年が走る。少年が走る')).toHaveLength(1)
  })
})

describe('まだ起きていないことを、起きたことにしない', () => {
  it.each([
    ['雨がやむように、女の子がてるてる坊主を作る', '雨がやむように'],
    ['妹が元気になるように、少年が歌う', '妹が元気になるように'],
    ['迷子の猫が帰ってくるように、少年が鈴を鳴らす', '迷子の猫が帰ってくるように'],
  ])('「〜ように」は願い：%s', (d, hope) => {
    expect(steps(d)).toHaveLength(1)
    expect(gist(d)).toContain(hope)
  })
})

describe('書いた動きが、別の動きやだまって消える文にならない', () => {
  it('「失敗する」は、勝ち負けの「負ける」ではない', () => {
    expect(steps('会社員が、仕事で失敗して、部長に怒られる')[0]).toBe('会社員が、仕事で失敗して、うつむく')
    expect(steps('チームが、決勝で負ける').join('')).not.toContain('うつむく')
  })

  it.each(['会社員が、たい焼きを食べて、ちょっと元気になる', '会社員が、たい焼きを食べて、元気になる', '会社員が、たい焼きを食べて、すこし元気になった'])('%s', (d) => {
    expect(gist(d)).toBe('会社員がたい焼きを食べ、元気になる')
    expect(steps(d)).toHaveLength(2)
  })

  it('「元気に」が様子を言うときは、これまでどおり動きにかかる', () => {
    expect(steps('男の子が、元気に走る')).toHaveLength(1)
  })

  it('笑われる・干す・破る', () => {
    expect(steps('男の子が、みんなに笑われて、うつむく')[0]).toBe('みんなが、男の子を笑う')
    expect(english('男の子が、みんなに笑われて、うつむく')).toContain('everyone laughs at the boy')
    expect(steps('男の子が笑われて、うつむく')[0]).toContain('笑われて')
    // 「笑いかける」は、ばかにして笑うのとは違う
    expect(english('男の子が、女の子に笑いかける')).toContain('smiles at the girl')
    expect(english('女の人が、屋上で洗濯物を干す')).toContain('hangs the laundry out to dry')
    expect(english('女の人が、手紙を破る')).toContain('tears')
  })
})

describe('知らせを、書いた内容と合わせる', () => {
  it('「最後は夜明け」と書いた人に、終わり方が書いていないとは言わない', () => {
    const told = (d: string) => readSong(song(d)).story?.assumed.join('') ?? ''
    for (const d of ['会社員が、港の灯台で叫ぶ。最後は夜明け', '少年が、夜の街を歩く。ラストは朝焼け']) {
      expect(told(d), d).toContain('最後に何をするかは書いていないので')
      expect(told(d), d).not.toContain('終わり方が書いていない')
    }
    expect(told('会社員が、港の灯台で叫ぶ')).toContain('終わり方が書いていないので')
  })
})

describe('英語と服が、書いた人に合っている', () => {
  it.each([
    ['警察官の姉が、夜の街を走る', 'the older sister who is a police officer'],
    ['漁師の父が、網を引く', 'the father who is a fisherman'],
  ])('仕事と家族は、同じ1人：%s', (d, en) => {
    expect(english(d)).toContain(en)
    expect(english(d)).not.toContain('officer’s older sister')
  })

  it('「漁師の娘」は、漁師の家の娘のまま', () => {
    expect(english('漁師の娘が、海で歌う')).toContain('the fisherman’s daughter')
  })

  it('「自分の写真」の自分を、書いた人に合わせる', () => {
    expect(english('娘が、自分の写真を撮る')).toContain('takes a photo of herself')
    expect(english('息子が、自分の写真を撮る')).toContain('takes a photo of himself')
    expect(english('友だちが、自分の写真を撮る')).toContain('takes a photo of themselves')
  })

  it('生まれたばかりの娘に、カーディガンを着せない', () => {
    const en = english('生まれたばかりの娘を、父が抱く')
    expect(en).toContain('a white baby gown')
    expect(en).not.toContain('beige cardigan')
    expect(english('娘が、駅で父を待つ')).toContain('beige cardigan')
  })

  it('「夜明けの屋上」「川原」の英語', () => {
    const en = english('男が、夜明けの屋上で、ギターを弾く')
    expect(en).toContain('Setting: the dawn-lit rooftop')
    expect(en).not.toContain('rooftop of the dawn')
    expect(english('妹が、犬と川原を走る')).toContain('the riverbank')
  })
})

describe('最後にすることを、だまって消さない', () => {
  const told = (d: string) => readSong(song(d)).story?.assumed.join('') ?? ''

  it.each([
    ['少女が屋上で歌う。最後は、みんなで歌う', '少女が屋上で歌い、最後はみんなが歌う'],
    ['少年が駅でギターを弾く。最後は全員で歌う', '少年が駅でギターを弾き、最後は全員が歌う'],
    ['少女が部屋で歌う。最後は、海で歌う', '少女が部屋で歌い、最後は海で歌う'],
    ['少年が教室で踊る。最後は、屋上で踊る', '少年が教室で踊り、最後は屋上で踊る'],
  ])('%s', (d, want) => {
    expect(gist(d)).toBe(want)
    expect(told(d)).not.toContain('最後に何をするかは書いていない')
  })

  it('最後のことだけを書いた人に、書いていないと言わない', () => {
    for (const d of ['最後は、みんなで歌う', '最後は双子の妹が仮面を外す']) expect(told(d), d).toContain('そのあとの様子は書いていないので')
  })

  it('曲の使い方の希望と、主語が書いてある文の「みんなで」は、そのまま', () => {
    expect(gist('みんなで歌いたい曲です。少女が走る')).toBe('少女が走る')
    expect(gist('バンドが屋上で演奏する。最後は観客も全員で歌う')).toBe('バンドが屋上で演奏し、最後は観客が歌う')
  })
})
