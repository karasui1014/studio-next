import { describe, expect, it } from 'vitest'

import { checkWritten, dictionarySize, findMisreads, groupRhymes, lineTail, openToKana, overrideFor, readingChoices, readLine, readLyrics } from '..'
import { AMBIGUOUS_WORDS } from '../ambiguous'
import { buildDictionary } from '../dictionary'
import { AUDIT_CORPUS, EVAL_CORPUS, parseCorpus } from './corpus'
import { UNSEEN_1, UNSEEN_2, UNSEEN_3, UNSEEN_4 } from './corpus-unseen'
import { score } from './score'

const reading = (text: string) => readLine(text).reading
const mora = (text: string) => readLine(text).mora

const SETS = [
  { name: '点検の67行', source: AUDIT_CORPUS, size: 67 },
  { name: '辞書を書く前に用意した160行', source: EVAL_CORPUS, size: 160 },
  { name: '初見テスト1', source: UNSEEN_1, size: 102 },
  { name: '初見テスト2', source: UNSEEN_2, size: 213 },
  { name: '初見テスト3', source: UNSEEN_3, size: 120 },
  { name: '初見テスト4', source: UNSEEN_4, size: 208 },
]

describe('拍数の正しさ（正しい読みつきの歌詞で採点）', () => {
  // 目標は90%。いまはどれも98%を超えているので、辞書や決まりを直して急に悪くなったら気づけるように少し高めに置く
  it.each(SETS)('$name で、拍数がぴったり合う行が95%以上ある', ({ source, size }) => {
    const result = score(parseCorpus(source))
    expect(result.total).toBe(size)
    expect(result.exact / result.total, JSON.stringify(result.misses, null, 1)).toBeGreaterThanOrEqual(0.95)
  })

  it('語をつなぐと、もとの行に1文字も違わず戻る', () => {
    const odd = ['ＡＩが歌う　ｶﾞﾗｽの靴', '𠮷野家で🎵', 'がぎ'.normalize('NFD'), '宇宙（そら）を', '', '  ', '「100回」…！', 'I’m fine']
    for (const text of [...SETS.flatMap((s) => parseCorpus(s.source).map((l) => l.text)), ...odd]) {
      const tokens = readLine(text).tokens
      expect(tokens.map((t) => t.surface).join('')).toBe(text)
      for (const t of tokens) expect(text.startsWith(t.surface, t.start)).toBe(true)
    }
  })

  it('同じ行なら、いつも同じ答えになる', () => {
    expect(readLine('今日本当に君が好きだった')).toEqual(readLine('今日本当に君が好きだった'))
  })
})

describe('報告書（D3）で見つかった数えまちがい', () => {
  it.each([
    ['勿論', 4], ['喧騒', 4], ['財布', 3], ['毛布', 3], ['営業', 4], ['光る', 3], ['彷徨う', 4],
    ['会う', 2], ['持つ', 2], ['出る', 2], ['食べる', 3], ['切る', 2], ['寝る', 2], ['染まる', 3],
    ['翼', 3], ['美しい', 5], ['開く', 3], ['大人', 3], ['子供', 3], ['二度', 2], ['一度', 3], ['真ん中', 4],
    ['日々', 2], ['100', 2], ['1000', 2], ['2026', 8], ['AI', 4], ['SNS', 6], ['BGM', 6],
    ['goodbye', 2], ['little', 2], ['ＬＯＶＥ', 1], ['I’m', 1], ['don’t', 1],
  ])('%s は %i 拍', (text, expected) => {
    expect(mora(text)).toBe(expected)
  })
})

describe('数字', () => {
  it.each([
    ['100回', 'ひゃっかい'], ['2026年', 'にせんにじゅうろくねん'], ['3本', 'さんぼん'], ['6本', 'ろっぽん'], ['1000本', 'せんぼん'],
    ['1人', 'ひとり'], ['2人', 'ふたり'], ['3人', 'さんにん'], ['4人', 'よにん'], ['4時', 'よじ'], ['7時', 'しちじ'], ['9時', 'くじ'],
    ['10分', 'じゅっぷん'], ['20歳', 'はたち'], ['7つ', 'ななつ'], ['3階', 'さんがい'], ['1月1日', 'いちがつついたち'], ['1日1回', 'いちにちいっかい'],
    ['100万回', 'ひゃくまんかい'], ['三分の一', 'さんぶんのいち'], ['第3章', 'だいさんしょう'], ['何十回', 'なんじゅっかい'], ['数十年', 'すうじゅうねん'], ['何百回', 'なんびゃっかい'],
    ['23:59', 'にじゅうさんじごじゅうきゅうふん'], ['50%', 'ごじゅうぱーせんと'], ['3.14', 'さんてんいちよん'], ['1,000円', 'せんえん'], ['１０年', 'じゅうねん'], ['二〇二六年', 'にせんにじゅうろくねん'],
  ])('%s ＝ %s', (text, expected) => {
    expect(reading(text)).toBe(expected)
  })
})

describe('英語', () => {
  it('略語は1文字ずつ読み、英単語は音節で数える', () => {
    expect(reading('AI')).toBe('えーあい')
    expect(readLine('AI').tokens[0].kind).toBe('acronym')
    expect(mora('Baby I love you')).toBe(5)
    expect(reading('Aメロ')).toBe('えーめろ')
    expect(reading('R&B')).toBe('あーるあんどびー')
  })

  it('表に無い英単語は推定の印が付く', () => {
    expect(readLine('supercalifragilistic').hasGuess).toBe(true)
    expect(readLine('love').hasGuess).toBe(false)
  })
})

describe('2回目の手直し（2026-12-28）', () => {
  it.each([
    // 見つかった弱点
    ['目深にかぶった帽子', 'まぶかにかぶったぼうし'], ['灯台守', 'とうだいもり'], ['お茶を淹れて', 'おちゃをいれて'], ['稜線', 'りょうせん'],
    ['4つ打ち', 'よつうち'], ['四つ打ちのキック', 'よつうちのきっく'], ['DJ', 'でぃーじぇい'], ['ＤＪブース', 'でぃーじぇいぶーす'],
    // つながると読みが変わる
    ['幽霊船', 'ゆうれいせん'], ['高架橋', 'こうかきょう'], ['倉庫街', 'そうこがい'], ['終夜灯', 'しゅうやとう'], ['懐中時計', 'かいちゅうどけい'], ['屋根裏部屋', 'やねうらべや'],
    ['四分音符', 'しぶおんぷ'], ['16分休符', 'じゅうろくぶきゅうふ'], ['三つ編み', 'みつあみ'], ['あと一駅', 'あとひとえき'], ['三駅', 'さんえき'], ['一人前', 'いちにんまえ'], ['二人分の食器', 'ふたりぶんのしょっき'], ['一人分', 'ひとりぶん'], ['四人分', 'よにんぶん'], ['二皿', 'ふたさら'], ['三皿目', 'さんさらめ'], ['仕事帰り', 'しごとがえり'], ['4つ葉', 'よつば'], ['三拍子', 'さんびょうし'],
    // 辞書に無い2字の語を、訓で読む
    ['雪玉', 'ゆきだま'], ['隣町', 'となりまち'], ['床板', 'ゆかいた'],
    // 書き方が違っても いった
    ['海へ往った', 'うみへいった'], ['逝ってしまった', 'いってしまった'],
  ])('%s ＝ %s', (text, expected) => {
    expect(reading(text)).toBe(expected)
  })

  it.each([
    ['毎日船に乗る', 'まいにちふねにのる'], ['毎日帰りが遅い', 'まいにちかえりがおそい'], ['昨夜車で', 'ゆうべくるまで'], ['突然音が消えた', 'とつぜんおとがきえた'], ['全員歌を', 'ぜんいんうたを'],
    ['真夜中部屋で', 'まよなかへやで'], ['君の部屋', 'きみのへや'], ['三つ数えて', 'みっつかぞえて'], ['四つの季節', 'よっつのきせつ'], ['4分間', 'よんぷんかん'],
  ])('つながっていない語は、1つで立つ読みのまま：%s', (text, expected) => {
    expect(reading(text)).toBe(expected)
  })

  it.each([
    ['丘の上の風車', 'おかのうえのふうしゃ'], ['縁日の風車', 'えんにちのかざぐるま'], ['星の瞬き', 'ほしのまたたき'], ['瞬きをする', 'まばたきをする'],
    ['弦を歪ませて', 'げんをひずませて'], ['顔が歪む', 'かおがゆがむ'], ['罰が当たる', 'ばちがあたる'], ['罰を受ける', 'ばつをうける'],
    ['頭を垂れて', 'こうべをたれて'], ['袖を捲って', 'そでをまくって'], ['ページを捲って', 'ぺーじをめくって'], ['煙草を燻らせて', 'たばこをくゆらせて'],
  ])('前後の言葉で選ぶ：%s ＝ %s', (text, expected) => {
    expect(reading(text)).toBe(expected)
  })

  it.each([
    ['丘の上の風車が回る', '風車', ['かざぐるま', 'ふうしゃ']], ['風車が回る', '風車', ['かざぐるま', 'ふうしゃ']], ['薪をくべる', '薪', ['まき', 'たきぎ']],
    ['内海を渡る', '内海', ['ないかい', 'うちうみ']], ['星の瞬き', '瞬き', ['まばたき', 'またたき']], ['歪んだギター', '歪んだ', ['ゆがんだ', 'ひずんだ']],
    ['行き先は知らない', '行き先', ['いきさき', 'ゆきさき']], ['潮の香', '香', ['か', 'かおり', 'こう']],
  ])('どちらもあり得る語を、確かめたい語に出す：%s', (text, surface, expected) => {
    const item = findMisreads([readLine(text)]).find((m) => m.surface === surface)
    expect(item?.reason).toBe('ambiguous')
    expect(item?.seldom).toBe(false)
    expect(item?.candidates.map((c) => c.reading)).toEqual(expected)
  })

  it('決まった言い方では聞かない', () => {
    for (const text of ['背を向けて', '頭が痛い', '罰を受ける', '日記帳', '映画館', '袋小路', 'ページを捲る']) expect(findMisreads([readLine(text)]), text).toEqual([])
  })

  it('辞書に無い2字の語は、訓でつないでも推定の印が付く', () => {
    const { words } = buildDictionary()
    const token = readLine('雪扉').tokens[0]
    expect(words.has('雪扉')).toBe(false)
    expect(token).toMatchObject({ reading: 'ゆきとびら', source: 'guess' })
  })
})

describe('まわりの言葉で変わる読み', () => {
  it.each([
    ['雨が降りそう', 'あめがふりそう'], ['電車を降りた', 'でんしゃをおりた'], ['学校に通った', 'がっこうにかよった'], ['道を通った', 'みちをとおった'],
    ['金の指輪', 'きんのゆびわ'], ['お金がない', 'おかねがない'], ['紅を引いて', 'べにをひいて'], ['紅の空', 'くれないのそら'],
    ['夜が明ける', 'よがあける'], ['夜が好き', 'よるがすき'], ['愛し方', 'あいしかた'], ['君の方が', 'きみのほうが'],
    ['お腹が空いた', 'おなかがすいた'], ['席が空いた', 'せきがあいた'], ['来ない', 'こない'], ['来た', 'きた'], ['来る', 'くる'],
    ['何が', 'なにが'], ['何で', 'なんで'], ['子供の頃', 'こどものころ'], ['3時頃', 'さんじごろ'], ['お星様', 'おほしさま'],
    ['急いだ', 'いそいだ'], ['拭いて', 'ふいて'], ['会いたい', 'あいたい'], ['時が経てば', 'ときがたてば'], ['時を経て', 'ときをへて'],
    ['国々', 'くにぐに'], ['山々', 'やまやま'], ['線路沿い', 'せんろぞい'], ['嫁入り', 'よめいり'], ['今日本当に', 'きょうほんとうに'],
  ])('%s ＝ %s', (text, expected) => {
    expect(reading(text)).toBe(expected)
  })

  it('助詞の は・へ・を は、書いたままの読みと、声に出す音の両方を持つ', () => {
    const tokens = readLine('君は海へ夢を').tokens.filter((t) => t.kind === 'particle')
    expect(tokens.map((t) => [t.reading, t.sound])).toEqual([['は', 'わ'], ['へ', 'え'], ['を', 'お']])
  })
})

describe('ふりがな（宇宙（そら））', () => {
  it('かっこの中を読みとして使い、二重に数えない', () => {
    expect(reading('宇宙（そら）を見る')).toBe('そらをみる')
    expect(mora('運命(さだめ)')).toBe(3)
    expect(reading('生命（いのち）を')).toBe('いのちを')
  })

  it('掛け声は、ふりがなと取りちがえない', () => {
    expect(reading('夢（ラララ）')).toBe('ゆめららら')
    expect(mora('君が好き（好き）')).toBe(7)
  })
})

describe('出どころ', () => {
  it('辞書に無い漢字は推定と分かる', () => {
    const line = readLine('鬱蒼とした森')
    expect(line.hasGuess).toBe(true)
    expect(line.tokens[0]).toMatchObject({ surface: '鬱蒼', source: 'guess', mora: 4 })
    expect(line.tokens[line.tokens.length - 1]).toMatchObject({ surface: '森', source: 'dict' })
  })
})

describe('利用者が直した読み', () => {
  it('直した読みで数え直す。動詞は活用しても効く', () => {
    const token = readLine('夢を抱いて').tokens.find((t) => t.kind === 'verb')
    if (!token) throw new Error('動詞が見つからない')
    const fix = overrideFor(token, 'いだいて')
    expect(fix).toEqual({ key: '抱〜', reading: 'いだ' })
    const fixed = readLine('夢を抱けば', { [fix.key]: fix.reading })
    expect(fixed.reading).toBe('ゆめをいだけば')
    expect(fixed.tokens.find((t) => t.kind === 'verb')?.source).toBe('user')
  })

  it('1字の読みを直しても、熟語は変わらない', () => {
    expect(readLine('今と今日', { 今: 'こん' }).reading).toBe('こんときょう')
  })

  it('カタカナで入れても、ひらがなとして扱う', () => {
    expect(readLine('宿命', { 宿命: 'サダメ' })).toMatchObject({ reading: 'さだめ', mora: 3 })
  })

  it('どの語を直しても、その語の読みが必ず変わる', () => {
    // 直したのに効かない語があると、利用者は直しようがなくなる
    for (const { text } of [...parseCorpus(AUDIT_CORPUS), ...parseCorpus(UNSEEN_3)]) {
      readLine(text).tokens.forEach((token) => {
        if (!/[㐀-鿿A-Za-z0-9]/.test(token.surface) || token.ruby) return
        const tail = token.stem ? token.reading.slice(token.stem.reading.length) : ''
        const fix = overrideFor(token, `ぬぬぬ${tail}`)
        const again = readLine(text, { [fix.key]: fix.reading }).tokens.find((t) => t.start === token.start)
        expect(again?.reading, `${text} の ${token.surface}`).toBe(`ぬぬぬ${tail}`)
        expect(again?.source).toBe('user')
      })
    }
  })
})

describe('韻', () => {
  it('行末の母音を出す', () => {
    expect(lineTail(readLine('未来')).label).toBe('いあい')
    expect(lineTail(readLine('night')).label.endsWith('あい')).toBe(true)
    expect(lineTail(readLine('…！')).vowels).toEqual([])
  })

  it('同じ響きの行をまとめ、同じ言葉で終わる行とは分けて伝える', () => {
    const groups = groupRhymes(readLyrics('ポケットの中の未来\n雨が降っていた\nまだ誰も知らない世界\n君は泣いていた'))
    expect(groups.map((g) => [g.lines, g.kind])).toEqual([[[0, 2], 'vowel'], [[1, 3], 'same-word']])
    expect(groups[0].label).toBe('あい')
  })

  it('空の行や1行だけなら、何も返さない', () => {
    expect(groupRhymes(readLyrics('\n\n夢'))).toEqual([])
  })
})

describe('読み違えやすい語', () => {
  it('候補を、送りがなまで含めた形で返す', () => {
    const [item] = findMisreads(readLyrics('窓を開いて'))
    expect(item).toMatchObject({ line: 0, surface: '開いて', reason: 'ambiguous' })
    expect(item.candidates.map((c) => c.reading)).toEqual(['ひらいて', 'あいて'])
  })

  it('読みが1つしか無い形では聞かない（行った・通る・行う）', () => {
    expect(findMisreads(readLyrics('海へ行った\n道を通る\n式を行う')).filter((m) => /行|通/.test(m.surface))).toEqual([])
  })

  it('選んだ読みに開いても、ほかの部分は変わらない', () => {
    const lines = readLyrics('明日、君と「宇宙（そら）」へ！')
    const items = findMisreads(lines)
    expect(openToKana(lines[0], items[0].token, 'あす')).toBe('あす、君と「宇宙（そら）」へ！')
    expect(openToKana(lines[0], items[1].token)).toBe('明日、君と「そら」へ！')
  })

  it('いま採用している読みは、必ず候補の中にある', () => {
    for (const word of AMBIGUOUS_WORDS) {
      if (word.type === 'word') expect(word.candidates.map((c) => c.reading), word.surface).toContain(reading(word.surface))
    }
    for (const { source } of SETS) {
      for (const item of findMisreads(parseCorpus(source).map((l) => readLine(l.text)))) {
        // 読めない語・推定の語は、候補を出さずに読みを書いてもらう
        if (item.reason === 'guess' || item.reason === 'unknown') expect(item.candidates, item.surface).toEqual([])
        else expect(item.candidates.map((c) => c.reading), item.surface).toContain(item.current)
      }
    }
  })
})

describe('読めない語・合わない読みを出さない', () => {
  it('どんな漢字1字でも、空の読みを候補に出さない', () => {
    let unknown = 0
    // 漢字の範囲を7字おきに。1字ずつ、前後を歌詞らしい言葉にして見る
    for (let code = 0x4e00; code <= 0x9fa0; code += 7) {
      const line = readLine(`夜空に${String.fromCharCode(code)}が舞う`)
      if (line.tokens.some((t) => t.unknown)) unknown++
      for (const item of findMisreads([line])) {
        for (const c of item.candidates) expect(c.reading, item.surface).toMatch(/^[ぁ-ゖァ-ヺー]+$/)
      }
    }
    expect(unknown).toBeGreaterThan(0)
  })

  it('読めない語は、元の漢字のまま残して印を付ける', () => {
    const line = readLine('唖然として見てた')
    expect(line.tokens[0]).toMatchObject({ unknown: true, reading: '' })
    expect(line.reading).toContain('唖然')
  })

  it('熟語の中だけの読みは、候補に出さない', () => {
    const choices = (text: string, surface: string) => {
      const line = readLine(text)
      return (readingChoices(line, line.tokens.findIndex((t) => t.surface === surface))?.candidates ?? []).map((c) => c.reading)
    }
    expect(choices('隣の家の猫', '家')).toEqual(['いえ', 'うち'])
    expect(choices('人気の歌手', '人気')).toEqual([])
    expect(choices('人気のない道', '人気')).toContain('ひとけ')
  })

  it('書いた読みは、かなで、送りがなに合うときだけ使う', () => {
    const [token] = readLine('抱いて').tokens
    expect(checkWritten(token, 'いだいて')).toEqual({ kana: 'いだいて' })
    for (const bad of ['', '抱いて', 'daite']) expect(checkWritten(token, bad), bad).toHaveProperty('error')
  })

  it.each([
    ['2000年生まれ', 'うまれ'], ['3列目', 'れつめ'], ['国道246', 'にーよんろく'], ['陽キャ', 'ようきゃ'], ['人気のない道', 'ひとけのない'], ['お惣菜', 'おそうざい'],
  ])('%s は %s と読む', (text, part) => {
    expect(readLine(text).reading).toContain(part)
  })
})

describe('辞書', () => {
  it('3,000語以上あり、読みはすべてひらがな', () => {
    expect(dictionarySize()).toBeGreaterThan(3000)
    const { words, verbs } = buildDictionary()
    for (const [surface, kana] of words) expect(/^[ぁ-んゔー]+$/.test(kana), `${surface}/${kana}`).toBe(true)
    for (const list of verbs.values()) {
      for (const v of list) expect(/^[ぁ-んゔー]+$/.test(v.reading) && 'くぐすつぬぶむるう1い来'.includes(v.cls), v.stem).toBe(true)
    }
  })
})

describe('英字と記号でつながった言葉', () => {
  const read = (line: string) => readLine(line).reading.replace(/\s+/g, '')

  it('Wi-Fi・Lo-fi・X\'mas を、つないで1語として読む', () => {
    expect(read('Wi-Fiが切れた部屋')).toBe('わいふぁいがきれたへや')
    expect(read('WiFiが切れた部屋')).toBe('わいふぁいがきれたへや')
    expect(read('Lo-fiな夜更け')).toBe('ろーふぁいなよふけ')
    expect(read("X'masの夜")).toBe('くりすますのよる')
    expect(readLine('Wi-Fiが切れた部屋').hasGuess).toBe(false)
  })

  it('AM・PM は、時刻のときだけ文字の名前で読む', () => {
    expect(read('AM2時のコンビニ')).toBe('えーえむにじのこんびに')
    expect(read('11PMの電話')).toBe('じゅういちぴーえむのでんわ')
    expect(read('I AM the storm')).toBe('あいあむざすとーむ')
  })

  it('斜線の数字は、割合・日付・決まり文句で読み分ける', () => {
    const cases: [string, string][] = [
      ['1/2の約束', 'にぶんのいちのやくそく'], ['1/3の純情', 'さんぶんのいちのじゅんじょう'], ['12/25の約束', 'じゅうにがつにじゅうごにちのやくそく'],
      ['7/7に会おう', 'しちがつなのかにあおう'], ['2/14のチョコ', 'にがつじゅうよっかのちょこ'], ['24/7愛してる', 'とぅえんてぃーふぉーせぶんあいしてる'],
    ]
    for (const [line, kana] of cases) expect(read(line), line).toBe(kana)
  })

  it('歌詞によく出る英単語を、推定ではなく表で読む', () => {
    for (const line of ['Raindrops falling on my umbrella', 'We are the champions of the night', 'Detective in the midnight city', 'Bluetoothが切れた', 'TikTokで流行る', 'hip hopで揺れる']) {
      expect(readLine(line).hasGuess, line).toBe(false)
    }
  })
})

describe('前後の言葉で読みが決まるもの（12月に追加した分）', () => {
  it('まちがえやすい言葉を、歌詞でふつうの読みにする', () => {
    const cases: [string, string][] = [
      ['なす術もない', 'なすすべもない'], ['知る術はない', 'しるすべはない'], ['魔法の術', 'まほうのじゅつ'], ['話術が冴える', 'わじゅつがさえる'],
      ['上手から光が差す', 'かみてからひかりがさす'], ['舞台の上手に立つ', 'ぶたいのかみてにたつ'], ['上手に笑えない', 'じょうずにわらえない'], ['下手から主役が現れる', 'しもてからしゅやくがあらわれる'], ['下手な嘘', 'へたなうそ'],
      ['夜を越えて', 'よるをこえて'], ['夜を明かす', 'よをあかす'], ['夜を徹して', 'よをてっして'],
      ['搭乗口で振り返る', 'とうじょうぐちでふりかえる'], ['お前と飲んだ安酒が沁みる', 'おまえとのんだやすざけがしみる'], ['涙酒', 'なみだざけ'], ['光を発した', 'ひかりをはっした'],
    ]
    for (const [line, kana] of cases) expect(reading(line).replace(/\s+/g, ''), line).toBe(kana)
  })
})

