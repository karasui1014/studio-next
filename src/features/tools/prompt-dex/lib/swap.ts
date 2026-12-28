import { hasJapanese } from './text'
import { fitTips } from './advice'
import { has, INSTRUMENTS, type Instrument } from './instruments'
import { readBpm } from './readStyle'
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
  'hits?|swells?|duel|noise|notes?|layer|samples|bubble|skank|theme|ballad|fanfare|ending|riser'

/** 楽器が主語になる動き。[Pre-Chorus: strings rise] の rise など */
const VERBS = [
  'answer', 'appear', 'build', 'carry', 'climb', 'crash', 'cut', 'dance', 'dissolve', 'drift', 'drop', 'enter', 'fade', 'fill', 'float',
  'hold', 'join', 'keep', 'laugh', 'open', 'play', 'pulse', 'return', 'ride', 'ring', 'rise', 'roll', 'shimmer', 'sit', 'slow', 'soar', 'speed', 'start',
  'sweep', 'swell', 'tiptoe', 'wander', 'weave',
]
const withS = (verb: string) => (/[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ies` : /(?:sh|ch|s|x)$/.test(verb) ? `${verb}es` : `${verb}s`)
const PLAIN = new Map(VERBS.map((v) => [withS(v), v]))
const THEN_VERB = new RegExp(`^((?: \\w+ly| that)? )(${[...VERBS, ...PLAIN.keys()].join('|')})\\b(?!-)`)

/** 置き換えた所の目印。動詞や a を前後に合わせたあと、必ず外す */
const [ONE, MANY, END] = ['\uE001', '\uE002', '\uE003']

/**
 * 楽器の名前を置き換える。
 * 「strings rise」を「grand piano rise」のままにしないよう、すぐ後ろの動詞と、前の a / an も合わせて直す。
 */
function replaceInstrument(text: string, from: Instrument, to: Instrument): string {
  const plural = (word: string) => /s$/i.test(word) && !/^(?:brass|rhodes)$/i.test(word)
  const marked = text.replace(from.find, (match, ...rest) => {
    const offset = rest.find((v): v is number => typeof v === 'number')!
    const after = text.slice(offset + match.length)
    const shortForm = new RegExp(`^ (?:${FOLLOWERS})\\b`, 'i').test(after)
      // [Outro: piano fade] のように、ひと言だけの動きは「〜の消えかた」という名詞なので短い形
      || (!plural(match) && /^ (?:fades?|enters|returns|joins|only|alone)\b/.test(after) && to.key !== 'strings')
    let word = shortForm ? to.short : to.en
    // 「solo piano」を「solo solo violin」にしない
    if (word.startsWith('solo ') && /\bsolo $/i.test(text.slice(0, offset))) word = word.slice(5)
    // [Guitar Solo] のような見出しは、頭を大文字のままにする
    const properName = /^(?:Rhodes|Hammond)/.test(match)
    if (/^[A-Z]/.test(match) && (!properName || /(?:^|[.\n[] ?)$/.test(text.slice(0, offset)))) word = capitalize(word)
    if (shortForm) return word
    return `${plural(match) ? MANY : ONE}${word}${END}`
  })
  const toMany = plural(to.en)
  return marked
    .replace(new RegExp(`([${ONE}${MANY}])([^${END}]*)${END}([^${ONE}${MANY}]*)`, 'g'), (_m, kind: string, word: string, after: string, at: number) => {
      // 「piano and strings enter」のように並んでいるときは、主語が2つなので動詞はそのまま
      const listed = /\band (?:an? |the )?(?:\w+ )?$/.test(marked.slice(0, at))
      const agreed = after.replace(THEN_VERB, (whole, gap: string, verb: string) => {
        if (kind === MANY && !toMany && !listed && !PLAIN.has(verb)) return `${gap}${withS(verb)}`
        if (kind === ONE && toMany && PLAIN.has(verb)) return `${gap}${PLAIN.get(verb)}`
        return whole
      })
      return `${toMany ? MANY : ONE}${word}${END}${agreed}`
    })
    // 「a strings」とは言わないので、a を外す
    .replace(new RegExp(`\\b([Aa])n? ((?:[\\w-]+,? ){0,2})${MANY}`, 'g'), (_m, a: string, mods: string) =>
      (a === 'A' ? `${capitalize(mods)}${mods ? '' : MANY + END}` : mods))
    .replace(new RegExp(`${MANY}${END}([a-z])`, 'g'), (_m, c: string) => c.toUpperCase())
    .replace(new RegExp(`[${ONE}${MANY}${END}]`, 'g'), '')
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

  const styleLong = entry.styleLong && fixArticle(withNumber(entry.styleLong))
  const gap = BAND_ORDER.indexOf(to) - BAND_ORDER.indexOf(from ?? to)
  const text = `${prompt}\n${styleLong ?? ''}\n${entry.lyricTemplate ?? ''}`
  const leftover = (re: RegExp) => [...new Set([...text.matchAll(re)].map((m) => m[0].toLowerCase()))].slice(0, 5)
  // 速さの数字だけ変えても、勢いを表す言葉はそのまま残る。どれを消すかは好みなので、名前を挙げて任せる
  if (gap <= -2) {
    const fast = leftover(/\b(?:blazing fast|double-time|high[- ]energy|energetic|driving|racing|frantic|rapid(?:-fire)?|fast|upbeat)\b/gi)
    if (fast.length) notes.push(`速い曲向けの言葉（${fast.join('、')}）が残っています。遅くしたのに落ち着かないときは、自分用に保存してから消してください。`)
  }
  if (gap >= 2) {
    const slow = leftover(/\b(?:half-time|unhurried|laid-back|slowly|slow|mid-tempo|calm|sleepy|ballad)\b/gi)
    if (slow.length) notes.push(`ゆっくりした曲向けの言葉（${slow.join('、')}）が残っています。速くしたのに勢いが出ないときは、自分用に保存してから消してください。`)
  }

  return {
    ...entry,
    prompt,
    styleLong,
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

type Gender = 'female' | 'male'

/** 男女で形の変わる言葉。[女性, 男性] */
const GENDER_WORDS: [string, string][] = [
  ['girl group', 'boy group'], ['female', 'male'], ['soprano', 'tenor'], ['woman', 'man'], ['women', 'men'], ['she', 'he'],
  ['her voice', 'his voice'],
]

/** 声の性別を表す言葉だけを入れ替える。書いていないものは足さない（歌詞の骨組みにも使う） */
export function swapGenderWords(text: string, gender: Gender): string {
  let next = text.replace(/\b(?:male and female|female and male)(?: duet)?\b/gi, gender)
  for (const [girl, boy] of GENDER_WORDS) {
    const [from, to] = gender === 'male' ? [girl, boy] : [boy, girl]
    // tenor sax のような、楽器の名前は変えない
    next = next.replace(new RegExp(`\\b${from}\\b(?! sax)`, 'gi'), (m) => (/^[A-Z]/.test(m) ? capitalize(to) : to))
  }
  return next
}

/** スタイルの文を、その性別の声にする。性別が書いていなければ書き足す */
export function setGender(text: string, gender: Gender, sentence = isSentence(text)): string {
  const next = swapGenderWords(text, gender)
  if (new RegExp(`\\b${gender}\\b|\\b${gender === 'male' ? 'boy' : 'girl'} group\\b`, 'i').test(next)) return next
  // 声の性別が書いていない見本（文章版に多い）には、歌い手の言葉の前に書き足す
  if (SINGER.test(next)) return next.replace(SINGER, (m) => `${gender} ${m}`)
  return sentence ? `${next.trimEnd()} ${capitalize(gender)} lead vocal.` : `${next}, ${gender} vocals`
}

function toDuet(text: string, sentence: boolean): string {
  if (sentence) {
    const plain = text
      .replace(/\b(?:fe)?male /gi, '')
      .replace(/\b(?:girl|boy) group\b/g, 'mixed group')
      .replace(/\bhe never shouts\b/g, 'they never shout')
    return `${fixArticle(plain).trimEnd()} Male and female singers trade lines and sing together in the chorus.`
  }
  let first = true
  const next = text.replace(/\b(?:fe)?male\b( (?:lead |group )?)?(vocals?\b(?! chops))?/gi, (_m, mid = '', noun?: string) => {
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
    // 骨組みの soaring soprano などが残ると、スタイルと打ち消し合う
    lyricTemplate: entry.lyricTemplate && swapGenderWords(entry.lyricTemplate, voice),
    exclude: dropFrom(entry.exclude, new RegExp(`^${voice} (?:vocals?|voices?)$`, 'i')),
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
    const melody = `${capitalize(to.en)} ${to.key === 'strings' ? 'carry' : 'carries'} the main melody.`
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
  if (changes.length > 0) next = { ...next, ...fitTips(next, entry) }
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
