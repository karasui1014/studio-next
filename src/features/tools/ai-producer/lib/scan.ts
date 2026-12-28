import { kanaGuard } from './kana'
import {
  EXTRA_GENRES, EXTRA_MOODS, GENRES, INSTRUMENTS, INSTRUMENT_WORDS, KANA_PARTS, MOODS, OTHER_MOOD_WORDS, SINGERS, STOP_WORDS, VOICE_QUALITIES,
} from './vocab'

/**
 * 文の中から、音楽の言葉を見つける土台。read.ts（全体の読み取り）と flow.ts（曲の途中の話）が使う。
 *
 * ■ 読み違いを防ぐための約束
 * - 英語は語の境界を見る。trap の中の rap、organic の中の organ、breakfast の中の fast を拾わない。
 * - カタカナは語の切れ目を見る（kana.ts）。スラップの中のラップ、データベースの中のベースを拾わない。
 * - 日本語は長い言葉から順に取り、取った所はもう読まない。「夜明け」を「夜」とも読まない。
 */

/** 全角・半角と大文字・小文字の違いをそろえる（照合用。画面には元の文字を出す） */
export function normalize(text: string): string {
  // 「サビしい夜」は、曲のサビではなく「さびしい」。「サビしか盛り上がらない」は、曲のサビ
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/サビし(?=い|く|さ|げ|かった)/g, 'さびし')
}

export const JAPANESE = /[ぁ-んァ-ヶ一-龠々]/

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 英単語を境界つきで探す。後読みは古い iPhone で動かないので使わない */
export function wordRe(words: readonly string[]): RegExp {
  const body = [...words].sort((a, b) => b.length - a.length).map(escapeRe).join('|')
  return new RegExp(`(^|[^a-z0-9])(${body})(?:'?s|es)?(?=$|[^a-z0-9])`, 'g')
}

/** 見つけた語を空白に置き換えながら探す（長い語から取り、同じ場所を二度読まない） */
export function takeWords(text: string, re: RegExp): { found: string[]; rest: string } {
  const found: string[] = []
  const rest = text.replace(re, (all: string, before: string, word: string) => {
    found.push(word)
    return before + ' '.repeat(all.length - before.length)
  })
  return { found, rest }
}

export const blank = (s: string) => ' '.repeat(s.length)

/** word … 実際に書かれていた言葉（小文字にそろえたもの）。どこを直せばよいかを、本人の言葉で伝えるため */
export interface GenreHit { id: string | null; label: string; tag: string; like: string | null; word?: string }
export interface MoodHit { id: string; label: string; tag: string; word?: string }

export const GENRE_BY_WORD = new Map<string, GenreHit>()
for (const g of EXTRA_GENRES) {
  for (const w of [g.tag, ...g.en, ...g.ja]) {
    GENRE_BY_WORD.set(normalize(w), { id: null, label: g.label, tag: g.tag, like: g.like ?? null })
  }
}
for (const g of GENRES) {
  for (const w of [g.tag, ...g.en, ...g.ja]) {
    GENRE_BY_WORD.set(normalize(w), { id: g.id, label: g.label, tag: g.tag, like: g.id })
  }
}
export const MOOD_BY_WORD = new Map<string, MoodHit>()
for (const m of MOODS) {
  for (const w of [m.tag, ...m.en, ...m.ja]) {
    MOOD_BY_WORD.set(normalize(w), { id: m.id, label: m.label, tag: m.tag })
  }
}

for (const m of EXTRA_MOODS) {
  // 英語の側は OTHER_MOOD_WORDS が受け持つ。20種と同じ扱いにすると、もとの判定（狙いとの食い違いなど）が変わるため
  for (const w of m.ja) MOOD_BY_WORD.set(normalize(w), { id: m.id, label: m.label, tag: m.tag })
}

const isAscii = (w: string) => !JAPANESE.test(w)
export const GENRE_EN = wordRe([...GENRE_BY_WORD.keys()].filter(isAscii))
export const MOOD_EN = wordRe([...MOOD_BY_WORD.keys()].filter(isAscii))
export const OTHER_MOOD_EN = wordRe(OTHER_MOOD_WORDS)
export const INSTRUMENT_EN = wordRe(INSTRUMENT_WORDS)

/** 声の指定ではない「vocal」（声ネタ・ミックスの話）を先にどける */
export const NOT_VOCAL = /vocal chops?|(layered |stacked )?(backing|background) vocals?|vocal harmon(y|ies)|vocal-forward( mix)?|chopped vocals?|choir claps/g
export const INST_EN = /(^|[^a-z])(instrumentals?|no vocals?|without vocals?|no singing)(?=$|[^a-z])/
export const VOICE_EN = wordRe([
  'female', 'male', 'vocal', 'vocalist', 'voice', 'singer', 'sung', 'choir', 'duet', 'rap', 'rapper', 'rapping',
  'whisper', 'whispered', 'whispery', 'falsetto', 'soprano', 'tenor', 'alto', 'baritone', 'a cappella', 'acapella',
  'girl group', 'boy band',
])

export type JaKind = 'genre' | 'mood' | 'instrument' | 'stop' | 'singer'
export interface JaEntry { word: string; kind: JaKind; value: string; stem?: boolean }
const JA_ENTRIES: JaEntry[] = [
  ...STOP_WORDS.map((w) => ({ word: normalize(w), kind: 'stop' as const, value: '' })),
  ...[...GENRE_BY_WORD.keys()].filter((w) => !isAscii(w)).map((w) => ({ word: w, kind: 'genre' as const, value: w })),
  ...[...MOOD_BY_WORD.keys()].filter((w) => !isAscii(w)).map((w) => ({ word: w, kind: 'mood' as const, value: w })),
  ...INSTRUMENTS.flatMap((i) => i.ja.map((w) => ({ word: normalize(w), kind: 'instrument' as const, value: i.tag }))),
  ...SINGERS.flatMap((s) => s.ja.map((w) => ({ word: normalize(w), kind: 'singer' as const, value: s.id }))),
  // 「暗すぎない」。表には「暗い」「暗く」の形しか無いので、語幹は「すぎ」が続くときだけ読む
  ...[...MOOD_BY_WORD.keys()].filter((w) => /^[一-龠々]い$/.test(w)).map((w) => ({ word: w.slice(0, 1), kind: 'mood' as const, value: w, stem: true })),
].sort((a, b) => b.word.length - a.word.length)

/** 「演歌なし」の「歌なし」を、歌の無い曲と読まない */
const inOtherWord = (text: string, at: number, word: string) => word.startsWith('歌') && /[演唱校国軍恋]/.test(text[at - 1] ?? '')

/** カタカナの続きを分けるときに、知っている言葉とみなすもの */
const KANA_WORDS = new Set([
  ...JA_ENTRIES.map((e) => e.word),
  ...VOICE_QUALITIES.flatMap((q) => q.ja.map(normalize)), 'ラッパー',
  ...KANA_PARTS.map(normalize),
].filter((w) => /^[ァ-ヺー]+$/.test(w)))
export const guardFor = (text: string) => kanaGuard(text, KANA_WORDS)

/** 打ち消しの前に付いていてよい、助詞と「〜な感じ」「〜っぽいの」。「っぽいのは」「系の曲は」「の音は」のような重なりも読む */
const LEAD = '^(?:(?:い|く|に|な|しく|るく|さ|うの[はがも]|っぽく|く?は|く?も|感は|系は|が|を|い?の[はも])?|(?:い|な|の)?(?:感じ|雰囲気|曲調|曲)(?:には|にも|は|を|に|も)?'
  + '|(?:っぽい|みたいな|系|風|調)?(?:い|な|の|とか|なんか)?(?:感じ|雰囲気|曲調|曲|音|声|歌|やつ|もの)?(?:の|とか|なんか|だけ(?!で|じゃ))?(?:は|も|が|って)?)\\s*'
/** 「あまり好きじゃない」「できれば入れたくない」。打ち消しとの間にあってよい言葉 */
const FILLER = '(?:(?:あまり|あんまり|そんなに|そこまで|それほど|正直|ちょっと|もう|なんか|なんとなく|どうも|絶対(?:に)?|全部|全然|全く|まったく|とにかく|できれば|なるべく|できるだけ|今回は)[、\\s]*)*'
/** 「嫌いじゃない」は、打ち消しではない */
const NOT_DENIED = '(?!い?(?:じゃ|では|で)(?:な|あり)|いに(?:なれ|なら)|がら)'

/**
 * 打ち消し。直前の言葉を「入れたくないもの」とみなす。
 * 「静かなくらし」を打ち消しと読まないよう、「なく」は後ろも見る。
 * 「ピアノがないと寂しい」「ドラムがない所が気になる」は、ほしいという話なので外す。
 * 「いやされる」「いやってほど」「いやなことを忘れる」は、音をいやがる話ではないので、「いや」も後ろを見る。
 */
const NEGATION = new RegExp(
  `${LEAD}${FILLER}(`
  + '(?:(?:では|じゃ|で)な(?:い|く)|ならない|なりすぎない|しない|しすぎない|すぎない|過ぎない|入れない|使わない|ない|(?:い|要)ら(?:ない|ん(?![ァ-ヶ])))'
  + '(?!と(?!い[いう]|嬉し|うれし|助か)|所|ところ|の[がはも])'
  + '|レス(?![ァ-ヶー])|(?:なり|し)?(?:す|過)ぎ(?:ず|なく)|なくて|なく(?=$|[しも、。\\s])|なし|無し|抜き|抜いて|入れず|使わず|以外|禁止|不要|ng(?![a-z])'
  // 「暗くしたくない」「暗くなってほしくない」。願いの形でも、頼まれているのは反対のこと
  + '|(?:し|なり|(?:し|なり)(?:す|過)ぎ)たく(?:ない|なく|ありません)|(?:し|なっ|(?:し|なり)?(?:す|過)ぎ)て(?:ほし|欲し)く(?:ない|なく|ありません)|な(?:る|っちゃう)のは(?:嫌|いや|避け)'
  + '|(?:入れ|使い|聴き|聞き|鳴らし|歌い|し)たく(?:ない|なく|ありません)|外したい|外して|消したい|消して|なくしたい|抜きたい|避けたい|避けて|やめ'
  // 好みの言い方。「トランペットは好きじゃない」「EDMはやだ」
  + `|(?:苦手|嫌)${NOT_DENIED}|(?:きら|キラ)い${NOT_DENIED.replace('い?', '')}|(?:やだ|ヤダ)(?!け)`
  + '|(?:いや|イヤ)(?=$|[\\s、。,.!?…)」~ー]|だ|で(?!も|な|は)|な(?:の[では]|ん|$)|か[なも]|と[いう思]|よ|ね|っす)'
  + '|好(?:き|み)(?:じゃ|では|で)(?:な(?:い|く)|ありません)(?!と(?!い[いう]))|好きになれ(?:ない|ません)'
  // 「悲しいのはもういい」「シンセはもう十分」。いやとは書かずに断る言い方。「もういいよって言われた人」は、せりふの話
  + '|もう(?:いい|十分|じゅうぶん|たくさん|お腹いっぱい|おなかいっぱい)(?=$|[。、,.!?…)」\\s]|から|ので|かな|です|や)|うんざり|こりごり'
  + '|無理(?!や|に|せ|し)|勘弁|遠慮|飽きた|あきた|(?:だめ|ダメ|駄目)(?!な|に)|(?:違|ちが)う(?:$|[。、\\s]|から|ので|かな|と思)|合わない)'
  // 「激しいのはちょっと。」。言いきらない断り方。「ちょっとだけ」は、少しほしいという話
  + '|^(?:っぽい|みたいな|系|い|な)?(?:の|感じ|雰囲気|曲調|曲|音|声|歌|やつ|もの)?(?:は|って)\\s*ちょっと(?=$|[\\s。、,.!?…)」]|な(?:あ|ぁ|$|[。、])|ね)',
)
/** 「バラードより激しい曲」。比べているだけなので、指定でも「入れたくないもの」でもない */
const COMPARED = /^(な曲|の曲)?より(?!の)/

/** 打ち消しを探す、うしろの長さ。「っぽい感じの曲はできれば入れたくない」が入るくらい */
const WINDOW = 28
/** 打ち消しの言い回しの長さ（「は嫌」「じゃなくて」）。無ければ 0 */
export const negationLength = (text: string, end: number) => {
  const after = text.slice(end, end + WINDOW)
  return EXCESS.exec(after)?.[0].length ?? NEGATION.exec(after)?.[0].length ?? 0
}
/** 「悲しすぎない」「しっとりしすぎず」「暗すぎるのはいや」。少しならよい、という話なので、「入れたくないもの」にはしない */
const EXCESS = /^(く|に|な|っぽく|しく)?(なり|し)?(す|過)ぎ(ない|ず|なく|たくない|たくなく|て(ほし|欲し)くない|(?:る|た)?の[はも](?:ちょっと|苦手|嫌|いや|イヤ|きらい|やだ|避け|だめ|ダメ|ng))/
/** 「あんまり暗くしたくない」も、少しならよいという話 */
export const MILDLY = /(?:あんまり|あまり|そんなに|そこまで|それほど)(?:に|は|も)?$/
export const negatedAfter = (text: string, end: number) => negationLength(text, end) > 0 || COMPARED.test(text.slice(end, end + 5))

/** 打ち消されていない、最初の一致。「ハスキーじゃない声」の「ハスキー」を拾わないため */
export function affirmed(text: string, re: RegExp): RegExpExecArray | null {
  const all = new RegExp(re.source, 'g')
  const fits = guardFor(text)
  for (let m = all.exec(text); m; m = all.exec(text)) {
    if (!fits(m.index, m.index + m[0].length)) continue
    if (!negatedAfter(text, m.index + m[0].length)) return m
  }
  return null
}

/** 曲の一部だけの話をしている言葉 */
const PLACE_EN =
  /\b(intros?|verses?|pre-?chorus(es)?|chorus(es)?|bridges?|outros?|hooks?|interludes?|breakdowns?|until|till|before|after|during|while|when|first|second|third|final|last|opening|beginning|starts?|middle|ending|half|bars?|sections?|moments?)\b/
export const PLACE_JA =
  /イントロ|前奏|[a-d]メロ|サビ|間奏|ブリッジ|アウトロ|出だし|歌い出し|始まり|始めは|最初|冒頭|途中|終わり|最後|前半|後半|[0-9]番|から入/

/** その場所を含む、ひと区切りの文。「イントロは、ドラムなし」のように、読点の前が場所の話のときは、つなげて見る */
export function clauseAround(text: string, at: number, end: number): string {
  let from = at
  while (from > 0 && !/[。.;\n!?]/.test(text[from - 1])
    && !(/[、,]/.test(text[from - 1]) && !/[はでに]/.test(text[from - 2] ?? ''))) from -= 1
  let to = end
  while (to < text.length && !/[。.;\n!?、,]/.test(text[to])) to += 1
  return text.slice(from, to).trim()
}
export const inPlace = (clause: string) => PLACE_EN.test(clause) || PLACE_JA.test(clause)

export interface JaHit extends JaEntry {
  index: number
  negated: boolean
  compared: boolean
  excess: boolean
  /** 「EDMが好き」の「好き」。好みの話で、曲を甘い雰囲気にしてほしいという話ではない */
  taste: boolean
}

export type LatinKind = 'genre' | 'mood' | 'instrument'
export interface LatinHit { word: string; kind: LatinKind; index: number; end: number; negated: boolean; compared: boolean; excess: boolean }
const LATIN: [RegExp, LatinKind][] = [[GENRE_EN, 'genre'], [MOOD_EN, 'mood'], [INSTRUMENT_EN, 'instrument']]

/**
 * 日本語の文の中に、英字で書かれた音楽の言葉（EDM・R&B・K-POP・Lo-fi）。
 * 「EDMは入れたくない」の打ち消しは日本語で書かれるので、英単語だけを探すと、頼んだことの逆になる。
 */
export function scanLatin(text: string): LatinHit[] {
  if (!JAPANESE.test(text)) return []
  let rest = text
  const hits: LatinHit[] = []
  for (const [re, kind] of LATIN) {
    rest = rest.replace(new RegExp(re.source, 'g'), (all: string, before: string, word: string, at: number) => {
      const [index, end] = [at + before.length, at + all.length]
      const negated = negatedAfter(text, end)
      hits.push({
        word, kind, index, end, negated, compared: COMPARED.test(text.slice(end, end + 5)),
        excess: EXCESS.test(text.slice(end, end + 14)) || (negated && MILDLY.test(text.slice(Math.max(0, index - 8), index))),
      })
      return before + ' '.repeat(all.length - before.length)
    })
  }
  return hits.sort((a, b) => a.index - b.index)
}

/** 好きなもの・きらいなものと、「好き」の間に入る言葉 */
const TASTE_GAP = /^(?:っぽい|みたいな|系|風|調)?(?:い|な|の)?(?:曲|歌|音|音楽|声|感じ|やつ|もの|の)?(?:の|とか|なんか|だけ)?(?:が|は|も|って)?(?:一番|いちばん|大|とても|すごく|けっこう|結構|わりと|割と|あまり|あんまり|そんなに|特に|本当に|ほんとに)*$/

export function scanJapanese(text: string): JaHit[] {
  let rest = text
  const fits = guardFor(text)
  const hits: JaHit[] = []
  for (const entry of JA_ENTRIES) {
    let at = rest.indexOf(entry.word)
    while (at >= 0) {
      const end = at + entry.word.length
      if (!fits(at, end) || inOtherWord(text, at, entry.word) || (entry.stem && !/^(?:す|過)ぎ/.test(text.slice(end)))) { at = rest.indexOf(entry.word, at + 1); continue }
      hits.push({
        ...entry, index: at, negated: negatedAfter(text, end), compared: COMPARED.test(text.slice(end, end + 5)), taste: false,
        excess: EXCESS.test(text.slice(end, end + 14)) || (negatedAfter(text, end) && MILDLY.test(text.slice(Math.max(0, at - 8), at))),
      })
      rest = rest.slice(0, at) + '\u0000'.repeat(entry.word.length) + rest.slice(end)
      at = rest.indexOf(entry.word)
    }
  }
  const found = hits.filter((h) => h.kind !== 'stop').sort((a, b) => a.index - b.index)
  const liked = found.filter((h) => h.kind === 'mood' && h.word === '好き')
  if (liked.length > 0) {
    const ends = [...found.filter((h) => h.word !== '好き').map((h) => h.index + h.word.length), ...scanLatin(text).map((h) => h.end)]
    for (const h of liked) {
      h.taste = ends.some((end) => end <= h.index && h.index - end <= 14 && TASTE_GAP.test(text.slice(end, h.index)))
        || /(?:曲|歌|音|音楽|声|ボーカル|系|ジャンル|サウンド|ノリ)(?:の)?(?:は|も)(?:あまり|あんまり|そんなに|一番|大)?$/.test(text.slice(0, h.index))
    }
  }
  return found
}
