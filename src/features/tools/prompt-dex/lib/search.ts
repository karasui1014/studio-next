import { BUILTIN_PROMPTS } from './data'
import { hasWord, mapText, type Mapped } from './boundary'
import { fixSabishii, readSentence, takeNames, talksOfPlace, withForms, type Aside, type AsideKind, type Vocabulary } from './sentence'
import { nearGenresOf, SPELLINGS, SYNONYM_WORDS, synonymsOf } from './synonyms'
import { fold, hasJapanese, isLatin, squash, wordForm } from './text'
import {
  BPM_BANDS,
  bpmBandLabel,
  bpmToBand,
  createEmptyFilters,
  VOCAL_OPTIONS,
  vocalLabel,
  type PromptEntry,
  type PromptFilters,
  type SortKey,
} from './types'

// ---------- 検索の対象 ----------

interface Field {
  /** 高いほど、その見本の中心になる言葉。並び順に使う */
  weight: number
  ja: Mapped
  en: string
}

const field = (weight: number, texts: string[]): Field => ({
  weight,
  // 項目の境目をまたいで当たらないよう、区切りを入れておく
  ja: mapText(texts.join('|')),
  en: texts.map(wordForm).join('|'),
})

/** 「no drums」の drums に当てない。無いと書いてある音で見つかると、逆の見本が出てしまう */
const withoutNo = (prompt: string) => prompt.replace(/\b(?:no|without)\s+[\w-]+/gi, ' ')

const docs = new WeakMap<PromptEntry, Field[]>()

/** 1件ぶんの検索対象。画面に見えている言葉でも、画面に出さない言い換えでも見つかるようにする */
function docOf(entry: PromptEntry): Field[] {
  const known = docs.get(entry)
  if (known) return known
  const doc = [
    field(8, [entry.genre]),
    field(6, [entry.subgenre]),
    field(5, [entry.title]),
    field(4, [
      ...entry.emotions, ...entry.uses, ...entry.instruments, ...entry.tags, entry.era,
      vocalLabel(entry.vocal), bpmBandLabel(entry.bpm), entry.beginnerFriendly ? 'はじめて' : '',
    ]),
    field(3, entry.keywords ?? []),
    field(1, [entry.description, withoutNo(entry.prompt), ...entry.services]),
  ]
  docs.set(entry, doc)
  return doc
}

// ---------- 探す言葉を読み取る ----------

export interface SearchTerm {
  /** 画面に出す、もとの言葉 */
  label: string
  /** どれか1つでも当たればよい言葉（もとの言葉＋言い換え） */
  alts: string[]
  /** 速さ（BPM）の数字として探す */
  bpm?: number
  /** その数字から、どこまで離れてよいか */
  bpmGap?: number
  /** 「BPM170〜190」「BPM170以上」。この間の速さなら、どれでもよい */
  bpmRange?: readonly [number, number]
  /** 文の中に書いてあったままの形（切なく） */
  shown?: string
}

/**
 * 入力した言葉1つぶん。
 * 「楽しい曲」がそのまま説明文に入っている見本（whole）と、「楽しい」に分けて当たる見本（words）の、両方を出す。
 */
interface WordGroup {
  whole?: SearchTerm
  words: SearchTerm[]
}

export interface ParsedKeyword {
  terms: SearchTerm[]
  groups: WordGroup[]
  /** 「〜ではない」と書いてあった言葉。当たる見本を外す */
  excluded: SearchTerm[]
  /** 文のような入力から、知っている言葉だけを拾ったとき true（画面で「この言葉で探しました」と伝える） */
  picked: boolean
  /** 探すのに使わなかった言葉と、その理由 */
  asides: Aside[]
}

/** ほかに言葉があるときは、探す手がかりにならない言葉 */
const FILLER = new Set([
  '曲', '歌', '音楽', 'プロンプト', 'スタイル', '見本', '感じ', '系', '風', 'っぽい', 'みたいな', '用', '向け', 'bgm曲',
  'の', 'な', 'で', 'に', 'suno', 'スノ', 'bpm', 'テンポ', 'song', 'music', 'and', 'the', 'a',
].map(squash))

/** 英語の言葉は頭から当てる。短いもの（ed・op・rap など）は、別の言葉の頭に当たりやすいので丸ごと一致だけにする */
function hitsLatin(en: string, word: string): boolean {
  if (en.includes(` ${word} `)) return true
  if (word.length <= 3) return en.includes(` ${word}s `)
  return en.includes(` ${word}`)
}

function altHits(f: Field, alt: string): boolean {
  if (isLatin(alt)) return hitsLatin(f.en, alt)
  return hasWord(f.ja, alt)
}

/** この言葉が当たった所の重みの最大。当たらなければ 0 */
function termScore(entry: PromptEntry, term: SearchTerm): number {
  let best = 0
  if (term.bpmRange && entry.bpmNumber !== undefined) {
    if (entry.bpmNumber >= term.bpmRange[0] && entry.bpmNumber <= term.bpmRange[1]) best = 6
  } else if (term.bpm !== undefined && entry.bpmNumber !== undefined) {
    const gap = Math.abs(entry.bpmNumber - term.bpm)
    const allowed = term.bpmGap ?? 5
    if (gap <= allowed) best = 6 - gap / allowed
  }
  for (const f of docOf(entry)) {
    if (f.weight > best && term.alts.some((alt) => altHits(f, alt))) best = f.weight
  }
  return best
}

/** 比べる形にする。英語は言葉の区切りを残し（city pop）、ハイフンの言葉は詰める（jpop） */
function normalizeAlt(word: string): string {
  if (!isLatin(squash(word))) return squash(word)
  return /[-‐‑–]/.test(word) ? squash(word) : fold(word).replace(/\s+/g, ' ').trim()
}

function toTerm(token: string): SearchTerm {
  const key = squash(token)
  const number = /^(?:bpm)?(\d{2,3})(?:bpm)?(?:前後|クライ)?$/.exec(key)
  const alts = [...new Set([normalizeAlt(token), ...synonymsOf(token).map(normalizeAlt)])].filter(Boolean)
  const bpm = number ? Number(number[1]) : undefined
  return bpm !== undefined && bpm >= 40 && bpm <= 240 ? { label: token, alts, bpm, bpmGap: /前後|クライ/.test(key) ? 12 : 5 } : { label: token, alts }
}

const SLOWEST = 40
const FASTEST = 240
const RANGE = /(?<pre>^|\D)(?<head>(?:bpm|テンポ)\s*[:は]?\s*)?(?<low>\d{2,3})\s*(?<mid>bpm)?\s*(?:(?:[~〜–—-]|から)\s*(?:bpm)?\s*(?<high>\d{2,3})(?!\d|年|s|'s|代|人|秒|分|小節|字)\s*(?<tail>bpm)?(?:\s*(?:くらい|ぐらい|の間))?|(?<side>台|以上|以下|未満|より(?:も)?(?:速い|早い|上|遅い|下)))/gi

/**
 * 「BPM170〜190」「BPM170以上」「BPM120台」のような、幅のある速さ。
 * 数字を1つだけ読むと、185 の見本が黙って外れていた。
 */
function takeRanges(text: string): { rest: string; terms: SearchTerm[] } {
  const terms: SearchTerm[] = []
  const source = text.normalize('NFKC')
  const rest = source.replace(RANGE, (all: string, ...args: unknown[]) => {
    const g = args[args.length - 1] as Record<string, string | undefined>
    const low = Number(g.low)
    const high = Number(g.high)
    // 「80〜90年代」のような、速さではない数字と取りちがえない
    const named = Boolean(g.head || g.mid || g.tail)
    const pre = g.pre ?? ''
    const shown = all.slice(pre.length).trim()
    const alone = source.trim() === shown
    if ((!named && !alone) || low < SLOWEST || low > FASTEST) return all
    let range: [number, number]
    if (g.side === undefined) {
      if (high < low || high > FASTEST) return all
      range = [low, high]
    } else if (g.side === '台') range = [low - (low % 10), low - (low % 10) + 9]
    else if (/以上|速|早|上/.test(g.side)) range = [g.side === '以上' ? low : low + 1, FASTEST]
    else range = [SLOWEST, g.side === '以下' ? low : low - 1]
    terms.push({ label: shown, shown, alts: [squash(shown)], bpm: low, bpmRange: range })
    return `${pre} `
  })
  return { rest: terms.length > 0 ? rest : text, terms }
}

const hitsAny = (entries: PromptEntry[], term: SearchTerm) => entries.some((e) => termScore(e, term) > 0)

const vocabularies = new WeakMap<PromptEntry[], Vocabulary[]>()

/** 見本の札・分野・言い換えに使っている言葉のうち、1件でも見つかるもの。文から言葉を拾うときの辞書 */
function vocabularyOf(entries: PromptEntry[]): Vocabulary[] {
  const known = vocabularies.get(entries)
  if (known) return known
  const words = entries.flatMap((e) => [
    vocalLabel(e.vocal), bpmBandLabel(e.bpm), e.genre, e.subgenre, e.era, ...e.emotions, ...e.uses, ...e.instruments, ...e.tags, ...(e.keywords ?? []),
  ])
  const own = new Set(words.map(squash))
  const list = withForms([...new Set([...own, ...SYNONYM_WORDS])]
    .filter((w) => w && !FILLER.has(w) && (w.length > 1 || /[一-龠]/.test(w)))
    // 見つからない長い言葉が、中の見つかる言葉を隠さないように
    .filter((w) => own.has(w) || hitsAny(entries, toTerm(w))))
  vocabularies.set(entries, list)
  return list
}

/**
 * それだけで探す言葉として決まっているか（画面に見えている札と、言い換え表の言葉）。
 * 画面に出さない言い換え（keywords）は数えない。「夜の街」と書いた見本が1件あるだけで、「夜」の見本を隠さないため。
 */
function isKnownWord(token: string, entries: PromptEntry[]): boolean {
  if (synonymsOf(token).length > 0) return true
  const key = squash(token)
  return entries.some((e) =>
    [vocalLabel(e.vocal), e.genre, e.subgenre, e.era, ...e.emotions, ...e.uses, ...e.instruments, ...e.tags].some((w) => squash(w) === key))
}

/** 空白・読点・カンマで区切る。「city pop」「lo fi」のように、続けて1つの言葉になるものはつなぐ */
function tokenize(keyword: string): string[] {
  const parts = keyword.normalize('NFKC').split(/[\s、。,，/／+]+/).filter((p) => squash(p))
  const out: string[] = []
  for (let i = 0; i < parts.length; i++) {
    let used = 1
    for (let n = Math.min(4, parts.length - i); n >= 2; n--) {
      const joined = parts.slice(i, i + n).join(' ')
      if (!hasJapanese(joined) && synonymsOf(joined).length > 0) {
        out.push(joined)
        used = n
        break
      }
    }
    if (used === 1) out.push(parts[i])
    i += used - 1
  }
  return out
}

/** 探す言葉の後ろに付く、手がかりにならない言葉。「バイクの曲」→「バイク」 */
const TAIL = /(?:っぽい|みたいな|向けの|系の|風の|の|な)?(?:曲|歌|ソング|音楽|うた|BGM|感じ)$/i

const parses = new WeakMap<PromptEntry[], { keyword: string; parsed: ParsedKeyword }>()

/** 1回の描画で何度も呼ばれるので、直前の1つだけ覚えておく */
export function parseKeyword(keyword: string, entries: PromptEntry[] = BUILTIN_PROMPTS): ParsedKeyword {
  const last = parses.get(entries)
  if (last?.keyword === keyword) return last.parsed
  const parsed = parse(keyword, entries)
  parses.set(entries, { keyword, parsed })
  return parsed
}

function parse(keyword: string, entries: PromptEntry[]): ParsedKeyword {
  const vocabulary = vocabularyOf(entries)
  const ranges = takeRanges(fixSabishii(keyword))
  const { rest, asides } = takeNames(ranges.rest, (text) => readSentence(text, vocabulary).words.length > 0)
  const withPlace = talksOfPlace(rest)
  const tokens = tokenize(rest)
  const meaningful = tokens.filter((t) => !FILLER.has(squash(t)))
  const hits = (term: SearchTerm) => hitsAny(entries, term)
  const groups: WordGroup[] = []
  const excluded: SearchTerm[] = []
  /** 読めなかった言葉。ほかに文として読めた所があれば、条件にはしないで「使わなかった」と伝える */
  const unknown: { term: SearchTerm; asides: Aside[] }[] = []
  let picked = asides.length > 0
  for (const term of ranges.terms) groups.push({ words: [term] })
  for (const token of meaningful.length > 0 ? meaningful : asides.length > 0 || groups.length > 0 ? [] : tokens) {
    const whole = toTerm(token)
    const found = hits(whole)
    // 見本の札や言い換え表にある言葉と、英語だけの言葉は、分けずにそのまま探す
    if (found && (!hasJapanese(token) || isKnownWord(token, entries))) {
      groups.push({ words: [whole] })
      continue
    }
    // 見本が無いと分かっている分野は、中の言葉で代わりに探さない（バロック→ロック）
    if (nearGenresOf(token).length > 0) {
      unknown.push({ term: whole, asides: [{ kind: 'nosample', word: token }] })
      continue
    }
    // 説明文にそのまま入っている見本があっても、そこで止めない。
    // 以前は「楽しい曲」と書いた見本が1件あるだけで、「楽しい」の見本が全部消えていた
    const read = readSentence(token, vocabulary.filter((v) => v.form !== squash(token)), withPlace)
    let words = read.words.map((w): SearchTerm => ({ ...toTerm(w.word), shown: w.shown }))
    if (words.length === 0 && read.excluded.length === 0) {
      const stem = token.replace(TAIL, '')
      const term = stem && stem !== token && !FILLER.has(squash(stem)) ? toTerm(stem) : null
      if (term && hits(term) && !read.asides.some((a) => a.kind !== 'unused')) {
        words = [term]
        read.asides = []
      }
    }
    excluded.push(...read.excluded.map((w): SearchTerm => ({ ...toTerm(w.word), shown: w.shown })))
    if (words.length > 0) {
      picked = true
      asides.push(...read.asides)
      groups.push({ ...(found ? { whole } : {}), words })
    } else if (found) groups.push({ words: [whole] })
    else if (read.excluded.length > 0 || read.asides.some((a) => a.kind === 'anyvoice')) {
      picked = true
      asides.push(...read.asides)
    } else unknown.push({ term: whole, asides: read.asides })
  }

  for (const u of unknown) {
    // 「切ないけど、最後は温かくなる」。文なら、読めた所で探して、使わなかった所を伝える。
    // 「ジャズ、バイク」のような言葉の並びなら、全部を条件にする
    const said = u.asides.some((a) => a.kind !== 'unused' && a.kind !== 'nosample')
    if ((picked || said) && (groups.length > 0 || excluded.length > 0)) picked = true
    else groups.push({ words: [u.term] })
    asides.push(...(u.asides.length > 0 || !picked ? u.asides : [{ kind: 'unused' as const, word: u.term.label }]))
  }
  if (picked && groups.length > 0) asides.push(...loosen(groups, excluded, entries))
  for (const term of excluded) asides.push({ kind: 'excluded', word: term.shown ?? term.label })
  // 読めた言葉が1つも無いのに全部の見本を出すと、「見つかった」ように見えてしまう
  if (groups.length === 0 && excluded.length === 0 && asides.length > 0 && !asides.some((a) => a.kind === 'anyvoice')) {
    groups.push({ words: [toTerm(keyword.trim())] })
    picked = false
  }
  // 書いてあった順に見せる
  const order = (a: Aside) => fold(keyword).indexOf(fold(a.word))
  asides.sort((a, b) => order(a) - order(b))
  const seen = new Set<string>()
  return {
    terms: groups.flatMap((g) => g.words), groups, excluded, picked: picked && groups.length > 0,
    asides: asides.filter((a) => a.word && !seen.has(a.kind + squash(a.word)) && seen.add(a.kind + squash(a.word))),
  }
}

/** 条件に入れる言葉の数がこれより多い文は、全部の組み合わせは試さない */
const MAX_WORDS = 10

/**
 * 文で書くと言葉が増えて、全部に合う見本はすぐ無くなる（雨の日のカフェで流れるボサノバ）。
 * いちばん多くの言葉に合う組を残し、外した言葉は「外した」と伝える。数が同じなら、分野や声に合うほうを残す。
 */
function loosen(groups: WordGroup[], excluded: SearchTerm[], entries: PromptEntry[]): Aside[] {
  const pool = entries.filter((e) => !excluded.some((term) => rulesOut(e, term)))
  if (pool.some((e) => keywordScore(e, { groups, excluded: [] }) > 0)) return []
  const words = groups.flatMap((g) => g.words).slice(0, MAX_WORDS)
  const table = words.map((term) => pool.map((e) => termScore(e, term)))
  // 「ラスボス戦のBGM」の「BGM」は、どんな曲かの手がかりが少ないので、残す順番を後にする。
  // 「BPM128のハウス」の速さも後にする。速さは見本を選んだあとで替えられるが、ジャンルは替えられない
  const worth = table.map((row, i) => (squash(words[i].label) === 'bgm' ? 0 : words[i].bpm !== undefined ? 0.5 : Math.max(0, ...row)))
  let best = { count: 0, score: -1, keep: 0 }
  for (let at = 0; at < pool.length; at++) {
    let [keep, count, score] = [0, 0, 0]
    words.forEach((_, i) => { if (table[i][at] > 0) { keep |= 1 << i; count += 1; score += worth[i] + table[i][at] / 100 } })
    if (count > best.count || (count === best.count && score > best.score)) best = { count, score, keep }
  }
  if (best.count === 0) return []
  const kept = new Set(words.filter((_, i) => best.keep & (1 << i)))
  const dropped = groups.flatMap((g) => g.words).filter((term) => !kept.has(term))
  const next = groups.map((g) => ({ words: g.words.filter((term) => kept.has(term)) })).filter((g) => g.words.length > 0)
  groups.splice(0, groups.length, ...next)
  const voices = VOCAL_OPTIONS.map((v) => squash(v.label))
  return dropped.map((term) => ({
    kind: 'dropped', word: term.shown ?? term.label,
    ...(term.bpm !== undefined || term.alts.some((alt) => voices.includes(alt)) ? { swappable: true } : {}),
  }))
}

const quote = (words: string[]) => words.map((w) => `「${w}」`).join('')

const ASIDE_TEXT: [AsideKind, (words: string) => string][] = [
  ['excluded', (w) => `${w}に当たる見本は、外しています。`],
  ['anyvoice', () => '声は、どちらでもよいものとして探しています。'],
  ['dropped', (w) => `全部に合う見本は無かったので、${w}は条件から外しました。`],
  ['nosample', (w) => `${w}の見本は、まだありません。`],
  ['person', (w) => `${w}は、声の指定ではなく人の話として読みました。歌う声を決めるなら「女性ボーカル」「男性ボーカル」と書いてください。`],
  ['flow', (w) => `${w}は、曲の途中で変わる話なので、見本を探す言葉には使っていません。選んだ見本の「歌詞の骨組み」に、角かっこの指示として足す部分です。`],
  ['name', (w) => `${w}は使っていません。作品や歌手の名前なら、名前では探せないので、その曲の速さ・楽器・雰囲気を書いてください。`],
  ['mild', (w) => `${w}は、ほしい・要らないのどちらとも決められないので、使っていません。`],
  ['unused', (w) => `使わなかった言葉：${w}`],
]

/** 探すのに使わなかったものを、理由ごとに1行ずつにする */
export function asideText(asides: Aside[]): string[] {
  return ASIDE_TEXT.flatMap(([kind, text]) => {
    const own = asides.filter((a) => a.kind === kind)
    if (own.length === 0) return []
    const swap = own.some((a) => a.swappable) ? '声と速さは、選んだ見本の「BPM・声・楽器を変える」で替えられることがあります。' : ''
    return [text(quote(own.map((a) => a.word))) + swap]
  })
}

/** 拾った言葉は内部の形（カタカナ）なので、画面にはもとの入力にある書き方で出す */
export function displayTerm(term: SearchTerm, keyword: string): string {
  if (term.shown) return term.shown
  const source = keyword.normalize('NFKC')
  const target = squash(term.label)
  for (let i = 0; i < source.length; i++) {
    if (!squash(source[i])) continue
    for (let end = i + 1; end <= source.length; end++) {
      if (squash(source.slice(i, end)) === target) return source.slice(i, end)
    }
  }
  return term.label
}

/** 入力した並びのまま入っている見本を、分けて当たった見本より上に出すための点 */
const WHOLE_BONUS = 20

/**
 * 名前は出てこなくても、その音が鳴っている見本を見分ける英語。
 * 「ドラムなし」で探して、four-on-the-floor の EDM や 808 のドリルが残らないようにする。
 */
const SOUNDS_LIKE: [RegExp, RegExp][] = [
  [/^(ドラム(?:ス|セット)?|どらむ|drums?)$/i, /\b(drum|kick|snare|hi-hats?|808|four-on-the-floor|breakbeat|beats?|percussion|taiko|EDM|swing feel|dembow|reggaeton)\b/i],
]

/** 「〜ではない」と書かれた言葉に当たる見本か。説明文に出てくるだけのものは外さないが、スタイルの英語に入っている音は外す */
function rulesOut(entry: PromptEntry, term: SearchTerm): boolean {
  return docOf(entry).some((f) => (f.weight > 1
    ? term.alts.some((alt) => altHits(f, alt))
    : term.alts.some((alt) => isLatin(alt) && hitsLatin(f.en, alt))))
    || SOUNDS_LIKE.some(([word, sound]) => term.alts.some((alt) => word.test(alt)) && sound.test(entry.prompt))
}

/** 全部の言葉が当たったときの合計点。1つでも外れたら 0 */
function keywordScore(entry: PromptEntry, { groups, excluded }: Pick<ParsedKeyword, 'groups' | 'excluded'>): number {
  if (excluded.some((term) => rulesOut(entry, term))) return 0
  if (groups.length === 0) return 1
  let total = 0
  for (const { whole, words } of groups) {
    const scores = words.map((term) => termScore(entry, term))
    const split = scores.every((n) => n > 0) ? scores.reduce((a, n) => a + n, 0) : 0
    const asIs = whole ? termScore(entry, whole) : 0
    const best = Math.max(split, asIs > 0 ? asIs + WHOLE_BONUS : 0)
    if (best === 0) return 0
    total += best
  }
  return total
}

/** 1件がフィルタ条件を満たすか */
export function matchesFilters(
  entry: PromptEntry,
  filters: PromptFilters,
  isFavorite: (id: string) => boolean,
  parsed?: ParsedKeyword,
): boolean {
  if (filters.favoritesOnly && !isFavorite(entry.id)) return false
  if (filters.owner === 'builtin' && entry.source !== 'builtin') return false
  if (filters.owner === 'mine' && entry.source === 'builtin') return false
  if (filters.genre && entry.genre !== filters.genre) return false
  if (filters.subgenre && entry.subgenre !== filters.subgenre) return false
  if (filters.emotion && !entry.emotions.includes(filters.emotion)) return false
  if (filters.use && !entry.uses.includes(filters.use)) return false
  if (filters.vocal && entry.vocal !== filters.vocal) return false
  if (filters.bpm && entry.bpm !== filters.bpm) return false
  if (filters.service && !entry.services.includes(filters.service)) return false
  if (filters.tag && !entry.tags.includes(filters.tag)) return false
  if (filters.keyword.trim()) {
    if (keywordScore(entry, parsed ?? parseKeyword(filters.keyword)) === 0) return false
  }
  return true
}

const BPM_ORDER: Record<string, number> = Object.fromEntries(
  BPM_BANDS.map((band, i) => [band.value, i]),
)

/** 遅い順に並べるための数。数字が無いものは、帯の中のいちばん後ろへ */
function tempoOf(entry: PromptEntry): number {
  return (BPM_ORDER[entry.bpm] ?? 99) * 1000 + (entry.bpmNumber ?? 999)
}

/**
 * 並び替え。
 * recommended は「はじめて向け → 初期収録 → データに並べた順」。
 * 以前は最後が題名の文字順で、王道のJ-POPが17番目に出ていた。並びは data.ts で決める。
 */
export function sortEntries(entries: PromptEntry[], sort: SortKey): PromptEntry[] {
  const copy = [...entries]
  switch (sort) {
    case 'title':
      return copy.sort((a, b) => a.title.localeCompare(b.title, 'ja'))
    case 'newest':
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    case 'bpm':
      return copy.sort((a, b) => tempoOf(a) - tempoOf(b) || a.title.localeCompare(b.title, 'ja'))
    case 'recommended':
    default:
      return copy.sort((a, b) => {
        // 自分用どうしは、さわったばかりのものを先に
        if (a.source !== 'builtin' && b.source !== 'builtin') return b.updatedAt.localeCompare(a.updatedAt)
        if (a.beginnerFriendly !== b.beginnerFriendly) return a.beginnerFriendly ? -1 : 1
        return Number(b.source === 'builtin') - Number(a.source === 'builtin')
      })
  }
}

/** 絞り込み + 並び替えをまとめて適用。言葉で探したときの「おすすめ順」は、よく合うものから並べる */
export function filterAndSort(
  entries: PromptEntry[],
  filters: PromptFilters,
  sort: SortKey,
  isFavorite: (id: string) => boolean,
): PromptEntry[] {
  const parsed = filters.keyword.trim() ? parseKeyword(filters.keyword, entries) : undefined
  const sorted = sortEntries(
    entries.filter((e) => matchesFilters(e, filters, isFavorite, parsed)),
    sort,
  )
  if (!parsed || sort !== 'recommended') return sorted
  const score = new Map(sorted.map((e) => [e, keywordScore(e, parsed)]))
  return sorted.sort((a, b) => score.get(b)! - score.get(a)!)
}

// ---------- 0件のとき ----------

export interface ZeroAdvice {
  /** 言葉や条件を1つ外すと出てくるもの */
  relax: { label: string; patch: Partial<PromptFilters>; count: number }[]
  /** 打ち間違いのときの「もしかして」 */
  didYouMean: string[]
  /** 見本がまだ無い分野の名前（バロック など） */
  noSample: string[]
  genres: { name: string; count: number }[]
  /** genres が、探した言葉に近い分野か。手がかりが無くて、間口の広い分野を並べただけなら false */
  isNear: boolean
}

/** 絞り込みの項目の、画面での呼び名 */
export const FILTER_NAMES: Partial<Record<keyof PromptFilters, string>> = {
  genre: 'ジャンル', emotion: '気分', use: '用途', vocal: '声', bpm: '速さ', tag: 'タグ',
  subgenre: '細かい分野', service: 'サービス', owner: '自分用だけ', favoritesOnly: '★だけ',
}

/** 何も当たらなかったときに、次の一手を出す。0件で行き止まりにしないため */
export function adviseZero(
  entries: PromptEntry[],
  filters: PromptFilters,
  isFavorite: (id: string) => boolean,
): ZeroAdvice {
  const count = (patch: Partial<PromptFilters>) =>
    filterAndSort(entries, { ...filters, ...patch }, 'recommended', isFavorite).length
  const relax: ZeroAdvice['relax'] = []
  const empty = createEmptyFilters()

  for (const key of Object.keys(FILTER_NAMES) as (keyof PromptFilters)[]) {
    if (filters[key] === empty[key]) continue
    const patch = { [key]: empty[key] } as Partial<PromptFilters>
    const n = count(patch)
    if (n > 0) relax.push({ label: `「${FILTER_NAMES[key]}」の条件を外す`, patch, count: n })
  }

  const { terms, asides, excluded } = parseKeyword(filters.keyword, entries)
  const labels = terms.map((t) => displayTerm(t, filters.keyword))
  // 「ギターなしのロック」。外したせいで0件になったのなら、外さずに探せることを、いちばん先に伝える
  if (excluded.length > 0 && labels.length > 0) {
    const keyword = labels.join(' ')
    const n = count({ keyword })
    const names = excluded.map((t) => `「${displayTerm(t, filters.keyword)}」`).join('')
    if (n > 0) relax.push({ label: `${names}が入ったものもふくめて探す`, patch: { keyword }, count: n })
  }
  if (terms.length > 1) {
    // まず1語だけ外したもの、無ければ1語だけにしたもの
    const drops = labels.map((_, i) => labels.filter((__, j) => j !== i))
    const tries = [...(terms.length > 2 ? drops : []), ...labels.map((l) => [l])]
    const seen = new Set<string>()
    for (const words of tries) {
      const keyword = words.join(' ')
      if (seen.has(keyword) || relax.length >= 5) continue
      seen.add(keyword)
      const n = count({ keyword })
      if (n > 0) relax.push({ label: `${words.map((w) => `「${w}」`).join('と')}だけで探す`, patch: { keyword }, count: n })
    }
  }

  const unknown = terms.filter((t) => !entries.some((e) => termScore(e, t) > 0))
  const didYouMean = [...new Set(unknown.flatMap((t) => closeWords(t.label, entries)))].slice(0, 3)

  const byGenre = new Map<string, number>()
  for (const e of entries) if (e.source === 'builtin') byGenre.set(e.genre, (byGenre.get(e.genre) ?? 0) + 1)
  const near = [
    ...[...terms.map((t) => t.label), ...asides.map((a) => a.word)].flatMap(nearGenresOf),
    // 当たっている言葉があれば、その見本の分野
    ...terms.filter((t) => !unknown.includes(t)).flatMap((t) =>
      filterAndSort(entries, { ...empty, keyword: displayTerm(t, filters.keyword) }, 'recommended', isFavorite).slice(0, 4).map((e) => e.genre)),
    ...(filters.genre ? [filters.genre] : []),
  ]
  const wanted = [
    ...near,
    // 手がかりが無いときの、間口の広い分野
    'J-POP', 'バラード', 'ロック', 'Lo-fi', 'EDM', 'シティポップ',
  ]
  const genres = [...new Set(wanted)]
    .filter((g) => byGenre.has(g))
    .slice(0, 6)
    .map((name) => ({ name, count: byGenre.get(name)! }))
  const noSample = [...new Set([
    ...unknown.filter((t) => nearGenresOf(t.label).length > 0).map((t) => displayTerm(t, filters.keyword)),
    ...asides.filter((a) => a.kind === 'nosample').map((a) => a.word),
  ])]

  return { relax, didYouMean, noSample, genres, isNear: near.some((g) => byGenre.has(g)) }
}

/** 打ち間違えやすい違い（小さい文字・のばす棒・濁点）をならした形 */
const SMALL: Record<string, string> = { ァ: 'ア', ィ: 'イ', ゥ: 'ウ', ェ: 'エ', ォ: 'オ', ッ: 'ツ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ', ヴ: 'ブ' }
const level = (word: string) => word.replace(/[ァィゥェォッャュョヴ]/g, (c) => SMALL[c]).replace(/ー/g, '')

/** 何文字直せば同じになるか（足す・消す・替える・となりと入れ替える） */
function editsBetween(a: string, b: string): number {
  const row = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (__, j) => i + j))
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    row[i][j] = Math.min(row[i - 1][j] + 1, row[i][j - 1] + 1, row[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[i][j] = Math.min(row[i][j], row[i - 2][j - 2] + 1)
  }
  return row[a.length][b.length]
}

/**
 * 打ち間違いらしい、書き方の近い言葉。画面に出すので、もとの表記で返す。
 *
 * 以前は「同じ文字がどれだけ入っているか」で選んでいて、「ハンドクラップ」に「ラップ」をすすめていた。
 * 片方がもう片方の一部なら別の言葉とみなし、短い言葉ほど厳しく見る。
 */
function closeWords(word: string, entries: PromptEntry[]): string[] {
  const target = squash(word.replace(TAIL, '')) || squash(word)
  if (target.length < 3) return []
  const shown = new Map<string, string>()
  for (const w of SPELLINGS) shown.set(squash(w), w)
  for (const e of entries) for (const w of [e.genre, e.subgenre, ...e.emotions, ...e.tags, ...(e.keywords ?? [])]) shown.set(squash(w), w)
  return [...shown.entries()]
    .filter(([key]) => key.length >= 3 && !key.includes(target) && !target.includes(key))
    .map(([key, text]) => {
      if (level(key) === level(target)) return { text, edits: 0 }
      const size = Math.min(key.length, target.length)
      const allowed = size >= 7 ? 2 : size >= 4 && key.slice(0, 2) === target.slice(0, 2) ? 1 : size >= 5 ? 1 : -1
      const edits = editsBetween(key, target)
      return { text, edits: edits <= allowed ? edits : Infinity }
    })
    .filter((x) => x.edits < Infinity && entries.some((e) => termScore(e, toTerm(x.text)) > 0))
    .sort((a, b) => a.edits - b.edits)
    .slice(0, 2)
    .map((x) => x.text)
}

/** 関連プロンプト。ジャンル/感情/用途/タグ/BPMの重なりでスコア付けし上位を返す */
export function relatedEntries(
  target: PromptEntry,
  all: PromptEntry[],
  limit = 4,
): PromptEntry[] {
  const overlap = (a: string[], b: string[]) => a.filter((x) => b.includes(x)).length
  return all
    .filter((e) => e.id !== target.id)
    .map((e) => {
      let score = 0
      if (e.genre === target.genre) score += 3
      if (e.subgenre && e.subgenre === target.subgenre) score += 2
      score += overlap(e.emotions, target.emotions) * 2
      score += overlap(e.uses, target.uses) * 2
      score += overlap(e.tags, target.tags)
      if (e.bpm === target.bpm) score += 1
      if (e.vocal === target.vocal) score += 1
      return { e, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.title.localeCompare(b.e.title, 'ja'))
    .slice(0, limit)
    .map((x) => x.e)
}

export interface FilterOptions {
  genres: string[]
  subgenres: string[]
  emotions: string[]
  uses: string[]
  services: string[]
  tags: string[]
}

/** データから絞り込みドロップダウンの選択肢を動的に集める(データと常に同期) */
export function collectOptions(entries: PromptEntry[]): FilterOptions {
  const set = (pick: (e: PromptEntry) => string[]) =>
    [...new Set(entries.flatMap(pick))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ja'))
  return {
    genres: set((e) => [e.genre]),
    subgenres: set((e) => [e.subgenre]),
    emotions: set((e) => e.emotions),
    uses: set((e) => e.uses),
    services: set((e) => e.services),
    tags: set((e) => e.tags),
  }
}

export interface CountedOption {
  value: string
  count: number
}

export type FacetKey = 'genre' | 'emotion' | 'use' | 'vocal' | 'bpm'

/**
 * 選択肢ごとの件数。ほかの条件はかけたまま数えるので、選ぶと0件になる選択肢は出てこない。
 * いま選んでいるものは、0件でも残す（選んだものが消えると、外し方が分からなくなるため）。
 */
export function facetCounts(
  entries: PromptEntry[],
  filters: PromptFilters,
  key: FacetKey,
  isFavorite: (id: string) => boolean,
): CountedOption[] {
  const rest = filterAndSort(entries, { ...filters, [key]: '' }, 'recommended', isFavorite)
  const pick: Record<FacetKey, (e: PromptEntry) => string[]> = {
    genre: (e) => [e.genre], emotion: (e) => e.emotions, use: (e) => e.uses, vocal: (e) => [e.vocal], bpm: (e) => [e.bpm],
  }
  const counts = new Map<string, number>()
  for (const e of rest) for (const v of new Set(pick[key](e))) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  const current = filters[key]
  if (current && !counts.has(current)) counts.set(current, 0)
  const list = [...counts].map(([value, count]) => ({ value, count }))
  if (key === 'bpm') return list.sort((a, b) => (BPM_ORDER[a.value] ?? 99) - (BPM_ORDER[b.value] ?? 99))
  return list.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'ja'))
}

/**
 * AIプロデューサーの分析結果 → 図鑑の検索条件。
 * ここに変換ロジックを置くことで、AIプロデューサー側の変更を最小限にする。
 * 扱う条件: ジャンル・感情・用途・BPM帯・ボーカル・問題の種類・タグ。
 */
export interface ProducerSearchCriteria {
  genre?: string
  /** 曲の狙い(aim)。感情語を推定するのに使う */
  aim?: string
  /** 公開媒体(media)。用途を推定するのに使う */
  media?: string
  /** BPM(数値文字列可) */
  bpm?: string
  /** ボーカル(あれば) */
  vocal?: string
  /** 直したい問題の種類(AIプロデューサーの Suggestion.target) */
  problem?: string
  tag?: string
}

const AIM_EMOTION_MAP: Array<[RegExp, string]> = [
  [/切な|泣け|涙|別れ/, '切ない'],
  [/元気|明る|前向き|応援/, '前向き'],
  [/夜|深夜|ドライブ/, 'ノスタルジック'],
  [/落ち着|癒し|リラックス|作業/, '落ち着く'],
  [/懐かし|ノスタル|レトロ/, 'ノスタルジック'],
  [/熱|激し|疾走|かっこ/, '熱い'],
  [/高揚|盛り上/, '高揚'],
]

const MEDIA_USE_MAP: Array<[RegExp, string]> = [
  [/shorts|ショート|tiktok|ティックトック|リール/i, 'Shorts'],
  [/作業|bgm|勉強|study/i, '作業用BGM'],
  [/game|ゲーム/i, 'ゲーム'],
  [/youtube|ユーチューブ|mv|動画/i, 'MV'],
]

const PROBLEM_TAG_MAP: Record<string, string> = {
  suno: 'サビ映え',
  structure: 'フック',
  lyrics: 'フック',
  title: 'キャッチー',
}

/** よくある英語/ローマ字ジャンル名 → 図鑑の日本語ジャンル */
const GENRE_ALIASES: Record<string, string> = {
  'j-pop': 'J-POP',
  jpop: 'J-POP',
  pop: 'J-POP',
  rock: 'ロック',
  'anime song': 'アニソン',
  anison: 'アニソン',
  ballad: 'バラード',
  'lo-fi': 'Lo-fi',
  lofi: 'Lo-fi',
  edm: 'EDM',
  'game music': 'ゲーム音楽',
  bgm: '作業用BGM',
  instrumental: 'インストゥルメンタル',
  'city pop': 'シティポップ',
  citypop: 'シティポップ',
  'r&b': 'R&B',
  rnb: 'R&B',
}

/** 初期収録データに存在するジャンルの集合(連携時の妥当性チェックに使う) */
const KNOWN_GENRES = new Set(BUILTIN_PROMPTS.map((e) => e.genre))

/**
 * 曲の自由入力ジャンルを図鑑のジャンル語彙へ寄せる。
 * 別名にヒットすればそれを、既知ジャンルと一致すればそのまま、
 * どちらでもなければ undefined(=ジャンル絞り込みをかけない)。
 * これにより、語彙違いで検索結果が0件になるのを防ぐ。
 */
function normalizeGenre(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const alias = GENRE_ALIASES[trimmed.toLowerCase()]
  if (alias) return alias
  if (KNOWN_GENRES.has(trimmed)) return trimmed
  return undefined
}

/** criteria から PromptFilters を組み立てる(未指定は空=すべて) */
export function criteriaToFilters(criteria: ProducerSearchCriteria): Partial<PromptFilters> {
  const filters: Partial<PromptFilters> = {}
  if (criteria.genre) {
    const genre = normalizeGenre(criteria.genre)
    if (genre) filters.genre = genre
  }
  if (criteria.aim) {
    const hit = AIM_EMOTION_MAP.find(([re]) => re.test(criteria.aim!))
    if (hit) filters.emotion = hit[1]
  }
  if (criteria.media) {
    const hit = MEDIA_USE_MAP.find(([re]) => re.test(criteria.media!))
    if (hit) filters.use = hit[1]
  }
  if (criteria.bpm) {
    const n = parseInt(criteria.bpm, 10)
    if (!Number.isNaN(n)) {
      const band = bpmToBand(n)
      if (band) filters.bpm = band
    }
  }
  if (criteria.vocal?.trim()) filters.vocal = criteria.vocal.trim()
  if (criteria.tag?.trim()) filters.tag = criteria.tag.trim()
  else if (criteria.problem && PROBLEM_TAG_MAP[criteria.problem]) {
    filters.tag = PROBLEM_TAG_MAP[criteria.problem]
  }
  return filters
}

/** criteria から図鑑への遷移URL(#付きHashRouter用の相対パス)を作る */
export function buildProducerSearchQuery(criteria: ProducerSearchCriteria): string {
  const filters = criteriaToFilters(criteria)
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, String(value))
  }
  const qs = params.toString()
  return `/prompts${qs ? `?${qs}` : ''}`
}
