/**
 * 歌詞の構成（どこがサビで、どこが見出しや指示か）を読み取る。
 *
 * ■ いちばん大事な約束
 * 角かっこだけの行は、知らない言葉でも必ず「指示」として扱い、歌詞として数えない・直さない。
 * 以前は [Verse 1: male rap] を歌詞とみなして、中の「1」を漢字に直す提案まで出していた。
 */

/** くらべるときの種類。Verse と Aメロ、Bメロと Pre-Chorus は同じ役目として扱う */
export type SectionKind = 'intro' | 'verse' | 'pre' | 'chorus' | 'post' | 'bridge' | 'outro' | 'inst' | 'other'

export interface Heading {
  /** 番号を外した呼び名（'Verse'・'サビ'） */
  base: string
  /** 画面に出す呼び名（'Verse 1'・'サビ 2'） */
  label: string
  kind: SectionKind
  /** 「1番」「Verse 2」の番号。無ければ null */
  num: number | null
  /** 見出しと一緒に書かれた指示（[Verse 1: soft female vocal] の後ろ側） */
  direction: string
  /** [Chorus] のように、半角の角かっこで、英語で書かれているか */
  standard: boolean
  /** [ ] や【 】で囲まれているか */
  wrapped: boolean
  rap: boolean
}

export type LineType = 'blank' | 'heading' | 'direction' | 'lyric'

export interface LineInfo {
  type: LineType
  heading: Heading | null
  /**
   * 歌うところだけを残した行。[ ] の中は、同じ長さの空白に置きかえてある。
   * 長さを変えないのは、読みの位置がもとの行と合うようにするため。
   */
  sung: string
  /** かっこの片方が無い */
  broken: boolean
}

export interface ParsedSection {
  label: string
  /** 同じ名前がくり返すときは「サビ（2回目）」のように区別した名前 */
  name: string
  kind: SectionKind
  num: number | null
  rawHeading: string | null
  headingLine: number | null
  /** 本文の開始行（0から。見出しはふくまない） */
  startLine: number
  /** 本文の終了行（0から。この行をふくむ） */
  endLine: number
  estimated: boolean
  rap: boolean
}

export interface ParsedStructure {
  lines: string[]
  info: LineInfo[]
  sections: ParsedSection[]
  /** 歌詞に見出しが1つ以上書かれていたか */
  explicit: boolean
  headingLineIndexes: number[]
}

/** 見出しの言葉。bare は、かっこが無くても見出しとみなしてよい言葉（[Break] は良いが、ただの Break は歌詞かもしれない） */
const WORDS: { re: RegExp; label: string; kind: SectionKind; bare?: boolean }[] = [
  { re: /^intro$/i, label: 'Intro', kind: 'intro', bare: true },
  { re: /^verse$/i, label: 'Verse', kind: 'verse', bare: true },
  { re: /^pre[-\s]?chorus$/i, label: 'Pre-Chorus', kind: 'pre', bare: true },
  { re: /^post[-\s]?chorus$/i, label: 'Post-Chorus', kind: 'post', bare: true },
  { re: /^(?:final|last)\s?chorus$/i, label: 'Final Chorus', kind: 'chorus', bare: true },
  { re: /^chorus$/i, label: 'Chorus', kind: 'chorus', bare: true },
  { re: /^hook$/i, label: 'Chorus', kind: 'chorus', bare: true },
  { re: /^refrain$/i, label: 'Refrain', kind: 'chorus' },
  { re: /^bridge$/i, label: 'Bridge', kind: 'bridge', bare: true },
  { re: /^middle\s?(?:8|eight)$/i, label: 'Bridge', kind: 'bridge' },
  { re: /^outro$/i, label: 'Outro', kind: 'outro', bare: true },
  { re: /^ending$/i, label: 'Outro', kind: 'outro' },
  { re: /^(?:inst|instrumental|interlude)$/i, label: '間奏', kind: 'inst', bare: true },
  { re: /^(?:solo|break|breakdown|drop|build|build[-\s]?up)$/i, label: '間奏', kind: 'inst' },
  { re: /^rap$/i, label: 'Rap', kind: 'verse' },
  { re: /^ラップ$/, label: 'ラップ', kind: 'verse', bare: true },
  { re: /^aメロ$/i, label: 'Aメロ', kind: 'verse', bare: true },
  { re: /^bメロ$/i, label: 'Bメロ', kind: 'pre', bare: true },
  { re: /^cメロ$/i, label: 'Cメロ', kind: 'bridge', bare: true },
  { re: /^dメロ$/i, label: 'Dメロ', kind: 'bridge', bare: true },
  { re: /^サビ$/, label: 'サビ', kind: 'chorus', bare: true },
  { re: /^(?:ラスサビ|ラストサビ|最後のサビ)$/, label: 'ラスサビ', kind: 'chorus', bare: true },
  { re: /^大サビ$/, label: '大サビ', kind: 'chorus', bare: true },
  { re: /^落ちサビ$/, label: '落ちサビ', kind: 'chorus', bare: true },
  { re: /^(?:間奏|ソロ|ギターソロ)$/, label: '間奏', kind: 'inst', bare: true },
  { re: /^イントロ$/, label: 'Intro', kind: 'intro', bare: true },
  { re: /^(?:アウトロ|エンディング)$/, label: 'Outro', kind: 'outro', bare: true },
  { re: /^ブリッジ$/, label: 'Bridge', kind: 'bridge', bare: true },
]

/** かっこの中に、ほかの言葉と一緒に入っているとき（[Female Verse 2]・[Guitar Solo]）。長いものから見る */
const INSIDE: { re: RegExp; label: string; kind: SectionKind }[] = [
  { re: /pre[-\s]?chorus/i, label: 'Pre-Chorus', kind: 'pre' },
  { re: /post[-\s]?chorus/i, label: 'Post-Chorus', kind: 'post' },
  { re: /(?:final|last)\s+chorus/i, label: 'Final Chorus', kind: 'chorus' },
  { re: /\bchorus\b/i, label: 'Chorus', kind: 'chorus' },
  { re: /\bverse\b/i, label: 'Verse', kind: 'verse' },
  { re: /\bbridge\b/i, label: 'Bridge', kind: 'bridge' },
  { re: /\bintro\b/i, label: 'Intro', kind: 'intro' },
  { re: /\boutro\b/i, label: 'Outro', kind: 'outro' },
  { re: /\b(?:solo|interlude|instrumental|break|breakdown|drop|build)\b/i, label: '間奏', kind: 'inst' },
  { re: /ラスサビ|ラストサビ/, label: 'ラスサビ', kind: 'chorus' },
  { re: /落ちサビ/, label: '落ちサビ', kind: 'chorus' },
  { re: /大サビ/, label: '大サビ', kind: 'chorus' },
  { re: /サビ(?!前)/, label: 'サビ', kind: 'chorus' },
  { re: /Aメロ/i, label: 'Aメロ', kind: 'verse' },
  { re: /Bメロ/i, label: 'Bメロ', kind: 'pre' },
  { re: /[CD]メロ/i, label: 'Cメロ', kind: 'bridge' },
  { re: /間奏|ソロ/, label: '間奏', kind: 'inst' },
]

const toNumber = (text: string): number => Number.parseInt(text, 10)

/** 「Verse 1: soft female vocal」を、見出しと番号と指示に分ける。見出しでなければ null */
function parseHead(inner: string, wrapped: boolean): Omit<Heading, 'standard' | 'wrapped'> | null {
  // 見出しと指示の区切り。Pre-Chorus のハイフンでは切らない
  const cut = inner.match(/^(.+?)\s*(?:[:|;,、・／/]|\s[-–—]\s)\s*(.*)$/)
  let head = (cut ? cut[1] : inner).trim()
  const direction = cut ? cut[2].trim() : ''
  // かっこの無い「サビ：みんなで」は、歌詞かもしれないので見出しにしない
  if (!wrapped && direction) return null
  const rap = /\brap\b|ラップ/i.test(inner)

  let num: number | null = null
  // サビ（1番）・サビ(くり返し)
  head = head.replace(/\s*\(([^)]*)\)\s*$/, (_, note: string) => {
    const n = note.match(/^(\d{1,2})\s*(?:番|回目)$/)
    if (n) num = toNumber(n[1])
    return ''
  })
  // Chorus x2・サビ×2
  head = head.replace(/\s*(?:[x×]\s*\d{1,2}|\d{1,2}\s*x)$/i, '').trim()
  // 1番・2番Aメロ・1番のサビ
  const ban = head.match(/^(\d{1,2})\s*(?:番|コーラス目?)\s*の?\s*(.*)$/)
  if (ban) {
    num = toNumber(ban[1])
    head = ban[2].trim()
    if (!head) return { base: '番', label: `${num}番`, kind: 'verse', num, direction, rap }
  }
  const tail = head.match(/^(.*?\D)[\s.#]*(\d{1,2})$/)
  if (tail && tail[1].trim() && !/^middle$/i.test(tail[1].trim())) {
    num = toNumber(tail[2])
    head = tail[1].trim()
  }

  const make = (base: string, kind: SectionKind) => ({ base, label: num ? `${base} ${num}` : base, kind, num, direction, rap })
  for (const word of WORDS) if (word.re.test(head) && (wrapped || word.bare)) return make(word.label, word.kind)
  if (!wrapped || head.length > 40) return null
  for (const word of INSIDE) {
    if (!word.re.test(head)) continue
    if (/[ぁ-んァ-ヶ一-鿿]/.test(head) && head.length > 12) return null
    const n = head.match(/\b(\d{1,2})\b/)
    if (num === null && n) num = toNumber(n[1])
    return make(word.label, word.kind)
  }
  return null
}

const isSquare = (ch: string): boolean => ch === '[' || ch === '［'

/** 行を「見出し・指示・歌詞・空行」に分ける */
export function classifyLine(raw: string): LineInfo {
  const text = raw.trim()
  if (!text) return { type: 'blank', heading: null, sung: raw, broken: false }
  const plain = text.normalize('NFKC')
  const lyric = (sung: string, heading: Heading | null = null, broken = false): LineInfo => ({ type: 'lyric', heading, sung, broken })

  // [ ] の中を空白に置きかえると、歌うところだけが残る
  let sung = raw.replace(/[[［][^\]］]*[\]］]/g, (m) => ' '.repeat(m.length))
  const first = text.match(/^[[［【〔]([^\]］】〕]*)[\]］】〕]/)
  if (first) {
    const inner = first[1].normalize('NFKC').trim()
    const found = parseHead(inner, true)
    const heading: Heading | null = found && {
      ...found, wrapped: true,
      standard: text[0] === '[' && first[0].endsWith(']') && /^[\x20-\x7e]*$/.test(first[1].split(/[:：]/)[0]),
    }
    // 【 】は飾りとして歌詞に使う人もいるので、見出しの言葉のときだけ外す
    if (heading && !isSquare(text[0])) {
      const at = raw.indexOf(first[0])
      sung = `${sung.slice(0, at)}${' '.repeat(first[0].length)}${sung.slice(at + first[0].length)}`
    }
    if (sung.trim() === '') return { type: heading ? 'heading' : 'direction', heading, sung, broken: false }
    return lyric(sung, heading)
  }

  // かっこの片方が無い
  const opens = /^[[［【]/.test(text) && !/[\]］】]/.test(text)
  const closes = /[\]］】]$/.test(text) && !/[[［【]/.test(text)
  if (opens || closes) {
    const inner = plain.replace(/^[[【]|[\]】]$/g, '').trim()
    const found = parseHead(inner, true)
    const heading = found && { ...found, wrapped: true, standard: false }
    if (heading) return { type: 'heading', heading, sung: '', broken: true }
    if (/^[\x20-\x7e]*$/.test(inner)) return { type: 'direction', heading: null, sung: '', broken: true }
    return lyric(raw, null, true)
  }
  const unpaired = (text.match(/[[［]/g)?.length ?? 0) !== (text.match(/[\]］]/g)?.length ?? 0)

  // （サビ）・Aメロ・Chorus: のような、角かっこの無い見出し
  if (plain.length <= 20) {
    const inParens = plain.match(/^\((.+)\)$/)
    const found = parseHead((inParens ? inParens[1] : plain).replace(/[:]\s*$/, '').trim(), false)
    if (found) return { type: 'heading', heading: { ...found, wrapped: false, standard: false }, sung: '', broken: false }
  }
  return lyric(sung, null, unpaired)
}

/** 行が見出しなら、画面に出す呼び名を返す */
export function parseHeadingLine(line: string): string | null {
  const info = classifyLine(line)
  return info.type === 'heading' && info.heading ? info.heading.label : null
}

/** サビ系の呼び名か（Pre-Chorus・Post-Chorus はふくまない） */
export function isChorusLabel(label: string): boolean {
  return /^(?:(?:final |last )?chorus|hook|refrain|サビ|ラスサビ|大サビ|落ちサビ)/i.test(label.trim())
}

type Draft = Omit<ParsedSection, 'name'>

/** 空行で区切ったまとまり */
function splitBlocks(info: readonly LineInfo[]): { start: number; end: number }[] {
  const blocks: { start: number; end: number }[] = []
  let start = -1
  let end = -1
  info.forEach((line, i) => {
    if (line.type === 'lyric') {
      if (start === -1) start = i
      end = i
    } else if (line.type === 'blank' && start !== -1) {
      blocks.push({ start, end })
      start = -1
    }
  })
  if (start !== -1) blocks.push({ start, end })
  return blocks
}

/**
 * 2つのまとまりが「同じサビ」と言えるか。
 * 2番のサビは1行だけ歌詞が違うことが多いので、行の6割以上が同じなら同じサビとみなす。
 */
function similar(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0 || Math.abs(a.length - b.length) > 1) return false
  return a.filter((line) => b.includes(line)).length / Math.max(a.length, b.length) >= 0.6
}

/** 見出しの無い歌詞から、構成を推定する */
function estimateSections(info: readonly LineInfo[]): Draft[] {
  const blocks = splitBlocks(info)
  const texts = blocks.map((b) =>
    info.slice(b.start, b.end + 1).filter((l) => l.type === 'lyric').map((l) => l.sung.trim().replace(/[\s、。,..!?！？]/g, '')).filter(Boolean))
  const make = (i: number, base: string, kind: SectionKind, num: number | null): Draft => ({
    label: num && num > 1 ? `${base} ${num}` : base, kind, num, rawHeading: null, headingLine: null,
    startLine: blocks[i].start, endLine: blocks[i].end, estimated: true, rap: false,
  })
  if (blocks.length === 0) return []
  if (blocks.length === 1) return [make(0, 'Verse', 'verse', null)]

  const isChorus = texts.map((t, i) => texts.some((other, j) => i !== j && similar(t, other)))
  const typical = Math.max(...texts.map((t) => t.length))
  // 全部が1行の歌詞まで Intro にしないよう、ほかより明らかに短いときだけ
  const isShort = (i: number) => texts[i].length <= 1 && typical >= 2

  if (isChorus.some(Boolean)) {
    // サビが来るたびに、次は2番のAメロから始まるとみなす（A・B・サビ・A・B・サビ・C・サビ）
    let round = 1
    let inRound = 0
    let choruses = 0
    return blocks.map((_, i) => {
      if (isChorus[i]) {
        choruses += 1
        if (inRound > 0) { round += 1; inRound = 0 }
        return make(i, 'サビ', 'chorus', choruses)
      }
      if (i === 0 && isShort(i)) return make(i, 'Intro', 'intro', null)
      if (i === blocks.length - 1 && choruses > 0 && isShort(i)) return make(i, 'Outro', 'outro', null)
      inRound += 1
      if (round >= 3) return make(i, 'Cメロ', 'bridge', null)
      return inRound === 1 ? make(i, 'Aメロ', 'verse', round) : inRound === 2 ? make(i, 'Bメロ', 'pre', round) : make(i, 'Cメロ', 'bridge', round)
    })
  }

  // くり返しが無いときは、いちばん多い A→B→サビ の並びで推定する
  const cycle: [string, SectionKind][] = [['Aメロ', 'verse'], ['Bメロ', 'pre'], ['サビ', 'chorus']]
  let at = 0
  return blocks.map((_, i) => {
    if (blocks.length >= 3 && isShort(i) && i === 0) return make(i, 'Intro', 'intro', null)
    if (blocks.length >= 3 && isShort(i) && i === blocks.length - 1) return make(i, 'Outro', 'outro', null)
    const [base, kind] = cycle[at % cycle.length]
    const round = Math.floor(at / cycle.length) + 1
    at += 1
    return make(i, base, kind, round)
  })
}

/** 同じ名前が2回以上出てくるときは「（2回目）」を付けて区別する */
function withNames(sections: Draft[]): ParsedSection[] {
  const total = new Map<string, number>()
  for (const s of sections) total.set(s.label, (total.get(s.label) ?? 0) + 1)
  const seen = new Map<string, number>()
  return sections.map((s) => {
    const n = (seen.get(s.label) ?? 0) + 1
    seen.set(s.label, n)
    // 見出しも空行も無い歌詞を「Verse」と呼ぶと、どこのことか伝わらない
    if (s.estimated && sections.length === 1) return { ...s, name: '歌詞' }
    return { ...s, name: total.get(s.label)! > 1 ? `${s.label}（${n}回目）` : s.label }
  })
}

/** 歌詞全体の構成を読み取る */
export function parseLyricsStructure(lyrics: string): ParsedStructure {
  const lines = lyrics.split('\n')
  const info = lines.map(classifyLine)
  const heads = info.flatMap((line, i) => (line.heading ? [{ index: i, heading: line.heading, inline: line.type === 'lyric' }] : []))
  const headingLineIndexes = info.flatMap((line, i) => (line.type === 'heading' ? [i] : []))
  if (heads.length === 0) {
    return { lines, info, sections: withNames(estimateSections(info)), explicit: false, headingLineIndexes }
  }

  const sections: Draft[] = []
  const add = (from: number, to: number, base: Omit<Draft, 'startLine' | 'endLine'>) => {
    let start = from
    let end = to
    while (end >= start && info[end].type !== 'lyric') end -= 1
    while (start <= end && info[start].type !== 'lyric') start += 1
    // 本文の無い見出し（間奏など）も残す
    sections.push({ ...base, startLine: start <= end ? start : from, endLine: start <= end ? end : from - 1 })
  }
  // 見出しより前に書かれた歌詞も、数え落とさない
  if (info.slice(0, heads[0].index).some((l) => l.type === 'lyric')) {
    add(0, heads[0].index - 1, { label: '冒頭', kind: 'other', num: null, rawHeading: null, headingLine: null, estimated: false, rap: false })
  }
  heads.forEach((h, i) => {
    add(h.inline ? h.index : h.index + 1, (heads[i + 1]?.index ?? lines.length) - 1, {
      label: h.heading.label, kind: h.heading.kind, num: h.heading.num, rawHeading: lines[h.index].trim(),
      headingLine: h.index, estimated: false, rap: h.heading.rap,
    })
  })
  return { lines, info, sections: withNames(sections), explicit: true, headingLineIndexes }
}

/** 指定した行が、どのまとまりにあるか（見出し・空行は ''） */
export function sectionLabelForLine(structure: ParsedStructure, lineIndex: number): string {
  return structure.sections.find((s) => lineIndex >= s.startLine && lineIndex <= s.endLine)?.label ?? ''
}

export function findChorusSections(structure: ParsedStructure): ParsedSection[] {
  return structure.sections.filter((s) => s.kind === 'chorus')
}

/** 英語の見出し（[Chorus] の形）。Suno へ渡す歌詞の書き方をそろえるときに使う */
export function englishHeading(section: Pick<ParsedSection, 'kind' | 'num' | 'label'>, direction = ''): string {
  const names: Record<SectionKind, string> = {
    intro: 'Intro', verse: 'Verse', pre: 'Pre-Chorus', chorus: 'Chorus', post: 'Post-Chorus',
    bridge: 'Bridge', outro: 'Outro', inst: 'Instrumental', other: 'Verse',
  }
  const base = /^(?:ラスサビ|大サビ|Final)/.test(section.label) ? 'Final Chorus' : names[section.kind]
  return `[${base}${section.num ? ` ${section.num}` : ''}${direction ? `: ${direction}` : ''}]`
}
