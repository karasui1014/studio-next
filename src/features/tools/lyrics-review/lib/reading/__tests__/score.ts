import { readLine } from '..'
import type { CorpusLine } from './corpus'

export interface Score {
  total: number
  exact: number
  misses: { text: string; expected: number; got: number; reading: string; gold: string }[]
}

/** 正しい読みと突き合わせて、拍数の合った行を数える */
export function score(lines: CorpusLine[]): Score {
  const misses: Score['misses'] = []
  for (const line of lines) {
    const read = readLine(line.text)
    if (read.mora !== line.mora) misses.push({ text: line.text, expected: line.mora, got: read.mora, reading: read.reading, gold: line.reading })
  }
  return { total: lines.length, exact: lines.length - misses.length, misses }
}
