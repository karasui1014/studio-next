import { EMPTY_FLOW, mergeFlows, readFlow, type Flow } from './flow'
import {
  GENRE_BY_WORD, GENRE_EN, INSTRUMENT_EN, JAPANESE, MOOD_BY_WORD, MOOD_EN, NOT_VOCAL, OTHER_MOOD_EN, PLACE_JA, VOICE_EN,
  affirmed, blank, clauseAround, guardFor, inPlace, negationLength, normalize, scanJapanese, scanLatin, takeWords,
  type GenreHit, type MoodHit,
} from './scan'
import { readTempo, TEMPO_EN, type TempoRead } from './tempo'
import { FEELS, SCENES, VOICE_QUALITIES, genreById, type Scene, type SingerId } from './vocab'
import { aboutVoice, EITHER_VOICE, readVoice, refusedVoices, topicFirst, voiceSpans, type VoiceHit } from './voice'

export { JAPANESE, normalize } from './scan'
export type { GenreHit, MoodHit } from './scan'
export { voiceTag, type VoiceHit } from './voice'

/**
 * 書いてもらった文章（日本語・英語・まぜ書き）から、ジャンル・雰囲気・声・テンポ・楽器を読み取る。
 *
 * ■ 読み違いを防ぐための約束（言葉の見つけ方は scan.ts、曲の途中の話は flow.ts、声は voice.ts、速さは tempo.ts）
 * - 「暗くしない」「ドラムなし」のように打ち消している言葉は、指定ではなく「入れたくないもの」とみなす。
 * - 「イントロはドラムなしで」のように場所の決まった打ち消しは、曲全体の「入れたくないもの」にしない。
 *   Exclude（入れない音）は曲全体に効くので、そこへ移すと曲からその楽器が消えてしまう。
 */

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

export const ERAS: [RegExp, string, string][] = [
  [/70年代/, '70s vintage style', '70年代'], [/80年代/, '80s retro style', '80年代'],
  [/90年代/, '90s style', '90年代'], [/2000年代|00年代/, '2000s style', '2000年代'], [/60年代/, '60s vintage style', '60年代'],
  [/平成(っぽ|風|の(曲|歌|ポップ|j))/, '2000s Japanese pop style', '平成'],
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
  /** 日本語で書かれた速さ（数字ではないもの） */
  tempo: { tag: string; label: string } | null
  /** 「速くない」のように、打ち消された速さ */
  notTempo: TempoRead['not']
  /** ラップは入れないと書かれている */
  noRap: boolean
  /** 曲全体で「入れない」と読んだものの、書かれた言葉。読み違いに気づけるように、画面に出す */
  offWords: { label: string; tag: string }[]
  /** 「洋楽みたいな」のような、音の作りの希望 */
  feels: { tag: string; label: string }[]
  /** 声は男女どちらでもよいと書かれている */
  eitherVoice: boolean
  /** 日本語で書かれた楽器を、スタイル欄に入れる英語にしたもの */
  instruments: string[]
  hasInstrument: boolean
  /** 「ピアノだけの」「アコギ一本で」のように、ほかの楽器は要らないと書かれているときの、その言葉 */
  onlyInstrument: string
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
/** ジャンルも同じ。「EDMは入れたくない」を EDM festival anthem と書くと、祭り向けでない EDM は残ってしまう */
const PLAIN_GENRE: Record<string, string> = {
  'EDM festival anthem': 'EDM', 'emotional ballad': 'ballad', 'smooth R&B': 'R&B', 'lo-fi hip hop': 'lo-fi', 'melodic techno': 'techno',
  'deep house': 'house', 'acoustic folk': 'folk', 'heavy metal': 'metal', 'enka Japanese traditional ballad': 'enka', 'funk soul': 'funk',
  'cinematic orchestral': 'orchestral', 'epic Japanese orchestral': 'traditional Japanese instruments', 'Japanese city pop': 'city pop',
}
const plainGenre = (tag: string) => PLAIN_GENRE[tag] ?? tag
/** 「ピアノだけ」「アコギ1本で」。ほかの楽器は要らない、という話 */
const ONLY = /^(?:の音|の?演奏|の?伴奏)?(?:だけ|のみ|オンリー|[1一]本|[1一]台|[1一]つ)(?!で(?:は|も)?な|じゃな)/

/** 打ち消された「ラップ」の場所。「スラップなし」の中のラップは拾わない */
function negatedRap(text: string): number[] {
  const fits = guardFor(text)
  return [...text.matchAll(/ラップ/g)].map((m) => m.index).filter((at) => fits(at, at + 3) && negationLength(text, at + 3) > 0)
}

export function readText(source: string): TextRead {
  const unwanted: string[] = []
  const unwantedInPlace: string[] = []
  const offWords: TextRead['offWords'] = []
  const whole = normalize(source)
  const said = whole.replace(UNWANTED_EN, (all: string, before: string, what: string, at: number) => {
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

  // 「EDMは入れたくない」「R&Bより激しく」。英字で書かれていても、打ち消し・くらべる相手は、指定として読まない
  let text = said
  for (const h of scanLatin(said).filter((x) => x.negated || x.compared)) {
    text = text.slice(0, h.index) + ' '.repeat(h.end - h.index) + text.slice(h.end)
    if (h.compared || h.excess) continue
    const clause = clauseAround(said, h.index, h.end)
    if (h.kind !== 'mood' && inPlace(clause)) { unwantedInPlace.push(clause); continue }
    const hit = h.kind === 'genre' ? GENRE_BY_WORD.get(h.word) : h.kind === 'mood' ? MOOD_BY_WORD.get(h.word) : undefined
    offWords.push({ label: hit?.label ?? h.word, tag: hit?.tag ?? h.word })
    unwanted.push(hit ? plainGenre(hit.tag) : h.word)
  }

  const ja = scanJapanese(said).filter((h) => !h.taste)
  const notSingers: SingerId[] = []
  for (const h of ja.filter((x) => x.negated && !x.compared)) {
    if (h.kind === 'singer') {
      notSingers.push(h.value as SingerId)
      if (h.value === 'female' || h.value === 'male') unwanted.push(`${h.value} vocals`)
      continue
    }
    // 「悲しすぎない」は、少しならよい、という話。入れない音に書くと、頼まれた切なさまで消えてしまう
    if (h.excess) continue
    const end = h.index + h.word.length
    const clause = clauseAround(text, h.index, end)
    if (h.kind === 'instrument' && inPlace(clause)) { unwantedInPlace.push(clause); continue }
    // 「明る」のような切れはしを見せないよう、雰囲気は表の名前で出す
    offWords.push(h.kind === 'mood' ? { label: MOOD_BY_WORD.get(h.value)!.label, tag: MOOD_BY_WORD.get(h.value)!.tag }
      : { label: h.word, tag: h.kind === 'genre' ? GENRE_BY_WORD.get(h.value)!.tag : h.value })
    if (h.kind === 'genre') unwanted.push(plainGenre(GENRE_BY_WORD.get(h.value)!.tag))
    else if (h.kind === 'mood') unwanted.push(MOOD_BY_WORD.get(h.value)!.tag)
    else if (h.kind === 'instrument') unwanted.push(PLAIN_NAME[h.word] ?? h.value)
  }
  // 「声は女性以外」
  for (const t of topicFirst(text).filter((x) => x.negated)) {
    notSingers.push(t.who)
    if (t.who === 'female' || t.who === 'male') unwanted.push(`${t.who} vocals`)
  }
  for (const who of refusedVoices(text)) {
    notSingers.push(who)
    if (who === 'female' || who === 'male') unwanted.push(`${who} vocals`)
  }
  // 「ラップなし」。楽器と同じように、場所が決まっていれば、曲全体の「入れない音」にはしない
  // 「英語のラップは入れないで、日本語ラップだけ」。ラップ自体は要るので、丸ごと外さない
  const noRap = affirmed(text, /ラップ/) ? [] : negatedRap(text)
  for (const at of noRap) {
    const clause = clauseAround(text, at, at + 3)
    if (inPlace(clause)) { unwantedInPlace.push(clause); continue }
    offWords.push({ label: 'ラップ', tag: 'rap' })
    unwanted.push('rap', 'spoken word')
  }
  // 「優しい声」の優しさは、声の話。曲全体の雰囲気には数えない
  const kept = ja.filter((h) => !h.negated && !(h.kind === 'mood' && aboutVoice(text, h.index, h.index + h.word.length)
    && VOICE_QUALITIES.some((q) => q.ja.some((w) => h.word.startsWith(normalize(w)) || normalize(w).startsWith(h.word)))))

  // 「ギターとピアノの弾き語り」は、ピアノだけの曲ではない
  const withOther = kept.some((h) => GENRE_BY_WORD.get(h.value)?.tag === 'solo piano and vocals' && /(と|や|・|&|も)$/.test(text.slice(0, h.index)))
  // 「ピアノ1本の弾き語り」。弾き語りをフォークと読むと、頼んでいないアコギが入る
  const soloPiano = kept.some((h) => h.word === 'ピアノ') && !kept.some((h) => h.kind === 'instrument' && /ギター|アコギ|ウクレレ/.test(h.word))
  const genreEn = takeWords(text.replace(NOT_VOCAL, blank), GENRE_EN)
  const genres = [
    ...genreEn.found.map((w) => ({ ...GENRE_BY_WORD.get(w)!, word: w })),
    ...kept.filter((h) => h.kind === 'genre').map((h) => ({ ...GENRE_BY_WORD.get(soloPiano && h.word === '弾き語り' ? 'ピアノ弾き語り' : withOther && GENRE_BY_WORD.get(h.value)?.tag === 'solo piano and vocals' ? '弾き語り' : h.value)!, word: h.word })),
  ]
  const moods = [
    ...takeWords(genreEn.rest, MOOD_EN).found.map((w) => ({ ...MOOD_BY_WORD.get(w)!, word: w })),
    ...kept.filter((h) => h.kind === 'mood').map((h) => ({ ...MOOD_BY_WORD.get(h.value)!, word: h.word })),
  ]
  const instruments = kept.filter((h) => h.kind === 'instrument').map((h) => h.value)
    .filter((i) => !(i === 'grand piano' && genres.some((g) => g.tag === 'solo piano and vocals')))
  if (withOther) instruments.push('grand piano')
  const only = kept.find((h) => h.kind === 'instrument' && ONLY.test(text.slice(h.index + h.word.length)) && !inPlace(clauseAround(text, h.index, h.index + h.word.length)))
  const { tempo, not: notTempo, used } = readTempo(text)
  // 「choir claps」は声ではなく手拍子なので、楽器を探すときは戻しておく
  const instrumentText = /choir claps/.test(text) ? `${genreEn.rest} claps` : genreEn.rest

  return {
    genres: uniqueBy(genres, (g) => g.tag),
    moods: uniqueBy(moods, (m) => m.id),
    hasMood: moods.length > 0 || takeWords(genreEn.rest, OTHER_MOOD_EN).found.length > 0,
    voice: EITHER_VOICE.test(text) ? null : readVoice(text, kept),
    bpm: findBpm(text),
    tempoWord: TEMPO_EN.test(text) || used.length > 0,
    tempo, notTempo, noRap: noRap.length > 0,
    feels: FEELS.filter((f) => f.re.test(text)).map(({ tag, label }) => ({ tag, label })),
    eitherVoice: EITHER_VOICE.test(text),
    instruments: [...new Set(instruments)],
    hasInstrument: instruments.length > 0 || takeWords(instrumentText, INSTRUMENT_EN).found.length > 0,
    onlyInstrument: only ? `${only.word}${ONLY.exec(text.slice(only.index + only.word.length))![0]}` : '',
    scenes: SCENES.filter((s) => s.re.test(source)),
    unwanted: [...new Set(unwanted)], offWords: uniqueBy(offWords, (o) => o.label),
    unwantedInPlace: [...new Set(unwantedInPlace)],
    notSingers: [...new Set(notSingers)],
  }
}

/** 単独では曲の形が決まりにくく、ほかのジャンルに添えて使うもの */
const isSpice = (g: GenreHit) => g.id === 'wafu' || g.tag === 'rock band sound' || g.tag === "children's song" || g.tag === 'Christmas song'
/** ほかのジャンルに添えるときの英語。「和風ロック」に epic Japanese orchestral と書くと、ロックよりオーケストラが勝ってしまう */
export const spiceTag = (g: GenreHit) => (g.id === 'wafu' ? 'Japanese traditional influence' : g.tag)

/** 書かれたジャンルを、主役と、添えるものに分ける。日本語では、後ろに来るほうが主役（「ジャズ風のヒップホップ」） */
export function castGenres(found: GenreHit[]): { main: GenreHit | null; side: GenreHit | null; rest: GenreHit[] } {
  const order = [...found].reverse()
  const main = order.find((g) => !isSpice(g)) ?? order[0] ?? null
  const others = order.filter((g) => g !== main && !(main && g.tag.split(' ').every((w) => main.tag.includes(w))))
  return { main, side: others[0] ?? null, rest: others.slice(1) }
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
  /** 「最初は静かで」のような、曲の途中の話（日本語で書かれたとき） */
  flow: Flow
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
  const era = readEra(part)
  // 「アップテンポ」は雰囲気の言葉としても読むので、二重に足さない
  const spiced = castGenres(read.genres)
  const quick = read.tempo?.tag === 'fast tempo' && read.moods.some((m) => m.word === 'アップテンポ')
  const tempo = read.bpm || quick || !JAPANESE.test(part) ? null : read.tempo
  return [
    ...read.genres.map((g) => ({ kind: 'genre' as const, text: g !== spiced.main && spiced.main ? spiceTag(g) : g.tag })),
    ...read.moods.map((m) => ({ kind: 'mood' as const, text: m.tag })),
    ...(read.voice?.tag ? [{ kind: 'voice' as const, text: read.voice.tag }] : []),
    ...(read.bpm ? [{ kind: 'tempo' as const, text: formatBpm(read.bpm) }] : []),
    ...(tempo ? [{ kind: 'tempo' as const, text: tempo.tag }] : []),
    ...read.instruments.map((i) => ({ kind: 'instrument' as const, text: i })),
    ...read.feels.map((f) => ({ kind: 'other' as const, text: f.tag })),
    ...(era ? [{ kind: 'other' as const, text: era.tag }] : []),
  ]
}

/** 「○○風」「○○みたいな」の ○○ が、人の名前ではないと分かるもの */
export const NOT_A_NAME = /^(和|洋|洋楽|邦楽|中華|昭和|平成|令和|大正|明治|アニメ|ゲーム|映画|海外|欧米|民族|南国|異国|学園|近未来|未来|都会|田舎|日本|南米|北欧|沖縄|中東|大人|子ども|子供|絵本|物語|童話|ドラマ|cm|bgm|少女|少年|天使|悪魔|魔法|宇宙|嵐|雨|雪|風|花|星|月|太陽|虹|光|炎|水|氷|韓国|アメリカ|イギリス|ヨーロッパ|[0-9]+年代|.*(り|日|朝|昼|夜|春|夏|秋|冬|海|空|森|街|時代|漫画|マンガ|映画|音楽|曲|歌|の子|の人|たち))$/
export const LIKE_SUFFIX = /^(さん|先生|ちゃん|くん)?(の(曲|歌))?(風|っぽ[いくさ]|みたい|のような|のように)/

/**
 * 音の中身を持たない、つなぎの言葉。英語にできなくても困らないので、知らせない。
 * 「女性」「男性」は入れない。声として使えなかったときに、黙って消えてしまうため。
 */
export const EMPTY_WORDS = /^(曲|感|感じ|系|風|音|的|調|歌|声|歌声|方|雰囲気|気持|サウンド|テンポ|リズム|メロディ|ボーカル|ヴォーカル|ボイス|シンガー|歌手|全体|メイン|少|強|高|低|大|小|多|中心|主役|主体|使|入|効|響|鳴|鳴り響|流|作|聴|出|楽曲|ソング|ミュージック|bpm|一番|一本|贈|日|時|頃|中|前|後|所|部分|ビート|ナンバー|チューン|フレーズ|アレンジ|バンド|ライン|編成|要素|テイスト|入り|多め|少なめ|歌詞|曲調|ジャンル|人|子|目立|聞こえ|伝|飲|走|混|全開|合|足|加)[ぁ-ん]*$/

/** 声が決まらなかったときは、「声」「ボーカル」も中身のある言葉。「子どもの声で」を、黙って消さない */
export const isEmptyWord = (word: string, read: TextRead) => EMPTY_WORDS.test(word)
  && !(!read.voice && !read.eitherVoice && read.notSingers.length === 0 && /^(声|歌声|ボーカル|ヴォーカル|ボイス|シンガー|歌手)[ぁ-ん]*$/.test(word))

/**
 * 英語にできなかった言葉を、日本語のかたまりから拾い出す。
 * 一部だけ訳せたときに、残りが黙って消えないようにする（「太鼓と笛が鳴り響くお祭りロック」の笛と祭り）。
 */
function leftovers(part: string, read: TextRead): { words: string[]; likes: string[] } {
  let rest = normalize(part)
  const wipe = (re: RegExp) => { rest = rest.replace(new RegExp(re.source, 'g'), blank) }
  const spans = [...readTempo(rest).used, ...voiceSpans(rest, read.voice)]
  // 「暗すぎない」は、どこにも使っていないので、消さずに見せる
  for (const h of scanJapanese(rest).filter((x) => !x.excess)) rest = rest.slice(0, h.index) + blank(h.word) + rest.slice(h.index + h.word.length)
  for (const [re] of ERAS) wipe(re)
  for (const f of FEELS) wipe(f.re)
  wipe(EITHER_VOICE)
  for (const [from, to] of spans) rest = rest.slice(0, from) + ' '.repeat(to - from) + rest.slice(to)
  if (read.noRap) wipe(/ラップ/)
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
    if (/^[0-9]+$/.test(word) || isEmptyWord(word.toLowerCase(), read) || /^[ァ-ヶー]$/.test(word)) continue
    words.push(word)
  }
  return { words, likes }
}

/**
 * 「夜に駆ける」みたいな、のように、かぎかっこで書かれた作品や人の名前。
 * 中の言葉（夜・恋・静か）を音の希望として読まないよう、先に取り出しておく。「君の名は。みたいな」は、途中の「。」で切れないようにも見る。
 */
const QUOTED_NAME = /[「『"“]([^「」『』"“”\n]{2,30})[」』"”](?=\s*(さん|先生)?(の(曲|歌|主題歌|ような|ように)|風|っぽ|みたい|系|くらい|ぐらい))/g
const DOTTED_NAME = /([^、。,\n「」『』\s]{2,20}。)(?=みたい|っぽ|のよう|風)/g
export function takeNames(text: string): { rest: string; names: string[] } {
  const names: string[] = []
  const take = (all: string, name: string) => { names.push(name); return '\uE000'.repeat(all.length) }
  return { rest: text.replace(QUOTED_NAME, take).replace(DOTTED_NAME, take), names }
}

/** かっこの中の言葉で、そのかたまりの役割を決めない（「guitar (jazzy)」は楽器） */
const outside = (part: string) => part.replace(/[([][^)\]]*[)\]]/g, ' ').trim() || part

export function readPrompt(source: string): PromptRead {
  const raw = source.trim()
  const japanese = JAPANESE.test(raw)
  const named = japanese ? takeNames(raw) : { rest: raw, names: [] }
  // 日本語はどのみち英語に置き替えるので、合わないかっこは区切りとして扱ってよい
  let split = splitParts(named.rest)
  if (!split.balanced && japanese) split = splitParts(named.rest.replace(/[()[\]（）［］【】]/g, '、'))
  // スタイル欄に「バンド」とだけ書くのは、バンドの音にしたいという意味
  split = { ...split, parts: split.parts.map((p) => (/^バンド$/.test(p.trim()) ? 'バンドサウンド' : p)) }
  const flows = split.parts.map((p) => (JAPANESE.test(p) ? readFlow(p) : EMPTY_FLOW))
  const base = {
    ...readText(japanese ? split.parts.map((p, i) => (flows[i].parts.length > 0 || flows[i].gradual ? flows[i].rest : p)).join('、') : raw),
    source: raw, japanese, broken: false, flow: mergeFlows(flows),
    tokens: [] as StyleToken[], untranslated: [] as string[], likes: [] as string[],
  }
  // 「和風ロック」の土台はロック。添えるほうを後ろにする
  base.genres = [...base.genres.filter((g) => !isSpice(g)), ...base.genres.filter(isSpice)]
  if (!raw) return { ...base, form: 'empty' }
  if (!split.balanced || isProse(raw)) {
    // 文章の中の「no drums」は、たいてい「出だしは」のような場所の話。曲全体の「入れない音」とは決めつけない
    return {
      ...base, form: 'prose', broken: !split.balanced, unwanted: [],
      unwantedInPlace: [...new Set([...base.unwanted.filter(isSound).map((w) => `no ${w}`), ...base.unwantedInPlace])],
    }
  }

  const tokens: StyleToken[] = []
  const untranslated: string[] = []
  const likes: string[] = named.names.map((n) => `${n}風`)
  const unwanted: string[] = []
  for (const [i, whole] of split.parts.entries()) {
    const flow = flows[i]
    const moves = flow.parts.length > 0 || flow.gradual !== null
    // 曲の途中の話は、歌詞の見出しに回す。残った所だけを、曲全体の指定として読む
    const part = moves ? flow.rest.replace(/\uE000/g, ' ').trim() : whole
    const read = readText(part)
    if (JAPANESE.test(whole)) {
      const made = translate(read, part)
      tokens.push(...made)
      unwanted.push(...read.unwanted)
      const left = leftovers(part, read)
      likes.push(...left.likes)
      // 「サビは大合唱」の「サビは」は、スタイル欄の単語にはできない
      if (moves) untranslated.push(...left.words)
      else if (made.length > 0 && PLACE_JA.test(normalize(part))) untranslated.push(`${part}（場所の指定）`)
      else if (made.length > 0) untranslated.push(...left.words)
      else if (read.unwanted.length === 0 && read.unwantedInPlace.length === 0 && left.likes.length === 0) untranslated.push(part.replace(/\uE000/g, '').trim())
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
    unwanted: [...new Set(unwanted)], untranslated: [...new Set(untranslated)].filter(Boolean), likes: [...new Set(likes)],
  }
}
