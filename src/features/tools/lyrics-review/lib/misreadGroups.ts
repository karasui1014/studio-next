import { findMisreads, readLine, type LineReading, type MisreadReason, type ReadingCandidate } from './reading'

/**
 * 読みを確かめたい語を、語ごとにまとめる。
 * 「明日」が5か所にあるとき、5回同じことを聞かないようにするため。
 */
export interface MisreadGroup {
  /** 「合っている」と答えたことを覚えておくための名前 */
  key: string
  surface: string
  current: string
  /** fixed … 利用者が読みを直したが、歌詞はまだ元の書き方のまま */
  reason: MisreadReason | 'fixed'
  candidates: ReadingCandidate[]
  note: string
  seldom: boolean
  at: { line: number; token: number }[]
}

const FIXED_NOTE = 'あなたが直した読みです。歌詞は元の書き方のままなので、音楽AIはふつうの読みで歌うかもしれません。かなにすると伝わりやすくなります'

const ORDER: Record<MisreadGroup['reason'], number> = { fixed: 0, ruby: 1, guess: 2, ambiguous: 3, number: 4, acronym: 5 }

export function groupMisreads(lines: readonly { index: number; reading: LineReading }[]): MisreadGroup[] {
  const groups = new Map<string, MisreadGroup>()
  const add = (group: Omit<MisreadGroup, 'key' | 'at'>, line: number, token: number) => {
    const key = `${group.surface}|${group.current}`
    const found = groups.get(key)
    if (found) found.at.push({ line, token })
    else groups.set(key, { ...group, key, at: [{ line, token }] })
  }
  for (const item of findMisreads(lines.map((l) => l.reading))) {
    const { line, token, ...group } = item
    add(group, lines[line].index, token)
  }
  for (const line of lines) {
    if (!line.reading.tokens.some((t) => t.source === 'user')) continue
    const usual = readLine(line.reading.text)
    line.reading.tokens.forEach((token, i) => {
      if (token.source !== 'user') return
      const before = usual.tokens.find((u) => u.start === token.start && u.surface === token.surface)
      if (before?.reading === token.reading) return
      add({
        surface: token.surface, current: token.reading, reason: 'fixed',
        candidates: [{ reading: token.reading, hint: 'あなたが直した読み' }], note: FIXED_NOTE, seldom: false,
      }, line.index, i)
    })
  }
  return [...groups.values()].sort((a, b) =>
    ORDER[a.reason] - ORDER[b.reason] || a.at[0].line - b.at[0].line || a.at[0].token - b.at[0].token)
}

/** 行の中の語を、かなに置きかえる。ほかの文字は1つも変えない（raw は [ ] をふくむもとの行） */
export function openTokens(raw: string, reading: LineReading, tokens: readonly number[], kana: string): string {
  let out = raw
  for (const i of [...tokens].sort((a, b) => b - a)) {
    const token = reading.tokens[i]
    let end = token.start + token.surface.length
    // 「宇宙（そら）」は、（　）ごと1つのかなにする
    const next = reading.tokens[i + 1]
    if (token.ruby && next?.kind === 'symbol') end = next.start + next.surface.length
    out = out.slice(0, token.start) + kana + out.slice(end)
  }
  return out
}
