import { normalize } from './scan'

/**
 * 歌詞の構成を、このツールに要る分だけ読む。
 *
 * いちばん大事な約束：行全体が [ ] で囲まれた行は、知らない言葉でも必ず歌詞から外す。
 * v6.1 は角かっこの指示がよく効くようになり、[Guitar Solo] のような行を書く人が増えた。
 * これを歌詞として数えると、題名の案が「[Guitar Solo」になってしまう。
 */

export type SectionKind = 'intro' | 'verse' | 'pre' | 'chorus' | 'bridge' | 'outro' | 'inst' | 'cue'

export interface LyricSection {
  kind: SectionKind
  /** 見出しの行番号。見出しが無いまとまりは -1 */
  headingLine: number
  lines: string[]
  /** 歌う行が、元の歌詞の何行目か */
  rows: number[]
}

export interface LyricRead {
  source: string
  /** 歌う行だけ（見出し・指示・空行を除く） */
  lines: string[]
  sections: LyricSection[]
  /** [Verse] や「サビ」のような見出しが書かれているか */
  hasHeadings: boolean
  /** くり返し出てくる一行、または一節 */
  hook: string | null
  /** 最初に歌うのがサビか。見出しが無ければ null */
  startsWithChorus: boolean | null
  /** 空白を除いた、歌う部分の文字数 */
  length: number
}

/** 見出しの言葉から、どの部分かを決める。Pre-Chorus を Chorus と読まないよう、先に見る */
function kindOf(label: string): SectionKind {
  const t = normalize(label)
  if (/pre[-\s]?chorus|bメロ/.test(t)) return 'pre'
  if (/post[-\s]?chorus/.test(t)) return 'bridge'
  if (/chorus|hook|refrain|サビ/.test(t)) return 'chorus'
  if (/verse|aメロ/.test(t)) return 'verse'
  if (/bridge|[cd]メロ|ブリッジ/.test(t)) return 'bridge'
  if (/intro|イントロ|前奏/.test(t)) return 'intro'
  if (/outro|ending|^end$|アウトロ|後奏|エンディング/.test(t)) return 'outro'
  if (/solo|instrumental|interlude|間奏|ソロ|break|drop/.test(t)) return 'inst'
  return 'cue'
}

/** かっこ無しで書かれた見出し（「サビ」「Aメロ」「Verse 1」「1番サビ」）。行がそれだけのときに限る */
const BARE_HEADING =
  /^(?:[1-4一二三四]番(?:の)?\s*)?(?:(?:final|last|ラスト|ラス|大|落ち)[-\s]?)?(?:intro|verse|pre[-\s]?chorus|chorus|hook|refrain|bridge|outro|interlude|instrumental|[abcd]メロ|サビ|イントロ|アウトロ|間奏|前奏|後奏|ブリッジ)\s*\d{0,2}\s*:?$/

/** 丸かっこは合いの手（「(ねえ聞いて)」）にも使うので、中が見出しの言葉のときだけ外す */
function headingLabel(line: string): string | null {
  const t = normalize(line).trim()
  const wrapped = /^[[【<〈](.*?)[\]】>〉]$/.exec(t)
  if (wrapped) return wrapped[1].trim()
  const round = /^\((.*)\)$/.exec(t)
  if (round) return BARE_HEADING.test(round[1].trim()) ? round[1].trim() : null
  return BARE_HEADING.test(t) ? t : null
}

/** 行の中に書かれた指示（「[whisper] さよなら」）だけを取り除く */
const stripInline = (line: string) => line.replace(/[[［【][^\]］】]*[\]］】]/g, ' ').trim()

/** くり返しを数えるときの、表記の小さな違いをならす */
const bare = (s: string) => normalize(s).replace(/[\s、。,.!?…・「」『』()ー~〜]+/g, '')

export const trimEndMarks = (s: string) => s.replace(/[、。,.!?！？\s…]+$/g, '')

/** 空白や読点で区切った一節。歌詞の区切りは、たいてい空白で書かれている */
export function phrases(line: string): string[] {
  return line.split(/[\s　、。,!?！？「」]+/).map((p) => p.trim()).filter(Boolean)
}

/** 2回以上出てくるもののうち、いちばん多い（同じなら長い）もの */
function mostRepeated(items: string[]): string | null {
  const count = new Map<string, { text: string; n: number }>()
  for (const text of items) {
    const key = bare(text)
    if (key.length < 3) continue
    const hit = count.get(key)
    if (hit) hit.n += 1
    else count.set(key, { text, n: 1 })
  }
  const repeated = [...count.values()].filter((v) => v.n >= 2)
  repeated.sort((a, b) => b.n - a.n || b.text.length - a.text.length)
  return repeated[0] ? trimEndMarks(repeated[0].text) : null
}

function findHook(lines: string[]): string | null {
  // まず行ごとに数える。一節だけを見ると、「ずっと ずっと そばにいて」が「ずっと」になってしまう
  const line = mostRepeated(lines)
  if (line) {
    // 「きみが好き きみが好き」のように同じ一節だけの行なら、その一節にする
    const parts = phrases(line)
    return parts.length > 1 && new Set(parts).size === 1 ? parts[0] : line
  }
  return mostRepeated(lines.filter((l) => /[ぁ-ん]/.test(l)).flatMap(phrases))
}

export function readLyrics(source: string): LyricRead {
  const sections: LyricSection[] = []
  const lines: string[] = []
  let current: LyricSection | null = null
  let hasHeadings = false

  source.split(/\r?\n/).forEach((row, i) => {
    if (!row.trim()) return
    const label = headingLabel(row)
    if (label !== null) {
      const kind = kindOf(label)
      if (kind === 'cue') return
      hasHeadings = true
      current = { kind, headingLine: i, lines: [], rows: [] }
      sections.push(current)
      return
    }
    const text = stripInline(row)
    if (!text) return
    lines.push(text)
    if (!current) {
      current = { kind: 'verse', headingLine: -1, lines: [], rows: [] }
      sections.push(current)
    }
    current.lines.push(text)
    current.rows.push(i)
  })

  const firstSung = sections.find((s) => s.lines.length > 0)
  return {
    source, lines, sections, hasHeadings,
    hook: findHook(lines),
    startsWithChorus: hasHeadings && firstSung ? firstSung.kind === 'chorus' : null,
    length: lines.join('').replace(/\s/g, '').length,
  }
}

/**
 * 見出しの無い歌詞に、見出しの案を付ける。歌詞そのものは一字も変えない。
 * 空行で分かれたまとまりを見て、くり返すまとまりをサビ、無ければ順番から推定する。
 */
export function suggestHeadings(source: string): string | null {
  const blocks: string[][] = []
  let now: string[] = []
  for (const row of source.split(/\r?\n/)) {
    if (row.trim()) now.push(row)
    else if (now.length) { blocks.push(now); now = [] }
  }
  if (now.length) blocks.push(now)
  if (blocks.length < 2) return null

  const keys = blocks.map((b) => b.map(bare))
  const same = (a: string[], b: string[]) =>
    a.filter((l) => b.includes(l)).length / Math.max(a.length, b.length) >= 0.5
  let chorus = keys.map((k, i) => keys.some((o, j) => i !== j && same(k, o)))
  if (!chorus.some(Boolean)) {
    // くり返しが無いとき。2つなら後ろ、3つ以上なら3つ目ごとをサビの候補にする
    chorus = blocks.map((_, i) => (blocks.length === 2 ? i === 1 : i % 3 === 2))
  }
  let verse = 0
  return blocks.map((b, i) => {
    let tag: string
    if (chorus[i]) tag = 'Chorus'
    else if (i > 0 && !chorus[i - 1] && chorus[i + 1]) tag = 'Pre-Chorus'
    else if (verse >= 2) tag = 'Bridge'
    else { verse += 1; tag = `Verse ${verse}` }
    return `[${tag}]\n${b.join('\n')}`
  }).join('\n\n')
}

/** 歌詞の見出しに足す、短い指示 */
export interface Cue {
  /** beforeLast＝最後のサビの直前。サビそのものに書くと、いちばん盛り上げたい所が静かになってしまう */
  kind: 'intro' | 'verse' | 'pre' | 'chorus' | 'bridge' | 'inst' | 'outro' | 'beforeLast'
  /** first＝1つ目だけ（1番）／second＝2つ目だけ（2番）／last＝いちばん後ろの1か所だけ */
  where: 'all' | 'first' | 'second' | 'last'
  add: string
  why: string
}

const TAG: Record<Cue['kind'], string> = {
  intro: 'Intro', verse: 'Verse', pre: 'Pre-Chorus', chorus: 'Chorus', bridge: 'Bridge', inst: 'Instrumental Break', outro: 'Outro', beforeLast: 'Breakdown',
}
/** 見本に書く見出しの名前 */
export const tagOf = (c: Cue) => (c.kind === 'chorus' && c.where === 'last' ? 'Final Chorus'
  : ['verse', 'pre', 'chorus'].includes(c.kind) && (c.where === 'first' || c.where === 'second')
    ? `${TAG[c.kind]} ${c.where === 'first' ? 1 : 2}` : TAG[c.kind])

/** 指示の行の使い方。最後のサビの前に置くものは、見出しと入れ替えると、サビが無くなってしまう */
export function cueGuide(lines: readonly string[]): string {
  const before = lines.filter((l) => l.startsWith(`[${TAG.beforeLast} |`))
  const swap = before.length < lines.length ? '歌詞の、その部分の見出しと入れ替えて使います。' : ''
  const add = before.length > 0 ? `${before.join('、')} は、入れ替えずに、最後のサビの見出しのすぐ上に1行足してください。` : ''
  return `${swap}${add}角かっこの中は歌われない指示です。`
}

/** 番号で選ぶときに見る見出し。サビ始まりの曲では、頭のサビは「1番のサビ」に数えない */
function numbered(sections: readonly LyricSection[], kind: SectionKind): LyricSection[] {
  const verse = sections.findIndex((s) => s.kind === 'verse')
  return sections.filter((s, i) => s.kind === kind && (kind === 'verse' || i > verse))
}

/**
 * 歌詞の見出しに指示を書き足した形を作る。歌う行には触らない。
 * サビの手前の見出しが無い歌詞では、サビ前の2行の上に見出しを1つ足す。
 * イントロとアウトロの見出しは、書かない人が多いので、無ければいちばん上・いちばん下に足す。
 */
export function applyCues(source: string, cues: readonly Cue[]): { text: string; used: string[]; unplaced: Cue[] } {
  const rows = source.split(/\r?\n/)
  const { sections } = readLyrics(source)
  const used: string[] = []
  const unplaced: Cue[] = []
  const inserts = new Map<number, string>()
  let head = ''
  let foot = ''
  for (const cue of cues) {
    if (cue.kind === 'beforeLast') {
      const at = [...sections].reverse().find((s) => s.kind === 'chorus' && s.headingLine >= 0)?.headingLine
      if (at === undefined) { unplaced.push(cue); continue }
      let above = at - 1
      while (above >= 0 && !rows[above].trim()) above -= 1
      const old = above >= 0 && /^\[Breakdown\b/i.test(rows[above].trim())
      if (old && rows[above].toLowerCase().includes(cue.add.toLowerCase())) continue
      // 歌う行は動かさず、最後のサビの見出しのすぐ上に、1行だけ足す
      if (old) rows[above] = `${rows[above].trim().slice(0, -1)} | ${cue.add}]`
      else inserts.set(at, `[Breakdown | ${cue.add}]\n`)
      used.push(cue.add)
      continue
    }
    const which = cue.where === 'first' || cue.where === 'second'
    const hits = (which ? numbered(sections, cue.kind) : sections.filter((s) => s.kind === cue.kind)).filter((s) => s.headingLine >= 0)
    const picked = cue.where === 'all' ? hits : cue.where === 'last' ? hits.slice(-1) : cue.where === 'second' ? hits.slice(1, 2) : hits.slice(0, 1)
    let added = false
    if (picked.length === 0 && cue.kind === 'pre') {
      const goals = which ? numbered(sections, 'chorus') : []
      const goal = cue.where === 'second' ? goals[1] : goals[0]
      sections.forEach((s, i) => {
        const before = sections[i - 1]
        if (which && s !== goal) return
        // 手前が短いと、Aメロまで静かになってしまうので足さない
        if (s.kind !== 'chorus' || before?.kind !== 'verse' || before.rows.length < 4) return
        const row = before.rows[before.rows.length - 2]
        const old = inserts.get(row)
        inserts.set(row, old ? `${old.slice(0, -1)} | ${cue.add}]` : `[Pre-Chorus | ${cue.add}]`)
        added = true
      })
      if (added) used.push(cue.add)
    }
    let done = picked.length > 0 || added
    if (!done && cue.kind === 'intro') { head = head ? `${head.slice(0, -1)} | ${cue.add}]` : `[Intro | ${cue.add}]`; done = true; used.push(cue.add) }
    if (!done && cue.kind === 'outro') { foot = foot ? `${foot.slice(0, -1)} | ${cue.add}]` : `[Outro | ${cue.add}]`; done = true; used.push(cue.add) }
    if (!done) unplaced.push(cue)
    for (const s of picked) {
      const row = rows[s.headingLine].trim()
      if (row.toLowerCase().includes(cue.add.toLowerCase())) continue
      rows[s.headingLine] = /[\]］】]$/.test(row)
        ? `${row.slice(0, -1)} | ${cue.add}${row.slice(-1)}`
        : `[${row.replace(/^[（(<〈]|[）)>〉:：]$/g, '')} | ${cue.add}]`
      used.push(cue.add)
    }
  }
  const body = rows.map((r, i) => (inserts.has(i) ? `${inserts.get(i)}\n${r}` : r)).join('\n')
  const text = [head, body, foot && `${/\n\s*$/.test(body) ? '' : '\n'}${foot}`].filter(Boolean).join('\n')
  return { text, used, unplaced }
}

/** 歌詞が無いときに見せる、書き方の見本。同じ部分への指示は1行にまとめる */
export function cueLines(cues: readonly Cue[]): string[] {
  const byTag = new Map<string, string[]>()
  for (const c of cues) {
    const name = tagOf(c)
    byTag.set(name, [...(byTag.get(name) ?? []), c.add])
  }
  return [...byTag].map(([name, adds]) => `[${name} | ${adds.join(' | ')}]`)
}
