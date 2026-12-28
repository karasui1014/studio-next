import { describe, expect, it } from 'vitest'

import { expandConcept, generateConcepts, readSong } from '../generate'
import { createEmptyInput, type MvIdeaInput } from '../types'

/**
 * 最後の通し確認で、はじめての会員さん役・作り慣れた会員さん役が見つけたこと。
 * 「書いた文と、ちがう話になる」ものを、文そのものでなく、同じ形の文でも確かめる。
 */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string, o: Partial<MvIdeaInput> = {}): MvIdeaInput =>
  ({ ...createEmptyInput(), description, durationText: '3:20', mode: 'ai-video', ...o })
const read = (d: string, o: Partial<MvIdeaInput> = {}) => readSong(song(d, o))
const gist = (d: string) => read(d).story?.gist ?? ''
const steps = (d: string) => read(d).story?.steps.map((s) => s.text) ?? []
const plansOf = (d: string, o: Partial<MvIdeaInput> = {}) => {
  const input = song(d, o)
  return generateConcepts(input, CONTEXT).concepts.map((c) => expandConcept(input, CONTEXT, c))
}
/** 見せ場の英語 */
const peakEn = (d: string) => plansOf(d)[0].shots.find((s) => s.scene.startsWith('見せ場:'))?.videoPrompt ?? ''
/** 参照画像の一覧（日本語）を、1つの文字列にしたもの */
const looks = (d: string) => JSON.stringify(plansOf(d)[0].consistency)

describe('書いた文と、ちがう話にしない', () => {
  it.each([
    ['男の人が、彼女の手をにぎる', '男の人が彼女の手をにぎる'],
    ['女の人が、彼の背中を見送る', '女の人が彼の背中を見送る'],
    ['男の子が、父の写真を撮る', '男の子が父の写真を撮る'],
  ])('だれの手・背中・写真かを残す：%s', (text, want) => {
    expect(gist(text)).toBe(want)
  })

  it.each([
    ['女の子が、朝早くパンを焼く', '朝早く', 'early in the morning'],
    ['男の人が、髪を短く切る', '短く', 'short'],
    ['女の人が、玉ねぎを薄く切る', '薄く', 'the onion into thin slices'],
    ['男の子が、壁を赤く塗る', '赤く', 'the wall red'],
    ['男の人が、深くおじぎをする', '深く', 'bows deeply'],
  ])('「早く」「短く」を動詞と読まない：%s', (text, word, en) => {
    expect(steps(text)).toHaveLength(1)
    expect(gist(text)).toContain(word)
    expect(peakEn(text)).toContain(en)
  })

  it('話し言葉でも、したことが残る', () => {
    expect(gist('お風呂あがりにアイス食べて元気出た')).toBe('主人公が、お風呂あがりにアイスを食べ、元気が出る')
    expect(gist('女の子が、飼っていた犬の写真を見る')).toBe('女の子が飼っていた犬の写真を見る')
    expect(gist('女の子が、離れて暮らす母に電話する')).toBe('女の子が母に電話する')
    expect(steps('男の子が、先生に怒られて泣く')[0]).toBe('先生が、男の子を怒る')
    expect(read('寝る前にビデオ通話して、先に寝ちゃうのが好き').unused ?? []).not.toContain('先に寝ちゃう')
    expect(gist('寝る前にビデオ通話して、先に寝ちゃうのが好き')).not.toContain('好く')
  })

  it('「〜を買いに来る女の子に」は、女の子が来る', () => {
    for (const [d, who] of [
      ['店員の男の子が、毎日パンを買いに来る女の子に、声をかけられない', '女の子が、毎日パンを買いに来る'],
      ['店員の男の人が、毎朝コーヒーを飲みに来る女の人に、声をかけられない', '女の人が、毎朝コーヒーを飲みに来る'],
    ]) expect(steps(d)).toContain(who)
  })

  it('思っていただけのことを、起きたことにしない', () => {
    const s = read('だれも来ないと思っていたのに、昔の友達がやって来る')
    expect(s.story?.steps.map((x) => x.text)).toEqual(['友達が、やって来る'])
    expect(s.unused?.join()).toContain('だれも来ないと思っていたのに')
    expect(steps('店員が、だれも来ないと思って店を閉める')).toEqual(['店員が、店を閉める'])
  })

  it('説明の文を、見せ場にしない', () => {
    expect(steps('上京して3年目の女の子が、駅で手紙を読む')).toEqual(['女の子が、手紙を読む'])
    expect(steps('女の子が、子ども用のいすに座る')).toEqual(['女の子が、子ども用のいすに座る'])
    expect(steps('結婚して十年の夫婦が、海を歩く')).toEqual(['夫婦が、海を歩く'])
    expect(steps('手紙は自分を作った博士からのものだったと分かる').join()).not.toContain('自分を作る')
    expect(steps('女の人が、もういない恋人に宛てた手紙を燃やす')).toEqual(['女の人が、手紙を燃やす'])
    expect(steps('女の子が、高校のときに別れた彼のことを思い出す')).toContain('女の子が、彼を思い出して、目を閉じる')
  })
})

describe('かごの話に、鎖や鳥かごを出さない', () => {
  const cuts = (d: string) => plansOf(d).flatMap((p) => p.shots.map((s) => s.scene)).join('\n')
  it.each(['女の人が、洗濯かごを抱えて、屋上で白いシャツを干す', '女の人が、買い物かごを持って商店街を歩く', '自転車のかごにネギがはみ出している。女の人が、坂道をのぼる'])('%s', (d) => {
    expect(cuts(d)).not.toMatch(/鎖|鳥かご|檻/)
  })
  it('鳥かごと書いてあれば、鳥かごを出す。書いていない鎖は出さない', () => {
    const all = cuts('女の子が、鳥かごの小鳥を空に放す')
    expect(all).toContain('鳥かご')
    expect(all).not.toContain('鎖')
  })
})

describe('人の服と、英語の人物', () => {
  it.each(['女子高生の娘が、駅で父を待つ', '息子が、父のギターを弾く', '娘が、父の店を開ける', '孫娘が、花火を打ち上げる'])('娘・息子に、赤ちゃんの服を着せない：%s', (d) => {
    expect(looks(d)).not.toMatch(/産着|baby/)
  })
  it('仕事を持つ家族は、その仕事の服', () => {
    expect(looks('漁師の父が、海で網を引く')).toContain('防水の作業着')
    expect(looks('大工の祖父が、孫にいすを作る')).toContain('道具袋')
    expect(looks('女子高生の娘が、駅で父を待つ')).toContain('制服')
  })
  it.each([
    ['漁師の父が、海で網を引く', 'the father who is a fisherman'],
    ['高校生の孫娘が、花火を打ち上げる', 'the granddaughter who is a high school student'],
    ['女子高生の娘が、駅で父を待つ', 'the daughter who is a high school girl'],
    ['大学生の兄が、駅で手をふる', 'the older brother who is a college student'],
    ['漁師の娘が、海を見る', 'the fisherman’s daughter'],
  ])('「AのB」が同じ人か、別の人か：%s', (d, en) => {
    expect(peakEn(d)).toContain(en)
  })
})

describe('英語が、書いた意味と合っている', () => {
  it.each([
    ['女の子が、自分の写真を撮る', 'takes a photo of themselves'],
    ['男の子が、父の写真を撮る', 'takes a photo of the father'],
    ['男の人が、海で写真を撮る', 'takes a photo.'],
    ['男の子が、ポストに手紙を入れる', 'puts the letter into the mailbox'],
    ['祖母が、かばんにお弁当を入れる', 'puts the lunch box into the bag'],
    ['娘が、海辺の写真館を開ける', 'the photo studio'],
    ['女の子が、レモンを空に投げる', 'throws the lemon'],
    ['女の子が、飼っていた犬の写真を見る', 'the photograph of the pet dog'],
    ['女の人が、彼の背中を見送る', 'watches the back of the young man'],
  ])('%s', (d, en) => {
    expect(peakEn(d)).toContain(en)
  })
})

describe('場面の順番と場所', () => {
  /** 書いた場面が、はじめて映る順番（見せ場は、サビに置くので数えない） */
  const orderOf = (d: string) => {
    const list = read(d).story?.steps.filter((s) => s.role !== 'peak' && s.role !== 'past').map((s) => s.text) ?? []
    return plansOf(d).map((p) => list.map((t) => p.shots.findIndex((x) => x.scene.replace(/（.*?）/g, '').includes(t))))
  }
  it.each([
    '女性が、机で手紙を書く。雨の中を走って、ポストに手紙を入れる。最後に、返事が届いて笑う。',
    '少女が、部屋で荷物をつめる。駅で母と別れる。列車に乗って、海の見える町に着く。最後に、海に向かって歌う。',
    '少年が、教室でいじめられる。夜、ひとりで海まで歩いて、星を見る。',
  ])('書いた順に映る：%s', (d) => {
    for (const at of orderOf(d)) {
      expect(at.every((x) => x >= 0)).toBe(true)
      expect(at).toEqual([...at].sort((a, b) => a - b))
    }
  })
  it('見せ場よりあとの場面を、最初のサビより前に出さない', () => {
    for (const p of plansOf('少女が、部屋で荷物をつめる。駅で母と別れる。列車に乗って、海の見える町に着く。')) {
      const chorus = p.shots.findIndex((s) => s.scene.startsWith('見せ場:'))
      expect(p.shots.slice(0, chorus).map((s) => s.scene).join()).not.toMatch(/列車に乗る|町に着く/)
    }
  })
  it('場所が1つしか書いていなくても、ほかの場面をその場所にしない', () => {
    const d = '高校生の孫娘が、祖父の代わりに最後の一発を打ち上げる。病室の窓から、祖父がその花火を見ている。'
    for (const p of plansOf(d)) {
      const peak = p.shots.find((s) => s.scene.startsWith('見せ場:'))
      expect(peak?.scene).toContain('打ち上げる')
      expect(`${peak?.background}${peak?.videoPrompt}`).not.toMatch(/病室|hospital/)
    }
    expect(read(d).story?.assumed.join()).toContain('場所は書いていないので')
  })
})

describe('感情の欄に、ふだんの言葉で書いても読める', () => {
  it.each(['あったかい', 'ぽかぽか', '爽やか', '力強い', 'しっとり', 'テンション高め', 'キュンとする', '胸が苦しい'])('%s', (mood) => {
    expect(read('女の子が、海で貝がらを拾う', { mood }).missing.join()).not.toContain('感情')
  })
})
