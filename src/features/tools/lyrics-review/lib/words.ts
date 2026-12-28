import type { LineReading } from './reading'

/**
 * 言葉の使い方について「どこに何回あるか」を数える。
 *
 * ■ 言い換えは出さない
 * 以前は「光」を別の言葉に置きかえ、「光ってる海」を読めない文にしていた。
 * 言い換えは書き手の仕事。ここは、気づきにくい事実を見せるだけにする。
 */
export interface WordLine {
  /** いまの並びの行番号 */
  index: number
  text: string
  reading: LineReading
}

export interface RepeatedWord {
  word: string
  /** 出てくる行（同じ歌詞の行は、最初の1つだけ） */
  lines: number[]
}

/** どの歌にも出てくる語。数えても気づきにならない */
const COMMON = new Set('僕 俺 私 君 人 今 何 誰 時 日 中 前 後 上 下 方 事 物 所 間 一 二 一人 二人 今日 明日 昨日 自分 全部 全て 達 様'.split(' '))
const COMMON_STEMS = new Set('行 来 出 見 言 思 為 居 有 無 良 会'.split(' '))

/** 動詞・形容詞は「光って・光る」をまとめ、「光」（名詞）とは分ける。「安心」と「心」も別の語になる */
function wordKey(token: LineReading['tokens'][number]): { key: string; show: string } | null {
  const { kind, surface, stem } = token
  if (kind === 'word' && !COMMON.has(surface)) return { key: `w:${surface}`, show: surface }
  if (kind === 'verb' && stem && !COMMON_STEMS.has(stem.surface[0])) return { key: `v:${stem.surface}`, show: surface }
  // ラララ のような掛け声は数えない
  if (kind === 'kana' && /^[ァ-ヺー]{3,}$/.test(surface) && !/^(.{1,2})\1+ー*$/.test(surface)) return { key: `k:${surface}`, show: surface }
  if (kind === 'english' && surface.length > 3) return { key: `e:${surface.toLowerCase()}`, show: surface }
  return null
}

function uniqueLines(lines: readonly WordLine[]): WordLine[] {
  const seen = new Set<string>()
  return lines.filter((l) => {
    const key = l.text.replace(/[\s、。,.!?！？]/g, '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** くり返しの多い語。同じ歌詞の行（サビのくり返し）は1回と数える */
export function findRepeatedWords(lines: readonly WordLine[]): RepeatedWord[] {
  const unique = uniqueLines(lines)
  const found = new Map<string, { shows: Set<string>; lines: number[] }>()
  for (const line of unique) {
    for (const token of line.reading.tokens) {
      const word = wordKey(token)
      if (!word) continue
      const entry = found.get(word.key) ?? { shows: new Set<string>(), lines: [] }
      entry.shows.add(word.show)
      if (!entry.lines.includes(line.index)) entry.lines.push(line.index)
      found.set(word.key, entry)
    }
  }
  // 長い歌ほど、同じ語が何度か出るのは自然
  const least = Math.max(4, Math.ceil(unique.length * 0.15))
  return [...found.values()]
    .filter((e) => e.lines.length >= least)
    .sort((a, b) => b.lines.length - a.lines.length || a.lines[0] - b.lines[0])
    .map((e) => ({ word: [...e.shows].slice(0, 3).join('・'), lines: e.lines }))
}

export interface PersonUse {
  /** 「僕」のような代表の書き方 */
  person: string
  /** 実際に使われていた書き方 */
  spellings: string[]
  lines: number[]
}

const FIRST: [string, RegExp][] = [
  ['僕', /僕|ぼく/g], ['俺', /俺|おれ/g], ['私', /私|わたくし|わたし/g], ['あたし', /あたし/g],
]
const SECOND: [string, RegExp][] = [
  ['君', /君|きみ/g], ['あなた', /貴方|貴女|あなた/g], ['お前', /お前|おまえ/g], ['あんた', /あんた/g],
]

const isKanjiChar = (ch: string): boolean => /[一-鿿]/.test(ch)

/**
 * その位置の字が、人を指す言葉として立っているか。
 * 「たおれて」の「おれ」や「私立」を拾わないよう、前後まで見る。
 */
function standsAlone(text: string, at: number, word: string): boolean {
  const prev = text[at - 1] ?? ''
  const rest = text.slice(at + word.length)
  const next = rest[0] ?? ''
  if (/^[一-鿿]$/.test(word)) {
    // 「諸君」「公僕」「私立」は数えない。「今君に」「僕達」は数える
    if (isKanjiChar(prev) && !'今又只'.includes(prev)) return false
    return !isKanjiChar(next) || '達等'.includes(next)
  }
  // かなで書いたものは、語の頭にあって、すぐ後ろが助詞のときだけ
  const head = prev === '' || /[\s、。，,!！?？「『（(…・ー〜~]/.test(prev) || isKanjiChar(prev)
  return head && (rest === '' || /^(?:[\s、。，,!！?？」』）)…]|は|が|の|を|に|も|と|へ|で(?!き)|だけ|たち|達|ら(?![ぁ-ん])|なら|なんか|より|から|まで|って)/.test(rest))
}

function findPersons(lines: readonly WordLine[], table: [string, RegExp][]): PersonUse[] {
  return table.flatMap(([person, re]) => {
    const spellings = new Set<string>()
    const at: number[] = []
    for (const line of lines) {
      for (const hit of line.text.matchAll(re)) {
        if (!standsAlone(line.text, hit.index, hit[0])) continue
        spellings.add(hit[0])
        if (!at.includes(line.index)) at.push(line.index)
      }
    }
    return at.length > 0 ? [{ person, spellings: [...spellings], lines: at }] : []
  })
}

/** 自分を指す言葉。僕とぼく、私とわたしは同じ人とみなす */
export const findFirstPersons = (lines: readonly WordLine[]): PersonUse[] => findPersons(lines, FIRST)
/** 相手を指す言葉 */
export const findSecondPersons = (lines: readonly WordLine[]): PersonUse[] => findPersons(lines, SECOND)
