import { nameSections, type LyricLine, type ParsedLyrics, type SectionKind } from './lyrics'

/** 曲の区間（どこからどこまでか、そこで歌う歌詞） */
export interface Block {
  kind: SectionKind
  label: string
  startSec: number
  endSec: number
  lines: LyricLine[]
}

export interface Structure {
  blocks: Block[]
  /** 曲のどこから切り出したか（秒） */
  offsetSec: number
  notes: string[]
}

type Part = { kind: SectionKind; weight: number; lines: LyricLine[]; label?: string }

const part = (kind: SectionKind, weight: number): Part => ({ kind, weight, lines: [] })

/** 歌詞が無いときの、よくある割合 */
function defaultParts(total: number): Part[] {
  if (total <= 24) return [part('intro', 1), part('chorus', 4), part('outro', 1)]
  if (total <= 75) return [part('intro', 12), part('verse', 30), part('chorus', 42), part('outro', 16)]
  if (total <= 140) {
    return [part('intro', 7), part('verse', 20), part('pre', 11), part('chorus', 22), part('verse', 12), part('chorus', 20), part('outro', 8)]
  }
  return [
    part('intro', 6), part('verse', 15), part('pre', 9), part('chorus', 14), part('interlude', 5),
    part('verse', 13), part('chorus', 13), part('bridge', 7), part('chorus', 12), part('outro', 6),
  ]
}

/** 区間の重さ。歌詞は1行4秒くらいを目安にし、行の無い区間は8秒くらいにする */
function weigh(kind: SectionKind, lines: LyricLine[]): number {
  if (lines.length === 0) return kind === 'intro' ? 10 : 9
  const perLine = kind === 'chorus' ? 4.4 : 4
  return Math.max(6, lines.length * perLine)
}

/** 重さを秒に直す。BPM が分かれば4小節の区切りに寄せ、秒は必ず整数にする */
function layOut(parts: Part[], total: number, bar: number | null): Block[] {
  const sum = parts.reduce((s, p) => s + p.weight, 0) || 1
  const unit = bar ? bar * 4 : 1
  const names = nameSections(parts.map((p) => p.kind))
  const min = Math.min(3, Math.floor(total / parts.length))
  let exact = 0
  let start = 0
  const out: Block[] = []
  parts.forEach((p, i) => {
    exact += (p.weight / sum) * total
    const left = parts.length - i - 1
    let end = left === 0 ? total : Math.round(bar ? Math.round(exact / unit) * unit : exact)
    // 残りの区間にも、最低限の長さを残す
    end = Math.min(total - left * min, Math.max(start + min, end))
    out.push({ kind: p.kind, label: p.label ?? names[i], startSec: start, endSec: end, lines: p.lines })
    start = end
  })
  return out.filter((b) => b.endSec > b.startSec)
}

/** 時刻つきの歌詞から区間を作る。歌の無い長い所は、前奏・間奏・後奏にする */
function fromTimed(parsed: ParsedLyrics, total: number): Block[] {
  const raw: { kind: SectionKind; start: number; end: number; lines: LyricLine[] }[] = []
  const sung = parsed.sections.filter((s) => s.lines.length > 0)
  sung.forEach((s, i) => {
    const start = Math.floor(s.lines[0].at ?? 0)
    const last = s.lines[s.lines.length - 1]
    const next = sung[i + 1]?.lines[0].at
    const step = s.lines.length > 1
      ? ((last.at ?? 0) - (s.lines[0].at ?? 0)) / (s.lines.length - 1) : 4
    const sungEnd = last.until ?? (last.at ?? 0) + Math.min(8, Math.max(3, step))
    const limit = next !== undefined ? Math.floor(next) : total
    const gap = limit - sungEnd
    const end = gap >= 7 ? Math.min(limit, Math.ceil(sungEnd) + 1) : limit
    raw.push({ kind: s.kind, start: i === 0 ? start : Math.max(start, raw[raw.length - 1]?.end ?? 0), end, lines: s.lines })
    if (end < limit) raw.push({ kind: next !== undefined ? 'interlude' : 'outro', start: end, end: limit, lines: [] })
  })
  if (raw.length > 0 && raw[0].start > 0) {
    if (raw[0].start >= 3) raw.unshift({ kind: 'intro', start: 0, end: raw[0].start, lines: [] })
    else raw[0].start = 0
  }
  const solid = raw.filter((r) => r.end > r.start)
  const names = nameSections(solid.map((r) => r.kind))
  return solid.map((r, i) => ({
    kind: r.kind, label: names[i], startSec: r.start, endSec: i === solid.length - 1 ? total : r.end, lines: r.lines,
  }))
}

/** 曲の長さ・BPM・歌詞から、曲の構成を作る */
export function buildStructure(
  totalSec: number,
  parsed: ParsedLyrics,
  bpm: number | null,
  limitSec: number | null,
): Structure {
  const notes: string[] = []
  const bar = bpm ? 240 / bpm : null
  let total = totalSec
  let blocks: Block[]

  if (parsed.timed && parsed.sections.length > 0) {
    const lastAt = Math.max(...parsed.sections.flatMap((s) => s.lines.map((l) => l.until ?? l.at ?? 0)))
    if (lastAt + 2 > total) {
      notes.push(`歌詞の最後の時刻が、入力した曲の長さより後ろにあったので、長さを${Math.ceil(lastAt) + 4}秒に合わせました`)
      total = Math.ceil(lastAt) + 4
    }
    blocks = fromTimed(parsed, total)
    const tail = blocks[blocks.length - 1]
    if (tail.lines.length === 0 && tail.endSec - tail.startSec >= 45) {
      notes.push(`歌詞の時刻が${clock(tail.startSec)}で終わっています。続きの歌詞があれば足してください（いまは残りを後奏として組んでいます）`)
    }
  } else if (parsed.sections.length > 0) {
    let parts: Part[] = parsed.sections.map((s) => ({ kind: s.kind, weight: weigh(s.kind, s.lines), lines: s.lines }))
    if (parts[0].kind !== 'intro') parts = [part('intro', total <= 75 ? 5 : 9), ...parts]
    if (parts[parts.length - 1].kind !== 'outro') parts = [...parts, part('outro', total <= 75 ? 5 : 9)]
    // 曲が短く、歌詞が多いときは、1区間が3秒を切らないように後ろの区間から外す
    while (parts.length > 3 && total / parts.length < 4) {
      const cut = parts.length - 2
      notes.push(`曲の長さに対して歌詞が多いので、「${nameSections(parts.map((p) => p.kind))[cut]}」は外しました`)
      parts = parts.filter((_, i) => i !== cut)
    }
    // 歌の無い前奏や後奏は、長くても18秒くらい。余った時間は歌のある区間に回す
    const empty = parts.filter((p) => p.lines.length === 0)
    const sungWeight = parts.reduce((s, p) => s + (p.lines.length > 0 ? p.weight : 0), 0)
    const share = Math.min(18 / total, 0.8 / Math.max(1, empty.length))
    const cap = (share * sungWeight) / (1 - share * empty.length)
    if (sungWeight > 0) parts = parts.map((p) => (p.lines.length === 0 ? { ...p, weight: Math.min(p.weight, cap) } : p))
    blocks = layOut(parts, total, bar)
    if (parsed.basis === 'blank') {
      notes.push('歌詞に [Verse] や【サビ】の印が無いので、空行とくり返しから構成を推測しました。印を付けると正確になります')
    }
  } else {
    blocks = layOut(defaultParts(total), total, bar)
  }

  if (!limitSec || total <= limitSec) return { blocks, offsetSec: 0, notes }

  // --- 長い曲を短い動画にするとき。最初のサビのまわりを切り出す ---
  const chorus = blocks.find((b) => b.kind === 'chorus') ?? blocks[0]
  const lead = Math.min(8, Math.round(limitSec * 0.15))
  const from = Math.max(0, Math.min(total - limitSec, chorus.startSec - lead))
  const to = from + limitSec
  const cut = blocks
    .filter((b) => b.endSec > from && b.startSec < to)
    .map((b) => ({
      ...b,
      startSec: Math.max(0, b.startSec - from),
      endSec: Math.min(limitSec, b.endSec - from),
      lines: b.lines.filter((l) => l.at === undefined || (l.at >= from && l.at < to)),
      // 途中で切れた区間は、歌詞も同じ割合だけ残す
      _kept: (Math.min(to, b.endSec) - Math.max(from, b.startSec)) / (b.endSec - b.startSec),
      _tail: b.startSec < from,
    }))
    .map(({ _kept, _tail, ...b }) => {
      if (_kept >= 0.99 || b.lines.some((l) => l.at !== undefined)) return b
      const n = Math.round(b.lines.length * _kept)
      return { ...b, lines: n === 0 ? [] : _tail ? b.lines.slice(-n) : b.lines.slice(0, n) }
    })
  // 2秒に満たない切れはしは、となりの区間にふくめる
  const tidy: Block[] = []
  for (const b of cut) {
    const prev = tidy[tidy.length - 1]
    if (prev && b.endSec - b.startSec < 3) prev.endSec = b.endSec
    else tidy.push(b)
  }
  if (tidy.length > 1 && tidy[0].endSec - tidy[0].startSec < 3) {
    tidy[1].startSec = 0
    tidy.shift()
  }
  notes.push(`曲の${clock(from)}〜${clock(to)}（最初のサビのあたり）を${limitSec}秒に切り出しています`)
  return { blocks: tidy, offsetSec: from, notes }
}

function clock(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
}

/** 区間の歌詞を、その区間のショットに割り付ける。時刻があれば時刻で、無ければ均等に */
export function assignLyrics(lines: LyricLine[], shots: { startSec: number; endSec: number }[], offsetSec = 0): string[] {
  const out: string[][] = shots.map(() => [])
  if (shots.length === 0) return []
  const timed = lines.length > 0 && lines.every((l) => l.at !== undefined)
  lines.forEach((line, i) => {
    let k: number
    if (timed) {
      const at = (line.at ?? 0) - offsetSec
      // 歌いだしがカットの終わりぎわなら、次のカットに載せる（一瞬で消えないように）
      k = shots.findIndex((s) => at < s.endSec - 0.7)
      if (k === -1) k = shots.length - 1
    } else {
      k = Math.min(shots.length - 1, Math.floor((i * shots.length) / lines.length))
    }
    out[k].push(line.text)
  })
  return out.map((t) => t.join(' / '))
}
