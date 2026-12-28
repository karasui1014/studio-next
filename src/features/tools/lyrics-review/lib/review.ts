import { compareSections, type SectionComparison } from './compare'
import type { WorkLine } from './document'
import { groupMisreads, type MisreadGroup } from './misreadGroups'
import { groupRhymes, readLine, type LineReading, type ReadingOverrides } from './reading'
import { planSplit, type SplitPlan } from './split'
import { parseLyricsStructure, type LineType, type ParsedSection, type ParsedStructure } from './structure'
import { structureNotes, type StructureNote } from './tags'
import { barsPerLine, isRapGenre, lineLimit, parseBpm } from './tempo'
import { splitPhrases, type ReviewInput } from './types'
import {
  findFirstPersons, findRepeatedWords, findSecondPersons, type PersonUse, type RepeatedWord, type WordLine,
} from './words'

/**
 * 歌詞レビューの本体。
 *
 * 「言い換えを書いてくれる道具」ではなく「数えて確かめる道具」。
 * 乱数も通信も使わず、同じ歌詞・同じ読みなら必ず同じ答えを返す。
 */

export interface LongLine {
  index: number
  mora: number
  /** limit … 目安の拍数より長い ／ stands-out … まわりの行より目立って長い */
  why: 'limit' | 'stands-out'
  /** くらべた相手（目安の拍数か、まわりの行のまんなかの拍数） */
  than: number
  plan: SplitPlan | null
  /** 同じ歌詞の行（自分をふくむ） */
  same: number[]
}

export interface RhymeMark {
  /** まとまりの中で、同じ響きの行に同じ番号を付ける（色分けに使う） */
  group: number
  label: string
  kind: 'vowel' | 'same-word'
}

export interface RhymeSummary {
  label: string
  kind: 'vowel' | 'same-word'
  /** まとまりの中の何行目か（1から） */
  numbers: number[]
  /** 行末のかな */
  tails: string[]
}

export interface LineView {
  index: number
  text: string
  type: LineType
  reading: LineReading | null
  mora: number
  /** どのまとまりの何行目か（1から）。見出しや空行は0 */
  section: number
  number: number
  rhyme: RhymeMark | null
  long: LongLine | null
  /** 残したい表現をふくむ行。直す候補を出さない */
  kept: boolean
}

export interface SectionView extends ParsedSection {
  lines: number[]
  rhymes: RhymeSummary[]
  /** 前に同じ歌詞のまとまりがあれば、その名前 */
  sameAs: string | null
}

export interface FirstStep {
  title: string
  text: string
  /** 画面のどこを見ればよいか */
  goto: 'lines' | 'compare' | 'misread' | 'notes-length' | 'notes-structure' | 'notes-words' | null
}

export interface LyricsReview {
  structure: ParsedStructure
  lines: LineView[]
  sections: SectionView[]
  comparisons: SectionComparison[]
  /** 2拍以上ずれている行の数 */
  diffCount: number
  misreads: MisreadGroup[]
  long: LongLine[]
  limit: number
  rap: boolean
  repeated: RepeatedWord[]
  firstPersons: PersonUse[]
  secondPersons: PersonUse[]
  avoid: { word: string; lines: number[] }[]
  title: { word: string; lines: number[]; inChorus: boolean } | null
  notes: StructureNote[]
  sungCount: number
  guessCount: number
  /** 読みが分からず、仮の拍数で数えた語の数 */
  unknownCount: number
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** 韻は近い行どうしでくらべる。空行で区切り、長いまとまりは8行ごとに分ける */
function rhymeBlocks(lines: readonly LineView[]): LineView[][] {
  const blocks: LineView[][] = []
  let last = -2
  for (const line of lines) {
    const current = blocks[blocks.length - 1]
    if (!current || line.index !== last + 1 || current.length >= 8) blocks.push([line])
    else current.push(line)
    last = line.index
  }
  return blocks
}

export function reviewLyrics(work: readonly WorkLine[], input: ReviewInput, overrides: ReadingOverrides = {}): LyricsReview {
  const structure = parseLyricsStructure(work.map((l) => l.text).join('\n'))
  const keep = splitPhrases(input.keepPhrases)
  const rapGenre = isRapGenre(input.genre)

  const lines: LineView[] = structure.info.map((info, index) => {
    const reading = info.type === 'lyric' ? readLine(info.sung, overrides) : null
    const text = work[index].text
    return {
      index, text, type: info.type, reading, mora: reading?.mora ?? 0, section: -1, number: 0,
      rhyme: null, long: null, kept: keep.some((k) => text.includes(k)),
    }
  })

  // 「♪」や「…」だけの行のように、歌う音の無い行は数えない
  const seen = new Map<string, string>()
  const sections: SectionView[] = structure.sections.map((section, s) => {
    const own = lines.slice(section.startLine, section.endLine + 1).filter((l) => l.type === 'lyric' && l.mora > 0)
    own.forEach((line, i) => { line.section = s; line.number = i + 1 })
    const body = own.map((l) => l.text.trim()).join('\n')
    const sameAs = own.length > 0 ? seen.get(body) ?? null : null
    if (own.length > 0 && !seen.has(body)) seen.set(body, section.name)

    const rhymes: RhymeSummary[] = []
    for (const block of rhymeBlocks(own)) {
      for (const group of groupRhymes(block.map((l) => l.reading!))) {
        const members = group.lines.map((i) => block[i])
        const mark: RhymeMark = { group: rhymes.length, label: group.label, kind: group.kind }
        members.forEach((l) => { l.rhyme = mark })
        rhymes.push({ label: group.label, kind: group.kind, numbers: members.map((l) => l.number), tails: group.tails })
      }
    }
    return { ...section, lines: own.map((l) => l.index), rhymes, sameAs }
  })

  const sung = lines.filter((l) => l.number > 0)
  const sameLines = (line: LineView) => sung.filter((l) => l.text === line.text).map((l) => l.index)

  // ---------- 長すぎる行 ----------
  const long: LongLine[] = []
  for (const line of sung) {
    const section = sections[line.section]
    const limit = lineLimit(input.bpm, rapGenre || section.rap, input.bars)
    const others = section.lines.filter((i) => i !== line.index).map((i) => lines[i].mora)
    const usual = others.length >= 2 ? median(others) : 0
    const why = line.mora > limit ? 'limit' : usual > 0 && line.mora >= usual * 1.6 && line.mora >= usual + 6 ? 'stands-out' : null
    if (!why) continue
    const same = sameLines(line)
    line.long = {
      index: line.index, mora: line.mora, why, than: why === 'limit' ? limit : Math.round(usual),
      plan: line.kept ? null : planSplit(line.text, line.reading!), same,
    }
    // くり返しのサビは、1枚にまとめて知らせる
    if (same[0] === line.index) long.push(line.long)
  }

  // ---------- くらべる・確かめる ----------
  const comparisons = compareSections(sections, (s) => sections[s].lines.map((i) => ({ index: i, text: lines[i].text, mora: lines[i].mora })))
  const misreads = groupMisreads(sung.filter((l) => !l.kept).map((l) => ({ index: l.index, reading: l.reading! })))
  const words: WordLine[] = sung.map((l) => ({ index: l.index, text: structure.info[l.index].sung, reading: l.reading! }))
  const has = (word: string) => words.filter((l) => l.text.includes(word)).map((l) => l.index)
  const title = input.title.trim()
  const titleLines = title ? words.filter((l) => l.text.toLowerCase().includes(title.toLowerCase())).map((l) => l.index) : []

  return {
    structure, lines, sections, comparisons,
    diffCount: comparisons.reduce((n, c) => n + c.diffs.length, 0),
    misreads, long,
    limit: lineLimit(input.bpm, rapGenre, input.bars), rap: rapGenre,
    repeated: findRepeatedWords(words).filter((r) => !keep.some((k) => k.includes(r.word))).slice(0, 5),
    firstPersons: findFirstPersons(words),
    secondPersons: findSecondPersons(words),
    avoid: splitPhrases(input.avoidWords).map((word) => ({ word, lines: has(word) })),
    title: title ? { word: title, lines: titleLines, inChorus: titleLines.some((i) => sections[lines[i].section].kind === 'chorus') } : null,
    notes: structureNotes(structure),
    sungCount: sung.length,
    guessCount: sung.reduce((n, l) => n + l.reading!.tokens.filter((t) => t.source === 'guess' && !t.unknown && t.kind !== 'english').length, 0),
    unknownCount: sung.reduce((n, l) => n + l.reading!.tokens.filter((t) => t.unknown).length, 0),
  }
}

/** 「Verse 1の3行目」 */
export function placeOf(review: LyricsReview, index: number): string {
  const line = review.lines[index]
  if (!line) return ''
  if (line.number > 0) return `${review.sections[line.section].name}の${line.number}行目`
  return line.type === 'blank' ? '空行' : `「${line.text.trim()}」の行`
}

/** 「サビ（1回目）の1行目 ほか3か所」 */
export function placesOf(review: LyricsReview, indexes: readonly number[]): string {
  if (indexes.length === 0) return ''
  const first = placeOf(review, indexes[0])
  return indexes.length > 1 ? `${first} ほか${indexes.length - 1}か所` : first
}

/** ふだんは隠しておく語と、「合っている」と答えた語を外した、確かめたい語 */
export function openMisreads(review: LyricsReview, confirmed: readonly string[]): MisreadGroup[] {
  return review.misreads.filter((m) => !m.seldom && !confirmed.includes(m.key))
}

export function longReason(line: LongLine, input: Pick<ReviewInput, 'bpm' | 'bars'>, rap: boolean): string {
  if (line.why === 'stands-out') return `同じまとまりのほかの行は${line.than}拍前後です。この行だけ早口になるかもしれません。`
  const bpm = parseBpm(input.bpm)
  return bpm
    ? `BPM${bpm}で1行を${barsPerLine(input.bpm, input.bars)}小節に入れるときの目安は、${rap ? 'ラップで' : ''}${line.than}拍くらいです。`
    : `1行の目安は${line.than}拍くらいです（テンポで変わります。BPMを入れると、曲に合わせて数え直します）。`
}

/** 「まずここから」。いちばん効きそうなものを1つだけ選ぶ */
export function firstStep(review: LyricsReview, confirmed: readonly string[]): FirstStep {
  const broken = review.notes.find((n) => n.id === 'broken')
  if (broken) {
    return { title: '角かっこを閉じる', text: `${placeOf(review, broken.lines[0])}で、かっこの片方が抜けています。指示が歌われないよう、先にここを直すのがおすすめです。`, goto: 'notes-structure' }
  }
  const diffs = review.comparisons.flatMap((c) => c.diffs.map((d) => ({ c, d })))
  const widest = diffs.reduce<(typeof diffs)[number] | null>((a, b) => (!a || Math.abs(b.d.diff) > Math.abs(a.d.diff) ? b : a), null)
  const compareStep = (): FirstStep => {
    const { c, d } = widest!
    const base = review.sections[c.base].name
    const other = review.sections[c.other].name
    return {
      title: `${other}の${d.number}行目をそろえる`,
      text: `「${review.lines[d.other].text.trim()}」は${d.otherMora}拍、${base}の同じ行は${d.baseMora}拍です。同じメロディーで歌うなら、${Math.abs(d.diff)}拍の${d.diff > 0 ? '字余り' : '字足らず'}になります。`,
      goto: 'compare',
    }
  }
  if (widest && Math.abs(widest.d.diff) >= 4) return compareStep()
  if (review.long.length > 0) {
    const line = [...review.long].sort((a, b) => b.mora / b.than - a.mora / a.than)[0]
    // 選ぶのは「まわりや目安とくらべて、いちばん長い行」。拍の数がいちばん多いとは限らないので、題を分ける
    const longest = review.lines.every((l) => l.mora <= line.mora)
    return {
      title: longest ? 'いちばん長い行を歌ってみる' : line.why === 'stands-out' ? 'まわりより長い行を歌ってみる' : '目安より長い行を歌ってみる',
      text: `${placeOf(review, line.index)}「${review.lines[line.index].text.trim()}」が${line.mora}拍です。声に出してみて、息が続かなければ分けるか、短くします。`,
      goto: 'notes-length',
    }
  }
  const words = openMisreads(review, confirmed)
  if (words.length > 0 && !(widest && Math.abs(widest.d.diff) >= 3)) {
    const unread = words.filter((w) => w.reason === 'unknown')
    if (unread.length > 0) {
      return { title: '読みを書きそえる', text: `${unread.slice(0, 3).map((w) => `「${w.surface}」`).join('')}${unread.length > 3 ? 'など' : ''}は、このツールでは読みが分かりません。いまの拍数は仮の数なので、読みを書いて数え直してください。`, goto: 'misread' }
    }
    const names = [...new Set(words.map((w) => w.surface))].slice(0, 3).map((w) => `「${w}」`).join('')
    return { title: '読みを確かめる', text: `${names}${words.length > 3 ? 'など' : ''}は、音楽AIが違う読みで歌うかもしれない語です。思っている読みと合っているか見てください。`, goto: 'misread' }
  }
  if (widest) return compareStep()
  if (review.repeated.length > 0) {
    const top = review.repeated[0]
    return { title: 'くり返しの多い語を見る', text: `「${top.word}」が${top.lines.length}行に出てきます。わざとなら、そのままで大丈夫です。`, goto: 'notes-words' }
  }
  return { title: '行ごとの読みを眺める', text: '数えて分かる引っかかりは見つかりませんでした。読みがまちがっていないかだけ、下の一覧で確かめてください。', goto: 'lines' }
}
