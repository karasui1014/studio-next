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
  /** 探した文が丸ごとこれと同じなら出す（「公開済みの曲」）。一部だけの一致では出さない */
  tags?: string[]
  /** 行き先ではなく、その場でコピーするもの */
  copy?: string
  /** 頼みごととして読めたときだけ出すもの（普通の検索では出さない） */
  hidden?: boolean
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

/**
 * 当たり方。
 * - whole … 言葉の頭から当たっている
 * - inner … 長いカタカナ語の途中（「バロック」の中のロック、「スラップ」の中のラップ）。関係が薄いことが多いので後ろに並べる
 */
type Fit = 'whole' | 'inner'

const LATIN = /^[a-z0-9]/
const KATAKANA = /^[ァ-ヶー]+$/

/**
 * 言葉が見つかった場所。text は大文字を残したまま渡す。
 * 英語は、単語の途中（Studio の中の Udio）を当たりにしない。ChatGPT の GPT のような、大文字の切れ目は単語の頭とみなす。
 */
function locate(text: string, term: string): { at: number; fit: Fit } | null {
  const low = text.toLowerCase()
  let inner = -1
  for (const v of variants(term)) {
    for (let at = low.indexOf(v); at >= 0; at = low.indexOf(v, at + 1)) {
      const before = at > 0 ? text[at - 1] : ''
      if (LATIN.test(v)) {
        const start = !/[A-Za-z]/.test(before) || (/[a-z]/.test(before) && /[A-Z]/.test(text[at])) || !/[a-z]/.test(v[0])
        if (start) return { at, fit: 'whole' }
      } else if (KATAKANA.test(v) && /[ァ-ヶー]/.test(before)) {
        if (inner < 0) inner = at
      } else return { at, fit: 'whole' }
    }
  }
  if (inner >= 0) return { at: inner, fit: 'inner' }
  // ひらがなにそろえて探すのは3文字から。
  // 2文字だと「スノ」が「〜ますので」に当たるような、関係のない結果だらけになる
  if (term.length < 3 || LATIN.test(term)) return null
  const at = toHiragana(low).indexOf(toHiragana(term))
  return at < 0 ? null : { at, fit: 'whole' }
}

/** 全角を半角にそろえる。大文字は、言葉の切れ目を見るために残す */
const even = (text: string): string => text.normalize('NFKC')

/**
 * 言葉が全部ふくまれるか。1つずつの一覧を絞り込む画面（ニュースなど）でも、
 * 検索と同じ比べ方（全角・大文字・カタカナ・別の呼び名）にするために使う。
 * 比べ方が画面ごとに違うと、「102件をすべて見る」の先が1件になる。
 */
export function matchesQuery(texts: string[], query: string): boolean {
  const all = even(texts.join('\n'))
  return searchTerms(query).every((t) => locate(all, t) !== null)
}

/** 見つかった所の前後を切り出す */
function excerpt(text: string, term: string): string {
  const flat = even(text).replace(/\s+/g, ' ').trim()
  const start = Math.max(0, (locate(flat, term)?.at ?? 0) - 14)
  const cut = flat.slice(start, start + 70)
  return `${start > 0 ? '…' : ''}${cut}${start + 70 < flat.length ? '…' : ''}`
}

function match(doc: SearchDoc, terms: string[]): { hit: SearchHit; rank: number } | null {
  if (doc.tags?.includes(terms.join('').replace(/(だけ|[をはが])$/, ''))) return { hit: { doc }, rank: 0 }
  const title = even(doc.title)
  const fields = doc.fields.map((f) => even(f.text))
  const everything = [title, even(doc.keywords ?? ''), ...fields].join('\n')
  const found = terms.map((t) => locate(everything, t))
  if (found.some((f) => f === null)) return null
  const far = found.some((f) => f?.fit === 'inner') ? 10 : 0

  // 題名に全部あれば題名の一致。無ければ、題名に無い言葉が見つかった所を見せる
  const missing = terms.find((t) => locate(title, t) === null)
  if (missing === undefined) return { hit: { doc }, rank: far + (title.toLowerCase().startsWith(terms[0]) ? 0 : 1) }
  const places = fields.map((f) => locate(f, missing))
  const whole = places.findIndex((f) => f?.fit === 'whole')
  const i = whole >= 0 ? whole : places.findIndex((f) => f !== null)
  if (i < 0) return { hit: { doc }, rank: far + 2 }
  return {
    hit: { doc, snippet: { label: doc.fields[i].label, text: excerpt(doc.fields[i].text, missing) } },
    rank: far + 3,
  }
}

/** 種類ごとにまとめて返す。空の言葉なら何も返さない */
export function search(docs: SearchDoc[], query: string, limit = 5): SearchResult[] {
  const terms = searchTerms(query)
  if (terms.length === 0) return []

  return GROUP_ORDER.map((group) => {
    const found = docs
      .filter((d) => d.group === group && !d.hidden)
      .map((d) => match(d, terms))
      .filter((m): m is NonNullable<typeof m> => m !== null)
      // 同じ強さなら、もとの順（新しい順）のまま
      .sort((a, b) => a.rank - b.rank)
    return { group, hits: found.slice(0, limit).map((m) => m.hit), total: found.length }
  }).filter((r) => r.total > 0)
}

// ---------------- 文で書かれたとき ----------------

/** これだけでは探す手がかりにならない言葉 */
const FILLER = new Set([
  '曲', '歌', '音楽', '音', '方法', '方', '感', '系', '風', '用', '的', '事', '物', '人', '今', '何', '時', '一番', '自分', '最近', '他', '別', '気', '日',
  'ai', 'bgm', 'bpm', '間違', 'やり方', '使い方', '感じ', 'ツール', 'サイト', 'アプリ', 'バージョン',
  // どの説明文にも出てくる動きの言葉。手がかりにすると「TikTokに出したい」で「書き出し」の画面が出てしまう
  '出し', '作り', '使い', '書い', '入り', '取り', '足し', '消し', '探し', '試し', '直し', '話し', '聞い', '管理', '画面', '文字', '確認', '設定', '機能', '前', '後', '次', '作', '動', '出', '書', '見', '聞', '使', '入', '足',
])
const PARTICLE = /^[はがをにでとのもへやかなみだっ]$/
const HIRAGANA_STOP = /(する|した|して|したい|たい|ください|ほしい|できる|できない|みたいな|みたい|ような|ように|という|って|ついて|どうやって|どう|すれば|どこ|だけど|けれど|なので|とき|ため|っぽい|そんな|こんな|です|ます|でした|ました|ません|ない|ないで|まで|から|だけ|とか|なんか|ちょっと|もっと|とても|すごく|かな|よね|なる|やつ|もの|こと|おすすめ)/

/**
 * 文から、探す手がかりになる言葉を取り出す（「灯台の曲はどこ？」→ 灯台）。
 * 「聞こえる」「下げたい」のような動きの言葉は、関係のない文にいくらでも出てくるので、手がかりにしない。
 */
export function clueWords(query: string): string[] {
  const runs = fold(query).match(/[0-9]+[ァ-ヶー]+|[a-z0-9][a-z0-9.+&#-]*|[ァ-ヶー]+|[一-龠々〆]{2,}|[一-龠々〆]な[いくさ]|[一-龠々〆][ぁ-ゖ]?|[ぁ-ゖー]+/g) ?? []
  const words = runs.map((w) => {
    if (/^[ぁ-ゖー]+$/.test(w)) return w.length >= 3 && !HIRAGANA_STOP.test(w) ? w : ''
    // 「切ない」「切なく」は、これで1つの言葉。「切＋な」と読むと、「「切」で探しました」と切れた言葉が出る
    if (/^[一-龠々〆]な[いくさ]$/.test(w)) return `${w[0]}ない`
    if (!/^[一-龠々〆][ぁ-ゖ]$/.test(w)) return w
    // 「夜の」は 夜。「寂し」「灯り」は、送りがなごと残す。動きの言葉は使わない
    if (PARTICLE.test(w[1])) return w[0]
    return /[しりい]$/.test(w) ? w : ''
  })
  return [...new Set(words)].filter((w) => w && !FILLER.has(w) && (w.length > 1 || /[一-龠]/.test(w))).slice(0, 6)
}

export interface Looked {
  results: SearchResult[]
  /** 文のままでは見つからず、この言葉で探しなおしたとき。画面で必ず伝える */
  clues: string[] | null
  /** 手がかりの言葉のうち、どこにも無くて使わなかったもの */
  unused: string[]
}

/**
 * 「予定を管理したい」のような、したいことを書いた文。行き先が無いとき、探しなおしにニュースを混ぜない。
 * 「〜する予定」と書いてあるだけの記事が並んで、できることがあるように見えていた。
 * 「訴訟を確認したい」のような、知りたいことは、ニュースが答えになるので混ぜる。
 */
const WANTS_TO_DO = /(?<!確認|検索|チェック|理解|勉強|把握|参照)したい(です|んです|んだけど|のですが|な)?[。!?！？]*$/

/**
 * まず書いたとおりに探す。1件も無いときだけ、文を手がかりの言葉に分けて探しなおす。
 * - intents … 頼みごととして読めた行き先（app/searchIntents.ts）。画面の結果の先頭に足す
 * - music … 「結婚式で流す曲」のような、曲の頼み方として読めたとき。探しなおしに、ニュースを混ぜない
 */
export function lookUp(docs: SearchDoc[], query: string, intents: string[] = [], { limit = 5, music = false } = {}): Looked {
  const results = search(docs, query, limit)
  const goals = intents.map((id) => docs.find((d) => d.id === id)).filter((d): d is SearchDoc => d !== undefined)
  const asIs: Looked = { results: goals.length > 0 ? withGoals(results, goals, limit) : results, clues: null, unused: [] }
  if (results.length > 0) return asIs

  const words = clueWords(query)
  if (words.length === 0 || (words.length === 1 && words[0] === fold(query).trim())) return asIs
  // 1文字の漢字（目・声・夜）は、ニュースや図鑑だと「目標」「音声」に当たって関係のない話ばかりになる。作品の中だけで探す
  const vague = words.every((w) => /^[一-龠々〆][ぁ-ゖ]?$/.test(w))
  // 行き先が読めているとき（「灯台の曲はどこ」）は、自分の曲だけを足す
  const pool = docs.filter((d) => (goals.length > 0 ? d.group === 'song' : vague ? d.group === 'song' || d.group === 'prompt' : !(music || WANTS_TO_DO.test(query.trim())) || d.group !== 'news'))
  const count = (w: string) => search(pool, w, 1).reduce((sum, r) => sum + r.total, 0)
  const known = words.map((word) => ({ word, total: count(word) })).filter((w) => w.total > 0)
  if (known.length === 0) return asIs

  // 全部そろう所が無ければ、いちばん珍しい言葉（＝言いたいことに近い言葉）だけで探す
  let clues = known.map((w) => w.word)
  let again = search(pool, clues.join(' '), limit)
  if (again.length === 0) {
    clues = [known.reduce((a, b) => (b.total < a.total ? b : a)).word]
    again = search(pool, clues[0], limit)
  }
  return { results: goals.length > 0 ? withGoals(again, goals, limit) : again, clues, unused: words.filter((w) => !clues.includes(w)) }
}

/** 頼みごとの行き先を、画面・ツールの先頭に足す。題名がそのまま当たったものは、その前に残す */
function withGoals(results: SearchResult[], goals: SearchDoc[], limit: number): SearchResult[] {
  const before = results.find((r) => r.group === 'screen')
  const named = before?.hits.filter((h) => !h.snippet && goals.every((g) => g.id !== h.doc.id)) ?? []
  const total = goals.length + (before ? before.total - before.hits.filter((h) => goals.some((g) => g.id === h.doc.id)).length : 0)
  const screen: SearchResult = {
    group: 'screen', hits: [...goals.map((doc) => ({ doc })), ...named].slice(0, Math.max(limit, goals.length)), total,
  }
  return GROUP_ORDER.flatMap((g) => (g === 'screen' ? [screen] : results.filter((r) => r.group === g)))
}

/** 強調表示のために、文を「当たった所」と「それ以外」に分ける */
export function highlight(text: string, query: string): { text: string; on: boolean }[] {
  const words = [...new Set(searchTerms(query).flatMap(variants))].sort((a, b) => b.length - a.length)
  if (words.length === 0) return [{ text, on: false }]
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  let done = ''
  return text.split(pattern).filter(Boolean).map((part) => {
    const at = done.length
    done += part
    // 英語の単語の途中（Studio の中の Udio）は、探した言葉ではないので光らせない
    const on = words.includes(part.toLowerCase()) && (locate(text.slice(Math.max(0, at - 1), at + part.length), part.toLowerCase()) !== null)
    return { text: part, on }
  })
}
