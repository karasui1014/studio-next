import { EMPTY_FLOW, mergeFlows, readFlow, type Flow } from './flow'
import {
  GENRE_BY_WORD, GENRE_EN, INST_EN, INSTRUMENT_EN, JAPANESE, MOOD_BY_WORD, MOOD_EN, NOT_VOCAL, OTHER_MOOD_EN, PLACE_JA, VOICE_EN,
  blank, clauseAround, escapeRe, guardFor, inPlace, negatedAfter, normalize, scanJapanese, takeWords,
  type GenreHit, type JaHit, type MoodHit,
} from './scan'
import { FEELS, SCENES, SINGERS, VOICE_QUALITIES, genreById, type Scene, type SingerId } from './vocab'

export { JAPANESE, normalize } from './scan'
export type { GenreHit, MoodHit } from './scan'

/**
 * 書いてもらった文章（日本語・英語・まぜ書き）から、ジャンル・雰囲気・声・テンポ・楽器を読み取る。
 *
 * ■ 読み違いを防ぐための約束（言葉の見つけ方そのものは scan.ts、曲の途中の話は flow.ts）
 * - 「暗くしない」「ドラムなし」のように打ち消している言葉は、指定ではなく「入れたくないもの」とみなす。
 * - 「イントロはドラムなしで」のように場所の決まった打ち消しは、曲全体の「入れたくないもの」にしない。
 *   Exclude（入れない音）は曲全体に効くので、そこへ移すと曲からその楽器が消えてしまう。
 */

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
  const fits = guardFor(text)
  for (let m = all.exec(text); m; m = all.exec(text)) {
    if (!fits(m.index, m.index + m[0].length)) continue
    if (!negatedAfter(text, m.index + m[0].length)) return m
  }
  return null
}

/** 「力強い男性ボーカル」のような、声の話をしている所だけから声の感じを読む */
function readJapaneseQuality(text: string): string | null {
  // 歌い方の言葉だけで声の話だと分かるもの
  const own: [RegExp, string][] = [
    [/こぶし|ビブラート/, 'vibrato'], [/ウィスパー|ささやくよう/, 'breathy'], [/ハスキー/, 'husky'],
    [/(ささや|つぶや|囁|呟)[くき](よう|歌|声|ボーカル)|ウィスパー/, 'breathy'], [/シャウト|絶叫|がなる|がなり|叫ぶ(よう|歌|声|ボーカル)/, 'shout'], [/デスボイス|デスボ|グロウル/, 'growl'], [/ファルセット|裏声/, 'falsetto'],
    [/ハイトーン/, 'high'], [/イケボ/, 'low'],
  ]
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

/** 「男女どちらでも」。どちらかに決めつけず、聴き比べてもらう */
export const EITHER_VOICE = /男女(は|の声は)?(どちら|どっち)でも|(男性|男)(でも|か)(女性|女)(でも|か)?(いい|よい|良い|どちら|どっち)?|(女性|女)でも(男性|男)でも|声(は|の性別は)(どちら|どっち|何|なん)でも|性別は(問わ|どちら|どっち)/

const WHO = '女の人|男の人|女の子|男の子|おんなの子|おとこの子|お姉さん|お兄さん|おじいさん|おばあさん|おじいちゃん|おばあちゃん|おじさん|おばさん|女性|男性|少女|少年|女|男'
/** 声の持ち主ではなく、歌いかける相手・題材・目線の話 */
const NOT_WHO = /^(に向け|へ向け|むけ|向け|にむけ|に贈|へ贈|に送|へ送|へ|のため|目線|視点|の気持ち|漫画|マンガ|に歌いかけ|を応援|を歌|についての|同士の恋|どうしの恋)/

const singerOf = (who: string): SingerId => {
  const girl = /^(女|おんな|少女|お姉|おば)/.test(who)
  return /の子$|^少/.test(who) ? (girl ? 'girl' : 'boy') : girl ? 'female' : 'male'
}

/** 間に言葉が入る「女性の優しい声で」、比べて選ぶ「女性より男性がいい」から、だれの声かを読む */
function whoSings(text: string): SingerId | null {
  // 選んだほうを先に見る。「女性ボーカルではなく男性」の「男性」には、声という言葉が付いていない
  const picked = new RegExp(`(?:ボーカル|声|歌声|女性|男性|女|男)(?:では?なく|じゃなく|でなく|じゃなくて|ではなくて|よりも?|をやめて)[、\\s]*(${WHO})(?!(?:では|じゃ)な)`).exec(text)
  if (picked && !NOT_WHO.test(text.slice(picked.index + picked[0].length))) return singerOf(picked[1])
  const re = new RegExp(`(${WHO})([^、,。\\n]{0,10}?)(ボーカル|ヴォーカル|歌声|声|シンガー|が歌[うっい]|に歌[わっい])`, 'g')
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].length
    if (negatedAfter(text, end) || NOT_WHO.test(`${m[2]}${m[3]}${text.slice(end, end + 6)}`)) { re.lastIndex = m.index + m[1].length; continue }
    return singerOf(m[1])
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
  // 「女性ラッパー」。歌う声ではなく、ラップの声
  const rapper = /(女性|女の子?|男性|男の子?)(の)?(ラッパー|mc(?![a-z])|の?ラップ)/.exec(text)
  if (rapper) {
    const singer: SingerId = rapper[1].startsWith('女') ? 'female' : 'male'
    const other = singerHit?.value ?? whoSings(text.replace(rapper[0], ''))
    // 「男のラップと女性ボーカル」。どちらの声も要る
    if ((other === 'female' || other === 'male') && other !== singer) {
      return {
        singer: 'duet', quality: 'rap', tag: `${singer} rap verses, ${other} sung vocals`,
        label: `${singer === 'female' ? '女性' : '男性'}のラップ＋${other === 'female' ? '女性' : '男性'}の歌`,
      }
    }
    return { singer, quality: 'rap', tag: `${singer} rap vocals`, label: `${singer === 'female' ? '女性' : '男性'}のラップ` }
  }
  if (singerHit) {
    const singer = singerHit.value as SingerId
    const label = SINGERS.find((s) => s.id === singer)!.label
    return { singer, quality, tag: voiceTag(singer, quality), label }
  }
  const who = whoSings(text)
  if (who) return { singer: who, quality, tag: voiceTag(who, quality), label: SINGERS.find((s) => s.id === who)!.label }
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
export const TEMPO_EN =
  /(^|[^a-z])((up|mid|down)[- ]?tempo|tempo|(slow|fast)(?=\s*($|,|\.|-?paced|tempo|driving|burning))|laid-back|half-time|double-time)(?=$|[^a-z])/
export const TEMPO_JA: [RegExp, string, string][] = [
  [/スローテンポ|テンポ(は|が|の)?(ゆっくり|遅[いめく])|ゆっくり(?!な(時|朝|日|暮))|遅め|スローな/, 'slow tempo', 'ゆっくり'],
  [/ミドルテンポ|ミディアムテンポ/, 'mid-tempo', 'ふつう'],
  [/アップテンポ|速め|早め(の|な)(曲|テンポ)|テンポ(は|が|の)?(速[いめく]|早[いめく]|良|よ|いい)|速い|スピード感|高速(?!道路)|ハイテンポ/, 'fast tempo', '速め'],
]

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
  /** 「洋楽みたいな」のような、音の作りの希望 */
  feels: { tag: string; label: string }[]
  /** 声は男女どちらでもよいと書かれている */
  eitherVoice: boolean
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

const ABOUT_VOICE = /^[^、,。\n]{0,8}(ボーカル|ヴォーカル|歌声|声(?!援)|歌い方|シンガー)/

/** 英語の速さの言葉を、スタイル欄に入れる形にする */
function tempoEn(text: string): { tag: string; label: string } | null {
  const w = TEMPO_EN.exec(text)?.[2] ?? ''
  return /slow|down/.test(w) ? { tag: 'slow tempo', label: 'ゆっくり' } : /fast|up/.test(w) ? { tag: 'fast tempo', label: '速め' }
    : /mid/.test(w) ? { tag: 'mid-tempo', label: 'ふつう' } : null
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
  // 「優しい声」の優しさは、声の話。曲全体の雰囲気には数えない
  const kept = ja.filter((h) => !h.negated && !(h.kind === 'mood' && ABOUT_VOICE.test(text.slice(h.index + h.word.length))
    && VOICE_QUALITIES.some((q) => q.ja.some((w) => h.word.startsWith(normalize(w)) || normalize(w).startsWith(h.word)))))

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
  const tempo = TEMPO_JA.find(([re]) => re.test(text))
  // 「choir claps」は声ではなく手拍子なので、楽器を探すときは戻しておく
  const instrumentText = /choir claps/.test(text) ? `${genreEn.rest} claps` : genreEn.rest

  return {
    genres: uniqueBy(genres, (g) => g.tag),
    moods: uniqueBy(moods, (m) => m.id),
    hasMood: moods.length > 0 || takeWords(genreEn.rest, OTHER_MOOD_EN).found.length > 0,
    voice: EITHER_VOICE.test(text) ? null : readVoice(text, kept),
    bpm: findBpm(text),
    tempoWord: TEMPO_EN.test(text) || tempo !== undefined,
    tempo: tempo ? { tag: tempo[1], label: tempo[2] } : tempoEn(text),
    feels: FEELS.filter((f) => f.re.test(text)).map(({ tag, label }) => ({ tag, label })),
    eitherVoice: EITHER_VOICE.test(text),
    instruments: [...new Set(instruments)],
    hasInstrument: instruments.length > 0 || takeWords(instrumentText, INSTRUMENT_EN).found.length > 0,
    scenes: SCENES.filter((s) => s.re.test(source)),
    unwanted: [...new Set(unwanted)],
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
  const text = normalize(part)
  const era = readEra(part)
  // 「アップテンポ」は雰囲気の言葉としても読むので、二重に足さない
  const spiced = castGenres(read.genres)
  const tempo = read.bpm ? undefined : TEMPO_JA.find(([re]) => re.test(text) && !(re.test('アップテンポ') && read.moods.length > 0))
  return [
    ...read.genres.map((g) => ({ kind: 'genre' as const, text: g !== spiced.main && spiced.main ? spiceTag(g) : g.tag })),
    ...read.moods.map((m) => ({ kind: 'mood' as const, text: m.tag })),
    ...(read.voice?.tag ? [{ kind: 'voice' as const, text: read.voice.tag }] : []),
    ...(read.bpm ? [{ kind: 'tempo' as const, text: formatBpm(read.bpm) }] : []),
    ...(tempo ? [{ kind: 'tempo' as const, text: tempo[1] }] : []),
    ...read.instruments.map((i) => ({ kind: 'instrument' as const, text: i })),
    ...read.feels.map((f) => ({ kind: 'other' as const, text: f.tag })),
    ...(era ? [{ kind: 'other' as const, text: era.tag }] : []),
  ]
}

/** 「○○風」「○○みたいな」の ○○ が、人の名前ではないと分かるもの */
export const NOT_A_NAME = /^(和|洋|洋楽|邦楽|中華|昭和|平成|令和|大正|明治|アニメ|ゲーム|映画|海外|欧米|民族|南国|異国|学園|近未来|未来|都会|田舎|日本|南米|北欧|沖縄|中東|大人|子ども|子供|絵本|物語|童話|ドラマ|cm|bgm|少女|少年|天使|悪魔|魔法|宇宙|嵐|雨|雪|風|花|星|月|太陽|虹|光|炎|水|氷|韓国|アメリカ|イギリス|ヨーロッパ|[0-9]+年代|.*(り|日|朝|昼|夜|春|夏|秋|冬|海|空|森|街|時代|漫画|マンガ|映画|音楽|曲|歌|の子|の人|たち))$/
export const LIKE_SUFFIX = /^(さん|先生|ちゃん|くん)?(の(曲|歌))?(風|っぽ[いくさ]|みたい|のような|のように)/

/** 音の中身を持たない、つなぎの言葉。英語にできなくても困らないので、知らせない */
export const EMPTY_WORDS = /^(曲|感|感じ|系|風|音|的|調|歌|声|歌声|方|雰囲気|気持|サウンド|テンポ|リズム|メロディ|ボーカル|ヴォーカル|ボイス|シンガー|歌手|全体|少|強|高|低|大|小|多|中心|主役|主体|使|入|効|響|鳴|鳴り響|流|作|聴|出|楽曲|ソング|ミュージック|bpm|一番|一本|贈|日|時|頃|中|前|後|所|部分|ビート|ナンバー|チューン|フレーズ|アレンジ|バンド|ライン|編成|要素|テイスト|入り|多め|少なめ|女性|男性|女|男|人|子|目立|聞こえ|伝|飲|走|混|全開)[ぁ-ん]*$/

/**
 * 英語にできなかった言葉を、日本語のかたまりから拾い出す。
 * 一部だけ訳せたときに、残りが黙って消えないようにする（「太鼓と笛が鳴り響くお祭りロック」の笛と祭り）。
 */
function leftovers(part: string, read: TextRead): { words: string[]; likes: string[] } {
  let rest = normalize(part)
  const wipe = (re: RegExp) => { rest = rest.replace(new RegExp(re.source, 'g'), blank) }
  for (const h of scanJapanese(rest)) rest = rest.slice(0, h.index) + blank(h.word) + rest.slice(h.index + h.word.length)
  for (const [re] of ERAS) wipe(re)
  for (const f of FEELS) wipe(f.re)
  wipe(EITHER_VOICE)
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
