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
  // 「ラップなし」「ラップではなく歌もの」
  if (/ラップ(?:は|も)?(?:な[しい]|無し|ではな|じゃな|抜き|以外)/.test(text)) return false
  // スラップ（ベースの弾き方）・クラップ（手拍子）などは、ラップではない。先に取り除いてから探す
  const rest = text.replace(/スラップ|スクラップ|フラップ|ラップトップ|(?:^|[^ァ-ヺー])クラップ|(?:ハンド|フィンガー)クラップ/g, '／')
  // 「トラップビートのバラード」のように、伴奏だけのことも多い
  const trap = rest.replace(/トラップ(?:ビート|調|風|っぽい|の(?:ビート|ドラム|ハイハット|バラード))|\b(?:trap|drill) ?(?:beats?|soul|ballad)\b/gi, '／')
  if (/トラップ|(?:^|[^ァ-ヺー])ドリル(?![ァ-ヺー])|\b(?:trap|drill)\b/i.test(trap)) return true
  if (/ラップ|ラッパー|\brap(?:per)?\b/i.test(trap.replace(/トラップ/g, '／'))) return true
  return /ヒップホップ|hip[-\s]?hop/i.test(text) && !/ロー?ファイ|lo-?fi|チル|chill/i.test(text)
}

/**
 * この速さから、1行を4小節と見る。
 * 速い曲は1行を4小節に広げて歌うことが多い。2小節のまま計算すると、BPM140以上でふつうの長さの行の半分が
 * 「長め」になってしまい、目安として役に立たなかった。境目の130は自分たちで決めた目安。
 */
export const FOUR_BARS_FROM = 130

/** 1行を何小節で歌うか。選んでいなければ、速さから決める */
export function barsPerLine(bpmText: string, choice = ''): 2 | 4 {
  if (choice === '2') return 2
  if (choice === '4') return 4
  return (parseBpm(bpmText) ?? 0) >= FOUR_BARS_FROM ? 4 : 2
}

/** 1行に無理なく入る拍数の目安。ラップは1小節に入れる音が多いので広げる */
export function lineLimit(bpmText: string, rap: boolean, bars = ''): number {
  const bpm = parseBpm(bpmText)
  const limit = bpm ? maxMoraForBpm(String(bpm), barsPerLine(bpmText, bars)) : DEFAULT_MAX_MORA
  return rap ? Math.round(limit * 1.5) : limit
}

/**
 * 歌っているところだけの長さの目安（秒）。BPM が無ければ null。
 * 1行を2小節か4小節（4拍子）として数え、目安より長い行はそのぶん増やす。前奏や間奏はふくまない。
 */
export function singingSeconds(moras: readonly number[], bpmText: string, rap = false, bars = ''): number | null {
  const bpm = parseBpm(bpmText)
  if (!bpm) return null
  const limit = lineLimit(bpmText, rap, bars)
  const lines = moras.reduce((sum, m) => sum + (m === 0 ? 0 : Math.max(1, Math.ceil(m / limit))), 0)
  return lines * barsPerLine(bpmText, bars) * 4 * (60 / bpm)
}

/** 「2分10秒」。目安なので10秒きざみに丸める */
export function secondsText(seconds: number): string {
  const rounded = Math.max(10, Math.round(seconds / 10) * 10)
  const m = Math.floor(rounded / 60)
  const s = rounded % 60
  if (m === 0) return `${s}秒`
  return s === 0 ? `${m}分` : `${m}分${s}秒`
}
