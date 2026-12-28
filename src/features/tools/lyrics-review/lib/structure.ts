/**
 * 歌詞の構成（どこがサビで、どこが見出しや指示か）を読み取る。
 *
 * ■ いちばん大事な約束
 * 角かっこだけの行は、知らない言葉でも必ず「指示」として扱い、歌詞として数えない・直さない。
 * 以前は [Verse 1: male rap] を歌詞とみなして、中の「1」を漢字に直す提案まで出していた。
 *
 * ■ もう1つの約束
 * AI に相談した返事を貼り戻すと、見出しが **[Verse 1]** や ### サビ になっていることが多い。
 * 行の前後の飾りは外してから見る。ただし、外したあとが見出しの言葉だけのときに限る（歌詞を見出しと取りちがえないため）。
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
  /** 「×2」のくり返しの数。無ければ null */
  repeat: number | null
  /** 見出しの言葉と一緒に書いてあった、ほかの言葉（女性サビ の「女性」、ギターソロ の「ギターソロ」）。書き直すときに落とさないため */
  extra: string
  /** [Chorus] のように、半角の角かっこで、英語で書かれているか */
  standard: boolean
  /** [ ] や【 】で囲まれているか */
  wrapped: boolean
  rap: boolean
}

/** note … 作詞・作曲の名前や、「1.」のような番号だけの行。歌わない */
export type LineType = 'blank' | 'heading' | 'direction' | 'note' | 'lyric'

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
  /** 「女：」「（コーラス）」のような、歌い手や歌い方の名札。sung からは外してある */
  tag?: string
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
  { re: /^rap\s+verse$/i, label: 'Rap', kind: 'verse', bare: true },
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
  { re: /^(?:[ヴバ]ァ?ース|ヴァース)$/, label: 'Verse', kind: 'verse', bare: true },
  { re: /^プリ?レ?・?コーラス$/, label: 'Pre-Chorus', kind: 'pre', bare: true },
  { re: /^ポスト・?コーラス$/, label: 'Post-Chorus', kind: 'post', bare: true },
  { re: /^(?:ラスト|ファイナル)・?コーラス$/, label: 'Final Chorus', kind: 'chorus', bare: true },
  { re: /^(?:コーラス|フック)$/, label: 'Chorus', kind: 'chorus', bare: true },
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
  { re: /ラップ/, label: 'ラップ', kind: 'verse' },
  { re: /プリコーラス|プレコーラス/, label: 'Pre-Chorus', kind: 'pre' },
  { re: /コーラス/, label: 'Chorus', kind: 'chorus' },
]

/** かっこの中が、見出しではなく歌い手や演奏の指示だけのもの。【光】のような飾りは歌詞なので、言い切れる言葉だけにする */
const DIRECTION_WORD = /^(?:セリフ|台詞|せりふ|語り|ナレーション|囁き|ささやき|ささやくように|静かに|激しく|ハモリ|掛け声|かけ声|コール|合いの手|無音|転調|フェードアウト|男|女|(?:男|女)[性声]|男女|全員|みんな|デュエット|くり返し|繰り返し|リピート|(?:男性|女性|男女|メイン|サブ)?(?:ボーカル|ヴォーカル|コーラス)|\d{1,2}小節|[x×]\s?\d)$/

/** 行の前後に付く飾り。マークダウンの記号・■・絵文字など */
const DECO = '\\s*#_`>＞■□●○◆◇▼▽▲△★☆◎※♪♫♬♩・―—–\\-＝=~〜～|｜\\p{Extended_Pictographic}\\u200d\\ufe0f'
const LEAD = new RegExp(`^[${DECO}]+`, 'u')
const TRAIL = new RegExp(`[${DECO.replace('>＞', '<＜')}]+$`, 'u')
const undecorate = (text: string): string => text.replace(LEAD, '').replace(TRAIL, '')
/**
 * デュエットの歌詞などで、行の頭に付ける名札（「女：」「（女性）」「A：」）。歌う言葉ではないので、拍に入れない。
 * 「（みんな）歌おう」は歌う言葉かもしれないので、（　）のほうは言い切れる言葉だけにする。「夢：それは光」も歌詞のまま。
 */
const TAG_EN = /^(?:(?:fe)?male|both|duet|choir|(?:back(?:ing|up|ground)|lead)\s?vocals?|spoken|whisper(?:ed)?)$/i
const isTag = (word: string, colon: boolean): boolean =>
  TAG_EN.test(word) || (DIRECTION_WORD.test(word) && (colon || word !== 'みんな')) || word === 'ラップ'
  || (colon && /^(?:[A-D]|僕|ぼく|私|わたし|俺|おれ|彼女?|[二2]人|ふたり|(?:女|男)の[子人]|女子|男子|母|父|合唱|メイン|サブ|ソロ)$/.test(word))

/** 行の名札を探す。行の終わりの（女性）も見る。無ければ null */
function findTag(raw: string): { tag: string; sung: string } | null {
  const lead = raw.length - raw.replace(LEAD, '').length
  const body = raw.slice(lead)
  const head = body.match(/^[（(]([^（()）]{1,12})[)）]\s*[:：]?/) ?? body.match(/^([^\s:：（(）)「『]{1,8})\s*[:：]/)
  if (head && isTag(head[1].normalize('NFKC').trim(), /[:：]$/.test(head[0]))) {
    return { tag: head[0].trim(), sung: `${raw.slice(0, lead)}${' '.repeat(head[0].length)}${body.slice(head[0].length)}` }
  }
  const tail = raw.match(/[（(]([^（()）]{1,12})[)）]\s*$/)
  if (tail && isTag(tail[1].normalize('NFKC').trim(), false)) {
    return { tag: tail[0].trim(), sung: `${raw.slice(0, tail.index)}${' '.repeat(tail[0].length)}` }
  }
  return null
}

/** < > で囲んだ見出し。歌詞の飾りにも使う形なので、中が見出しの言葉だけのときに限る */
const ANGLED = /^(?:<([^<>]+)>|[〈《]([^〈〉《》]+)[〉》])$/

/** 歌詞カードの、歌わない行（作詞・作曲の名前、© の行、番号だけの行、※くり返し） */
const CREDIT = /^(?:作詞|作曲|編曲|作詩|訳詞|歌唱?|唄|うた|ボーカル|ヴォーカル|演奏|曲名|タイトル|アーティスト|lyrics?|music|words|vocals?|arrange(?:ment|d by)?|artist|title|composer|lyricist)(?:\s*[・&/,、と]\s*(?:作詞|作曲|編曲|歌|唄|lyrics?|music|words|arrange(?:ment)?))*\s*[:/]\s*\S/i
const CREDIT_SPACED = /^(?:作詞|作曲|編曲)(?:[・&/、]?(?:作詞|作曲|編曲))*\s+[^\sのはをがにで]{1,12}$/
const COPYRIGHT = /^(?:©|℗|\(c\)\s|copyright\b)/i
const NUMBER_ONLY = /^(?:\d{1,2}[.):、。]?|\(\d{1,2}\))$/
const REPEAT_MARK = /^\(?※\s*(?:くり返し|繰り返し|繰返し|リピート|repeat)\)?$/i
const isNote = (plain: string): boolean =>
  CREDIT.test(plain) || CREDIT_SPACED.test(plain) || COPYRIGHT.test(plain) || NUMBER_ONLY.test(plain) || REPEAT_MARK.test(plain)

const toNumber = (text: string): number => Number.parseInt(text, 10)

/**
 * どこまでを見出しと認めるか。
 * - bare … かっこが無い。見出しと言い切れる言葉だけ
 * - word … < > や飾りで囲まれている。見出しの言葉だけのときに限る
 * - wrapped … [ ] や【 】の中。ほかの言葉と一緒でもよい
 */
type HeadMode = 'bare' | 'word' | 'wrapped'

/** 「Verse 1: soft female vocal」を、見出しと番号と指示に分ける。見出しでなければ null */
function parseHead(inner: string, mode: HeadMode): Omit<Heading, 'standard' | 'wrapped'> | null {
  // 見出しと指示の区切り。Pre-Chorus のハイフンでは切らない
  const cut = inner.match(/^(.+?)\s*(?:[:|;,、・／/]|\s[-–—]\s)\s*(.*)$/)
  // 「プレ・コーラス」の中黒では切らない
  const dotted = /^[^:|;,、／/]*・コーラス\s*\d*$/.test(inner)
  let head = (cut && !dotted ? cut[1] : inner).trim()
  let direction = cut && !dotted ? cut[2].trim() : ''
  // かっこの無い「サビ：みんなで」は、歌詞かもしれないので見出しにしない
  if (mode !== 'wrapped' && direction) return null
  const rap = /\brap\b|ラップ/i.test(inner)

  let num: number | null = null
  let repeat: number | null = null
  const takeRepeat = (text: string): string => text.replace(/\s*(?:[x×]\s*(\d{1,2})|(\d{1,2})\s*x)$/i, (_, a?: string, b?: string) => {
    repeat = toNumber(a ?? b ?? '')
    return ''
  }).trim()
  // サビ（1番）・サビ（×2）・サビ（静かに）
  head = head.replace(/\s*\(([^)]*)\)\s*$/, (_, note: string) => {
    const n = note.match(/^(\d{1,2})\s*(?:番|回目)$/)
    if (n) num = toNumber(n[1])
    else if (takeRepeat(note.trim())) direction = [note.trim(), direction].filter(Boolean).join(', ')
    return ''
  })
  // Chorus x2・サビ×2
  head = takeRepeat(head)
  // 間奏 8小節
  head = head.replace(/^(.*(?:間奏|ソロ|solo|interlude|instrumental|break))\s+(\d{1,2}\s*(?:小節|bars?))$/i, (_, name: string, bars: string) => {
    direction = [bars, direction].filter(Boolean).join(', ')
    return name
  })
  // 1番・2番Aメロ・1番のサビ・1サビ
  const ban = head.match(/^(\d{1,2})\s*(?:番|コーラス目?)\s*の?\s*(.*)$/) ?? head.match(/^(\d{1,2})\s*((?:サビ|[a-d]メロ)$)/i)
  if (ban) {
    num = toNumber(ban[1])
    head = ban[2].trim()
    if (!head) return { base: '番', label: `${num}番`, kind: 'verse', num, direction, rap, repeat, extra: '' }
  }
  const tail = head.match(/^(.*?\D)[\s.#]*(\d{1,2})$/)
  if (tail && tail[1].trim() && !/^middle$/i.test(tail[1].trim())) {
    num = toNumber(tail[2])
    head = tail[1].trim()
  }

  const make = (base: string, kind: SectionKind, extra: string) => ({ base, label: num ? `${base} ${num}` : base, kind, num, direction, rap, repeat, extra })
  for (const word of WORDS) {
    if (!word.re.test(head) || (mode === 'bare' && !word.bare)) continue
    // 「ギターソロ」「Break」は、まとめて「間奏」と呼ぶので、もとの言葉を残しておく
    return make(word.label, word.kind, word.kind === 'inst' && !/^(?:間奏|inst|instrumental|interlude)$/i.test(head) ? head : '')
  }
  if (mode !== 'wrapped' || head.length > 40) return null
  for (const word of INSIDE) {
    if (!word.re.test(head)) continue
    if (/[ぁ-んァ-ヶ一-鿿]/.test(head) && head.length > 12) return null
    const n = head.match(/\b(\d{1,2})\b/)
    if (num === null && n) num = toNumber(n[1])
    return make(word.label, word.kind, word.kind === 'inst' ? head : head.replace(word.re, ' ').replace(/\s+/g, ' ').trim())
  }
  return null
}

const isSquare = (ch: string): boolean => ch === '[' || ch === '［'

/** 行を「見出し・指示・歌わない行・歌詞・空行」に分ける */
export function classifyLine(raw: string): LineInfo {
  if (!raw.trim()) return { type: 'blank', heading: null, sung: raw, broken: false }
  // 飾りだけの行（♪・---）は、歌う音が無いだけの歌詞として扱う
  const text = undecorate(raw) || raw.trim()
  const decorated = text !== raw.trim()
  const plain = text.normalize('NFKC')
  const lyric = (sung: string, heading: Heading | null = null, broken = false): LineInfo => ({ type: 'lyric', heading, sung, broken })

  // [ ] の中を空白に置きかえると、歌うところだけが残る
  let sung = raw.replace(/[[［][^\]］]*[\]］]/g, (m) => ' '.repeat(m.length))
  const first = text.match(/^[[［【〔]([^\]］】〕]*)[\]］】〕]/)
  if (first) {
    const inner = first[1].normalize('NFKC').trim()
    const found = parseHead(inner, 'wrapped')
    const heading: Heading | null = found && {
      ...found, wrapped: true,
      standard: !decorated && text[0] === '[' && first[0].endsWith(']') && /^[\x20-\x7e]*$/.test(first[1].split(/[:：]/)[0]),
    }
    const direction = !heading && !isSquare(text[0]) && DIRECTION_WORD.test(inner)
    // 【 】は飾りとして歌詞に使う人もいるので、見出しか指示と言い切れるときだけ外す
    if ((heading || direction) && !isSquare(text[0])) {
      const at = raw.indexOf(first[0])
      sung = `${sung.slice(0, at)}${' '.repeat(first[0].length)}${sung.slice(at + first[0].length)}`
    }
    const rest = undecorate(sung)
    if (rest === '') return { type: heading ? 'heading' : 'direction', heading, sung, broken: false }
    // 【Aメロ】（女性ボーカル）の後ろ側は、歌う言葉ではなく指示
    const note = rest.normalize('NFKC').match(/^\(([^()]+)\)$/)?.[1].trim()
    if (heading && note && DIRECTION_WORD.test(note)) {
      return { type: 'heading', heading: { ...heading, standard: false, direction: [heading.direction, note].filter(Boolean).join(', ') }, sung: '', broken: false }
    }
    return lyric(sung, heading)
  }

  // かっこの片方が無い
  const opens = /^[[［【]/.test(text) && !/[\]］】]/.test(text)
  const closes = /[\]］】]$/.test(text) && !/[[［【]/.test(text)
  if (opens || closes) {
    const inner = plain.replace(/^[[【]|[\]】]$/g, '').trim()
    const found = parseHead(inner, 'wrapped')
    const heading = found && { ...found, wrapped: true, standard: false }
    if (heading) return { type: 'heading', heading, sung: '', broken: true }
    if (/^[\x20-\x7e]*$/.test(inner)) return { type: 'direction', heading: null, sung: '', broken: true }
    return lyric(raw, null, true)
  }
  const unpaired = (text.match(/[[［]/g)?.length ?? 0) !== (text.match(/[\]］]/g)?.length ?? 0)

  // （サビ）・Aメロ・Chorus:・<サビ>・■サビ のような、角かっこの無い見出し
  if (plain.length <= 20) {
    const angled = raw.normalize('NFKC').trim().match(ANGLED)
    const inParens = plain.match(/^\((.+)\)$/)
    const body = (angled ? angled[1] ?? angled[2] : inParens ? inParens[1] : plain).replace(/[:]\s*$/, '').trim()
    // ### や ** で飾ってあれば、見出しとして書いたと見てよい
    const found = parseHead(body, angled || /^\s*(?:#{1,6}\s|\*\*|__)/.test(raw) ? 'word' : 'bare')
    if (found) return { type: 'heading', heading: { ...found, wrapped: false, standard: false }, sung: '', broken: false }
  }
  // © や ※ は飾りとして外れてしまうので、もとの行でも見る
  if (isNote(plain) || isNote(raw.normalize('NFKC').trim())) return { type: 'note', heading: null, sung: '', broken: false }
  const tagged = findTag(sung)
  if (tagged) {
    const alone = undecorate(tagged.sung) === ''
    return { type: alone ? 'direction' : 'lyric', heading: null, sung: alone ? '' : tagged.sung, broken: unpaired, tag: tagged.tag }
  }
  return lyric(sung, null, unpaired)
}

/** 全部の行を分ける。前後を見ないと決められないものは、ここで直す */
export function classifyLines(lines: readonly string[]): LineInfo[] {
  const info = lines.map(classifyLine)
  const bare = (i: number): boolean => /^\d{1,2}$/.test((lines[i] ?? '').normalize('NFKC').trim())
  // 「3／2／1」と続くのはカウントダウンの歌詞。1行だけの「1」は番号
  return info.map((line, i) => (line.type === 'note' && bare(i) && (bare(i - 1) || bare(i + 1))
    ? { ...line, type: 'lyric' as const, sung: lines[i] } : line))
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
    // 歌う音の無い行（♪・…）は、まとまりの長さにもサビの推定にも使わない
    if (line.type === 'lyric' && /[\p{L}\p{N}]/u.test(line.sung)) {
      if (start === -1) start = i
      end = i
    } else if ((line.type === 'blank' || line.type === 'note' || /^\s*[-=_*―—–~〜～]{3,}\s*$/.test(line.sung)) && start !== -1) {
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
  const info = classifyLines(lines)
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

const NAMES: Record<SectionKind, string> = {
  intro: 'Intro', verse: 'Verse', pre: 'Pre-Chorus', chorus: 'Chorus', post: 'Post-Chorus',
  bridge: 'Bridge', outro: 'Outro', inst: 'Instrumental', other: 'Verse',
}

/** 英語の見出し（[Chorus] の形）。推定した見出しを足すときに使う */
export function englishHeading(section: Pick<ParsedSection, 'kind' | 'num' | 'label'>): string {
  const base = /^(?:ラスサビ|大サビ|Final)/.test(section.label) ? 'Final Chorus' : NAMES[section.kind]
  return `[${base}${section.num ? ` ${section.num}` : ''}]`
}

/** 楽器の名前（〜ソロ） */
const SOLOS: Record<string, string> = {
  ギター: 'Guitar', エレキギター: 'Electric Guitar', アコギ: 'Acoustic Guitar', ピアノ: 'Piano', ベース: 'Bass', ドラム: 'Drum', サックス: 'Sax', シンセ: 'Synth',
  バイオリン: 'Violin', ヴァイオリン: 'Violin', トランペット: 'Trumpet', ハーモニカ: 'Harmonica', フルート: 'Flute', チェロ: 'Cello', 三味線: 'Shamisen', 尺八: 'Shakuhachi',
}
/** 歌い手と歌い方の指示 */
const VOICES: Record<string, string> = {
  女: 'female vocal', 女性: 'female vocal', 女声: 'female vocal', 女性ボーカル: 'female vocal', 男: 'male vocal', 男性: 'male vocal', 男声: 'male vocal', 男性ボーカル: 'male vocal',
  男女: 'duet', デュエット: 'duet', 全員: 'group vocals', みんな: 'group vocals', ささやき: 'whispered', 囁き: 'whispered', ささやくように: 'whispered',
}

/** 名札だけに使う、歌い方の言葉 */
const TAG_VOICES: Record<string, string> = {
  コーラス: 'backing vocals', ハモリ: 'harmony vocals', セリフ: 'spoken', せりふ: 'spoken', 台詞: 'spoken', 語り: 'spoken', ナレーション: 'spoken', 二人: 'duet', '2人': 'duet', ふたり: 'duet',
  ラップ: 'rap', 合唱: 'choir', 女の子: 'female vocal', 女の人: 'female vocal', 女子: 'female vocal', 彼女: 'female vocal', 男の子: 'male vocal', 男の人: 'male vocal', 男子: 'male vocal', 彼: 'male vocal',
}

/** 「女：」を [female vocal] の形に書き直したもの。英語にできない名札は、言葉をそのまま [ ] に入れる */
export function rewriteTag(tag: string): string {
  const word = tag.normalize('NFKC').replace(/[():]/g, '').trim()
  return `[${VOICES[word] ?? TAG_VOICES[word] ?? word}]`
}

/**
 * 見出しを [Chorus: female vocal] の形に書き直したもの。
 * ラップ・ギターソロ・女性・×2 のような情報も残す。英語にして残せない言葉があれば null（もとの見出しを変えない）。
 */
export function rewriteHeading(heading: Heading): string | null {
  let name = englishHeading({ kind: heading.kind, num: null, label: heading.label }).slice(1, -1)
  const directions: string[] = []
  let extra = heading.extra.replace(/^の|の$/g, '').trim()
  if (heading.rap && heading.kind === 'verse') {
    name = 'Rap Verse'
    extra = extra.replace(/\brap\b|ラップ/i, '').trim()
  }
  if (heading.kind === 'inst' && extra) {
    const solo = extra.match(/^(.*)ソロ$/)
    if (/^[\x20-\x7e]+$/.test(extra)) name = extra
    else if (solo && (solo[1] === '' || SOLOS[solo[1]])) name = solo[1] ? `${SOLOS[solo[1]]} Solo` : 'Solo'
    else return null
  } else if (extra) {
    if (VOICES[extra]) directions.push(VOICES[extra])
    else if (/^[\x20-\x7e]+$/.test(extra)) directions.push(extra)
    else return null
  }
  // 落ちサビは、楽器を減らした静かなサビのこと
  if (heading.base === '落ちサビ') directions.push('stripped-down')
  if (heading.direction) directions.push(VOICES[heading.direction] ?? heading.direction)
  return `[${name}${heading.num ? ` ${heading.num}` : ''}${heading.repeat ? ` x${heading.repeat}` : ''}${directions.length > 0 ? `: ${directions.join(', ')}` : ''}]`
}
