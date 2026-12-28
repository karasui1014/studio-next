import { DEFAULT_MAX_MORA, maxMoraForBpm } from './mora'

/**
 * テンポ（BPM）とジャンルから決める目安。
 * どれも目安で、正しい・まちがいを決めるものではない。
 */

export function parseBpm(text: string): number | null {
  const bpm = Number.parseFloat(text.normalize('NFKC').replace(/[^0-9.]/g, ''))
  return Number.isFinite(bpm) && bpm >= 40 && bpm <= 220 ? bpm : null
}

/** ラップとして見るか。「ローファイ・ヒップホップ」は、ゆったりした歌や語りが多いのでふくめない */
export function isRapGenre(genre: string): boolean {
  const text = genre.normalize('NFKC')
  if (/ラップ|トラップ|ドリル|\brap\b|\btrap\b|\bdrill\b/i.test(text)) return true
  return /ヒップホップ|hip[-\s]?hop/i.test(text) && !/ロー?ファイ|lo-?fi|チル|chill/i.test(text)
}

/** 1行に無理なく入る拍数の目安。ラップは1小節に入れる音が多いので広げる */
export function lineLimit(bpmText: string, rap: boolean): number {
  const bpm = parseBpm(bpmText)
  const limit = bpm ? maxMoraForBpm(String(bpm)) : DEFAULT_MAX_MORA
  return rap ? Math.round(limit * 1.5) : limit
}

/**
 * 歌っているところだけの長さの目安（秒）。BPM が無ければ null。
 * 1行を2小節（4拍子）として数え、目安より長い行はそのぶん増やす。前奏や間奏はふくまない。
 */
export function singingSeconds(moras: readonly number[], bpmText: string, rap = false): number | null {
  const bpm = parseBpm(bpmText)
  if (!bpm) return null
  const limit = lineLimit(bpmText, rap)
  const lines = moras.reduce((sum, m) => sum + (m === 0 ? 0 : Math.max(1, Math.ceil(m / limit))), 0)
  return lines * 8 * (60 / bpm)
}

/** 「2分10秒」。目安なので10秒きざみに丸める */
export function secondsText(seconds: number): string {
  const rounded = Math.max(10, Math.round(seconds / 10) * 10)
  const m = Math.floor(rounded / 60)
  const s = rounded % 60
  if (m === 0) return `${s}秒`
  return s === 0 ? `${m}分` : `${m}分${s}秒`
}
