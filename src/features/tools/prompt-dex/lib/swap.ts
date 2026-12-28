import { hasJapanese } from './text'
import { readBpm } from './userEntries'
import { bpmToBand, vocalLabel, type PromptEntry } from './types'

/**
 * 見本の「BPM・声・主役の楽器」を選び直すと、貼り付ける英語が変わる仕組み。
 *
 * ■ 考え方
 * 英語が苦手な人は、見本のどこを直せばよいかで止まってしまう。よく変える3つだけを、選ぶだけで直せるようにする。
 * AIは使わず、決まった言葉だけを置き換える。だから、うまく直せないところは直したふりをせず notes で伝える。
 * もとの見本は変えない（いつでも戻せる）。
 */

export type SwapVoice = 'female' | 'male' | 'duet' | 'instrumental'

export const SWAP_VOICE_LABELS: Record<SwapVoice, string> = {
  female: '女性の声', male: '男性の声', duet: '男女で歌う', instrumental: '歌なし',
}

export interface Swap {
  bpm?: number
  voice?: SwapVoice
  /** from が null なら、入れ替えずに足す */
  instrument?: { from: string | null; to: string }
}

export interface Swapped {
  entry: PromptEntry
  /** 何を変えたか（日本語）。何も変えていなければ空 */
  changes: string[]
  /** 自動では直せなかったこと・確かめてほしいこと */
  notes: string[]
}

export const BPM_MIN = 40
export const BPM_MAX = 220

// ---------- 楽器 ----------

interface Instrument {
  key: string
  label: string
  /** 文の中で、この楽器を指す言い方（飾りの言葉ごと） */
  find: RegExp
  /** 置き換えたときに書く言葉 */
  en: string
  /** 「piano riff」のように、後ろに言葉が続くときの形 */
  short: string
  /** 入れ替え元として出さないもの */
  targetOnly?: boolean
}

const words = (mods: string, noun: string) => new RegExp(`\\b(?:(?:${mods})[ ,-]+)*(?:${noun})\\b`, 'gi')

/** 楽器の種類が変わると意味が通らなくなる飾りの言葉。やわらかい・速いなど、どの楽器にも使える言葉は残す */
const GUITAR_MODS =
  'jangly,? bright|electric|acoustic|clean|distorted|crunchy|jangly|jangling|fingerpicked|strummed|steel-string|12-string|nylon|palm-muted|' +
  'muted|double-tracked|wah-wah|wah|filtered|funk|reverb-drenched|reverb|chorus|heavy|single'

const INSTRUMENTS: Instrument[] = [
  { key: 'epiano', label: 'エレピ', find: /\b(?:electric piano|rhodes(?: piano)?)\b/gi, en: 'electric piano', short: 'electric piano' },
  { key: 'piano', label: 'ピアノ', find: /(?<!electric )(?<!rhodes )\b(?:(?:grand|felt|honky-tonk|upright) )?piano\b/gi, en: 'grand piano', short: 'piano' },
  { key: 'guitar', label: 'ギター', find: words(GUITAR_MODS, 'guitars?|power chords'), en: 'electric guitar', short: 'guitar', targetOnly: false },
  { key: 'agtr', label: 'アコースティックギター', find: /\bacoustic guitars?\b/gi, en: 'acoustic guitar', short: 'acoustic guitar', targetOnly: true },
  { key: 'strings', label: 'ストリングス', find: /(?<!low )\b(?:(?:orchestral|staccato|disco|pizzicato) )?strings\b/gi, en: 'strings', short: 'string' },
  { key: 'synth', label: 'シンセ', find: /\b(?:(?:supersaw|saw|plucky|glitchy|analog|arpeggiated|layered|sparkling|square) )*(?:synths?|synthesizers?)\b(?! bass| pads?|[ -]?pop|wave)/gi, en: 'synth', short: 'synth' },
  { key: 'brass', label: 'ブラス', find: /\b(?:(?:retro|punchy) )?(?:brass(?: section| hits| stabs)?|horns)\b/gi, en: 'brass section', short: 'brass' },
  { key: 'sax', label: 'サックス', find: /\b(?:live )?(?:saxophone|sax)\b/gi, en: 'saxophone', short: 'saxophone' },
  { key: 'trumpet', label: 'トランペット', find: /\b(?:muted )?trumpet\b/gi, en: 'trumpet', short: 'trumpet' },
  { key: 'violin', label: 'バイオリン', find: /\bviolin\b/gi, en: 'solo violin', short: 'violin' },
  { key: 'flute', label: 'フルート', find: /(?<!shakuhachi )(?<!shinobue )\bflute\b/gi, en: 'flute', short: 'flute' },
  { key: 'shamisen', label: '三味線', find: /\bshamisen\b/gi, en: 'shamisen', short: 'shamisen' },
  { key: 'koto', label: '琴', find: /\bkoto\b/gi, en: 'koto', short: 'koto' },
  { key: 'shakuhachi', label: '尺八', find: /\bshakuhachi(?: flute)?\b/gi, en: 'shakuhachi flute', short: 'shakuhachi' },
  { key: 'organ', label: 'オルガン', find: /\b(?:(?:hammond|spooky) )?organ\b/gi, en: 'organ', short: 'organ' },
  { key: 'musicbox', label: 'オルゴール', find: /\bmusic box\b/gi, en: 'music box', short: 'music box' },
  { key: 'accordion', label: 'アコーディオン', find: /\baccordion\b/gi, en: 'accordion', short: 'accordion' },
  { key: 'harmonica', label: 'ハーモニカ', find: /\bharmonica\b/gi, en: 'harmonica', short: 'harmonica' },
  { key: 'ukulele', label: 'ウクレレ', find: /\bukulele\b/gi, en: 'ukulele', short: 'ukulele' },
  { key: 'marimba', label: 'マリンバ', find: /\bmarimba\b/gi, en: 'marimba', short: 'marimba' },
  { key: 'banjo', label: 'バンジョー', find: /\bbanjo\b/gi, en: 'banjo', short: 'banjo' },
]

const has = (re: RegExp, text: string) => new RegExp(re.source, 'i').test(text)

/** 札の「エレキギター」などは、本文では同じ guitar。見本の呼び名に合わせて出す */
function sourceLabel(instrument: Instrument, entry: PromptEntry): string {
  if (instrument.key !== 'guitar') return instrument.label
  return entry.instruments.find((n) => n.includes('ギター')) ?? instrument.label
}

/** 日本語で書いた自分用のスタイル。英語の言葉を手がかりに直すので、声と楽器は替えられない */
export function isJapaneseStyle(entry: PromptEntry): boolean {
  return hasJapanese(entry.prompt)
}

/** カンマ区切りでなく、文で書いたスタイル。後ろに言葉を足すときは、文の形で足す */
const isSentence = (text: string) => /\.\s*$|\.\s+[A-Z]/.test(text)

/** 入れ替えられる、いまの楽器。本文に出てくる順（＝主役に近い順） */
export function swapSources(entry: PromptEntry): { key: string; label: string }[] {
  if (isJapaneseStyle(entry)) return []
  const at = (i: Instrument) => entry.prompt.search(new RegExp(i.find.source, 'i'))
  return INSTRUMENTS
    .filter((i) => !i.targetOnly && at(i) >= 0)
    .sort((a, b) => at(a) - at(b))
    .map((i) => ({ key: i.key, label: sourceLabel(i, entry) }))
}

/** 替え先に選べる楽器。もう本文に入っているものは出さない */
export function swapTargets(entry: PromptEntry): { key: string; label: string }[] {
  if (isJapaneseStyle(entry)) return []
  return INSTRUMENTS
    .filter((i) => {
      if (i.key === 'guitar') return !has(/\b(?:electric|distorted|clean|jangly|palm-muted) guitars?|power chords/, entry.prompt)
      return !has(i.find, entry.prompt)
    })
    .map((i) => ({ key: i.key, label: i.key === 'guitar' ? 'エレキギター' : i.label }))
}

/** 後ろに続くと、楽器の名前を短い形にしたほうが自然な言葉 */
const FOLLOWERS =
  'riffs?|arpeggios?|loops?|melody|melodies|melodic|hook|chords?|solo|leads?|licks?|lines?|accents|texture|groove|rhythm|stabs?|' +
  'hits?|swells?|duel|noise|layer|samples|bubble|skank|theme|only|enters|returns|alone|fades?|joins|ballad'

function replaceInstrument(text: string, from: Instrument, to: Instrument): string {
  return text.replace(from.find, (match, ...rest) => {
    const offset = rest.find((v): v is number => typeof v === 'number')!
    const after = text.slice(offset + match.length)
    const shortForm = new RegExp(`^ (?:${FOLLOWERS})\\b`, 'i').test(after)
    const word = shortForm ? to.short : to.en
    // 「solo piano」を「solo solo violin」にしない
    if (word.startsWith('solo ') && /\bsolo $/i.test(text.slice(0, offset))) return word.slice(5)
    // [Guitar Solo] のような見出しは、頭を大文字のままにする
    if (/^[A-Z]/.test(match) && !/^(?:Rhodes|Hammond)/.test(match)) return capitalize(word)
    if (/^(?:Rhodes|Hammond)/.test(match) && /(?:^|[.\n[] ?)$/.test(text.slice(0, offset))) return capitalize(word)
    return word
  })
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** 置き換えた言葉の前の a / an をそろえる */
function fixArticle(text: string): string {
  return text
    .replace(/\b([Aa]) (?=(?:electric|acoustic|organ|accordion|upbeat|energetic|emotive|emotional|intimate|earnest|expressive|honest|atmospheric)\b)/g, '$1n ')
    .replace(/\b([Aa])n (?=(?:grand|guitar|piano|saxophone|solo|strings?|synth|brass|trumpet|flute|shamisen|koto|shakuhachi|music|harmonica|ukulele|marimba|banjo|violin|slow|mid-tempo|fast|song|rap|clear|mixed|Japanese|airy pad)\b)/g, '$1 ')
}

// ---------- 句（カンマ区切り）の扱い ----------

const chunks = (text: string) => text.split(',').map((c) => c.trim()).filter(Boolean)

/** 同じ句が2回並んだら1つにする */
const joinChunks = (list: string[]) => {
  const seen = new Set<string>()
  return list.filter((c) => {
    const key = c.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).join(', ')
}

/** 速さと一緒に書かれる飾りの言葉 */
const TEMPO = 'very slow|slow|mid-tempo|blazing fast|fast|upbeat'
const TEMPO_WORD: Record<string, string> = { slow: 'slow', mid: 'mid-tempo', upper: 'upbeat', fast: 'fast' }
const BAND_ORDER = ['slow', 'mid', 'upper', 'fast']

function swapBpm(entry: PromptEntry, bpm: number, notes: string[]): PromptEntry {
  const before = entry.bpmNumber ?? readBpm(entry.prompt)
  const from = before === undefined ? entry.bpm : bpmToBand(before)
  const to = bpmToBand(bpm)!
  const moved = from !== to
  const withNumber = (text: string) =>
    text
      .replace(new RegExp(`(?:\\b(${TEMPO}) )?(?<![\\d.])\\d{2,3}(?:\\.\\d+)? ?BPM(?![a-z])`, 'gi'), (_, word?: string) =>
        `${word ? `${moved ? TEMPO_WORD[to] : word} ` : ''}${bpm} BPM`)
      // 自分で書いたものには「BPM 128」「BPM：128」の順もある
      .replace(/\bBPM( ?[:：=]? ?)\d{2,3}(?!\d)/gi, (_, gap: string) => `BPM${gap}${bpm}`)
      // 文章版の書き出し「A fast …」も、速さが変われば言い換える
      .replace(new RegExp(`^(An?) (?:${TEMPO})\\b`), (head) => (moved ? `A ${TEMPO_WORD[to]}` : head))

  let prompt = withNumber(entry.prompt)
  if (!/\d ?BPM|BPM ?[:：=]? ?\d/i.test(prompt) && isSentence(prompt)) {
    prompt = `${prompt.trimEnd()} Around ${bpm} BPM.`
  } else if (!/\d ?BPM|BPM ?[:：=]? ?\d/i.test(prompt)) {
    // 数字の無い見本には、速さの言葉の所か、先頭のジャンルのすぐ後ろへ書き足す
    const list = chunks(prompt)
    const at = list.findIndex((c) => new RegExp(`^(?:warm |very )?(?:${TEMPO})$`, 'i').test(c))
    if (at >= 0) list[at] = `${moved ? TEMPO_WORD[to] : list[at]} ${bpm} BPM`
    else list.splice(1, 0, `${bpm} BPM`)
    prompt = list.join(', ')
  }

  const gap = BAND_ORDER.indexOf(to) - BAND_ORDER.indexOf(from ?? to)
  const text = `${prompt}\n${entry.styleLong ?? ''}\n${entry.lyricTemplate ?? ''}`
  const leftover = (re: RegExp) => [...new Set([...text.matchAll(re)].map((m) => m[0].toLowerCase()))].slice(0, 4)
  if (gap <= -2) {
    const fast = leftover(/\b(?:blazing fast|double-time|high[- ]energy|racing|rapid(?:-fire)?|fast)\b/gi)
    if (fast.length) notes.push(`速い曲向けの言葉（${fast.join('、')}）が残っています。遅くしたのに落ち着かないときは、自分用に保存してから消してください。`)
  }
  if (gap >= 2) {
    const slow = leftover(/\b(?:half-time|unhurried|laid-back|slowly|slow|gentle|calm)\b/gi).filter((w) => w !== 'gentle')
    if (slow.length) notes.push(`ゆっくりした曲向けの言葉（${slow.join('、')}）が残っています。速くしたのに勢いが出ないときは、自分用に保存してから消してください。`)
  }

  return {
    ...entry,
    prompt,
    styleLong: entry.styleLong && fixArticle(withNumber(entry.styleLong)),
    exclude: dropFrom(entry.exclude, to === 'slow' || to === 'mid' ? /^slow (?:tempo|ballad|build)$/i : /^fast (?:tempo|drums)$/i),
    bpm: to,
    bpmNumber: bpm,
  }
}

/** 入れたい音になったものを、Exclude に残さない */
function dropFrom(exclude: string | undefined, re: RegExp): string | undefined {
  if (!exclude) return exclude
  return chunks(exclude).filter((c) => !re.test(c)).join(', ') || undefined
}

// ---------- 声 ----------

/** 声のことを書いている句。歌なしにするときに外す */
const VOCAL_WORD =
  /\b(?:vocals?|voices?|vocalist|sing(?:s|er|ers|ing)?|sung|sing-along|choir|rap|rapper|flow|ad-libs|harmony|harmonies|topline|call-and-response|gang-vocal|female|male|lyrics|storytelling|chant)\b/i

/** vocal chops のような「声を使った音」は、歌い手のことではない */
const SINGER = /\b(?:(?:lead|group|backing) )?(?:vocals?|voice|singer|vocalist|rapper|rap flow|rap)\b(?!\s+(?:chops?|pieces|ad-libs|hook|harmon)|-)/i

function setGender(text: string, gender: 'female' | 'male', sentence: boolean): string {
  const [boy, girl] = gender === 'male' ? ['boy', 'girl'] : ['girl', 'boy']
  const pairs: [RegExp, string][] = gender === 'male'
    ? [[/\bfemale\b/g, 'male'], [/\bsoprano\b/g, 'tenor'], [/\bshe\b/g, 'he']]
    : [[/\bmale\b/g, 'female'], [/\btenor\b/g, 'soprano'], [/\bhe\b/g, 'she']]
  let next = text.replace(new RegExp(`\\b${girl} group\\b`, 'g'), `${boy} group`)
  for (const [re, word] of pairs) next = next.replace(re, word)
  if (new RegExp(`\\b${gender}\\b|\\b${boy} group\\b`).test(next)) return next
  // 声の性別が書いていない見本（文章版に多い）には、歌い手の言葉の前に書き足す
  if (SINGER.test(next)) return next.replace(SINGER, (m) => `${gender} ${m}`)
  return sentence ? `${next.trimEnd()} ${capitalize(gender)} lead vocal.` : `${next}, ${gender} vocals`
}

function toDuet(text: string, sentence: boolean): string {
  if (sentence) {
    const plain = text
      .replace(/\b(?:fe)?male /g, '')
      .replace(/\b(?:girl|boy) group\b/g, 'mixed group')
      .replace(/\bhe never shouts\b/g, 'they never shout')
    return `${fixArticle(plain).trimEnd()} Male and female singers trade lines and sing together in the chorus.`
  }
  let first = true
  const next = text.replace(/\b(?:fe)?male\b( (?:lead |group )?)?(vocals?\b(?! chops))?/g, (_m, mid = '', noun?: string) => {
    if (!first) return `${mid}${noun ?? ''}`.trim()
    first = false
    if (!noun) return `male and female${mid}`
    return mid.includes('group') ? 'male and female group vocals' : 'male and female duet vocals'
  })
  return first ? `${next}, male and female duet vocals` : next.replace(/\s+/g, ' ')
}

/** 「piano and vocal only」から声だけを抜いて「piano only」にする */
function withoutVoice(part: string): string {
  const voice = '(?:lead )?(?:vocals?|voices?|choir|soprano|tenor|whisper|humming|breath)'
  return part
    .replace(new RegExp(`\\b${voice} and `, 'gi'), '')
    .replace(new RegExp(` and ${voice}\\b`, 'gi'), '')
    .replace(/ with (?:full |backing |children's |layered )*(?:choir|vocals?)\b.*$/i, '')
    .trim()
}

/** 歌詞の骨組みに、だれが歌うかを書き足す */
function duetTemplate(template: string): string {
  return template.replace(/^\[((?:Final )?(?:Chorus|Hook)|Verse 1|Verse 2)(?::\s*([^\]]*))?\]$/gm, (_m, name: string, rest?: string) => {
    const parts = chunks(rest ?? '')
    const how = parts.some((c) => /\brap\b/.test(c)) ? 'rap' : 'vocal'
    const who = name === 'Verse 1' ? `female ${how}` : name === 'Verse 2' ? `male ${how}` : 'both voices together'
    const others = parts
      .map((c) => (/\bchoir\b/.test(c) ? c : withoutVoice(c)))
      .filter((c) => (/\bchoir\b/.test(c) || !SINGER.test(c)) && !/\b(?:two voices|solo lines|trade lines)\b/.test(c))
    return `[${name}: ${[who, ...others].join(', ')}]`
  })
}

/** 歌い手がいないと成り立たない指示 */
const PERFORMED =
  /\b(?:everyone|children join|hum(?:s|med|ming)?|whispers?|whispered|spoken|crowd|group|message|shout(?:s|ed)?|scream(?:ed)?|lines|giggles|laugh|cappella|soprano|soaring lead|call and response|hook|secret|extra chops)\b/i

/** 歌詞の骨組みから、歌の指示だけを抜く */
function silentTemplate(template: string): string {
  return template.replace(/^\[([^:\]]+)(?::\s*([^\]]*))?\]$/gm, (_m, name: string, rest?: string) => {
    const kept = chunks(rest ?? '').map(withoutVoice).filter((c) => c && !VOCAL_WORD.test(c) && !PERFORMED.test(c))
    return kept.length ? `[${name}: ${kept.join(', ')}]` : `[${name}]`
  })
}

const SONG_TEMPLATE = [
  '[Intro]', '[Verse 1: light arrangement]', '[Chorus: fuller arrangement]', '[Verse 2]', '[Chorus: fuller arrangement]',
  '[Bridge: quiet]', '[Final Chorus: biggest energy]', '[Outro]',
].join('\n\n')

function swapVoice(entry: PromptEntry, voice: SwapVoice, notes: string[]): PromptEntry {
  const settings = { ...entry.settings }
  delete settings.vocalGender
  delete settings.instrumental

  if (voice === 'instrumental') {
    const list = chunks(entry.prompt)
      .map((c) => withoutVoice(c.replace(/\bsinger-songwriter /, '')))
      // 先頭はジャンルなので、必ず残す
      .filter((c, i) => c && (i === 0 || !VOCAL_WORD.test(c)))
    if (!list.some((c) => /\binstrumental\b/i.test(c))) list.splice(Math.min(2, list.length), 0, 'instrumental')
    if (entry.styleLong) notes.push('文章で書く版は、歌なしには直せません。タグで書く版を使ってください。')
    return {
      ...entry,
      prompt: joinChunks(list),
      styleLong: undefined,
      exclude: ['vocals', ...chunks(entry.exclude ?? '').filter((c) => !/\bvocals?\b|\brap\b|\bchoir\b/i.test(c))].join(', '),
      lyricTemplate: entry.lyricTemplate && silentTemplate(entry.lyricTemplate),
      vocal: 'instrumental',
      settings: { ...settings, instrumental: true, note: undefined },
    }
  }

  if (entry.vocal === 'instrumental') {
    const who = voice === 'duet' ? 'male and female duet vocals' : `${voice} vocals`
    const list = chunks(entry.prompt)
    const at = list.findIndex((c) => /^instrumental$/i.test(c))
    if (at >= 0) list[at] = who
    else list.push(who)
    const long = entry.styleLong && fixArticle(
      entry.styleLong
        .replace(/\s*\bInstrumental\.$/, '')
        .replace(/\b(An?) instrumental (?=[A-Z a-z])/, '$1 ')
        .replace(/\binstrumental\b/g, 'song'),
    ).trimEnd()
    if (entry.lyricTemplate) notes.push('歌なしの見本に声を足したので、歌詞の骨組みは、Aメロとサビのある一般的な形に替えました。')
    return {
      ...entry,
      prompt: joinChunks(list),
      styleLong: long && `${long} ${voice === 'duet' ? 'Male and female singers trade lines and sing together in the chorus.' : `A ${voice} vocal carries a simple, clear melody.`}`,
      exclude: dropFrom(entry.exclude, /\bvocals?\b/i),
      lyricTemplate: entry.lyricTemplate && SONG_TEMPLATE,
      vocal: voice === 'duet' ? 'mixed' : voice,
      settings: { ...settings, ...(voice === 'duet' ? {} : { vocalGender: voice }) },
    }
  }

  if (voice === 'duet') {
    return {
      ...entry,
      prompt: toDuet(entry.prompt, false),
      styleLong: entry.styleLong && toDuet(entry.styleLong, true),
      lyricTemplate: entry.lyricTemplate && duetTemplate(entry.lyricTemplate),
      vocal: 'mixed',
      settings,
    }
  }
  // 合唱やコーラスのある見本は、主役の声だけを替える
  const mixed = entry.vocal === 'mixed'
  return {
    ...entry,
    prompt: setGender(entry.prompt, voice, false),
    styleLong: entry.styleLong && setGender(entry.styleLong, voice, true),
    vocal: mixed ? 'mixed' : voice,
    settings: mixed ? settings : { ...settings, vocalGender: voice },
  }
}

/** いまの声から替えられるもの。替えても文が変わらないものは出さない */
export function swapVoices(entry: PromptEntry): SwapVoice[] {
  if (isJapaneseStyle(entry)) return []
  // 文で書いたものは、歌の部分だけをきれいに抜けないので、男女の入れ替えだけにする
  const all: SwapVoice[] = isSentence(entry.prompt) ? ['female', 'male'] : ['female', 'male', 'duet', 'instrumental']
  return all.filter((v) => {
    if (v === entry.vocal) return false
    if (v === 'duet' && /\bmale and female\b/.test(entry.prompt)) return false
    return swapVoice(entry, v, []).prompt !== entry.prompt
  })
}

function swapInstrument(entry: PromptEntry, fromKey: string | null, toKey: string, notes: string[]): PromptEntry {
  const to = INSTRUMENTS.find((i) => i.key === toKey)
  const from = INSTRUMENTS.find((i) => i.key === fromKey)
  if (!to) return entry
  const exclude = dropFrom(entry.exclude, to.key === 'agtr' || to.key === 'guitar'
    ? new RegExp(`^(?:${to.en}|${to.key === 'agtr' ? 'acoustic|acoustic instruments' : 'rock guitar'})$`, 'i')
    : new RegExp(`^(?:${to.en}|${to.short}s?|${to.short} pads)$`, 'i'))
  if (exclude !== entry.exclude) notes.push(`「入れたくない音」に${to.key === 'guitar' ? 'エレキギター' : to.label}の言葉が入っていたので、外しました。`)
  const label = to.key === 'guitar' ? 'エレキギター' : to.label

  if (!from) {
    const melody = `${capitalize(to.en)} carries the main melody.`
    const list = chunks(entry.prompt)
    // 飾りより前、ジャンル・雰囲気・BPM の後ろに入れる
    const at = Math.min(list.length, Math.max(1, list.findIndex((c) => /BPM/.test(c)) + 1))
    list.splice(at, 0, `prominent ${to.en}`)
    return {
      ...entry,
      prompt: isSentence(entry.prompt) ? `${entry.prompt.trimEnd()} ${melody}` : joinChunks(list),
      styleLong: entry.styleLong && `${entry.styleLong.trimEnd()} ${melody}`,
      exclude,
      instruments: [label, ...entry.instruments],
    }
  }

  const change = (text: string) => fixArticle(replaceInstrument(text, from, to))
  // ギターが2本ある見本を両方ピアノに替えると「driving grand piano, grand piano」と重なるので、1つにする
  const swapped = chunks(change(entry.prompt))
  const bare = [to.en, to.short].map((w) => w.toLowerCase())
  const prompt = joinChunks(swapped.filter((c, i) =>
    !bare.includes(c.toLowerCase()) || !swapped.some((other, j) => j !== i && other.toLowerCase().includes(to.en) && !bare.includes(other.toLowerCase()))))
  const styleLong = entry.styleLong && change(entry.styleLong)
  if (entry.styleLong && !has(to.find, styleLong ?? '')) {
    notes.push('文章で書く版には、入れ替える楽器の名前がありませんでした。タグで書く版を使うか、保存してから書き足してください。')
  }
  const old = sourceLabel(from, entry)
  return {
    ...entry,
    prompt,
    styleLong,
    lyricTemplate: entry.lyricTemplate && change(entry.lyricTemplate),
    exclude,
    instruments: [...new Set(entry.instruments.map((n) => (n === old || (from.key === 'guitar' && n.includes('ギター')) ? label : n)))],
  }
}

/** 選び直した内容を反映する。もとの entry は変えない */
export function applySwap(entry: PromptEntry, swap: Swap): Swapped {
  const notes: string[] = []
  const changes: string[] = []
  let next = entry
  if (swap.instrument?.to && swap.instrument.to !== swap.instrument.from) {
    const { from, to } = swap.instrument
    const target = swapTargets(entry).find((t) => t.key === to)
    const source = swapSources(entry).find((s) => s.key === from)
    if (target) {
      next = swapInstrument(next, source ? from : null, to, notes)
      changes.push(source ? `${source.label}→${target.label}` : `${target.label}を足す`)
    }
  }
  if (swap.voice && swapVoices(entry).includes(swap.voice)) {
    next = swapVoice(next, swap.voice, notes)
    changes.push(SWAP_VOICE_LABELS[swap.voice])
  }
  if (swap.bpm && swap.bpm >= BPM_MIN && swap.bpm <= BPM_MAX && swap.bpm !== entry.bpmNumber) {
    next = swapBpm(next, Math.round(swap.bpm), notes)
    changes.push(`${Math.round(swap.bpm)} BPM`)
  }
  return { entry: next, changes, notes }
}

/** 保存するときの題名とメモ。あとで見て、何を変えたものか分かるようにする */
export function describeSwap(original: PromptEntry, swapped: Swapped): { title: string; memo: string } {
  const what = swapped.changes.join('・')
  return {
    title: `${original.title}（${what}）`,
    memo: `「${original.title}」の、${what}に変えたもの。声は${vocalLabel(swapped.entry.vocal) || '指定なし'}。`,
  }
}
