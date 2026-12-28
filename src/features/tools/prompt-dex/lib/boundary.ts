import { falseFriendsOf, KANA_PARTS, KANA_WORDS, KANJI_KEEPS } from './synonyms'
import { squash } from './text'

/**
 * 「語の途中で切って読まない」ための見張り。
 *
 * 検索では、ひらがなをカタカナにそろえて比べる（squash）。便利な反面、文字の並びが同じだけで当たってしまい、
 * スラップ→ラップ、バロック→ロック、さびしい→サビ、彼女→女 のような取り違えが起きていた。
 * そろえる前の文字の種類（カタカナ・ひらがな・漢字）を覚えておき、当たった場所の両端が語の切れ目かを調べる。
 */

type Script = 'kata' | 'hira' | 'kanji' | 'latin' | 'other'

export interface Mapped {
  /** 比べるための形（squash と同じ） */
  text: string
  /** text と同じ長さで、かなをそろえる前の形。打ち消しや助詞を読むのに使う */
  plain: string
  /** もとの文（全角半角だけそろえたもの）と、その中での位置。画面に出す言葉を切り出すのに使う */
  source: string
  at: number[]
  script: Script[]
  /** この文字の前に、空白や記号があった */
  gap: boolean[]
  /** カタカナの続きの中の、語の切れ目 */
  cut: boolean[]
}

function scriptOf(c: string, before: Script | undefined): Script {
  if (c === 'ー') return before === 'hira' ? 'hira' : 'kata'
  if (/[ァ-ヺ]/.test(c)) return 'kata'
  if (/[ぁ-ゖ]/.test(c)) return 'hira'
  if (/[一-龠々]/.test(c)) return 'kanji'
  if (/[a-z0-9]/.test(c)) return 'latin'
  return 'other'
}

/**
 * カタカナの続きを、知っている言葉だけで分けられるときの切れ目。
 * 「アコースティックギター」は分けられるが、「データベース」「ポップコーン」は知らない言葉が残るので分けない。
 */
function kanaCuts(run: string): boolean[] {
  const size = run.length
  const head = [true, ...Array<boolean>(size).fill(false)]
  const tail = [...Array<boolean>(size).fill(false), true]
  for (let end = 1; end <= size; end++)
    for (let start = 0; start < end && !head[end]; start++) if (head[start] && KANA_PARTS.has(run.slice(start, end))) head[end] = true
  for (let start = size - 1; start >= 0; start--)
    for (let end = start + 1; end <= size && !tail[start]; end++) if (tail[end] && KANA_PARTS.has(run.slice(start, end))) tail[start] = true
  return head.map((ok, i) => ok && tail[i])
}

export function mapText(raw: string): Mapped {
  const source = raw.normalize('NFKC')
  const m: Mapped = { text: '', plain: '', source, at: [], script: [], gap: [], cut: [] }
  let gap = true
  for (let i = 0; i < source.length; i++) {
    const c = squash(source[i])
    if (!c) { gap = true; continue }
    const lower = source[i].toLowerCase()
    m.text += c
    m.plain += lower.length === c.length ? lower : c
    for (let n = 0; n < c.length; n++) {
      m.at.push(i)
      m.script.push(scriptOf(source[i].toLowerCase(), m.gap.length > 0 && !gap ? m.script[m.script.length - 1] : undefined))
      m.gap.push(gap)
      m.cut.push(false)
      gap = false
    }
  }
  for (let from = 0; from < m.text.length; from++) {
    if (m.script[from] !== 'kata') continue
    let to = from + 1
    while (to < m.text.length && m.script[to] === 'kata' && !m.gap[to]) to++
    kanaCuts(m.text.slice(from, to)).forEach((ok, i) => { if (ok && from + i < m.text.length) m.cut[from + i] = true })
    from = to - 1
  }
  return m
}

/** もとの文から、その場所の言葉を切り出す */
export const sliceOf = (m: Mapped, from: number, to: number) => m.source.slice(m.at[from], m.at[to - 1] + 1)

/** ひらがなの短い言葉は、助詞のとなりにあるときだけ語とみなす（「あきらめない」の「あき」を拾わない） */
const BEFORE = /[のなでにがはもとをや]/
const AFTER = /[のなにはがをでともやっだ]/
const SHORT = 3

function keepsMeaning(m: Mapped, at: number): boolean {
  const keeps = KANJI_KEEPS[m.text[at]]
  const near = (i: number) => m.script[i] === 'kanji'
  const before = at > 0 && !m.gap[at] && (near(at - 1) || (m.script[at - 1] === 'latin' && /\d/.test(m.text[at - 1])))
  const after = at + 1 < m.text.length && !m.gap[at + 1] && near(at + 1)
  if (!keeps || (!before && !after)) return true
  return keeps.some((word) => {
    for (let i = word.indexOf(m.text[at]); i >= 0; i = word.indexOf(m.text[at], i + 1)) if (at >= i && m.text.startsWith(word, at - i)) return true
    return false
  })
}

/** from〜to が、ひとまとまりの言葉として読めるか */
export function fits(m: Mapped, from: number, to: number): boolean {
  const { script, gap, cut, plain, text } = m
  const word = text.slice(from, to)
  const head = from === 0 || gap[from] || script[from - 1] === 'other'
  const tail = to >= text.length || gap[to] || script[to] === 'other'

  if (!head && script[from] === 'kata' && script[from - 1] === 'kata' && !cut[from]) return false
  if (!tail && script[to - 1] === 'kata' && script[to] === 'kata' && !cut[to]) return false

  if (to - from <= SHORT && script.slice(from, to).every((s) => s === 'hira')) {
    // もとがカタカナの言葉は、文の途中のひらがなからは拾わない（「ピアノがないと」の「ナイト」）
    if (!head && (KANA_WORDS.has(word) || (script[from - 1] !== 'kata' && !BEFORE.test(plain[from - 1])))) return false
    if (!tail && script[to] === 'hira' && !AFTER.test(plain[to])) return false
  }
  if (to - from === 1 && script[from] === 'kanji' && !keepsMeaning(m, from)) return false

  // 「青春」の「春」、「ライブハウス」の「ハウス」のように、別の言葉の一部だと分かっているもの
  return !falseFriendsOf(word).some((wrong) => {
    for (let i = wrong.indexOf(word); i >= 0; i = wrong.indexOf(word, i + 1)) if (from >= i && text.startsWith(wrong, from - i)) return true
    return false
  })
}

/** 語の途中ではない所に、その言葉があるか。word は squash した形 */
export function hasWord(m: Mapped, word: string): boolean {
  for (let at = m.text.indexOf(word); at >= 0; at = m.text.indexOf(word, at + 1)) if (fits(m, at, at + word.length)) return true
  return false
}
