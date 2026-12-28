import { describe, expect, it } from 'vitest'

import { BUILTIN_PROMPTS } from '../data'
import { adviseZero, asideText, filterAndSort, parseKeyword } from '../search'
import { createEmptyFilters, normalizeEntry, vocalLabel, wordLabel, type PromptEntry } from '../types'

/**
 * いろいろな言い方の試験集。
 * 1つの言葉を直すと別の言葉が壊れやすいので、まとめて見張る。
 */

const NONE = () => false
const find = (keyword: string) => filterAndSort(BUILTIN_PROMPTS, { ...createEmptyFilters(), keyword }, 'recommended', NONE)
const ids = (keyword: string) => find(keyword).map((e) => e.id)
const advice = (keyword: string) => adviseZero(BUILTIN_PROMPTS, { ...createEmptyFilters(), keyword }, NONE)
const said = (keyword: string) => asideText(parseKeyword(keyword).asides).join('\n')
const used = (keyword: string) => parseKeyword(keyword).terms.map((t) => t.shown ?? t.label)
const isRap = (e: PromptEntry) => /ラップ|ヒップホップ|ドリル|\brap\b/i.test([e.genre, e.subgenre, e.title, ...e.tags].join(' '))

describe('言葉の一部だけを拾わない', () => {
  it('「スラップベース」で、ラップの見本を出さない', () => {
    for (const w of ['スラップベース', 'スラップ', 'slap bass']) {
      expect(find(w).length, w).toBeGreaterThan(0)
      expect(find(w).filter(isRap).map((e) => e.title), w).toEqual([])
      expect(find(w).every((e) => /slap/i.test(e.prompt)), w).toBe(true)
    }
  })

  it('「バロック」で、ロックの見本を出さない。見本が無いことを伝えて、近い分野へ案内する', () => {
    for (const w of ['バロック', 'バロック音楽', 'バロックの曲']) {
      expect(ids(w), w).toEqual([])
      const a = advice(w)
      expect(a.noSample.join(), w).toContain('バロック')
      expect(a.isNear, w).toBe(true)
      expect(a.genres[0].name, w).toBe('インストゥルメンタル')
      expect(a.didYouMean, w).toEqual([])
    }
  })

  it('「ハンドクラップ」「ラッパ」に、「もしかして：ラップ」と言わない', () => {
    for (const w of ['ハンドクラップ', 'クラップ', '手拍子']) expect(ids(w), w).toEqual(ids('ハンドクラップ'))
    for (const w of ['ハンドクラップ', 'ラッパ']) {
      expect(find(w).length, w).toBeGreaterThan(0)
      expect(advice(w).didYouMean, w).toEqual([])
    }
  })

  it('音楽の言葉を含むだけの、別の言葉では見つからない', () => {
    const words = [
      'ブロック', 'アンロック', 'クロック', 'ロックダウン', 'ロックスター', 'テクノロジー', 'ブルーライト', 'バス停', 'データベース', 'ベースボール',
      'ベースキャンプ', 'ドラム缶', 'ポップコーン', 'ポップアップストア', 'メタルフレームの眼鏡', 'ソウルメイト', 'ラップトップ', 'ラッピング',
      'グラップラー', 'ハウスダスト', 'ネットワーク', 'ペットボトル', 'タイヤがパンクした', 'トラップにかかった', '春日部', '北海道', '海賊', '冬眠', '歯車', '女王', '水曜日',
    ]
    for (const w of words) {
      expect(ids(w), w).toEqual([])
      expect(advice(w).didYouMean, w).toEqual([])
      expect(advice(w).isNear, w).toBe(false)
    }
  })

  it('本物の音楽の言葉は、つながっていても見つかる', () => {
    for (const w of ['ロック', 'トラップ', 'トラップビート', 'ドラム', 'バスドラム', 'ベース', 'テクノポップ', 'ギターポップ', 'カフェミュージック', 'ボカロ曲', 'ジャズバラード', 'ピアノソロ', 'K-POP', 'ハウスっぽい曲', 'バーチャルアイドル']) {
      expect(find(w).length, w).toBeGreaterThan(0)
    }
  })

  it('打ち間違いには、これまでどおり「もしかして」を出す', () => {
    expect(advice('シテイポップ').didYouMean).toContain('シティポップ')
  })
})

describe('声と人の読み分け', () => {
  it('「さびしい」を、曲のサビと読まない', () => {
    expect(ids('さびしい')).toEqual(ids('寂しい'))
    expect(used('サビしい夜')).toEqual(['さびしい', '夜'])
    expect(used('サビで盛り上がる曲')).toEqual(['盛り上がる'])
  })

  it('打ち消した声・比べて下げた声は外す', () => {
    for (const w of ['女性ボーカルではなく男性', '女性より男性がいい', '女性じゃなくて男性の声']) {
      expect(find(w).length, w).toBeGreaterThan(0)
      expect(find(w).every((e) => e.vocal === 'male' || e.vocal === 'mixed'), w).toBe(true)
      expect(find(w).some((e) => e.vocal === 'male'), w).toBe(true)
      expect(said(w), w).toContain('外しています')
    }
  })

  it('どちらでもよいなら、声で絞らない', () => {
    for (const w of ['男女どちらでも', '男でも女でもいい', '声は問わない']) {
      expect(find(w).length, w).toBe(BUILTIN_PROMPTS.length)
      expect(said(w), w).toBe('声は、どちらでもよいものとして探しています。')
    }
  })

  it('歌に出てくる人・聴く人は、声の指定にしない', () => {
    for (const w of ['男の子に向けた応援歌', '女の子の片思いの歌', '彼氏に振られた女の子の歌', '失恋した男性の曲']) {
      expect(find(w).length, w).toBeGreaterThan(0)
      expect(said(w), w).toContain('声の指定ではなく人の話として読みました')
    }
    expect(used('裏声が綺麗な男性の歌')).toEqual(['男性'])
    expect(find('彼女に贈る歌を、男の声で').every((e) => e.vocal !== 'female')).toBe(true)
  })

  it('歌のない曲は、インストだけにする', () => {
    for (const w of ['歌なし', '声のないリラックス音楽', '歌の入っていないピアノ曲']) {
      expect(find(w).length, w).toBeGreaterThan(0)
      expect(find(w).every((e) => e.vocal === 'instrumental'), w).toBe(true)
    }
  })
})

describe('要らないと書いた音・曲の途中の話', () => {
  it('「〜なし」の音が入っている見本は出さない', () => {
    expect(find('ギターなし').length).toBeGreaterThan(0)
    expect(find('ギターなし').some((e) => e.instruments.some((i) => i.includes('ギター')))).toBe(false)
    expect(used('ギターじゃなくてピアノ')).toEqual(['ピアノ'])
  })

  it('「ないと」「控えめ」「すぎない」は、要らないと読まない', () => {
    expect(used('ピアノがないと寂しい')).toEqual(['ピアノ', '寂しい'])
    expect(said('ドラムは控えめなロック')).toContain('どちらとも決められない')
    expect(find('激しすぎないロック').length).toBe(find('ロック').length)
  })

  it('途中で変わる話は条件にせず、曲全体の話だけで探す', () => {
    expect(used('最初は静かで、最後のサビで爆発するロック')).toEqual(['ロック'])
    expect(used('切ないけど、最後は温かくなる')).toEqual(['切ない'])
    expect(used('途中でラップが入るJ-POP')).toEqual(['J-POP'])
    expect(used('イントロが印象的な夏の歌')).toEqual(['夏'])
    expect(used('イントロからサビまで全部激しいメタル')).toEqual(['激しい', 'メタル'])
    expect(used('Aメロは静か、サビで爆発するアニソン')).toEqual(['アニソン'])
    expect(said('最後に転調する切ないバラード')).toContain('「最後に転調する」は、曲の途中で変わる話')
  })

  it('速さの数字も読む', () => {
    for (const w of ['100BPMくらいのおしゃれな曲', 'テンポ100くらいのおしゃれな曲']) {
      expect(find(w).length, w).toBeGreaterThan(0)
      expect(find(w).every((e) => Math.abs((e.bpmNumber ?? 0) - 100) <= 12), w).toBe(true)
    }
  })
})

describe('文で頼んでも、使わなかったことを隠さない', () => {
  it('全部に合う見本が無ければ、いちばん近いものを出して、外した言葉を伝える', () => {
    expect(find('雨の日のカフェで流れるボサノバ')[0].title).toContain('ボサノヴァ')
    expect(said('雨の日のカフェで流れるボサノバ')).toContain('「雨」は条件から外しました')
    expect(said('男性ボーカルのアニソン')).toContain('「BPM・声・楽器を変える」')
  })

  it('「BGM」よりも、どんな曲かが分かる言葉を残す', () => {
    expect(used('ラスボス戦のBGM')).toEqual(['ラスボス'])
    expect(find('ラスボス戦のBGM')[0].genre).toBe('ゲーム音楽')
  })

  it('作品や歌手の名前は使わず、その理由を伝える', () => {
    for (const w of ['「君の名は。」みたいな疾走感のあるバンド曲', '髭男みたいな曲', 'アニメ「鬼滅の刃」のような和風の曲']) {
      expect(said(w), w).toMatch(/「(君の名は。|髭男|鬼滅の刃)」は使っていません。/)
    }
    expect(find('「君の名は。」みたいな疾走感のあるバンド曲').length).toBeGreaterThan(0)
  })

  it('同じ言葉を2回並べない・ばらばらの切れ端を見せない', () => {
    const lines = [
      '最初は静かで、最後のサビで爆発するロック', '雨音とピアノのローファイ', 'バスドラムが強い', 'カッティングギターが気持ちいいシティポップ',
      '辛い時に立ち直る曲', '思春期のもやもや', '夜勤明けに聴くやさしい曲', '深夜のファミレスで一人聴く曲', '王子様とお姫様の歌', 'サビしか盛り上がらない曲', '少女漫画みたいな恋の曲',
    ]
    for (const line of lines) {
      const { asides, terms } = parseKeyword(line)
      const words = asides.map((a) => a.word)
      expect(new Set(words).size, line).toBe(words.length)
      for (const w of words) expect(line.normalize('NFKC'), `${line} / ${w}`).toContain(w)
      // 使った言葉を、使わなかったとは言わない
      for (const a of asides) if (a.kind === 'unused') expect(terms.map((t) => t.shown), line).not.toContain(a.word)
    }
    expect(said('辛い時に立ち直る曲')).not.toContain('「立ち」')
    expect(said('夜勤明けに聴くやさしい曲')).toContain('「夜勤明け」')
    expect(said('深夜のファミレスで一人聴く曲')).toContain('「ファミレス」「一人」')
    expect(said('髭男みたいな曲')).not.toContain('髭男み')
  })

  it('同じ入力なら、いつも同じ答え', () => {
    const once = ids('雨の夜に一人で聴く失恋バラード')
    ids('ロック')
    expect(ids('雨の夜に一人で聴く失恋バラード')).toEqual(once)
  })
})

describe('画面に英語の内部値を出さない', () => {
  it('声の値は、書き方が違っても日本語で見せる', () => {
    const cases: [string, string][] = [
      ['female', '女性ボーカル'], ['Female', '女性ボーカル'], ['male', '男性ボーカル'], ['MALE ', '男性ボーカル'],
      ['mixed', '男女/コーラス'], ['duet', '男女/コーラス'], ['instrumental', 'インスト(歌なし)'], ['', ''],
    ]
    for (const [value, label] of cases) expect(vocalLabel(value), value).toBe(label)
    expect(wordLabel('instrumental')).toBe('インスト(歌なし)')
    expect(wordLabel('切ない')).toBe('切ない')
  })

  it('保存してある値は変えない', () => {
    const entry = normalizeEntry({ id: 'x', title: 'a', prompt: 'b', vocal: 'Female', tags: ['female'] }, 'imported')!
    expect(entry.vocal).toBe('Female')
    expect(entry.tags).toEqual(['female'])
  })
})

describe('英文の折り返し', () => {
  it('単語の途中で折る指定（break-all）を、この工房の画面で使わない', () => {
    const sources = import.meta.glob<string>('../../*.tsx', { query: '?raw', import: 'default', eager: true })
    expect(Object.keys(sources).length).toBeGreaterThan(5)
    for (const [file, text] of Object.entries(sources)) expect(text, file).not.toMatch(/break-all|wrap-anywhere|break-anywhere/)
  })
})

describe('外す順番と、使わなかった言葉の見せ方', () => {
  it('速さとジャンルの両方に合う見本が無いときは、ジャンルを残す。速さはあとで替えられるため', () => {
    expect(used('BPM128のハウス')).toEqual(['ハウス'])
    expect(find('BPM128のハウス').every((e) => /ハウス/.test([e.title, e.genre, e.subgenre, ...e.tags].join(' ')))).toBe(true)
    expect(said('BPM128のハウス')).toContain('「BPM128」は条件から外しました')
    // 両方に合うなら、どちらも使う
    expect(used('BPM90のヒップホップ')).toEqual(['BPM90', 'ヒップホップ'])
  })

  it('使わなかった言葉を、途中で切って見せない', () => {
    const cases: [string, string][] = [
      ['ギターが泣いてる感じ', '「泣いてる」'], ['泣いている君に贈るバラード', '「泣いている」'], ['夜の高速道路を走りながら聴く', '「走りながら」'],
      ['チルいけど眠くならない作業用', '「眠くならない」'], ['寒くなる季節のバラード', '「寒くなる」'], ['降りしきる雨のピアノ', '「降りしきる」'],
      ['走る電車のテクノ', '「走る」'], ['壊れた時計のアンビエント', '「壊れた」'],
    ]
    for (const [text, word] of cases) expect(said(text), text).toContain(word)
  })

  it('外したせいで0件になったら、外さずに探す入口を出す', () => {
    expect(ids('ギターなしのロック')).toEqual([])
    const [first] = advice('ギターなしのロック').relax
    expect(first.label).toBe('「ギター」が入ったものもふくめて探す')
    expect(first.count).toBe(find('ロック').length)
    expect(find(first.patch.keyword!).length).toBe(first.count)
  })

  it('「推し活ソング」「昭和のアイドル歌謡」を読む', () => {
    expect(said('推し活ソング')).toBe('')
    expect(ids('推し活ソング')).toEqual(ids('推し'))
    expect(find('昭和のアイドル歌謡')[0].title).toContain('昭和歌謡')
  })
})
