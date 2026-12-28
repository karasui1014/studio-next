import { BUILTIN_PROMPTS } from './data'
import { falseFriendsOf, nearGenresOf, SYNONYM_WORDS, synonymsOf } from './synonyms'
import { fold, hasJapanese, isLatin, similarity, squash, wordForm } from './text'
import {
  BPM_BANDS,
  bpmBandLabel,
  bpmToBand,
  createEmptyFilters,
  vocalLabel,
  type PromptEntry,
  type PromptFilters,
  type SortKey,
} from './types'

// ---------- 検索の対象 ----------

interface Field {
  /** 高いほど、その見本の中心になる言葉。並び順に使う */
  weight: number
  ja: string
  en: string
}

const field = (weight: number, texts: string[]): Field => ({
  weight,
  // 項目の境目をまたいで当たらないよう、区切りを入れておく
  ja: texts.map(squash).join('|'),
  en: texts.map(wordForm).join('|'),
})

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
    field(1, [entry.description, entry.prompt, ...entry.services]),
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
  /** 文のような入力から、知っている言葉だけを拾ったとき true（画面で「この言葉で探しました」と伝える） */
  picked: boolean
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

function hitsJapanese(ja: string, word: string): boolean {
  let text = ja
  for (const wrong of falseFriendsOf(word)) text = text.split(wrong).join('|')
  return text.includes(word)
}

function altHits(f: Field, alt: string): boolean {
  if (isLatin(alt)) return hitsLatin(f.en, alt)
  return hitsJapanese(f.ja, alt)
}

/** この言葉が当たった所の重みの最大。当たらなければ 0 */
function termScore(entry: PromptEntry, term: SearchTerm): number {
  let best = 0
  if (term.bpm !== undefined && entry.bpmNumber !== undefined) {
    const gap = Math.abs(entry.bpmNumber - term.bpm)
    if (gap <= 5) best = 6 - gap / 5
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
  const number = /^(?:bpm)?(\d{2,3})(?:bpm|前後|くらい|クライ)?$/.exec(key)
  const alts = [...new Set([normalizeAlt(token), ...synonymsOf(token).map(normalizeAlt)])].filter(Boolean)
  const bpm = number ? Number(number[1]) : undefined
  return bpm !== undefined && bpm >= 40 && bpm <= 240 ? { label: token, alts, bpm } : { label: token, alts }
}

const vocabularies = new WeakMap<PromptEntry[], string[]>()

/** 見本の札・分野・言い換えに使っている言葉。文から言葉を拾うときの辞書 */
function vocabularyOf(entries: PromptEntry[]): string[] {
  const known = vocabularies.get(entries)
  if (known) return known
  const words = entries.flatMap((e) => [
    vocalLabel(e.vocal), bpmBandLabel(e.bpm), e.genre, e.subgenre, e.era, ...e.emotions, ...e.uses, ...e.instruments, ...e.tags, ...(e.keywords ?? []),
  ])
  const list = [...new Set([...words.map(squash), ...SYNONYM_WORDS])]
    .filter((w) => w && !FILLER.has(w) && (w.length > 1 || /[一-龠]/.test(w)))
    .sort((a, b) => b.length - a.length)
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

/** 「疾走感のあるロック」のような続け書きから、知っている言葉を長い順に拾う */
function pickWords(token: string, vocabulary: string[]): string[] {
  const text = squash(token)
  const found: string[] = []
  let at = 0
  while (at < text.length) {
    const rest = text.slice(at)
    const word = vocabulary.find((w) => {
      if (!rest.startsWith(w)) return false
      // 「青春」から「春」、「失恋」から「恋」を拾わない
      if (falseFriendsOf(w).some((wrong) => {
        const inside = wrong.indexOf(w)
        return inside >= 0 && text.startsWith(wrong, at - inside)
      })) return false
      // 英語の言葉は、途中から・途中までを拾わない
      if (!isLatin(w)) return true
      return !/[a-z0-9]/.test(text[at - 1] ?? '') && !/[a-z0-9]/.test(rest[w.length] ?? '')
    })
    if (word) found.push(word)
    at += word ? word.length : 1
  }
  return [...new Set(found)]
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

export function parseKeyword(keyword: string, entries: PromptEntry[] = BUILTIN_PROMPTS): ParsedKeyword {
  const tokens = tokenize(keyword)
  const meaningful = tokens.filter((t) => !FILLER.has(squash(t)))
  const vocabulary = vocabularyOf(entries)
  const hits = (term: SearchTerm) => entries.some((e) => termScore(e, term) > 0)
  const groups: WordGroup[] = []
  let picked = false
  for (const token of meaningful.length > 0 ? meaningful : tokens) {
    const whole = toTerm(token)
    const found = hits(whole)
    // 見本の札や言い換え表にある言葉と、英語だけの言葉は、分けずにそのまま探す
    if (found && (!hasJapanese(token) || isKnownWord(token, entries))) {
      groups.push({ words: [whole] })
      continue
    }
    // 説明文にそのまま入っている見本があっても、そこで止めない。
    // 以前は「楽しい曲」と書いた見本が1件あるだけで、「楽しい」の見本が全部消えていた
    let words = pickWords(token, vocabulary.filter((w) => w !== squash(token))).map(toTerm).filter(hits)
    if (words.length === 0) {
      const stem = token.replace(TAIL, '')
      const term = stem && stem !== token && !FILLER.has(squash(stem)) ? toTerm(stem) : null
      if (term && hits(term)) words = [term]
    }
    if (words.length === 0) groups.push({ words: [whole] })
    else {
      picked = true
      groups.push({ ...(found ? { whole } : {}), words })
    }
  }
  return { terms: groups.flatMap((g) => g.words), groups, picked }
}

/** 拾った言葉は内部の形（カタカナ）なので、画面にはもとの入力にある書き方で出す */
export function displayTerm(term: SearchTerm, keyword: string): string {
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

/** 全部の言葉が当たったときの合計点。1つでも外れたら 0 */
function keywordScore(entry: PromptEntry, groups: WordGroup[]): number {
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
    const { groups } = parsed ?? parseKeyword(filters.keyword)
    if (groups.length > 0 && keywordScore(entry, groups) === 0) return false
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
  const score = new Map(sorted.map((e) => [e, keywordScore(e, parsed.groups)]))
  return sorted.sort((a, b) => score.get(b)! - score.get(a)!)
}

// ---------- 0件のとき ----------

export interface ZeroAdvice {
  /** 言葉や条件を1つ外すと出てくるもの */
  relax: { label: string; patch: Partial<PromptFilters>; count: number }[]
  /** 打ち間違いのときの「もしかして」 */
  didYouMean: string[]
  /** 近い分野 */
  genres: { name: string; count: number }[]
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

  const { terms } = parseKeyword(filters.keyword, entries)
  const labels = terms.map((t) => displayTerm(t, filters.keyword))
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
  const wanted = [
    ...terms.flatMap((t) => nearGenresOf(t.label)),
    // 当たっている言葉があれば、その見本の分野
    ...terms.filter((t) => !unknown.includes(t)).flatMap((t) =>
      filterAndSort(entries, { ...empty, keyword: displayTerm(t, filters.keyword) }, 'recommended', isFavorite).slice(0, 4).map((e) => e.genre)),
    ...(filters.genre ? [filters.genre] : []),
    // 手がかりが無いときの、間口の広い分野
    'J-POP', 'バラード', 'ロック', 'Lo-fi', 'EDM', 'シティポップ',
  ]
  const genres = [...new Set(wanted)]
    .filter((g) => byGenre.has(g))
    .slice(0, 6)
    .map((name) => ({ name, count: byGenre.get(name)! }))

  return { relax, didYouMean, genres }
}

/** 書き方の近い言葉。画面に出すので、もとの表記で返す */
function closeWords(word: string, entries: PromptEntry[]): string[] {
  const target = squash(word)
  if (target.length < 3) return []
  const shown = new Map<string, string>()
  for (const e of entries) for (const w of [e.genre, e.subgenre, ...e.emotions, ...e.tags, ...(e.keywords ?? [])]) shown.set(squash(w), w)
  return [...shown.entries()]
    .map(([key, text]) => ({ text, score: similarity(target, key) }))
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score)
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
