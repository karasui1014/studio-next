import type { Cue } from './lyrics'
import { GENRE_BY_WORD, MOOD_BY_WORD, escapeRe, guardFor, negatedAfter, negationLength, normalize, scanJapanese } from './scan'
import { INSTRUMENTS } from './vocab'

/**
 * 「最初は静かで、最後のサビで爆発する」のような、曲の途中で変わる話を読む。
 *
 * ■ なぜ分けて読むか
 * スタイル欄の言葉は曲全体に効く。「最初は静か」の「静か」をそこへ入れると、曲がまるごと静かになってしまう。
 * 場所の決まった話は、歌詞の見出しに書く指示（角かっこ）にして、曲全体の雰囲気からは外す。
 *
 * ■ 決まり
 * - 場所の言葉のすぐ近くに、音の様子を表す言葉があるときだけ読む。「最初のデート」「夏の終わり」は、曲の場所の話ではない。
 * - 読んだ範囲は記録して、ほかの読み取りに渡さない。文の終わりの「ロック」のような曲の種類は、全体の話として残す。
 * - 打ち消し（「イントロはドラムなしで」）は、見出しへの指示にするが、範囲は残す。入れない音の説明でも使うため。
 */

export type PlaceId =
  | 'start' | 'intro' | 'verse' | 'first' | 'second' | 'pre' | 'chorus' | 'final' | 'drop' | 'break' | 'bridge' | 'late' | 'outro' | 'end'
  | 'beforeFinal' | 'pre1' | 'pre2' | 'chorus1' | 'chorus2' | 'chorus12' | 'half1' | 'half2'

interface Item {
  from: number
  to: number
  add: string
  label: string
  /** 終わり方の話か（フェードアウトなど）。「最後は〜」を、最後のサビと終わりのどちらに置くかに使う */
  kind: 'quiet' | 'loud' | 'ending' | 'mood' | 'sound' | 'genre' | 'off'
}

export interface FlowPart {
  place: PlaceId
  /** 画面に出す場所の名前 */
  at: string
  items: { add: string; label: string; kind: Item['kind'] }[]
}

export interface Flow {
  parts: FlowPart[]
  /** 「だんだん速く」のような、曲を通した変化 */
  gradual: { label: string; tag: string } | null
  cues: Cue[]
  /** 場所の指示にはならない、出だしの英語（サビ始まりなど） */
  opening: string[]
  /** スタイル欄に足す、流れの英語。言うことが無ければ空 */
  style: string[]
  /** 歌なしの曲のときに、見出しの代わりにスタイル欄へ書く英語 */
  instStyle: string[]
  keyChange: boolean
  /** 読んだ範囲を \uE000 に置き替えた文 */
  rest: string
}

/** 「サビの前」。「サビ前半」の前は、別の言葉 */
const BEFORE = '(?:の直前|直前|の手前|手前|の前(?!半)|前(?!半)|に入る前|に行く前|に入る直前)'

const PLACES: [PlaceId, RegExp, string, 'strong' | 'weak'][] = [
  // 「前」を読み落とすと、いちばん盛り上げたい最後のサビを、静かにする指示になってしまう
  ['beforeFinal', new RegExp(`(?:最後の|ラスト?の?|終盤の|大)サビ${BEFORE}`), '最後のサビの前', 'strong'],
  // 「2番のサビのあとにギターソロ」。サビの見出しに書くと、歌の上でソロが鳴ってしまう
  ['break', /(?<!最後の|ラス|落ち|大)[2二]番の?サビ(?:の?(?:あと|後)(?!半)|が終わったら|終わりに)/, '2番のサビのあと', 'strong'],
  ['break', /(?<!最後の|ラス|落ち|大)(?:[1一]番の?)?サビ(?:の?(?:あと|後)(?!半)|が終わったら|終わりに)/, 'サビのあと', 'strong'],
  // 番号を読み落とすと、「2番のサビだけ」が、全部のサビに広がってしまう
  ['chorus12', /[1一]番?(?:と|も|・|、)[2二]番の?サビ/, '1番と2番のサビ', 'strong'],
  ['half1', /[1一]番?の?aメロ(?:と|も|・|、|から)bメロ/, '1番のAメロとBメロ', 'strong'],
  ['half2', /[2二]番?の?aメロ(?:と|も|・|、|から)bメロ/, '2番のAメロとBメロ', 'strong'],
  ['pre1', new RegExp(`[1一](?:番目?の?|コーラス目の)?(?:サビ${BEFORE}|bメロ)`), '1番のサビの前', 'strong'],
  ['pre2', new RegExp(`[2二](?:番目?の?|コーラス目の)?(?:サビ${BEFORE}|bメロ)`), '2番のサビの前', 'strong'],
  ['chorus1', /[1一](?:番目?の?|コーラス目の)?サビ/, '1番のサビ', 'strong'],
  ['chorus2', /[2二](?:番目?の?|コーラス目の)?サビ/, '2番のサビ', 'strong'],
  ['final', /3番目?の?サビ/, '3番のサビ', 'strong'],
  ['first', /[1一](?:番目?の?|コーラス目の)?aメロ/, '1番のAメロ', 'strong'],
  ['second', /[2二](?:番目?の?|コーラス目の)?aメロ/, '2番のAメロ', 'strong'],
  ['final', /最後のサビ|最後だけサビ|ラスサビ|ラストのサビ|ラストサビ|大サビ|終盤のサビ/, '最後のサビ', 'strong'],
  ['drop', /落ちサビ/, '落ちサビ', 'strong'],
  ['pre', new RegExp(`サビ${BEFORE}|bメロ`), 'サビの前', 'strong'],
  ['chorus', /サビ(?![つれ])/, 'サビ', 'strong'],
  ['intro', /イントロ|前奏/, 'イントロ', 'strong'],
  ['verse', /aメロ/, 'Aメロ', 'strong'],
  ['break', /間奏/, '間奏', 'strong'],
  ['bridge', /[cd]メロ|ブリッジ/, 'ブリッジ', 'strong'],
  ['outro', /アウトロ|後奏|エンディング/, '終わり', 'strong'],
  ['second', /[2二]番(?=は|だけ|から|で|に)/, '2番', 'weak'],
  ['first', /[1一]番(?=は|だけ)|前半/, '前半', 'weak'],
  ['late', /後半|終盤/, '後半', 'weak'],
  ['bridge', /途中(?=で|から|に|は|だけ)|中盤|真ん中(?=で|は|に|だけ)/, '途中', 'weak'],
  ['outro', /終わり(方)?(?=は|に|が|で|も|だけ)/, '終わり', 'weak'],
  ['end', /(最後|ラスト)(?=は|に|だけ|が|で|も|、|の(部分|ほう|方|所|ところ|[1一]音|音))/, '最後', 'weak'],
  ['start', /(最初|始め|はじめ)(?=は|に|だけ|が|から(?!最後)|、|静か|の(部分|ほう|方|所|ところ))|出だし|冒頭|歌い(出|だ)し/, 'はじめ', 'weak'],
]
/** 「夏の終わり」「旅の途中」「人生の最後」は、曲の場所の話ではない */
const NOT_SONG_PLACE = /(?!(?:曲|歌|サビ|メロ|イントロ|ロ)の$)[一-龠々ァ-ヶーぁ-ん]の$/

const START_VERB = /始ま(って|り(?!の)|る)|はじま(って|り(?!の)|る)|入って|入り、|スタートし|幕を開け/
const END_VERB = /終わ(って|る|り(?!の)|ら|れ|ろ)|おわ(って|る)|締めくく|しめくく|締めて|幕を閉じ/

const GRADUAL = /だんだん|段々|徐々に|少しずつ|すこしずつ|次第に|じわじわ|どんどん|ゆっくりと?(?=盛り上)|(最後|サビ|ラスト|終わり|後半|クライマックス)に(向か|むか)(って|い)/
const GROW: [RegExp, string, string][] = [
  [/速く|早く|はやく|加速|スピードアップ|テンポ(が|を)上[がげ]|テンポアップ/, '速くなる', 'gradually accelerating tempo'],
  [/遅く|テンポ(が|を)(落|下)/, '遅くなる', 'gradually slowing tempo'],
  [/静か|小さく|消え|遠く/, '静かになる', 'gradually fading to quiet'],
  [/盛り上|激し|大き|熱く|強く|壮大|広が|派手|音が(増|重|厚)|楽器が(増|重)|力強|高ま/, '盛り上がる', 'gradual emotional build'],
  [/明る|前向き|希望|温か|あたたか|晴れ/, '明るくなる', 'gradually turning brighter'],
  [/暗く|不穏|怖く/, '暗くなる', 'gradually turning darker'],
]

const SOLO = /(エレキギター|アコギ|ギター|ピアノ|サックス|ドラム|ベース|バイオリン|ヴァイオリン|キーボード|シンセ|トランペット|フルート|ハーモニカ|尺八|三味線)の?ソロ/
const SOLO_EN: Record<string, string> = {
  エレキギター: 'Guitar', アコギ: 'Acoustic Guitar', ギター: 'Guitar', ピアノ: 'Piano', サックス: 'Sax', ドラム: 'Drum', ベース: 'Bass',
  バイオリン: 'Violin', ヴァイオリン: 'Violin', キーボード: 'Keyboard', シンセ: 'Synth', トランペット: 'Trumpet', フルート: 'Flute',
  ハーモニカ: 'Harmonica', 尺八: 'Shakuhachi', 三味線: 'Shamisen',
}

/** ラップだけは、見出しに「入れない」と書くので、読み終わった所として扱う */
const NO_RAP = 'sung, no rap'

/** 場所の近くでだけ意味を持つ言葉。上から順に取る */
const WORDS: [RegExp, string, string, Item['kind']][] = [
  [/フェードアウト|消えるよう|消えて(い)?(く|き)/, 'fade out', 'だんだん消える', 'ending'],
  [/フェードイン/, 'fade in', 'だんだん大きくなる', 'quiet'],
  [/(プツ|ぷつ|スパ|すぱ|ピタ|ぴた)[ッっリり]と?|急に(終|止)|いきなり(終|止)/, 'abrupt stop', '急に止まる', 'ending'],
  [/余韻/, 'lingering final chord', '余韻を残す', 'ending'],
  [/無音|静寂|音が(止ま|消え|止|消)|一瞬(だけ)?止ま?|ブレイク/, 'sudden stop, brief silence', '音が止まる', 'sound'],
  [/転調|キー(が|を)上|半音上/, 'Key Change', '転調', 'sound'],
  [/アカペラ|(歌|声)(だけ|のみ)/, 'a cappella', '声だけ', 'sound'],
  [/(フル)?バンド(の音|サウンド|演奏)?(?:(?=(が|も)?(全員で)?(入|加わ|合流|鳴))|全員(で|が)?)/, 'full band', 'バンド', 'sound'],
  [/ピアノの?(?:[1一]本の?)?弾き語り/, 'solo piano and vocals', 'ピアノ弾き語り', 'quiet'],
  [/(ギター|アコギ)の?(?:[1一]本の?)?弾き語り|弾き語り/, 'solo acoustic guitar and vocals', '弾き語り', 'quiet'],
  [/楽器だけ|演奏だけ|インスト/, 'instrumental', '楽器だけ', 'sound'],
  [/大合唱|合唱|みんなで歌|全員で歌|一緒に歌|いっしょに歌|シンガロング/, 'big singalong vocals', 'みんなで歌う', 'loud'],
  [/ささや|囁|ウィスパー|つぶや|呟/, 'whispered vocals', 'ささやく', 'quiet'],
  [/シャウト|叫/, 'shouted vocals', '叫ぶ', 'loud'],
  [/裏声|ファルセット/, 'falsetto vocals', '裏声', 'sound'],
  [/高い声|高音|ハイトーン/, 'high soaring vocals', '高い声', 'sound'],
  [/低い声|低音/, 'low-register vocals', '低い声', 'sound'],
  [/ラップ/, 'rap', 'ラップ', 'sound'],
  [/語り|セリフ|台詞|朗読/, 'spoken word', '語り', 'sound'],
  [/メロディアス|伸びやか|のびやか|朗々/, 'melodic sung vocals', 'メロディアス', 'sound'],
  [/ハミング/, 'humming', 'ハミング', 'quiet'],
  [/印象的|印象に残|キャッチー|耳に残|覚えやす/, 'catchy hook', '耳に残る', 'sound'],
  [/倍テン/, 'double-time', '倍の速さ', 'loud'],
  [/速く|早く|はやく|加速|テンポアップ|テンポ(が|を)上[がげ]/, 'faster tempo', '速くなる', 'loud'],
  [/遅く|テンポ(が|を)(落と|落ち|下)|ゆっくり/, 'slower tempo', '遅くなる', 'quiet'],
  [/静か|おとなし|控えめ|控え目|しっとり|穏やか|おだやか|ひっそり|そっと|小さ(?=く|め)/, 'soft and quiet', '静か', 'quiet'],
  [/落ち着/, 'calm', '落ち着いた', 'quiet'],
  [/爆発|弾け|はじけ|炸裂|ドカン|どかん/, 'explosive, full band', '爆発', 'loud'],
  [/力強|パワフル/, 'powerful', '力強い', 'loud'],
  [/激し/, 'intense, full band', '激しい', 'loud'],
  [/盛り上[がげ]|全開|開放|解放|最高潮|クライマックス/, 'soaring, full arrangement', '盛り上がる', 'loud'],
  [/派手|豪華|大き(?=く|め)|厚く|分厚|広が|開け(?=る|た|て)/, 'bigger, fuller sound', '大きく広がる', 'loud'],
  [/シンプル|音(を|が)減|音数.{0,3}(少|減)/, 'stripped-down', '音を減らす', 'quiet'],
]

/** 場所の言葉と、様子の言葉の間にあってよいもの */
const FILL = '(?:は|に|だけ|が|で|の|も|を|から|まで|、|,|\\s|部分|ほう|方|所|ところ|とき|時|曲|歌|音|声|感じ|雰囲気|気持ち|テンポ|全体|特に|すごく|とても|もっと|ちょっと|少し|すこし|かなり|一気に|急に|突然|いきなり|ガツンと|がつんと|[パぱ]っ?[ッっ]と|[グぐドど][ッっーカかンんワわ]+と|思い切り|思いっきり|みんな|全員|また|再び|逆に|必ず|ちゃんと|しっかり|一度|一回|1回|一瞬|いったん|一旦|なるべく|できるだけ|入って|入ると|入ったら|なって|なると|なったら|来て|きて|きたら|くると|向けて|かけて|近づくと|ころ|頃|あたり)*'
const NEAR = new RegExp(`^${FILL}$`)
/** 続けて並べた言葉とみなす、つなぎ（「激しく切なく」「ピアノとギターで静かに」） */
const LINK = /^(?:く|くて|に|で|て|って|と|や|・|、|,|\s|かつ|そして|も|の|だけ|のみ|を|が|音|くなって|になって|入れて|足して|加えて|使って|鳴らして|重ねて|増やして|なり|っぽく|ように|ような|感じ|けど|いけど|だけど|すごく|とても|もっと)*$/
const ADVERB = /^(?:しく|く|くて|に|で|て|って|だけ|のみ|と|$|[がげ]って|して|けて|も)/

/** 場所の範囲の中の、様子の言葉を並べる */
function itemsIn(text: string, from: number, to: number, fits: (a: number, b: number) => boolean): Item[] {
  let rest = text.slice(0, to)
  const out: Item[] = []
  const take = (item: Item) => {
    out.push(item)
    rest = rest.slice(0, item.from) + '\u0000'.repeat(item.to - item.from) + rest.slice(item.to)
  }
  const each = (re: RegExp, make: (m: RegExpExecArray) => Pick<Item, 'add' | 'label' | 'kind'>) => {
    const all = new RegExp(re.source, 'g')
    all.lastIndex = from
    for (let m = all.exec(rest); m; m = all.exec(rest)) {
      const [a, b] = [m.index, m.index + m[0].length]
      if (!fits(a, b)) continue
      // 「Aメロはラップなし」。ラップだけは、入れないことも指示になる
      if (re.source === 'ラップ' && negationLength(text, b) > 0) out.push({ from: a, to: b, add: NO_RAP, label: 'ラップなし', kind: 'off' })
      if (negatedAfter(text, b)) { rest = rest.slice(0, a) + '\u0000'.repeat(b - a) + rest.slice(b); continue }
      take({ from: a, to: b, ...make(m) })
    }
  }
  each(SOLO, (m) => ({ add: `${SOLO_EN[m[1]]} Solo`, label: `${m[1]}ソロ`, kind: 'sound' }))
  // 「ピアノだけ」「アコギ1本で」。楽器の名前だけを読むと、ほかの音も鳴ってしまう
  for (const i of INSTRUMENTS) {
    for (const w of i.ja) {
      each(new RegExp(`${escapeRe(normalize(w))}(の音)?(だけ|のみ|[1一]本)`), () => ({ add: `${i.tag} only`, label: `${w}だけ`, kind: 'quiet' }))
    }
  }
  for (const [re, add, label, kind] of WORDS) each(re, () => ({ add, label, kind }))
  for (const h of scanJapanese(rest)) {
    if (h.index < from || h.compared || h.taste) continue
    const at = { from: h.index, to: h.index + h.word.length }
    if (h.negated) {
      if (h.kind === 'instrument') out.push({ ...at, add: `no ${h.value.split(' ').pop()}`, label: `${h.word}なし`, kind: 'off' })
      continue
    }
    if (h.kind === 'mood') {
      const m = MOOD_BY_WORD.get(h.value)!
      out.push({ ...at, add: m.tag, label: m.label, kind: m.id === 'energetic' || m.id === 'epic' ? 'loud' : 'mood' })
    } else if (h.kind === 'instrument') {
      out.push({ ...at, add: h.value, label: h.word, kind: 'sound' })
    } else if (h.kind === 'genre' && (/^(に|っぽく|調に|風に|みたいに|のように)/.test(text.slice(at.to))
      // 「前半はジャズ、後半はロック」。場所のすぐあとに、ジャンルだけが書かれている
      || (/^(は|だけ|が)$/.test(text.slice(from, at.from)) && /^(っぽい|風|調|な?感じ|で|です|がいい)?($|[、。,\s])/.test(text.slice(at.to))))) {
      const g = GENRE_BY_WORD.get(h.value)!
      out.push({ ...at, add: g.tag, label: g.label, kind: 'genre' })
    }
  }
  // 「後半はEDM」。英字のジャンルは、場所のすぐあとにあるときだけ読む
  const latin = /^(は|だけ|が)\s*([a-z][a-z0-9&'-]*(?: [a-z0-9&'-]+)*)(?=(っぽい|っぽく|風に?|調に?|な?感じ|で|に(なる|変わる|して)?|です|がいい)?($|[、。,\s]))/.exec(text.slice(from, to))
  const g = latin && GENRE_BY_WORD.get(latin[2])
  if (g) {
    const start = from + latin[0].length - latin[2].length
    out.push({ from: start, to: from + latin[0].length, add: g.tag, label: g.label, kind: 'genre' })
  }
  return out.sort((a, b) => a.from - b.from)
}

/** 語のうしろに続く、送りがなと「〜する」「〜なる」まで */
const TAIL = /^(?:[がげ](?:る|って|り)|け(?:る|て)|え(?:る|て)|る|め|しく|しい|しくて|くて|くなって|くなる|くなり|い|く|な(?=感じ|雰囲気|音)|になって|になる|になり|に|で|する|して|し|した|って|て)?(?:(?:が|を)(?:見える|感じる|感じられる|あふれる|ある|出る|出て))?(?:感じ|雰囲気)?(?:に|で)?(?:なって|なる|して|する|した|したい|入って|入る|始まって|始まる|終わって|終わる|終わりたい|ほしい|欲しい|いく|ほしく)*(?:ほしい|欲しい)?/

const LOUD_AT_END = new Set<PlaceId>(['chorus', 'chorus1', 'chorus2', 'chorus12', 'final', 'late', 'end'])
const SOFT_AT_HEAD = new Set<PlaceId>(['start', 'intro', 'verse', 'first', 'pre'])

const PLACE_EN: Record<PlaceId, string> = {
  start: 'opening', intro: 'intro', verse: 'verses', first: 'first half', second: 'second verse', pre: 'pre-chorus', chorus: 'chorus',
  final: 'final chorus', drop: 'stripped-down chorus', break: 'instrumental break', bridge: 'middle section', late: 'second half',
  outro: 'ending', end: 'ending', beforeFinal: 'moment before the final chorus', pre1: 'first pre-chorus', pre2: 'second pre-chorus',
  half1: 'first verse and pre-chorus', half2: 'second verse and pre-chorus',
  chorus1: 'first chorus', chorus2: 'second chorus', chorus12: 'first two choruses',
}
/** 歌の無い曲では、サビと言わずに山場と言う */
const PLACE_EN_INST: Partial<Record<PlaceId, string>> = {
  verse: 'main theme', second: 'second section', pre: 'section before the climax', chorus: 'climax', final: 'final climax', drop: 'quiet section',
  beforeFinal: 'moment before the final climax', pre1: 'section before the first climax', pre2: 'section before the second climax',
  chorus1: 'first climax', chorus2: 'second climax', chorus12: 'first two climaxes',
}

function cuesOf(part: FlowPart): Cue[] {
  const { place, items } = part
  const add = (list: FlowPart['items'], kind: Cue['kind'], where: Cue['where']): Cue[] => (list.length === 0 ? [] : [{
    kind, where, add: [...new Set(list.map((i) => i.add))].join(', '), why: `${part.at}＝${list.map((i) => i.label).join('・')}`,
  }])
  switch (place) {
    // 「最初は静か」は、歌が始まってからの話でもあるので、1番のAメロにも書く
    case 'start': return [...add(items, 'intro', 'first'), ...add(items.filter((i) => i.kind !== 'sound' && i.kind !== 'off'), 'verse', 'first')]
    case 'intro': return add(items, 'intro', 'first')
    case 'verse': return add(items, 'verse', 'all')
    case 'first': return add(items, 'verse', 'first')
    case 'second': return add(items, 'verse', 'second')
    case 'pre': return add(items, 'pre', 'all')
    case 'chorus': return add(items, 'chorus', 'all')
    case 'pre1': return add(items, 'pre', 'first')
    case 'pre2': return add(items, 'pre', 'second')
    case 'half1': return [...add(items, 'verse', 'first'), ...add(items, 'pre', 'first')]
    case 'half2': return [...add(items, 'verse', 'second'), ...add(items, 'pre', 'second')]
    case 'chorus1': return add(items, 'chorus', 'first')
    case 'chorus2': return add(items, 'chorus', 'second')
    case 'chorus12': return [...add(items, 'chorus', 'first'), ...add(items, 'chorus', 'second')]
    case 'beforeFinal': return add(items, 'beforeLast', 'last')
    case 'final': return add(items, 'chorus', 'last')
    // 曲の種類が変わるなら、サビだけでなく2番から変える
    case 'late': return [...add(items.filter((i) => i.kind === 'genre'), 'verse', 'second'), ...add(items, 'chorus', 'last')]
    case 'drop': return add([{ add: 'stripped-down chorus', label: '落ちサビ', kind: 'quiet' }, ...items], 'bridge', 'first')
    case 'break': return add(items, 'inst', 'first')
    case 'bridge': return add(items, 'bridge', 'first')
    case 'outro': return add(items, 'outro', 'last')
    case 'end': {
      const up = items.filter((i) => i.kind === 'loud' || i.kind === 'mood' || i.kind === 'genre' || i.add === 'Key Change')
      return [...add(up, 'chorus', 'last'), ...add(items.filter((i) => !up.includes(i)), 'outro', 'last')]
    }
  }
}

const article = (s: string) => (/^[aeiou]/i.test(s) ? `an ${s}` : `a ${s}`)

/** スタイル欄に書く、流れの英語 */
function styleOf(parts: FlowPart[]): string[] {
  const soft = parts.find((p) => SOFT_AT_HEAD.has(p.place) && p.items.some((i) => i.kind === 'quiet'))
  const loud = parts.find((p) => LOUD_AT_END.has(p.place) && p.items.some((i) => i.kind === 'loud'))
  const out: string[] = []
  if (soft && loud) {
    const word = loud.items.find((i) => i.kind === 'loud')!.add.split(',')[0]
    const peak = /^(explosive|intense|soaring|powerful|energetic|epic)$/.test(word) ? word : 'big'
    out.push(loud.place === 'chorus'
      ? `quiet verses building to ${peak} chorus`
      : `quiet opening building to ${article(peak)} ${PLACE_EN[loud.place]}`)
  }
  for (const p of parts) {
    const genre = p.items.filter((i) => i.kind === 'genre').map((i) => i.add)
    if (genre.length > 0) out.push(`${genre.join(' and ')} in the ${PLACE_EN[p.place]}`)
  }
  // 弾き語りで始まることは、スタイル欄にも書かないと、はじめからバンドで鳴りやすい
  const solo = parts.find((p) => p.place === 'start' || p.place === 'intro')?.items.find((i) => /^solo .+ and vocals$/.test(i.add))
  if (solo) out.push(`${solo.add} in the opening`)
  for (const p of parts) {
    if (p.items.some((i) => i.add === 'full band')) out.push(`full band entering in the ${PLACE_EN[p.place]}`)
  }
  for (const p of parts) {
    if (p.place !== 'end' && p.place !== 'final' && p.place !== 'late') continue
    const mood = p.items.filter((i) => i.kind === 'mood').map((i) => i.add)
    if (mood.length > 0) out.push(`turning ${mood.join(' and ')} ${p.place === 'end' ? 'toward the end' : `in the ${PLACE_EN[p.place]}`}`)
  }
  return out
}

export const EMPTY_FLOW: Flow = { parts: [], gradual: null, cues: [], opening: [], style: [], instStyle: [], keyChange: false, rest: '' }

/** source は normalize 済みでも、そのままでもよい */
export function readFlow(source: string): Flow {
  const text = normalize(source)
  const fits = guardFor(text)
  let rest = text
  const eat = (from: number, to: number) => { rest = rest.slice(0, from) + '\uE000'.repeat(to - from) + rest.slice(to) }
  const found: { at: number; part: FlowPart }[] = []
  const styles: string[] = []

  // サビから始まる曲
  const hook = /(曲の)?(頭|最初|はじめ|冒頭)?(が|から|に)?サビ(から|で)(始ま|はじま|入)(る|って|り)?|いきなりサビ(から|へ|に|で)?(入る|入って|始まる|始まって)?|サビ始まり|サビスタート|頭サビ/.exec(text)
  if (hook) {
    eat(hook.index, hook.index + hook[0].length)
    styles.push('opens straight with the chorus')
    found.push({ at: hook.index, part: { place: 'start', at: 'はじめ', items: [{ add: '', label: 'サビから', kind: 'sound' }] } })
  }

  // だんだん〜
  let gradual: Flow['gradual'] = null
  const slow = GRADUAL.exec(rest)
  if (slow) {
    const after = rest.slice(slow.index + slow[0].length)
    const near = after.slice(0, 14).split(/[、。,\n]/)[0]
    const hit = GROW.map(([re, label, tag]) => ({ m: re.exec(near), label, tag })).filter((x) => x.m).sort((a, b) => a.m!.index - b.m!.index)[0]
    if (hit) {
      gradual = { label: hit.label, tag: hit.tag }
      const end = slow.index + slow[0].length + hit.m!.index + hit.m![0].length
      eat(slow.index, end + (TAIL.exec(text.slice(end))?.[0].length ?? 0))
    }
  }

  // 文ごとに、場所の言葉を探す
  for (const s of text.matchAll(/[^。\n!?;]+/g)) {
    const base = s.index
    const end = base + s[0].length
    let line = rest.slice(base, end)
    const marks: { place: PlaceId; at: string; from: number; to: number; strong: boolean }[] = []
    for (const [place, re, at, power] of PLACES) {
      const all = new RegExp(re.source, 'g')
      for (let m = all.exec(line); m; m = all.exec(line)) {
        const from = base + m.index
        const to = from + m[0].length
        if (!fits(from, to)) continue
        // 「3番のAメロ」「4番のサビ」は、どの見出しか決められない。全部に広げずに、知らせる
        if (/^(verse|pre|chorus)$/.test(place) && /[3-9三四五]番目?の?$/.test(text.slice(Math.max(0, from - 4), from))) continue
        if (power === 'weak' && NOT_SONG_PLACE.test(text.slice(Math.max(0, from - 4), from))) continue
        marks.push({ place, at, from, to, strong: power === 'strong' })
        line = line.slice(0, m.index) + '\u0000'.repeat(m[0].length) + line.slice(m.index + m[0].length)
      }
    }
    marks.sort((a, b) => a.from - b.from)

    const keep = (place: PlaceId, at: string, items: Item[], from: number, to: number) => {
      const near = found.find((f) => f.part.place === place)
      const list = items.map(({ add, label, kind }) => ({ add, label, kind }))
      if (near) near.part.items.push(...list.filter((i) => !near.part.items.some((x) => x.add === i.add)))
      else found.push({ at: from, part: { place, at, items: list } })
      // 打ち消しは、入れない音の説明にも要るので、範囲を残す
      if (items.every((i) => i.kind !== 'off' || i.add === NO_RAP)) eat(from, to)
    }

    marks.forEach((mark, n) => {
      const limit = marks[n + 1]?.from ?? end
      // 「静かなイントロ」「ピアノのイントロ」。前から直接かかる言葉
      const before = itemsIn(text, marks[n - 1]?.to ?? base, mark.from, fits)
      const last = before[before.length - 1]
      if (last && mark.strong && /^(な|い|しい|の|する|した|る|がる|から始まる)?$/.test(text.slice(last.to, mark.from)) && rest[last.from] !== '\uE000') {
        keep(mark.place, mark.at, [last], last.from, mark.to)
        return
      }
      const items = itemsIn(text, mark.to, limit, fits)
      const first = items[0]
      if (!first) {
        // 「2番のあとに落ちサビ」。落ちサビは、それだけで「音を減らしたサビ」という指示になる
        if (mark.place !== 'drop') return
        const lead = /([12]番の?)?(サビ|間奏|cメロ)?の?(あと|後)(に|で)?$/.exec(text.slice(base, mark.from))?.[0].length ?? 0
        keep('drop', mark.at, [], mark.from - lead, mark.to)
        return
      }
      const gap = text.slice(mark.to, first.from)
      const okay = NEAR.test(gap) || (mark.strong && !/[なのいるた]$/.test(gap) && !/[、,]/.test(gap))
      if (!okay) return
      const run = [first]
      for (const next of items.slice(1)) {
        const prev = run[run.length - 1]
        const link = text.slice(prev.to, next.from)
        // 「静かなピアノ」は、静かで、ピアノだという話
        if (!LINK.test(link) && !((next.kind === 'sound' || next.kind === 'loud') && /^(な|い|しい|の)$/.test(link))) break
        // 読点のあとの「切ないバラード」は、曲全体の話。「切なく」なら、まだ同じ場所の話
        if (/[、,]/.test(link) && !ADVERB.test(text.slice(next.to, limit))) break
        run.push(next)
      }
      const stop = run[run.length - 1].to
      const tail = TAIL.exec(text.slice(stop, limit))?.[0].length ?? 0
      keep(mark.place, mark.at, run, mark.from, stop + tail)
    })

    // 「静かに始まって」「ピアノだけで終わる」。動きの言葉の、すぐ前を見る
    for (const [verb, place, at] of [[START_VERB, 'start', 'はじめ'], [END_VERB, 'outro', '終わり']] as const) {
      const all = new RegExp(verb.source, 'g')
      const now = rest.slice(base, end)
      for (let m = all.exec(now); m; m = all.exec(now)) {
        const at0 = base + m.index
        const head = Math.max(base, text.lastIndexOf('、', at0) + 1, text.lastIndexOf('。', at0) + 1)
        const items = itemsIn(text, head, at0, fits).filter((i) => rest[i.from] !== '\uE000')
        const last = items[items.length - 1]
        if (!last || !/^(な|い|しい|の|した|する)?(感じ|音|歌|声|雰囲気|曲調|ソロ|イントロ)?(だけ)?(に|で|から|く|しく|って|と|よう(に|な))?(曲が|歌が)?$/.test(text.slice(last.to, at0))) continue
        const run = [last]
        for (const prev of items.slice(0, -1).reverse()) {
          if (!LINK.test(text.slice(prev.to, run[0].from))) break
          run.unshift(prev)
        }
        const to = at0 + m[0].length
        keep(place, at, run, run[0].from, to + (/^(ほしい|欲しい|、)/.exec(text.slice(to))?.[0].replace('、', '').length ?? 0))
      }
    }
  }

  return assemble(found.sort((a, b) => a.at - b.at).map((f) => f.part), gradual, styles, rest)
}

function assemble(parts: FlowPart[], gradual: Flow['gradual'], styles: string[], rest: string): Flow {
  const real = parts.map((p) => ({ ...p, items: p.items.filter((i) => i.add) })).filter((p) => p.items.length > 0 || p.place === 'drop')
  const inst = real.flatMap((p) => p.items.map((i) => `${i.add.toLowerCase()} in the ${PLACE_EN_INST[p.place] ?? PLACE_EN[p.place]}`))
  return {
    parts, gradual, cues: real.flatMap(cuesOf), opening: styles,
    style: [...styles, ...styleOf(real), ...(gradual ? [gradual.tag] : [])],
    instStyle: [...inst, ...(gradual ? [gradual.tag] : [])],
    keyChange: real.some((p) => p.items.some((i) => i.add === 'Key Change')),
    rest,
  }
}

/** ほかの読み取り（場所ごとに歌う人など）を、流れの形にする */
export function partsFlow(items: { place: PlaceId; at: string; add: string; label: string }[]): Flow {
  const parts: FlowPart[] = []
  for (const { place, at, add, label } of items) {
    const same = parts.find((p) => p.place === place)
    if (same) same.items.push({ add, label, kind: 'sound' })
    else parts.push({ place, at, items: [{ add, label, kind: 'sound' }] })
  }
  return assemble(parts, null, [], '')
}

/** 別々の欄に書かれた流れを、1つにまとめる */
export function mergeFlows(flows: readonly Flow[]): Flow {
  const parts: FlowPart[] = []
  for (const p of flows.flatMap((f) => f.parts)) {
    const same = parts.find((x) => x.place === p.place)
    if (same) same.items.push(...p.items.filter((i) => !same.items.some((x) => x.add === i.add)))
    else parts.push({ ...p, items: [...p.items] })
  }
  return assemble(parts, flows.find((f) => f.gradual)?.gradual ?? null, [...new Set(flows.flatMap((f) => f.opening))], flows.map((f) => f.rest).join('、'))
}

/** 「はじめ：静か → 最後のサビ：爆発」 */
export function flowLabel(flow: Flow): string {
  return [
    ...flow.parts.map((p) => `${p.at}：${p.items.map((i) => i.label).join('・') || 'あり'}`),
    ...(flow.gradual ? [`だんだん${flow.gradual.label}`] : []),
  ].join(' → ')
}
