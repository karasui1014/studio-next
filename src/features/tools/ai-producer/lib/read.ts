import {
  EXTRA_GENRES, GENRES, INSTRUMENTS, INSTRUMENT_WORDS, MOODS, OTHER_MOOD_WORDS, SCENES, SINGERS,
  STOP_WORDS, VOICE_QUALITIES, genreById,
  type Scene, type SingerId,
} from './vocab'

/**
 * 書いてもらった文章（日本語・英語・まぜ書き）から、ジャンル・雰囲気・声・テンポ・楽器を読み取る。
 *
 * ■ 読み違いを防ぐための約束
 * - 英語は語の境界を見る。trap の中の rap、organic の中の organ、breakfast の中の fast を拾わない。
 * - 日本語は長い言葉から順に取り、取った所はもう読まない。「夜明け」を「夜」とも読まない。
 * - 「暗くしない」「ドラムなし」のように打ち消している言葉は、指定ではなく「入れたくないもの」とみなす。
 * - 「イントロはドラムなしで」のように場所の決まった打ち消しは、曲全体の「入れたくないもの」にしない。
 *   Exclude（入れない音）は曲全体に効くので、そこへ移すと曲からその楽器が消えてしまう。
 */

/** 全角・半角と大文字・小文字の違いをそろえる（照合用。画面には元の文字を出す） */
export function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
}

export const JAPANESE = /[ぁ-んァ-ヶ一-龠々]/

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 英単語を境界つきで探す。後読みは古い iPhone で動かないので使わない */
function wordRe(words: readonly string[]): RegExp {
  const body = [...words].sort((a, b) => b.length - a.length).map(escapeRe).join('|')
  return new RegExp(`(^|[^a-z0-9])(${body})(?:'?s|es)?(?=$|[^a-z0-9])`, 'g')
}

/** 見つけた語を空白に置き換えながら探す（長い語から取り、同じ場所を二度読まない） */
function takeWords(text: string, re: RegExp): { found: string[]; rest: string } {
  const found: string[] = []
  const rest = text.replace(re, (all: string, before: string, word: string) => {
    found.push(word)
    return before + ' '.repeat(all.length - before.length)
  })
  return { found, rest }
}

const blank = (s: string) => ' '.repeat(s.length)

/** word … 実際に書かれていた言葉（小文字にそろえたもの）。どこを直せばよいかを、本人の言葉で伝えるため */
export interface GenreHit { id: string | null; label: string; tag: string; like: string | null; word?: string }
export interface MoodHit { id: string; label: string; tag: string; word?: string }

const GENRE_BY_WORD = new Map<string, GenreHit>()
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
const MOOD_BY_WORD = new Map<string, MoodHit>()
for (const m of MOODS) {
  for (const w of [m.tag, ...m.en, ...m.ja]) {
    MOOD_BY_WORD.set(normalize(w), { id: m.id, label: m.label, tag: m.tag })
  }
}

const isAscii = (w: string) => !JAPANESE.test(w)
const GENRE_EN = wordRe([...GENRE_BY_WORD.keys()].filter(isAscii))
const MOOD_EN = wordRe([...MOOD_BY_WORD.keys()].filter(isAscii))
const OTHER_MOOD_EN = wordRe(OTHER_MOOD_WORDS)
const INSTRUMENT_EN = wordRe(INSTRUMENT_WORDS)

/** 声の指定ではない「vocal」（声ネタ・ミックスの話）を先にどける */
const NOT_VOCAL = /vocal chops?|vocal-forward( mix)?|chopped vocals?|choir claps/g
const INST_EN = /(^|[^a-z])(instrumentals?|no vocals?|without vocals?|no singing)(?=$|[^a-z])/
const VOICE_EN = wordRe([
  'female', 'male', 'vocal', 'vocalist', 'voice', 'singer', 'sung', 'choir', 'duet', 'rap', 'rapper', 'rapping',
  'whisper', 'whispered', 'whispery', 'falsetto', 'soprano', 'tenor', 'alto', 'baritone', 'a cappella', 'acapella',
  'girl group', 'boy band',
])

type JaKind = 'genre' | 'mood' | 'instrument' | 'stop' | 'singer'
interface JaEntry { word: string; kind: JaKind; value: string }
const JA_ENTRIES: JaEntry[] = [
  ...STOP_WORDS.map((w) => ({ word: normalize(w), kind: 'stop' as const, value: '' })),
  ...[...GENRE_BY_WORD.keys()].filter((w) => !isAscii(w)).map((w) => ({ word: w, kind: 'genre' as const, value: w })),
  ...[...MOOD_BY_WORD.keys()].filter((w) => !isAscii(w)).map((w) => ({ word: w, kind: 'mood' as const, value: w })),
  ...INSTRUMENTS.flatMap((i) => i.ja.map((w) => ({ word: normalize(w), kind: 'instrument' as const, value: i.tag }))),
  ...SINGERS.flatMap((s) => s.ja.map((w) => ({ word: normalize(w), kind: 'singer' as const, value: s.id }))),
].sort((a, b) => b.word.length - a.word.length)

/**
 * 打ち消し。直前の言葉を「入れたくないもの」とみなす。
 * 「静かなくらし」を打ち消しと読まないよう、「なく」は後ろも見る。
 * 「ピアノがないと寂しい」「ドラムがない所が気になる」は、ほしいという話なので外す。
 */
const NEGATION = new RegExp(
  '^(?:(い|く|に|な|しく|るく|さ|っぽく|く?は|く?も|感は|系は|が|を)?|(?:い|な|の)?(?:感じ|雰囲気|曲調|曲)(?:は|を|に)?)\\s*('
  + '(?:(?:では|じゃ|で)な(?:い|く)|ならない|なりすぎない|しない|しすぎない|すぎない|入れない|使わない|ない|いらない|要らない)'
  + '(?!と(?!い[いう]|嬉し|うれし|助か)|所|ところ|の[がはも])'
  + '|なりすぎず|すぎず|なくて|なく(?=$|[しも、。\\s])|なし|無し|抜き|抜いて|入れず|使わず|以外|禁止|ng'
  + '|入れたくない|使いたくない|外したい|外して|消したい|消して|なくしたい|抜きたい|避けたい|避けて|やめ|苦手|嫌)',
)
/** 「バラードより激しい曲」。比べているだけなので、指定でも「入れたくないもの」でもない */
const COMPARED = /^(な曲|の曲)?より(?!の)/

const negatedAfter = (text: string, end: number) => NEGATION.test(text.slice(end, end + 18)) || COMPARED.test(text.slice(end, end + 5))

/** 曲の一部だけの話をしている言葉 */
const PLACE_EN =
  /\b(intros?|verses?|pre-?chorus(es)?|chorus(es)?|bridges?|outros?|hooks?|interludes?|breakdowns?|until|till|before|after|during|while|when|first|second|third|final|last|opening|beginning|starts?|middle|ending|half|bars?|sections?|moments?)\b/
export const PLACE_JA =
  /イントロ|前奏|[a-d]メロ|サビ|間奏|ブリッジ|アウトロ|出だし|歌い出し|始まり|始めは|最初|冒頭|途中|終わり|最後|前半|後半|[0-9]番|から入/

/** その場所を含む、ひと区切りの文。「イントロは、ドラムなし」のように、読点の前が場所の話のときは、つなげて見る */
function clauseAround(text: string, at: number, end: number): string {
  let from = at
  while (from > 0 && !/[。.;\n!?]/.test(text[from - 1])
    && !(/[、,]/.test(text[from - 1]) && !/[はでに]/.test(text[from - 2] ?? ''))) from -= 1
  let to = end
  while (to < text.length && !/[。.;\n!?、,]/.test(text[to])) to += 1
  return text.slice(from, to).trim()
}
const inPlace = (clause: string) => PLACE_EN.test(clause) || PLACE_JA.test(clause)

interface JaHit extends JaEntry { index: number; negated: boolean; compared: boolean }

function scanJapanese(text: string): JaHit[] {
  let rest = text
  const hits: JaHit[] = []
  for (const entry of JA_ENTRIES) {
    let at = rest.indexOf(entry.word)
    while (at >= 0) {
      const end = at + entry.word.length
      hits.push({ ...entry, index: at, negated: negatedAfter(text, end), compared: COMPARED.test(text.slice(end, end + 5)) })
      rest = rest.slice(0, at) + '\u0000'.repeat(entry.word.length) + rest.slice(end)
      at = rest.indexOf(entry.word)
    }
  }
  return hits.filter((h) => h.kind !== 'stop').sort((a, b) => a.index - b.index)
}

export interface VoiceHit {
  singer: SingerId | null
  quality: string | null
  /** 日本語で書かれていたときの、スタイル欄に入れる英語 */
  tag: string
  label: string
}

export function voiceTag(singer: string, quality: string | null): string {
  const s = SINGERS.find((x) => x.id === singer)
  if (!s) return ''
  if (s.id === 'inst') return s.tag
  const q = VOICE_QUALITIES.find((x) => x.id === quality)
  return q ? `${q.tag} ${s.tag}` : s.tag
}

/** 打ち消されていない、最初の一致。「ハスキーじゃない声」の「ハスキー」を拾わないため */
function affirmed(text: string, re: RegExp): RegExpExecArray | null {
  const all = new RegExp(re.source, 'g')
  for (let m = all.exec(text); m; m = all.exec(text)) {
    if (!negatedAfter(text, m.index + m[0].length)) return m
  }
  return null
}

/** 「力強い男性ボーカル」のような、声の話をしている所だけから声の感じを読む */
function readJapaneseQuality(text: string): string | null {
  // 歌い方の言葉だけで声の話だと分かるもの
  const own: [RegExp, string][] = [[/こぶし|ビブラート/, 'vibrato'], [/ウィスパー|ささやくよう/, 'breathy'], [/ハスキー/, 'husky']]
  const sure = own.find(([re]) => affirmed(text, re))
  if (sure) return sure[1]
  // 「女性ボーカル（透明感のある）」のように、かっこで後ろに添える書き方も読む
  const re = /([^、,。\n;；]{0,14})(ボーカル|ヴォーカル|歌声|歌い方|声|シンガー|歌手|ボイス)(?:\(([^)]{1,30})\))?/g
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const around = `${m[1]}、${m[3] ?? ''}`
    const hit = VOICE_QUALITIES.find((q) => q.ja.some((w) => affirmed(around, new RegExp(escapeRe(normalize(w))))))
    if (hit) return hit.id
  }
  return null
}

function readVoice(text: string, jaHits: JaHit[]): VoiceHit | null {
  const en = text.replace(NOT_VOCAL, blank)
  const singerHit = jaHits.find((h) => h.kind === 'singer')
  const quality = readJapaneseQuality(text)
  // 「男性デュエット」を、男女のデュエットと取り違えない
  const pair = affirmed(text, /(男|女)性?(同士|どうし|二人|2人)?の?デュエット/)
  if (pair && !/男女/.test(text)) {
    const singer: SingerId = pair[1] === '女' ? 'female' : 'male'
    return { singer, quality, tag: `${singer} duet vocals`, label: singer === 'female' ? '女性どうしのデュエット' : '男性どうしのデュエット' }
  }
  if (singerHit) {
    const singer = singerHit.value as SingerId
    const label = SINGERS.find((s) => s.id === singer)!.label
    return { singer, quality, tag: voiceTag(singer, quality), label }
  }
  // 「女性の優しい声で」のように、間に言葉が入る書き方。「女性ボーカルではなく」は拾わない
  const ja = affirmed(text, /(女性|男性|女の人|男の人|女の子|男の子)[^、,。\n]{0,10}?(ボーカル|ヴォーカル|歌声|歌|声)/)
  if (ja) {
    const girl = ja[1].startsWith('女')
    const singer: SingerId = ja[1].endsWith('の子') ? (girl ? 'girl' : 'boy') : girl ? 'female' : 'male'
    return { singer, quality, tag: voiceTag(singer, quality), label: SINGERS.find((s) => s.id === singer)!.label }
  }
  if (INST_EN.test(en)) return { singer: 'inst', quality: null, tag: '', label: '歌なし（インスト）' }
  const words = takeWords(en, VOICE_EN).found
  if (words.length > 0) {
    const has = (w: string) => words.includes(w)
    const singer: SingerId | null = (has('duet') && has('female') === has('male')) || (has('female') && has('male')) ? 'duet'
      : has('female') || has('soprano') || has('alto') || has('girl group') ? 'female'
        : has('male') || has('tenor') || has('baritone') || has('boy band') ? 'male'
          : has('choir') ? 'choir' : null
    return { singer, quality, tag: '', label: SINGERS.find((s) => s.id === singer)?.label ?? '声の指定あり' }
  }
  if (affirmed(text, /ラップ/)) return { singer: null, quality: 'rap', tag: 'rhythmic rap flow', label: 'ラップ' }
  // 「ウィスパーボイスで」のように、性別は無いが声の感じはある
  const q = VOICE_QUALITIES.find((x) => x.id === quality)
  if (q) return { singer: null, quality, tag: `${q.tag} vocals`, label: `${q.label}（声の感じ）` }
  return null
}

export interface Bpm { min: number; max: number }

function toBpm(a: string, b?: string): Bpm | null {
  const x = Number(a)
  const y = b ? Number(b) : x
  const min = Math.min(x, y)
  const max = Math.max(x, y)
  return min >= 30 && max <= 300 ? { min, max } : null
}

const RANGE = '(\\d{2,3})(?:\\s*[-–—~〜～]\\s*(\\d{2,3}))?'
const BPM_AFTER = new RegExp(`${RANGE}\\s*bpm`)
const BPM_BEFORE = new RegExp(`(?:bpm|テンポ)\\s*(?:は|を|[:=])?\\s*${RANGE}`)
const BPM_FIELD = new RegExp(RANGE)

/** 文章の中の「128 BPM」「BPM180」「テンポ90」を読む */
export function findBpm(text: string): Bpm | null {
  const t = normalize(text)
  const m = BPM_AFTER.exec(t) ?? BPM_BEFORE.exec(t)
  return m ? toBpm(m[1], m[2]) : null
}

/** BPM の欄に書かれたもの（「128」「110bpm」「120〜128」「１２８」）を読む */
export function parseBpmField(text: string): Bpm | null {
  const m = BPM_FIELD.exec(normalize(text))
  return m ? toBpm(m[1], m[2]) : null
}

export function formatBpm(bpm: Bpm): string {
  return bpm.min === bpm.max ? `${bpm.min} BPM` : `${bpm.min}-${bpm.max} BPM`
}

/** 「速い」は、曲の速さのことだけを拾う（fast arpeggios は楽器の話なので拾わない） */
const TEMPO_EN =
  /(^|[^a-z])((up|mid|down)[- ]?tempo|tempo|(slow|fast)(?=\s*($|,|\.|-?paced|tempo|driving|burning))|laid-back|half-time|double-time)(?=$|[^a-z])/
const TEMPO_JA: [RegExp, string][] = [
  [/スローテンポ|ゆっくり|遅め/, 'slow tempo'], [/ミドルテンポ/, 'mid-tempo'], [/アップテンポ|速め/, 'fast tempo'],
]

const ERAS: [RegExp, string, string][] = [
  [/70年代/, '70s vintage style', '70年代'], [/80年代/, '80s retro style', '80年代'],
  [/90年代/, '90s style', '90年代'], [/2000年代|00年代/, '2000s style', '2000年代'],
]
/** 「80年代っぽい」→ 工房と同じ英語 */
export function readEra(text: string): { tag: string; label: string } | null {
  const hit = ERAS.find(([re]) => re.test(normalize(text)))
  return hit ? { tag: hit[1], label: hit[2] } : null
}

export interface TextRead {
  genres: GenreHit[]
  moods: MoodHit[]
  /** 20種に当てはまらない雰囲気の語も含めて、雰囲気の指定があるか */
  hasMood: boolean
  voice: VoiceHit | null
  bpm: Bpm | null
  tempoWord: boolean
  /** 日本語で書かれた楽器を、スタイル欄に入れる英語にしたもの */
  instruments: string[]
  hasInstrument: boolean
  scenes: Scene[]
  /** 入れたくないもの（英語）。曲全体の話だけ */
  unwanted: string[]
  /** 「イントロはドラムなしで」のように、場所の決まった打ち消し。書かれていた言葉のまま */
  unwantedInPlace: string[]
  /** 「男性ボーカルは使わない」のように、選ばないと書かれた声 */
  notSingers: SingerId[]
}

export function uniqueBy<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>()
  return items.filter((t) => {
    const k = key(t)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** 英語の「no drums」「without piano」。後ろの言葉をそのまま「入れたくないもの」にする */
const UNWANTED_EN = /(^|[^a-z])(?:no|without|avoid)\s+(?!vocals?|singing|lyrics)([a-z0-9][a-z0-9 '&-]{1,30})/g

/** 「without warning」のような言い回しを、音の話と取り違えない */
const isSound = (words: string) => takeWords(` ${words} `, INSTRUMENT_EN).found.length > 0
  || takeWords(` ${words} `, GENRE_EN).found.length > 0 || takeWords(` ${words} `, VOICE_EN).found.length > 0

/**
 * 「ピアノなし」を grand piano で外すと、ほかのピアノは残る。外すときは、楽器の名前だけにする。
 */
const PLAIN_NAME: Record<string, string> = {
  ピアノ: 'piano', エレピ: 'electric piano', オルガン: 'organ', アコギ: 'acoustic guitar', ストリングス: 'strings', 弦楽: 'strings',
  バイオリン: 'violin', ヴァイオリン: 'violin', チェロ: 'cello', ブラス: 'brass', サックス: 'saxophone', トランペット: 'trumpet',
  フルート: 'flute', アルペジオ: 'arpeggios', 太鼓: 'taiko',
}

export function readText(source: string): TextRead {
  const unwanted: string[] = []
  const unwantedInPlace: string[] = []
  const whole = normalize(source)
  const text = whole.replace(UNWANTED_EN, (all: string, before: string, what: string, at: number) => {
    const start = at + before.length
    if (inPlace(clauseAround(whole, start, at + all.length))) {
      if (isSound(what)) unwantedInPlace.push(all.slice(before.length).trim())
    } else {
      // drum and bass は1つのジャンルなので、and で分けない
      const parts = /drums? (and|&) bass/.test(what) ? [what] : what.split(/\s+(?:or|and|nor|&)\s+/)
      unwanted.push(...parts.map((w) => w.trim()).filter(Boolean))
    }
    return before + ' '.repeat(all.length - before.length)
  })

  const ja = scanJapanese(text)
  const notSingers: SingerId[] = []
  for (const h of ja.filter((x) => x.negated && !x.compared)) {
    if (h.kind === 'singer') {
      notSingers.push(h.value as SingerId)
      if (h.value === 'female' || h.value === 'male') unwanted.push(`${h.value} vocals`)
      continue
    }
    const end = h.index + h.word.length
    const clause = clauseAround(text, h.index, end)
    if (h.kind === 'instrument' && inPlace(clause)) unwantedInPlace.push(clause)
    else if (h.kind === 'genre') unwanted.push(GENRE_BY_WORD.get(h.value)!.tag)
    else if (h.kind === 'mood') unwanted.push(MOOD_BY_WORD.get(h.value)!.tag)
    else if (h.kind === 'instrument') unwanted.push(PLAIN_NAME[h.word] ?? h.value)
  }
  const kept = ja.filter((h) => !h.negated)

  const genreEn = takeWords(text.replace(NOT_VOCAL, blank), GENRE_EN)
  const genres = [
    ...genreEn.found.map((w) => ({ ...GENRE_BY_WORD.get(w)!, word: w })),
    ...kept.filter((h) => h.kind === 'genre').map((h) => ({ ...GENRE_BY_WORD.get(h.value)!, word: h.word })),
  ]
  const moods = [
    ...takeWords(genreEn.rest, MOOD_EN).found.map((w) => ({ ...MOOD_BY_WORD.get(w)!, word: w })),
    ...kept.filter((h) => h.kind === 'mood').map((h) => ({ ...MOOD_BY_WORD.get(h.value)!, word: h.word })),
  ]
  const instruments = kept.filter((h) => h.kind === 'instrument').map((h) => h.value)
  // 「choir claps」は声ではなく手拍子なので、楽器を探すときは戻しておく
  const instrumentText = /choir claps/.test(text) ? `${genreEn.rest} claps` : genreEn.rest

  return {
    genres: uniqueBy(genres, (g) => g.tag),
    moods: uniqueBy(moods, (m) => m.id),
    hasMood: moods.length > 0 || takeWords(genreEn.rest, OTHER_MOOD_EN).found.length > 0,
    voice: readVoice(text, kept),
    bpm: findBpm(text),
    tempoWord: TEMPO_EN.test(text) || TEMPO_JA.some(([re]) => re.test(text)),
    instruments: [...new Set(instruments)],
    hasInstrument: instruments.length > 0 || takeWords(instrumentText, INSTRUMENT_EN).found.length > 0,
    scenes: SCENES.filter((s) => s.re.test(source)),
    unwanted: [...new Set(unwanted)],
    unwantedInPlace: [...new Set(unwantedInPlace)],
    notSingers: [...new Set(notSingers)],
  }
}

/** ジャンルの定番（BPM・楽器）を借りられる相手。ロックなら J-ROCK の定番を借りる */
export function genreDefaults(hit: GenreHit | undefined) {
  return hit?.like ? genreById(hit.like) : undefined
}

// ---------- Sunoプロンプト（スタイル欄） ----------

export type TokenKind = 'genre' | 'mood' | 'voice' | 'tempo' | 'instrument' | 'other' | 'unwanted'
export interface StyleToken {
  kind: TokenKind
  /** スタイル欄に入れる英語。元が英語なら、そのまま一字も変えない */
  text: string
}

export interface PromptRead extends TextRead {
  source: string
  /** tags＝カンマ区切りの単語／prose＝文章で書いた指示 */
  form: 'empty' | 'tags' | 'prose'
  japanese: boolean
  tokens: StyleToken[]
  /** かっこの数が合っていないか。合わないものを割ると、英語が壊れる */
  broken: boolean
  /** 英語にできなかった日本語 */
  untranslated: string[]
  /** 「○○風」「○○みたいな」と書かれた、人や作品の名前らしいもの */
  likes: string[]
}

function isProse(text: string): boolean {
  if (JAPANESE.test(text)) return false
  const parts = text.split(/[,\n]/).map((p) => p.trim()).filter(Boolean)
  const words = text.split(/\s+/).filter(Boolean).length
  return /[.;:]\s+[A-Za-z]/.test(text) || (words >= 12 && words / Math.max(1, parts.length) > 7)
}

const OPEN = /[([（［【]/
const CLOSE = /[)\]）］】]/

/**
 * 区切りで分ける。かっこの中では分けない。
 * 「female vocal (soft, airy)」を割ると、「airy)」のような壊れた英語ができてしまうため。
 */
function splitParts(raw: string): { parts: string[]; balanced: boolean } {
  const parts: string[] = []
  let depth = 0
  let now = ''
  let balanced = true
  for (const c of raw) {
    if (OPEN.test(c)) depth += 1
    if (CLOSE.test(c)) depth -= 1
    if (depth < 0) { balanced = false; depth = 0 }
    if (depth === 0 && /[,、，\n;；。]/.test(c)) { parts.push(now); now = '' } else now += c
  }
  parts.push(now)
  return { parts: parts.map((p) => p.trim()).filter(Boolean), balanced: balanced && depth === 0 }
}

/** 日本語の1かたまりを、役割ごとの英語に分ける */
function translate(read: TextRead, part: string): StyleToken[] {
  const text = normalize(part)
  const era = readEra(part)
  // 「アップテンポ」は雰囲気の言葉としても読むので、二重に足さない
  const tempo = read.bpm ? undefined : TEMPO_JA.find(([re]) => re.test(text) && !(re.test('アップテンポ') && read.moods.length > 0))
  return [
    ...read.genres.map((g) => ({ kind: 'genre' as const, text: g.tag })),
    ...read.moods.map((m) => ({ kind: 'mood' as const, text: m.tag })),
    ...(read.voice?.tag ? [{ kind: 'voice' as const, text: read.voice.tag }] : []),
    ...(read.bpm ? [{ kind: 'tempo' as const, text: formatBpm(read.bpm) }] : []),
    ...(tempo ? [{ kind: 'tempo' as const, text: tempo[1] }] : []),
    ...read.instruments.map((i) => ({ kind: 'instrument' as const, text: i })),
    ...(era ? [{ kind: 'other' as const, text: era.tag }] : []),
  ]
}

/** 「○○風」「○○みたいな」の ○○ が、人の名前ではないと分かるもの */
const NOT_A_NAME = /^(和|洋|中華|昭和|平成|令和|大正|明治|アニメ|ゲーム|映画|海外|欧米|民族|南国|異国|学園|近未来|未来|都会|日本|韓国|アメリカ|イギリス|ヨーロッパ|[0-9]+年代|.*(り|日|朝|昼|夜|春|夏|秋|冬|海|空|森|街|時代))$/
const LIKE_SUFFIX = /^(さん|先生)?(風|っぽ[いくさ]|みたい[なに]|のような|のように)/

/** 音の中身を持たない、つなぎの言葉。英語にできなくても困らないので、知らせない */
const EMPTY_WORDS = /^(曲|感|感じ|系|風|音|的|調|歌|声|歌声|方|雰囲気|気持|サウンド|テンポ|リズム|メロディ|ボーカル|ヴォーカル|ボイス|シンガー|歌手|全体|少|強|高|低|大|小|多|中心|主役|主体|使|入|効|響|鳴|鳴り響|流|作|聴|出|楽曲|ソング|ミュージック|bpm|女性|男性|女|男|人|子)[ぁ-ん]*$/

/**
 * 英語にできなかった言葉を、日本語のかたまりから拾い出す。
 * 一部だけ訳せたときに、残りが黙って消えないようにする（「太鼓と笛が鳴り響くお祭りロック」の笛と祭り）。
 */
function leftovers(part: string, read: TextRead): { words: string[]; likes: string[] } {
  let rest = normalize(part)
  const wipe = (re: RegExp) => { rest = rest.replace(new RegExp(re.source, 'g'), blank) }
  for (const h of scanJapanese(rest)) rest = rest.slice(0, h.index) + blank(h.word) + rest.slice(h.index + h.word.length)
  for (const [re] of ERAS) wipe(re)
  for (const [re] of TEMPO_JA) wipe(re)
  if (read.voice?.quality) {
    const q = VOICE_QUALITIES.find((x) => x.id === read.voice!.quality)
    for (const w of q?.ja ?? []) wipe(new RegExp(escapeRe(normalize(w))))
  }
  const words: string[] = []
  const likes: string[] = []
  const re = /お?[一-龠々ァ-ヶー0-9]+(?:しい|い|り)?|[a-z][a-z0-9&'.-]*(?:\s+[a-z][a-z0-9&'.-]*)*/g
  for (let m = re.exec(rest); m; m = re.exec(rest)) {
    // 照合用に小文字にそろえてあるので、見せるときは書かれていたとおりに戻す
    const at = normalize(part).indexOf(m[0])
    let word = (part.length === normalize(part).length && at >= 0 ? part.slice(at, at + m[0].length) : m[0]).trim()
    const after = rest.slice(m.index + m[0].length)
    // 「米津玄師風」は、漢字だけなので「風」まで1つの言葉として取れる
    const tail = /^(.+?)(さん)?風$/.exec(word)
    const like = tail ?? (LIKE_SUFFIX.test(after) ? [word, word] : null)
    if (like && !NOT_A_NAME.test(like[1]) && like[1].length >= 2) {
      likes.push(`${like[1]}風`)
      continue
    }
    if (tail) word = tail[1]
    if (/^[0-9]+$/.test(word) || EMPTY_WORDS.test(word.toLowerCase()) || /^[ァ-ヶー]$/.test(word)) continue
    words.push(word)
  }
  return { words, likes }
}

/** かっこの中の言葉で、そのかたまりの役割を決めない（「guitar (jazzy)」は楽器） */
const outside = (part: string) => part.replace(/[([][^)\]]*[)\]]/g, ' ').trim() || part

export function readPrompt(source: string): PromptRead {
  const raw = source.trim()
  const japanese = JAPANESE.test(raw)
  const base = {
    ...readText(raw), source: raw, japanese, broken: false,
    tokens: [] as StyleToken[], untranslated: [] as string[], likes: [] as string[],
  }
  if (!raw) return { ...base, form: 'empty' }
  let split = splitParts(raw)
  // 日本語はどのみち英語に置き替えるので、合わないかっこは区切りとして扱ってよい
  if (!split.balanced && japanese) split = splitParts(raw.replace(/[()[\]（）［］【】]/g, '、'))
  if (!split.balanced || isProse(raw)) {
    // 文章の中の「no drums」は、たいてい「出だしは」のような場所の話。曲全体の「入れない音」とは決めつけない
    return {
      ...base, form: 'prose', broken: !split.balanced, unwanted: [],
      unwantedInPlace: [...new Set([...base.unwanted.filter(isSound).map((w) => `no ${w}`), ...base.unwantedInPlace])],
    }
  }

  const tokens: StyleToken[] = []
  const untranslated: string[] = []
  const likes: string[] = []
  const unwanted: string[] = []
  for (const part of split.parts) {
    const read = readText(part)
    if (JAPANESE.test(part)) {
      const made = translate(read, part)
      tokens.push(...made)
      unwanted.push(...read.unwanted)
      const left = leftovers(part, read)
      likes.push(...left.likes)
      // 「サビは大合唱」の「サビは」は、スタイル欄の単語にはできない
      if (made.length > 0 && PLACE_JA.test(normalize(part))) untranslated.push(`${part}（場所の指定）`)
      else if (made.length > 0) untranslated.push(...left.words)
      else if (read.unwanted.length === 0 && read.unwantedInPlace.length === 0 && left.likes.length === 0) untranslated.push(part)
      continue
    }
    const role = readText(outside(part))
    // 「no drums」だけのかたまりは Exclude へ。「soft pop without drums」のように混ざっているものは、分けずに残す
    const moved = read.unwanted.length > 0 && /^(no|without|avoid)\s/i.test(part)
    if (moved) unwanted.push(...read.unwanted)
    const kind: TokenKind = role.voice ? 'voice'
      : moved ? 'unwanted'
        : role.genres.length > 0 ? 'genre'
          : role.bpm || (role.tempoWord && !role.hasInstrument) ? 'tempo'
            : role.hasInstrument ? 'instrument'
              : role.hasMood ? 'mood' : 'other'
    tokens.push({ kind, text: part })
  }
  return {
    ...base, form: 'tags', tokens: uniqueBy(tokens, (t) => t.text.toLowerCase()),
    unwanted: [...new Set(unwanted)], untranslated: [...new Set(untranslated)], likes: [...new Set(likes)],
  }
}
