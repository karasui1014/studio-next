import { MOTIFS, type Motif } from './motifs'
import type { MvEvidence } from './types'

/** 「足す」で出す候補。もう札になっているものは出さない */

const norm = (s: string) => s.normalize('NFKC').toLowerCase().trim()
// ひらがなで打っても見つかるように、カタカナをそろえる
const kana = (s: string) => norm(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))

export function searchMotifs(word: string, kind: MvEvidence['kind'], used: ReadonlySet<string>, limit = 24): Motif[] {
  const q = kana(word)
  const open = MOTIFS.filter((m) => !used.has(m.id) && (q !== '' || m.kind === kind))
  if (!q) return open.slice(0, limit)
  const score = (m: Motif) => {
    const names = [m.ja, ...m.keys].map(kana)
    if (names.some((n) => n === q)) return 3
    if (names.some((n) => n.startsWith(q))) return 2
    if (names.some((n) => n.includes(q))) return 1
    // 「灯台のある町」のように長く打っても、中の言葉で当てる
    return names.some((n) => n.length >= 2 && q.includes(n)) ? 0.5 : 0
  }
  return open.map((m) => ({ m, s: score(m) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.m)
}

export function motifLabel(id: string): string {
  return MOTIFS.find((m) => m.id === id)?.ja ?? id.replace(/^free:/, '')
}
