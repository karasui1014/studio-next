/**
 * 端末の中だけで行う検索。
 *
 * 探す言葉も、曲や歌詞も、外へは送らない。
 * 件数は多くても数百なので、索引は作らず、打つたびに全部を見る（それで十分速い）。
 */

export type SearchGroup = 'song' | 'screen' | 'prompt' | 'guide' | 'news'

/** 結果に出す順。自分の作品をいちばん上に置く */
export const GROUP_ORDER: SearchGroup[] = ['song', 'screen', 'prompt', 'guide', 'news']

export const GROUP_LABEL: Record<SearchGroup, string> = {
  song: '曲',
  screen: '画面・ツール',
  prompt: 'プロンプト',
  guide: 'AIツール図鑑',
  news: 'ニュース',
}

export interface SearchDoc {
  id: string
  group: SearchGroup
  title: string
  /** 題名の下に出す短い説明 */
  sub: string
  /** 題名のほかに探す所。label があれば、見つかった場所の名前として出す */
  fields: { label?: string; text: string }[]
  /** 表示はしないが、この言葉でも見つかるようにする（言いかえ） */
  keywords?: string
  to?: string
  url?: string
  /** 行き先ではなく、その場でコピーするもの */
  copy?: string
}

export interface SearchHit {
  doc: SearchDoc
  /** 見つかった所の前後。題名で見つかったときは無い */
  snippet?: { label?: string; text: string }
}

export interface SearchResult {
  group: SearchGroup
  hits: SearchHit[]
  /** 出しきれなかった分も含めた件数 */
  total: number
}

/** 全角と半角・大文字と小文字の違いをなくす */
function fold(text: string): string {
  return text.normalize('NFKC').toLowerCase()
}

/** カタカナをひらがなに。「らいぶ」で「ライブ」も見つかるように */
function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

/** 英語の名前を、カタカナで打つ人が多いもの */
const ALIASES: string[][] = [
  ['suno', 'スノ', 'スーノ'],
  ['seedance', 'シーダンス'],
  ['domoai', 'ドモアイ', 'ドモai'],
  ['elevenlabs', 'イレブンラボ'],
  ['chatgpt', 'チャットgpt', 'チャットジーピーティー'],
  ['claude', 'クロード'],
  ['kling', 'クリング'],
  ['capcut', 'キャップカット'],
  ['davinci', 'ダヴィンチ', 'ダビンチ'],
  ['runway', 'ランウェイ'],
  ['google', 'グーグル'],
  ['youtube', 'ユーチューブ'],
  ['mv', 'ミュージックビデオ'],
]

function variants(term: string): string[] {
  const group = ALIASES.find((g) => g.includes(term))
  return group ? [term, ...group.filter((v) => v !== term)] : [term]
}

/** 空白で区切った言葉に分ける */
export function searchTerms(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean)
}

function contains(haystack: string, term: string): boolean {
  if (variants(term).some((v) => haystack.includes(v))) return true
  // ひらがなにそろえて探すのは3文字から。
  // 2文字だと「スノ」が「〜ますので」に当たるような、関係のない結果だらけになる
  return term.length >= 3 && toHiragana(haystack).includes(toHiragana(term))
}

/**
 * 言葉が全部ふくまれるか。1つずつの一覧を絞り込む画面（ニュースなど）でも、
 * 検索と同じ比べ方（全角・大文字・カタカナ・別の呼び名）にするために使う。
 * 比べ方が画面ごとに違うと、「102件をすべて見る」の先が1件になる。
 */
export function matchesQuery(texts: string[], query: string): boolean {
  const all = fold(texts.join('\n'))
  return searchTerms(query).every((t) => contains(all, t))
}

/** 見つかった所の前後を切り出す */
function excerpt(text: string, term: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const low = flat.toLowerCase()
  const at = Math.max(0, ...variants(term).map((v) => low.indexOf(v)))
  const start = Math.max(0, at - 14)
  const cut = flat.slice(start, start + 70)
  return `${start > 0 ? '…' : ''}${cut}${start + 70 < flat.length ? '…' : ''}`
}

function match(doc: SearchDoc, terms: string[]): { hit: SearchHit; rank: number } | null {
  const title = fold(doc.title)
  const keywords = fold(doc.keywords ?? '')
  const fields = doc.fields.map((f) => fold(f.text))
  const everything = [title, keywords, ...fields].join('\n')
  if (!terms.every((t) => contains(everything, t))) return null

  // 題名に全部あれば題名の一致。無ければ、題名に無い言葉が見つかった所を見せる
  const missing = terms.find((t) => !contains(title, t))
  if (missing === undefined) return { hit: { doc }, rank: title.startsWith(terms[0]) ? 0 : 1 }
  const i = fields.findIndex((f) => contains(f, missing))
  if (i < 0) return { hit: { doc }, rank: 2 }
  return {
    hit: { doc, snippet: { label: doc.fields[i].label, text: excerpt(doc.fields[i].text, missing) } },
    rank: 3,
  }
}

/** 種類ごとにまとめて返す。空の言葉なら何も返さない */
export function search(docs: SearchDoc[], query: string, limit = 5): SearchResult[] {
  const terms = searchTerms(query)
  if (terms.length === 0) return []

  return GROUP_ORDER.map((group) => {
    const found = docs
      .filter((d) => d.group === group)
      .map((d) => match(d, terms))
      .filter((m): m is NonNullable<typeof m> => m !== null)
      // 同じ強さなら、もとの順（新しい順）のまま
      .sort((a, b) => a.rank - b.rank)
    return { group, hits: found.slice(0, limit).map((m) => m.hit), total: found.length }
  }).filter((r) => r.total > 0)
}

/** 強調表示のために、文を「当たった所」と「それ以外」に分ける */
export function highlight(text: string, query: string): { text: string; on: boolean }[] {
  const words = [...new Set(searchTerms(query).flatMap(variants))].sort((a, b) => b.length - a.length)
  if (words.length === 0) return [{ text, on: false }]
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(pattern).filter(Boolean).map((part) => ({ text: part, on: words.includes(part.toLowerCase()) }))
}
