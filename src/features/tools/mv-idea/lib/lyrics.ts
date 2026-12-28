/**
 * 歌詞を読む。
 * 3つの書き方を受ける：タグつき（[Verse]・【サビ】・「サビ：」）／空行で区切っただけ／
 * 時刻つき（LRC・SRT・VTT）。どれも端末の中だけで読み、歌詞の文字は変えない。
 */

export type SectionKind =
  | 'intro' | 'verse' | 'pre' | 'chorus' | 'bridge' | 'interlude' | 'outro'

export interface LyricLine {
  text: string
  /** 歌いだしの時刻（秒）。時刻つきの歌詞だけ */
  at?: number
  /** 歌い終わりの時刻（秒）。SRT・VTT だけ */
  until?: number
}

export interface LyricSection {
  kind: SectionKind
  label: string
  lines: LyricLine[]
}

export interface ParsedLyrics {
  sections: LyricSection[]
  /** 時刻つきか */
  timed: boolean
  /** どうやって区切ったか。tags＝タグ、blank＝空行からの推測、none＝歌詞なし */
  basis: 'tags' | 'blank' | 'none'
}

/** タグの中身から区間の種類を決める。細かいもの（Pre-Chorus）を先に見る */
export function sectionKindOf(name: string): SectionKind | null {
  const n = String(name ?? '').normalize('NFKC').toLowerCase().trim()
  if (!n) return null
  if (/intro|イントロ|前奏|オープニング/.test(n)) return 'intro'
  if (/pre.?(chorus|hook)|build|(^|[^a-z])b ?-?(メロ|melo)|プレサビ|サビ前/.test(n)) return 'pre'
  if (/落ち ?サビ|bridge|ブリッジ|(^|[^a-z])[cd] ?-?(メロ|melo)|middle ?8/.test(n)) return 'bridge'
  if (/chorus|hook|サビ|refrain|リフレイン|コーラス|(^|\s)drop|ドロップ/.test(n)) return 'chorus'
  if (/interlude|間奏|solo|ソロ|instrumental|インスト|break|ブレイク/.test(n)) return 'interlude'
  if (/outro|アウトロ|後奏|ending|エンディング|^end$|coda|fade/.test(n)) return 'outro'
  if (/verse|ヴァース|バース|(^|[^a-z])a ?-?(メロ|melo)|平歌|rap|ラップ|語り|spoken|^[0-9]番$/.test(n)) return 'verse'
  return null
}

const OPEN = '[(【〈<《「『〔'
const CLOSE = '])】〉>》」』〕'

/** 行がタグなら中身を返す。同じ行に歌詞が続くとき（[Verse] 港の灯り）は rest に入る */
function readTag(line: string): { name: string; rest: string } | null {
  const n = line.normalize('NFKC').trim()
  const open = OPEN.indexOf(n[0] ?? '')
  if (open !== -1) {
    const end = n.indexOf(CLOSE[open])
    if (end > 0) {
      const name = n.slice(1, end)
      const rest = n.slice(end + 1).trim()
      if (rest === '' || rest === ':') {
        // 「（ラララ）」「「さよなら」」は歌詞。区間の名前でないかぎり、[ ] と【 】だけをタグとみなす
        return '[【〔'.includes(n[0]) || sectionKindOf(name) ? { name, rest: '' } : null
      }
      // 「(コーラス) 言葉」のような歌詞を消さないため、続きがあるときは区間の名前だけをタグとみなす
      if (sectionKindOf(name)) return { name, rest: rest.replace(/^[:：]\s*/, '') }
    }
  }
  // かっこの無い「サビ：」「■Aメロ」「Verse 1」
  const bare = n.replace(/^[■●◆▼#*＊・\-–—\s]+/, '').replace(/[:：\s]+$/, '')
  const looksNamed = /^(intro|verse|pre.?chorus|chorus|bridge|outro|hook|interlude|イントロ|アウトロ|間奏|前奏|後奏|[a-d] ?メロ|(ラス|大|落ち|1番|2番|3番|ラスト)? ?の?サビ|[1-3]番 ?の?([ab] ?メロ)?)\s*[0-9]*$/i
  if (bare.length <= 14 && looksNamed.test(bare)) return { name: bare, rest: '' }
  return null
}

/** 構造タグの行かどうか（表示する歌詞から外す行） */
export function isTagLine(line: string): boolean {
  const tag = readTag(line)
  return tag !== null && tag.rest === ''
}

const LRC_TIME = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
const CUE = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/

const fraction = (s: string | undefined) => (s ? Number(`0.${s}`) : 0)
const round1 = (n: number) => Math.round(n * 10) / 10

/** 時刻つきの歌詞か */
export function isTimedLyrics(text: string): boolean {
  const source = String(text ?? '')
  if (CUE.test(source)) return true
  return (source.match(/^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/gm) ?? []).length >= 2
}

type Item = { tag: string } | { line: LyricLine } | { gap: true }

function readTimed(source: string): Item[] {
  const items: Item[] = []
  const rows = source.replace(/^\uFEFF/, '').split(/\r?\n/)
  if (CUE.test(source)) {
    for (let i = 0; i < rows.length; i++) {
      const m = rows[i].match(CUE)
      if (!m) continue
      const at = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + fraction(m[4])
      const until = Number(m[5] ?? 0) * 3600 + Number(m[6]) * 60 + Number(m[7]) + fraction(m[8])
      const words: string[] = []
      while (i + 1 < rows.length && rows[i + 1].trim() !== '' && !CUE.test(rows[i + 1])) {
        i++
        words.push(rows[i].replace(/<[^>]*>/g, '').trim())
      }
      const text = words.join(' ').trim()
      if (!text) continue
      const tag = readTag(text)
      if (tag && tag.rest === '') items.push({ tag: tag.name })
      else items.push({ line: { text, at: round1(at), until: round1(until) } })
    }
    return items
  }
  const offset = Number(source.match(/\[offset:\s*([+-]?\d+)\s*\]/i)?.[1] ?? 0) / 1000
  const timedLines: { at: number; text: string; order: number }[] = []
  let order = 0
  for (const row of rows) {
    const times = [...row.matchAll(LRC_TIME)]
    // 1語ごとの時刻（<00:12.30>）は、行の時刻だけ使う
    const text = row.replace(LRC_TIME, '').replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '').trim()
    if (times.length === 0) {
      // 時刻の無いタグ行は、次に来る時刻つきの行の前に置く
      const tag = readTag(row)
      if (tag && tag.rest === '' && sectionKindOf(tag.name)) timedLines.push({ at: -1, text: row, order: order++ })
      continue
    }
    if (!text) continue
    for (const t of times) {
      // offset は「プラスなら早く出す」という決まり
      const at = Math.max(0, Number(t[1]) * 60 + Number(t[2]) + fraction(t[3]) - offset)
      timedLines.push({ at, text, order: order++ })
    }
  }
  // 1行に時刻が2つある（くり返しのサビ）LRC は、時刻順に並べ直す
  let last = 0
  const placed = timedLines.map((l, i) => {
    if (l.at < 0) {
      const next = timedLines.slice(i + 1).find((x) => x.at >= 0)
      return { ...l, at: (next?.at ?? last) - 0.001 }
    }
    last = l.at
    return l
  })
  placed.sort((a, b) => a.at - b.at || a.order - b.order)
  for (const l of placed) {
    const tag = readTag(l.text)
    if (tag && tag.rest === '') items.push({ tag: tag.name })
    else items.push({ line: { text: l.text, at: round1(l.at) } })
  }
  return items
}

function readPlain(source: string): Item[] {
  const items: Item[] = []
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) { items.push({ gap: true }); continue }
    const tag = readTag(line)
    if (tag) {
      items.push({ tag: tag.name })
      if (tag.rest) items.push({ line: { text: tag.rest } })
      continue
    }
    items.push({ line: { text: line } })
  }
  return items
}

const squash = (s: string) => s.normalize('NFKC').replace(/[\s、。,.!?！？・…「」『』()（）]/g, '').toLowerCase()

/** かたまりの数から、よくある並びを当てはめる（タグが無いときの推測） */
const GUESS: Record<number, SectionKind[]> = {
  1: ['verse'],
  2: ['verse', 'chorus'],
  3: ['verse', 'pre', 'chorus'],
  4: ['verse', 'chorus', 'verse', 'chorus'],
  5: ['verse', 'pre', 'chorus', 'verse', 'chorus'],
  6: ['verse', 'pre', 'chorus', 'verse', 'pre', 'chorus'],
  7: ['verse', 'pre', 'chorus', 'verse', 'pre', 'chorus', 'chorus'],
  8: ['verse', 'pre', 'chorus', 'verse', 'pre', 'chorus', 'bridge', 'chorus'],
}

function guessKinds(blocks: LyricLine[][]): SectionKind[] {
  const keys = blocks.map((b) => new Set(b.map((l) => squash(l.text))))
  const repeated = keys.map((k, i) =>
    keys.some((other, j) => {
      if (i === j) return false
      const same = [...k].filter((x) => other.has(x)).length
      return same >= Math.max(1, Math.ceil(Math.min(k.size, other.size) / 2))
    }),
  )
  if (repeated.some(Boolean)) {
    // くり返すかたまりをサビとみなし、その前をBメロ、残りをAメロにする
    return blocks.map((_, i) => {
      if (repeated[i]) return 'chorus'
      if (repeated[i + 1] && i > 0 && !repeated[i - 1]) return 'pre'
      if (i > 0 && repeated[i - 1] && repeated[i + 1] && i > blocks.length / 2) return 'bridge'
      return 'verse'
    })
  }
  const table = GUESS[blocks.length]
  if (table) return table
  return blocks.map((_, i) => GUESS[8][i % 8])
}

/** 区間に「2番Aメロ」「ラスサビ」のような名前をつける */
export function nameSections(kinds: SectionKind[]): string[] {
  const lastChorus = kinds.lastIndexOf('chorus')
  const chorusCount = kinds.filter((k) => k === 'chorus').length
  let round = 1
  let prev: SectionKind | null = null
  const used = new Map<string, number>()
  return kinds.map((k, i) => {
    // サビのあとに歌が戻ったら次の番
    if (prev === 'chorus' && (k === 'verse' || k === 'pre')) round++
    else if (prev === 'interlude' && (k === 'verse' || k === 'pre') && kinds.slice(0, i).includes('chorus')
      && kinds[i - 2] === 'chorus') round++
    prev = k
    const head = round >= 2 ? `${round}番` : ''
    let label =
      k === 'intro' ? 'イントロ'
        : k === 'verse' ? `${head}Aメロ`
          : k === 'pre' ? `${head}Bメロ`
            : k === 'chorus' ? (i === lastChorus && chorusCount >= 2 ? 'ラスサビ' : `${head}サビ`)
              : k === 'bridge' ? 'Cメロ'
                : k === 'interlude' ? '間奏' : 'アウトロ'
    const n = (used.get(label) ?? 0) + 1
    used.set(label, n)
    if (n > 1) label = `${label}${n}`
    return label
  })
}

const MAX_BLOCK_LINES = 8

/** 歌詞を区間に分ける */
export function parseLyrics(text: string): ParsedLyrics {
  const source = String(text ?? '')
  if (!source.trim()) return { sections: [], timed: false, basis: 'none' }
  const timed = isTimedLyrics(source)
  const items = timed ? readTimed(source) : readPlain(source)
  const hasTags = items.some((i) => 'tag' in i && sectionKindOf(i.tag) !== null)

  if (hasTags) {
    const out: { kind: SectionKind; lines: LyricLine[] }[] = []
    for (const item of items) {
      if ('tag' in item) {
        const kind = sectionKindOf(item.tag)
        // [Whisper] のような歌い方の指示は、区間の切れ目ではない
        if (kind) out.push({ kind, lines: [] })
      } else if ('line' in item) {
        if (out.length === 0) out.push({ kind: 'verse', lines: [] })
        out[out.length - 1].lines.push(item.line)
      }
    }
    // 歌の区間なのに行が無いものは、書きかけのタグなので外す（前奏・間奏・後奏は残す）
    const kept = out.filter((s) => s.lines.length > 0 || ['intro', 'interlude', 'outro'].includes(s.kind))
    const names = nameSections(kept.map((s) => s.kind))
    return {
      sections: kept.map((s, i) => ({ ...s, label: names[i] })),
      timed,
      basis: kept.length > 0 ? 'tags' : 'none',
    }
  }

  let blocks: LyricLine[][] = []
  if (timed) {
    const lines = items.flatMap((i) => ('line' in i ? [i.line] : []))
    const gaps = lines.slice(1).map((l, i) => (l.at ?? 0) - (lines[i].at ?? 0)).sort((a, b) => a - b)
    const median = gaps[Math.floor(gaps.length / 2)] ?? 4
    const border = Math.max(6, median * 1.8)
    let current: LyricLine[] = []
    lines.forEach((l, i) => {
      if (i > 0 && (l.at ?? 0) - (lines[i - 1].at ?? 0) >= border && current.length > 0) {
        blocks.push(current)
        current = []
      }
      current.push(l)
    })
    if (current.length > 0) blocks.push(current)
  } else {
    let current: LyricLine[] = []
    for (const item of items) {
      if ('line' in item) current.push(item.line)
      else if ('gap' in item && current.length > 0) { blocks.push(current); current = [] }
    }
    if (current.length > 0) blocks.push(current)
  }
  // 区切りの無い長い歌詞は、4行ずつに分ける
  blocks = blocks.flatMap((b) => {
    if (b.length <= MAX_BLOCK_LINES) return [b]
    const parts: LyricLine[][] = []
    for (let i = 0; i < b.length; i += 4) parts.push(b.slice(i, i + 4))
    return parts
  })
  if (blocks.length === 0) return { sections: [], timed: false, basis: 'none' }
  const kinds = guessKinds(blocks)
  const names = nameSections(kinds)
  return {
    sections: blocks.map((lines, i) => ({ kind: kinds[i], label: names[i], lines })),
    timed,
    basis: 'blank',
  }
}

/**
 * 歌詞を表示単位の行へ分割する。
 * [Verse] (Chorus) 【サビ】 のような構造タグ行は表示対象から除く。
 */
export function splitLyricLines(lyrics: string): string[] {
  return parseLyrics(lyrics).sections.flatMap((s) => s.lines.map((l) => l.text))
}
