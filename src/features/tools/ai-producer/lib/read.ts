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

export interface GenreHit { id: string | null; label: string; tag: string; like: string | null }
export interface MoodHit { id: string; label: string; tag: string }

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

/** 打ち消し。直前の言葉を「入れたくないもの」とみなす。「静かなくらし」を打ち消しと読まないよう、「なく」は後ろも見る */
const NEGATION =
  /^(い|く|に|な|しく|るく|さ|っぽく|く?は|く?も|感は|系は|が|を)?\s*(ならない|なりすぎない|なりすぎず|しない|しすぎない|すぎない|すぎず|ない|なくて|なく(?=$|[しも、。\s])|なし|無し|抜き|いらない|要らない|入れない|入れず|使わない|以外|禁止|ng)/

interface JaHit extends JaEntry { index: number; negated: boolean }

function scanJapanese(text: string): JaHit[] {
  let rest = text
  const hits: JaHit[] = []
  for (const entry of JA_ENTRIES) {
    let at = rest.indexOf(entry.word)
    while (at >= 0) {
      const end = at + entry.word.length
      hits.push({ ...entry, index: at, negated: NEGATION.test(text.slice(end, end + 10)) })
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

/** 「力強い男性ボーカル」のような、声の話をしている所だけから声の感じを読む */
function readJapaneseQuality(text: string): string | null {
  // 歌い方の言葉だけで声の話だと分かるもの
  const own: [RegExp, string][] = [[/こぶし|ビブラート/, 'vibrato'], [/ウィスパー|ささやくよう/, 'breathy'], [/ハスキー/, 'husky']]
  const sure = own.find(([re]) => re.test(text))
  if (sure) return sure[1]
  const re = /([^、,。\n;；]{0,14})(ボーカル|ヴォーカル|歌声|歌い方|声|シンガー|歌手|ボイス)/g
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const hit = VOICE_QUALITIES.find((q) => q.ja.some((w) => m![1].includes(normalize(w))))
    if (hit) return hit.id
  }
  return null
}

function readVoice(text: string, jaHits: JaHit[]): VoiceHit | null {
  const en = text.replace(NOT_VOCAL, blank)
  const singerHit = jaHits.find((h) => h.kind === 'singer')
  const quality = readJapaneseQuality(text)
  // 「男性デュエット」を、男女のデュエットと取り違えない
  const pair = /(男|女)性?(同士|どうし|二人|2人)?の?デュエット/.exec(text)
  if (pair && !/男女/.test(text)) {
    const singer: SingerId = pair[1] === '女' ? 'female' : 'male'
    return { singer, quality, tag: `${singer} duet vocals`, label: singer === 'female' ? '女性どうしのデュエット' : '男性どうしのデュエット' }
  }
  if (singerHit) {
    const singer = singerHit.value as SingerId
    const label = SINGERS.find((s) => s.id === singer)!.label
    return { singer, quality, tag: voiceTag(singer, quality), label }
  }
  // 「女性の優しい声で」のように、間に言葉が入る書き方
  const ja = /(女性|男性|女の人|男の人|女の子|男の子)[^、,。\n]{0,10}(ボーカル|ヴォーカル|歌声|歌|声)/.exec(text)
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
  if (/ラップ/.test(text)) return { singer: null, quality: 'rap', tag: 'rhythmic rap flow', label: 'ラップ' }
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
const TEMPO_JA = /ゆっくり|スローテンポ|アップテンポ|ミドルテンポ|速め|遅め/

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
  /** 入れたくないもの（英語） */
  unwanted: string[]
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

export function readText(source: string): TextRead {
  const unwanted: string[] = []
  const text = normalize(source).replace(UNWANTED_EN, (all: string, before: string, what: string) => {
    unwanted.push(what.trim())
    return before + ' '.repeat(all.length - before.length)
  })

  const ja = scanJapanese(text)
  for (const h of ja.filter((x) => x.negated)) {
    if (h.kind === 'genre') unwanted.push(GENRE_BY_WORD.get(h.value)!.tag)
    else if (h.kind === 'mood') unwanted.push(MOOD_BY_WORD.get(h.value)!.tag)
    else if (h.kind === 'instrument') unwanted.push(h.value)
  }
  const kept = ja.filter((h) => !h.negated)

  const genreEn = takeWords(text.replace(NOT_VOCAL, blank), GENRE_EN)
  const genres = [
    ...genreEn.found.map((w) => GENRE_BY_WORD.get(w)!),
    ...kept.filter((h) => h.kind === 'genre').map((h) => GENRE_BY_WORD.get(h.value)!),
  ]
  const moods = [
    ...takeWords(genreEn.rest, MOOD_EN).found.map((w) => MOOD_BY_WORD.get(w)!),
    ...kept.filter((h) => h.kind === 'mood').map((h) => MOOD_BY_WORD.get(h.value)!),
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
    tempoWord: TEMPO_EN.test(text) || TEMPO_JA.test(text),
    instruments: [...new Set(instruments)],
    hasInstrument: instruments.length > 0 || takeWords(instrumentText, INSTRUMENT_EN).found.length > 0,
    scenes: SCENES.filter((s) => s.re.test(source)),
    unwanted: [...new Set(unwanted)],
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
  /** 英語にできなかった日本語 */
  untranslated: string[]
}

function isProse(text: string): boolean {
  if (JAPANESE.test(text)) return false
  const parts = text.split(/[,\n]/).map((p) => p.trim()).filter(Boolean)
  const words = text.split(/\s+/).filter(Boolean).length
  return /[.;:]\s+[A-Za-z]/.test(text) || (words >= 12 && words / Math.max(1, parts.length) > 7)
}

/** 日本語の1かたまりを、役割ごとの英語に分ける */
function translate(read: TextRead): StyleToken[] {
  return [
    ...read.genres.map((g) => ({ kind: 'genre' as const, text: g.tag })),
    ...read.moods.map((m) => ({ kind: 'mood' as const, text: m.tag })),
    ...(read.voice?.tag ? [{ kind: 'voice' as const, text: read.voice.tag }] : []),
    ...(read.bpm ? [{ kind: 'tempo' as const, text: formatBpm(read.bpm) }] : []),
    ...read.instruments.map((i) => ({ kind: 'instrument' as const, text: i })),
  ]
}

export function readPrompt(source: string): PromptRead {
  const raw = source.trim()
  const base = {
    ...readText(raw), source: raw, japanese: JAPANESE.test(raw),
    tokens: [] as StyleToken[], untranslated: [] as string[],
  }
  if (!raw) return { ...base, form: 'empty' }
  if (isProse(raw)) return { ...base, form: 'prose' }

  const tokens: StyleToken[] = []
  const untranslated: string[] = []
  for (const part of raw.split(/[,、，\n;；。]/).map((p) => p.trim()).filter(Boolean)) {
    const read = readText(part)
    if (JAPANESE.test(part)) {
      const made = translate(read)
      if (made.length > 0) tokens.push(...made)
      else if (read.unwanted.length === 0) untranslated.push(part)
      continue
    }
    const kind: TokenKind = read.voice ? 'voice'
      : read.unwanted.length > 0 ? 'unwanted'
        : read.genres.length > 0 ? 'genre'
          : read.bpm || (read.tempoWord && !read.hasInstrument) ? 'tempo'
            : read.hasInstrument ? 'instrument'
              : read.hasMood ? 'mood' : 'other'
    tokens.push({ kind, text: part })
  }
  return { ...base, form: 'tags', tokens: uniqueBy(tokens, (t) => t.text.toLowerCase()), untranslated }
}
