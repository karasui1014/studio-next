/**
 * 直している途中の歌詞。
 *
 * ■ なぜ行ごとに「元の何行目か」を持つか
 * 以前は、直し案を「いま入力欄にある歌詞の◯行目」に当てはめていた。レビューのあとに1行足すと行番号がずれ、
 * 別の行が消えて書き換わっていた。レビューを始めたときの歌詞を元にして、そこからの直しだけを持つ。
 */
export interface WorkLine {
  /** 元の歌詞の行番号（0から）。1行を2行に分けたときは、同じ番号が2つ並ぶ */
  from: number
  text: string
}

export function startWork(source: string): WorkLine[] {
  return source.split('\n').map((text, from) => ({ from, text }))
}

export function workText(lines: readonly WorkLine[]): string {
  return lines.map((l) => l.text).join('\n')
}

/** 指定した行（いまの並びの番号）を差し替える。改行をふくむ文は、行を分けたことになる */
export function replaceLines(lines: readonly WorkLine[], edits: ReadonlyMap<number, string>): WorkLine[] {
  return lines.flatMap((line, i) => {
    const next = edits.get(i)
    if (next === undefined) return [line]
    return next.split('\n').map((text) => ({ from: line.from, text }))
  })
}

/** 元の歌詞の1行を、もとに戻す */
export function revertLine(lines: readonly WorkLine[], source: string, from: number): WorkLine[] {
  const original = source.split('\n')[from] ?? ''
  let done = false
  return lines.flatMap((line) => {
    if (line.from !== from) return [line]
    if (done) return []
    done = true
    return [{ from, text: original }]
  })
}

/**
 * 行の書きかけを覚えておくための名前。「元の何行目か」と「いまの文」で作る。
 * いまの並びの番号を使うと、ほかの行を2行に分けたときに、書きかけが別の行へ移ってしまう。
 */
export const pendingKey = (line: WorkLine): string => `${line.from}|${line.text}`

/** まだ反映していない書きかけがある行の数。もう無い行の書きかけは数えない */
export function pendingCount(lines: readonly WorkLine[], pending: Readonly<Record<string, string>>): number {
  return lines.filter((l) => typeof pending[pendingKey(l)] === 'string').length
}

export interface LineChange {
  /** 同じ直しをした行（元の歌詞の行番号）。くり返しのサビは1つにまとまる */
  from: number[]
  before: string
  after: string
}

/** 変えた行だけを「変更前→変更後」で並べる */
export function changesOf(lines: readonly WorkLine[], source: string): LineChange[] {
  const after = new Map<number, string[]>()
  for (const line of lines) after.set(line.from, [...(after.get(line.from) ?? []), line.text])
  const out = new Map<string, LineChange>()
  source.split('\n').forEach((before, from) => {
    const text = (after.get(from) ?? []).join('\n')
    if (text === before) return
    const key = `${before}\u0000${text}`
    const same = out.get(key)
    if (same) same.from.push(from)
    else out.set(key, { from: [from], before, after: text })
  })
  return [...out.values()]
}
