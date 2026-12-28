import { readNote, troubleById, type Trouble } from './fixRoutes'
import { flowLabel, mergeFlows, partsFlow, readFlow, type Flow } from './flow'
import { readLyrics, type LyricRead } from './lyrics'
import {
  castGenres, formatBpm, genreDefaults, readEra, JAPANESE, normalize, parseBpmField, readPrompt, readText, takeNames, uniqueBy, voiceTag,
  type Bpm, type GenreHit, type MoodHit, type PromptRead,
} from './read'
import { affirmed, escapeRe } from './scan'
import type { Choice, ProducerInput, SunoPlan } from './types'
import { leftoversOf, type Unused } from './unused'
import { sharedVoices } from './voice'
import {
  EXTRA_MOODS, GENRES, INSTRUMENTS, MOODS, MOOD_CONFLICTS, SINGERS, VOICE_QUALITIES, moodById,
  type Scene,
} from './vocab'

/**
 * 書いてもらったことを全部合わせて、「この曲はこういう曲」という1枚のまとめにする。
 * ほかの部分（手順・スタイル欄・案）は、入力を直接見ずに、これを見る。
 * どこかの欄に書いたことが、結果のどこにも出てこない、ということを防ぐため。
 *
 * 優先順：欄にはっきり書いた・選んだもの ＞ Sunoプロンプト ＞ 狙いの文
 */
export interface Brief {
  input: ProducerInput
  plan: SunoPlan
  prompt: PromptRead
  lyrics: LyricRead
  genre: GenreHit | null
  /** 狙いの文に2つ目のジャンルが書かれていたとき（「和風ロック」の和風）。1つ目に味付けとして添える */
  genre2: GenreHit | null
  /** ジャンルの欄に書かれたが、英語にできなかったもの */
  unknownGenre: string
  /** 狙い・雰囲気の欄から読み取った雰囲気（多くて2つ） */
  moods: MoodHit[]
  /** 打ち消し合うので外した雰囲気 */
  droppedMoods: MoodHit[]
  singer: string | null
  singerLabel: string
  /** スタイル欄に足す声の英語。プロンプトにすでに書いてあれば空 */
  voice: string
  /** 声の感じだけが分かっていて、だれの声かが決まっていないとき、その感じ */
  voiceQuality: string
  bpm: Bpm | null
  /** 狙いや残したい所に書かれた楽器（英語） */
  instruments: string[]
  /** 「ピアノだけの」と書かれているときの、その言葉。定番の楽器を足さない */
  onlyInstrument: string
  unwanted: string[]
  /** 場所の決まった「入れたくない」。曲全体に効く Exclude には入れない */
  unwantedInPlace: string[]
  /** 使わないと書かれた声 */
  notSingers: string[]
  /** 「くわしく伝える」の欄に書いたジャンルが、プロンプトと食い違うとき、プロンプト側のジャンル */
  otherGenre: GenreHit | null
  /** 「くわしく伝える」の欄に書いた雰囲気。狙いの文から読み取ったものより、はっきりした指定 */
  fieldMoods: string[]
  /** 「静かに始まってサビで爆発」のような、曲の途中で変わる希望 */
  flow: Flow
  /** 数字ではない速さの希望（「速い曲」）。数字が決まっていれば null */
  tempo: { tag: string; label: string } | null
  /** 「洋楽みたいな」のような、音の作りの希望 */
  feels: { tag: string; label: string }[]
  /** 声は男女どちらでもよいと書かれている */
  eitherVoice: boolean
  /** 狙いの文のうち、使わなかった所と、その理由 */
  unused: Unused[]
  /** 「80年代っぽく」のような、年代の希望 */
  era: { tag: string; label: string } | null
  wantsKeyChange: boolean
  /** 転調は入れないと書かれている。ほかの困りごとの手順からも、転調の指示を外す */
  noKeyChange: boolean
  /** 「速くない」と書かれた側の速さ。候補から外す */
  notTempo: ('fast' | 'slow')[]
  /** ラップは入れないと書かれている */
  noRap: boolean
  /** 「入れない」と書かれたものの、日本語の名前 */
  offWords: string[]
  /** 変えたくない所。欄に書いたものと、「気になること」に「残したい」と書いたもの */
  keep: string
  /** そのうち、「気になること」から読み取ったもの */
  keptFromNote: string[]
  /** 「気になること」に、困っていないと書かれた所 */
  fine: string[]
  scenes: Scene[]
  /** 歌詞に出てくる場面。候補を選ぶ手がかりにだけ使う */
  lyricScenes: Scene[]
  troubles: Trouble[]
  /** 「ほかに気になること」から読み取った困りごと */
  inferred: Trouble[]
  /** 「気になること」のうち、決まった手順に当てはまらなかった所。一部だけ読めたときも、残りをここに残す */
  unmatched: string[]
  minutes: number | null
  instrumental: boolean
}

/** 「3分半」「3:30」「90秒」「8分くらい」を、分に直す */
export function parseMinutes(text: string): number | null {
  const t = normalize(text)
  const clock = /(\d{1,2}):(\d{2})/.exec(t)
  if (clock) return Number(clock[1]) + Number(clock[2]) / 60
  const min = /(\d{1,3}(?:\.\d)?)\s*(?:分|min|m(?![a-z]))\s*(半)?(?:\s*(\d{1,2})\s*秒)?/.exec(t)
  if (min) return Number(min[1]) + (min[2] ? 0.5 : 0) + (min[3] ? Number(min[3]) / 60 : 0)
  const sec = /(\d{1,4})\s*(?:秒|sec|s(?![a-z]))/.exec(t)
  if (sec) return Number(sec[1]) / 60
  const only = /^\s*(\d{1,2})\s*$/.exec(t)
  return only ? Number(only[1]) : null
}

/** 狙いの文の中の「3分くらいで」。「10分前に」のような時刻の話は拾わない */
function wishedMinutes(text: string): number | null {
  const m = /\d{1,2}(?:\.\d)?\s*分\s*半?\s*(?=くらい|ぐらい|ほど|程度|前後|以内|の曲|で(?:作|お願い))|\d{2,3}\s*秒\s*(?=くらい|ぐらい|ほど|程度|以内|の曲)/.exec(normalize(text))
  return m ? parseMinutes(m[0]) : null
}

export function formatMinutes(min: number): string {
  const total = Math.round(min * 60)
  const m = Math.floor(total / 60)
  const s = total % 60
  return m === 0 ? `${s}秒` : s === 0 ? `${m}分` : `${m}分${s}秒`
}

/** 20種に無い雰囲気（にぎやか・重厚など）は、近い20種に置き替えて、打ち消し合うかを見る */
const kin = (id: string) => EXTRA_MOODS.find((m) => m.id === id)?.near ?? id

export function conflicts(first: string, second: string): boolean {
  const [a, b] = [kin(first), kin(second)]
  return MOOD_CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
}

/**
 * 欄に書いたジャンルと、プロンプトのジャンルが同じとみてよいか。
 * 欄が「ポップ」「ロック」のような大きなくくりなら、city pop や punk rock は食い違いではない。
 */
export function sameGenre(field: GenreHit, inPrompt: GenreHit): boolean {
  if (field.tag.toLowerCase() === inPrompt.tag.toLowerCase()) return true
  if (field.like !== null && field.like === inPrompt.like) return true
  const words = (s: string) => s.toLowerCase().split(/[^a-z&]+/)
  const last = words(field.tag).pop() ?? ''
  return (last === 'pop' || last === 'rock') && words(inPrompt.tag).includes(last)
}

/** 近い雰囲気の仲間。「切なさがほしい」に nostalgic と書いてあれば、狙いは入っているとみなす */
const MOOD_FAMILIES = [
  ['melancholic', 'bittersweet', 'nostalgic'],
  ['uplifting', 'hopeful', 'energetic', 'triumphant', 'euphoric', 'playful', 'epic'],
  ['chill', 'peaceful', 'cozy', 'dreamy'],
  ['dark', 'mysterious', 'haunting', 'aggressive'],
  ['romantic', 'sensual'],
]
export function closeMood(first: string, second: string): boolean {
  const [a, b] = [kin(first), kin(second)]
  return a === b || MOOD_FAMILIES.some((f) => f.includes(a) && f.includes(b))
}

/** その雰囲気の言葉が、プロンプトにもう書いてあるか（emotional のような、20種に無い言葉もふくむ） */
export function saysMood(prompt: PromptRead, mood: MoodHit): boolean {
  return prompt.moods.some((p) => p.id === mood.id) || (mood.id.startsWith('x-') && normalize(prompt.source).includes(mood.tag))
}

/**
 * 雰囲気を多くて2つに決める。
 * 「切ないけど明るい」は、切なさだけを取ると別の曲になるので、ほろ苦い＋前向き と読む。
 */
function settleMoods(found: MoodHit[]): { moods: MoodHit[]; dropped: MoodHit[]; extra: MoodHit[] } {
  let list = found
  const bright = ['uplifting', 'hopeful', 'energetic', 'playful', 'euphoric', 'triumphant']
  if (list.some((m) => m.id === 'melancholic') && list.some((m) => bright.includes(kin(m.id)))) {
    const bitter = moodById('bittersweet')!
    list = uniqueBy(
      list.map((m) => (m.id === 'melancholic' ? { id: bitter.id, label: bitter.label, tag: bitter.tag, word: m.word } : m)),
      (m) => m.id,
    )
  }
  const moods: MoodHit[] = []
  const dropped: MoodHit[] = []
  const extra: MoodHit[] = []
  for (const m of list) {
    if (moods.some((x) => conflicts(x.id, m.id))) dropped.push(m)
    else if (moods.length < 2) moods.push(m)
    else extra.push(m)
  }
  return { moods, dropped, extra }
}

/** 書かれていたままの形（「切なくて」）。こちらの呼び名（ほろ苦い）で見せると、書いた覚えのない言葉になる */
function asWritten(hit: { label: string; word?: string }, source: string): string {
  if (!hit.word || !JAPANESE.test(hit.word)) return hit.label
  const m = new RegExp(`${escapeRe(hit.word)}(し[いくさ]|[いくさ]|やか|しめ|め)?(て)?`).exec(normalize(source))
  return m ? m[0] : hit.label
}
const overs = (hits: { label: string; word?: string }[], source: string, reason: string): Unused[] =>
  (hits.length > 0 ? [{ kind: 'over', items: [...new Set(hits.map((h) => asWritten(h, source)))], reason }] : [])

export function buildBrief(input: ProducerInput): Brief {
  const prompt = readPrompt(input.sunoPrompt)
  const lyrics = readLyrics(input.lyrics)
  const wish = [input.aim, input.mood].filter((s) => s.trim()).join('\n')
  const named = takeNames(wish)
  // 「最初は静かで」の「静か」は、曲全体の雰囲気ではない。先に取り出して、残りを全体の希望として読む
  const wishFlow = readFlow(named.rest)
  const aim = readText(wishFlow.rest)
  const note = readNote(input.note)
  const keepText = [input.keep.trim(), ...note.keeps.filter((k) => !input.keep.includes(k))].filter(Boolean).join('、')
  const keep = readText(keepText)
  const field = readText(input.genre)

  const customGenre = input.genre.trim()
  let own: GenreHit | null = field.genres[0] ?? null
  let unknownGenre = ''
  if (!own && customGenre) {
    if (JAPANESE.test(customGenre)) unknownGenre = customGenre
    else own = { id: null, label: customGenre, tag: customGenre, like: null }
  }
  // 欄に書いたものを優先する。大きなくくりが同じなら、プロンプトのほうが細かいので、そちらを使う
  const match = own ? prompt.genres.find((g) => sameGenre(own!, g)) : prompt.genres[0]
  const otherGenre = own && !match ? prompt.genres[0] ?? null : null
  const cast = castGenres(aim.genres)
  const given = match ?? own ?? prompt.genres[0] ?? null
  const genre: GenreHit | null = given ?? cast.main

  const { moods, dropped, extra } = settleMoods(aim.moods)
  const bpm = parseBpmField(input.bpm) ?? prompt.bpm ?? aim.bpm
  // 「アップテンポ」は速さとして使うので、雰囲気として外したことを、使わなかったとは言わない
  const spare = (list: MoodHit[]) => list.filter((m) => !(m.word === 'アップテンポ' && (aim.tempo?.tag === 'fast tempo' || bpm)))
  // 「1番は女性、2番は男性」。場所の話として分けて読むと、もう1人の声が消えてしまうので、分ける前の文で見る
  const shared = sharedVoices(normalize(named.rest))
  const unused = [
    ...leftoversOf(wish, shared ? { ...aim, voice: shared.voice } : aim, wishFlow, named.names, bpm ? formatBpm(bpm) : '', shared?.spans),
    ...overs(aim.genres.filter((g) => (given ? ![given, ...prompt.genres].some((x) => sameGenre(x, g) || sameGenre(g, x)) : cast.rest.includes(g))),
      wish, given ? `ジャンルは、${own ? '欄' : 'Sunoプロンプト'}に書かれた「${given.label}」を優先しました。こちらにしたいときは、そこを書き替えてください。`
        : 'ジャンルは、2つまでにしています。混ぜるほど、どれも薄まりやすいためです。'),
    ...overs(spare(dropped), wish, `「${moods.map((m) => m.label).join('・')}」と打ち消し合いやすいので、外しました。曲の途中で変えたいときは、「最後は〜」「サビは〜」のように、場所を付けて書いてください。`),
    ...overs(spare(extra), wish, '雰囲気の言葉は、2つまでにしています。多いほど、1つずつの効きが薄まりやすいためです。'),
  ]

  const chosen = SINGERS.find((s) => s.id === input.singer)
  const quality = VOICE_QUALITIES.find((q) => q.id === input.quality)?.id ?? null
  const voiceHit = chosen
    ? { singer: chosen.id, tag: voiceTag(chosen.id, quality), label: chosen.label }
    : prompt.voice ?? shared?.voice ?? aim.voice
  // 選んだ声の感じ（ハスキーなど）がプロンプトに無いときも、書いてあることにはしない
  const qualityTag = VOICE_QUALITIES.find((q) => q.id === quality)?.tag ?? ''
  const saysQuality = !qualityTag || prompt.voice?.quality === quality
    || qualityTag.split(' ').some((w) => prompt.source.toLowerCase().includes(w))
  const promptSaysVoice = Boolean(prompt.voice) && !(chosen && (prompt.voice?.singer !== chosen.id || !saysQuality))

  // 声を1人に選び直した人の歌詞に、もう1人の声の指示は書かない
  const cast2 = shared && voiceHit === shared.voice
    ? partsFlow(shared.parts.map((p) => ({ place: p.place, at: p.at, add: `${p.who} vocals`, label: `${p.who === 'female' ? '女性' : '男性'}の声` })))
    : null
  const flow = mergeFlows([prompt.flow, wishFlow, ...(cast2 ? [cast2] : [])])

  const picked = input.troubles.map(troubleById).filter((t): t is Trouble => Boolean(t))
  const fromNote = note.ids
    .filter((id) => !input.troubles.includes(id))
    .map((id) => troubleById(id)!)

  return {
    input, plan: input.plan, prompt, lyrics,
    genre, genre2: given ? null : cast.side, unknownGenre,
    moods, droppedMoods: dropped,
    singer: voiceHit?.singer ?? null,
    singerLabel: voiceHit?.label ?? '',
    voiceQuality: voiceHit && !voiceHit.singer && !prompt.voice && 'quality' in voiceHit ? voiceHit.quality ?? '' : '',
    voice: promptSaysVoice ? '' : voiceHit?.tag ?? '',
    bpm,
    tempo: bpm || prompt.tempoWord ? null : aim.tempo,
    feels: aim.feels,
    eitherVoice: !voiceHit?.singer && aim.eitherVoice,
    unused,
    instruments: [...new Set([...aim.instruments, ...keep.instruments])],
    onlyInstrument: aim.onlyInstrument || prompt.onlyInstrument,
    // 「ドラムがない所が寂しい」のような感想まで「入れない音」にしないよう、気になることの文は、外したいと書かれた所だけを使う
    unwanted: [...new Set([...prompt.unwanted, ...aim.unwanted, ...readText(note.wishes.join('\n')).unwanted])],
    unwantedInPlace: [...new Set([...prompt.unwantedInPlace, ...readText(named.rest).unwantedInPlace])],
    notSingers: aim.notSingers,
    otherGenre,
    fieldMoods: readText(input.mood).moods.map((m) => m.id),
    flow,
    era: readEra(`${wish}\n${input.genre}`),
    wantsKeyChange: affirmed(normalize(`${wish}\n${keepText}`), /転調/) !== null && !flow.keyChange,
    noKeyChange: picked.concat(fromNote).some((t) => t.id === 'key-change-off')
      || (/転調/.test(wish) && affirmed(normalize(wish), /転調/) === null && !flow.keyChange),
    notTempo: aim.notTempo.map((n) => n.way),
    noRap: aim.noRap || prompt.noRap, 
    // 「ジャズっぽいけどジャズじゃない」。スタイル欄に入れたものを、「入れない」とは言わない
    offWords: uniqueBy([...aim.offWords, ...prompt.offWords], (o) => o.label)
      .filter((o) => ![genre?.tag, ...aim.genres.map((g) => g.tag), ...moods.map((m) => m.tag), ...aim.instruments].includes(o.tag)).map((o) => o.label),
    keep: keepText, keptFromNote: note.keeps, fine: note.fine,
    scenes: readText(`${named.rest}\n${input.audience}`).scenes,
    lyricScenes: readText(lyrics.lines.join('\n')).scenes,
    troubles: picked,
    inferred: fromNote,
    unmatched: note.unread.filter((u) => !input.noteAnswered.split('\n').includes(u)),
    minutes: parseMinutes(input.duration) ?? wishedMinutes(wish),
    instrumental: voiceHit?.singer === 'inst',
  }
}

/** 困りごとを、直す順（曲全体が変わるもの → 細かいもの）に並べる */
export function allTroubles(brief: Brief, order: readonly Trouble[]): Trouble[] {
  const ids = new Set([...brief.troubles, ...brief.inferred].map((t) => t.id))
  return order.filter((t) => ids.has(t.id))
}

// ---------- 決まっていないものの候補 ----------

const quoteList = (items: string[]) => items.map((s) => `「${s}」`).join('')

function genreChoice(brief: Brief): Choice {
  const scenes = brief.scenes.length > 0 ? brief.scenes : brief.lyricScenes
  const moodIds = new Set(brief.moods.map((m) => m.id))
  const score = new Map<string, number>()
  scenes.forEach((s) => s.genres.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 4 - i)))
  for (const g of GENRES) {
    const hit = g.moods.filter((m) => moodIds.has(m)).length
    if (hit) score.set(g.id, (score.get(g.id) ?? 0) + hit * 2)
  }
  const ranked = GENRES.map((g, i) => ({ g, i, n: score.get(g.id) ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.g)
  const base = ranked.length > 0 ? ranked : GENRES.filter((g) => ['jpop', 'ballad', 'citypop', 'jrock'].includes(g.id))
  const from = [...scenes.map((s) => s.label), ...brief.moods.map((m) => m.label)].slice(0, 2)
  return {
    field: 'genre', label: 'ジャンル',
    reason: from.length > 0
      ? `${quoteList(from)}に合わせやすいものから並べました。`
      : '手がかりが少ないので、よく使われるものを並べました。',
    options: base.slice(0, 4).map((g) => ({ value: g.label, label: g.label })),
  }
}

function moodChoice(brief: Brief): Choice {
  const scenes = brief.scenes.length > 0 ? brief.scenes : brief.lyricScenes
  const lyricMoods = readText(brief.lyrics.lines.join('\n')).moods
  const like = genreDefaults(brief.genre ?? undefined)
  const known = [...new Set([
    ...lyricMoods.map((m) => m.id),
    ...scenes.flatMap((s) => s.moods),
    ...(like?.moods ?? []),
  ])]
  // 手がかりが足りないときだけ、よく使われるもので埋める
  const ids = known.length >= 3 ? known : [...new Set([...known, 'melancholic', 'uplifting', 'nostalgic', 'energetic'])]
  const reason = scenes.length > 0
    ? `「${scenes[0].label}」に合いそうなものから並べました。`
    : lyricMoods.length > 0 ? '歌詞に出てくる言葉から選びました。'
      : like ? `「${brief.genre!.label}」でよく使われるものです。` : '手がかりが少ないので、よく使われるものを並べました。'
  return {
    field: 'mood', label: '雰囲気', reason,
    options: ids.slice(0, 4).map((id) => MOODS.find((m) => m.id === id)!)
      .map((m) => ({ value: m.label, label: m.label })),
  }
}

const QUALITY_FOR_MOOD: Record<string, string> = {
  melancholic: 'breathy', bittersweet: 'clear', energetic: 'powerful', triumphant: 'powerful', epic: 'powerful',
  aggressive: 'powerful', playful: 'sweet', romantic: 'gentle', cozy: 'gentle', peaceful: 'gentle', chill: 'breathy',
  sensual: 'husky', dark: 'husky', nostalgic: 'gentle', uplifting: 'clear', hopeful: 'clear', dreamy: 'breathy', euphoric: 'clear',
}

function singerChoice(brief: Brief): Choice {
  const given = brief.voiceQuality
  const enka = brief.genre?.id === 'enka'
  const rap = !brief.noRap && (brief.genre?.like === 'hiphop' || brief.genre?.like === 'trap')
  const q = VOICE_QUALITIES.find((x) =>
    x.id === (given || (enka ? 'vibrato' : rap ? 'rap' : QUALITY_FOR_MOOD[brief.moods[0]?.id ?? ''] ?? 'clear')))!
  const sung = [
    { value: `female:${q.id}`, label: `女性（${q.label}）` },
    { value: `male:${q.id}`, label: `男性（${q.label}）` },
    { value: 'duet:', label: '男女デュエット' },
  ]
  const none = { value: 'inst:', label: '歌なし（インスト）' }
  // 「男性ボーカルは使わない」と書いた人に、男性の声を勧めない
  const allowed = sung.filter((o) => !brief.notSingers.some((id) =>
    o.value.startsWith(`${id}:`) || (o.value === 'duet:' && (id === 'female' || id === 'male'))))
  const avoided = brief.notSingers.map((id) => SINGERS.find((s) => s.id === id)?.label).filter(Boolean)
  const bgm = brief.scenes.some((s) => s.singer === 'inst') && brief.lyrics.lines.length === 0
  return {
    field: 'singer', label: '声',
    reason: bgm
      ? 'うしろで流す曲なら、歌なしのほうがじゃまになりにくいので、先に並べました。'
      : avoided.length > 0
        ? `使わないと書かれていた「${avoided.join('・')}」は、外してあります。`
        : brief.eitherVoice
          ? '男女どちらでもよいと書かれていたので、こちらでは決めません。迷ったら、両方で1回ずつ作って、歌い出しを聴き比べてください。'
          : '声は曲の印象をいちばん左右するので、こちらでは決めません。',
    options: brief.lyrics.lines.length > 0 || brief.notSingers.includes('inst') ? allowed : bgm ? [none, ...allowed] : [...allowed, none],
  }
}

function bpmChoice(brief: Brief): Choice {
  const like = genreDefaults(brief.genre ?? undefined)
  const [min, max, best] = like?.bpm ?? [75, 130, 100]
  const wish = brief.tempo?.tag
  const options = [
    { value: String(best), label: `${best}（まずはここ）` },
    { value: String(min), label: `${min}（ゆったり）` },
    { value: String(max), label: `${max}（速め）` },
  ]
  // 「速くない」と書いた人に、速めを勧めない
  const off = new Set(brief.notTempo.map((way) => String(way === 'fast' ? max : min)))
  const avoided = brief.notTempo.length > 0 && !brief.tempo
  // 「速い曲」「ゆっくり」と書いた人には、その側から並べる
  const lead = wish === 'fast tempo' ? 2 : wish === 'slow tempo' ? 1 : 0
  return {
    field: 'bpm', label: 'テンポ',
    reason: avoided
      ? `「${brief.notTempo.map((way) => (way === 'fast' ? '速くない' : '遅くない')).join('・')}」という希望から、${brief.notTempo.map((way) => (way === 'fast' ? '速め' : 'ゆったり')).join('と')}の候補は外してあります。`
      : brief.tempo && brief.tempo.tag !== 'mid-tempo'
      ? `「${brief.tempo.label}」と書かれていたので、そちらから並べました。数字で書くと、思った速さに近づきやすくなります。`
      : like
      ? `「${brief.genre!.label}」でよく使われるのは ${min}〜${max} です。`
      : 'BPM は1分間の拍の数です。歩く速さが、だいたい 100〜120 です。',
    options: uniqueBy([options[lead], ...options], (o) => o.value).filter((o) => !off.has(o.value) || o.value === String(best)),
  }
}

/** まだ決まっていないものと、その候補 */
export function openChoices(brief: Brief): Choice[] {
  const { prompt } = brief
  const out: Choice[] = []
  if (!brief.genre) out.push(genreChoice(brief))
  if (brief.moods.length === 0 && !prompt.hasMood) out.push(moodChoice(brief))
  if (!brief.singer && !prompt.voice && (!brief.voice || brief.voiceQuality)) out.push(singerChoice(brief))
  if (!brief.bpm && !prompt.tempoWord) out.push(bpmChoice(brief))
  return out
}

/** 狙いに書かれた楽器を、日本語の名前で */
function instrumentLabels(brief: Brief): string[] {
  return brief.instruments.map((tag) => INSTRUMENTS.find((i) => i.tag === tag)?.ja[0] ?? '').filter(Boolean)
}

/** 「夜の海で」と書いた人に「夏・海・祭り」と見せない。札の言葉のうち、書いてあったものだけを出す */
function sceneShown(scene: Scene, text: string): string {
  const written = scene.label.split('・').filter((w) => text.includes(w))
  return written.length > 0 ? written.join('・') : scene.label
}

/** 「こう読み取りました」。読み違いに気づけるようにする */
export function describe(brief: Brief): { label: string; value: string }[] {
  const { prompt } = brief
  // 狙いのほうを先に出す。入れ替えたのに、元の雰囲気だけが見えると、読み違えたように見えるため
  const moodLabels = uniqueBy([...brief.moods, ...prompt.moods], (m) => m.id).map((m) => m.label)
  const rows = [
    { label: 'ジャンル', value: [brief.genre?.label, brief.genre2?.label].filter(Boolean).join('＋') },
    { label: '雰囲気', value: moodLabels.slice(0, 4).join('・') },
    { label: '声', value: brief.singerLabel || (brief.eitherVoice ? '男女どちらでも' : '') },
    { label: '楽器', value: instrumentLabels(brief).join('・') },
    { label: '流れ', value: flowLabel(brief.flow) },
    { label: '入れないもの', value: brief.offWords.join('・') },
    { label: '音の作り', value: brief.feels.map((f) => f.label).join('・') },
    { label: '年代', value: brief.era?.label ?? '' },
    { label: 'テンポ', value: brief.bpm ? formatBpm(brief.bpm) : prompt.tempoWord ? '言葉で指定あり' : brief.tempo?.label ?? '' },
    { label: '長さ', value: brief.minutes !== null ? formatMinutes(brief.minutes) : '' },
    { label: '場面', value: brief.scenes.map((s) => sceneShown(s, `${brief.input.aim}\n${brief.input.audience}`)).slice(0, 2).join('・') },
    { label: '変えたくない所', value: brief.keptFromNote.join('・') },
    { label: '困っていない所', value: brief.fine.join('・') },
    { label: '気になること', value: brief.inferred.map((t) => t.label).join('・') },
  ]
  return rows.filter((r) => r.value)
}
