import { ACTS } from './motifData/acts'
import { MORE } from './motifData/more'
import { NATURE } from './motifData/nature'
import { PLACES } from './motifData/places'
import { PROPS } from './motifData/props'
import { PEOPLE } from './motifData/who'
import type { Motif } from './motifData/kit'

export type {
  CutCondition, CutLine, Line, Material, Motif, MotifKind, TimeOfDay,
} from './motifData/kit'

/**
 * 言葉 → 映像の素の辞書。
 * 曲の説明や歌詞に出てくる言葉から、場所・小道具・人物・天気・時間・動作を拾うために使う。
 * 中身は motifData/ に種類ごとに分けて置く。
 */
export const MOTIFS: Motif[] = [...PLACES, ...PROPS, ...PEOPLE, ...NATURE, ...ACTS, ...MORE]

const BY_ID = new Map(MOTIFS.map((m) => [m.id, m]))

export function motifById(id: string): Motif | undefined {
  return BY_ID.get(id)
}

interface KeyEntry {
  key: string
  motif: Motif
}

/** 長い言葉から先に当てる。「港町の灯台」の「灯台」を「灯」が横取りしないように */
const KEY_TABLE: KeyEntry[] = MOTIFS.flatMap((m) => m.keys.map((key) => ({ key, motif: m })))
  .filter((e) => e.key.length > 0)
  .sort((a, b) => b.key.length - a.key.length)

const isKanji = (c: string) => /[一-龯々〆ヶ]/.test(c)
const isKatakana = (c: string) => /[ァ-ヴー]/.test(c)
const isHiragana = (c: string) => /[ぁ-ん]/.test(c)
const isAscii = (c: string) => /[A-Za-z0-9]/.test(c)

/** ひらがなの短い言葉の前後に来てよい助詞。「ねころぶ」の「ねこ」などを拾わないため */
const PARTICLE_BEFORE = 'のをとがはにもやで'
const PARTICLE_AFTER = 'がはをのにとでもへやたちさ'

/** 前後の文字を見て、別の言葉の一部になっていないかを確かめる */
function standsAlone(text: string, at: number, key: string): boolean {
  const before = text[at - 1] ?? ''
  const after = text[at + key.length] ?? ''
  if (/^[\x20-\x7e]+$/.test(key)) return !isAscii(before) && !isAscii(after)
  if (key.length === 1) {
    if (isKanji(key)) {
      if (isKanji(before) || isKanji(after)) return false
      // 「アニメ風の」「A24風」の「風」は、天気の風ではない
      if (key === '風' && (isKatakana(before) || isAscii(before) || before === 'い')) return false
      return true
    }
    return false
  }
  if ([...key].every(isKatakana)) {
    return key.length >= 4 || (!isKatakana(before) && !isKatakana(after))
  }
  if ([...key].every(isHiragana)) {
    if (text.startsWith(key, at + key.length)) return false // 「もやもや」「ばらばら」
    if (key.length >= 4) return true
    if (before && isHiragana(before) && !PARTICLE_BEFORE.includes(before)) return false
    if (key.length === 2 && after && isHiragana(after) && !PARTICLE_AFTER.includes(after)) return false
  }
  return true
}

/** 「海のない街」のように、無いと書かれているもの */
const ABSENT = /^(の|が|は|も)?(ない|無い|無き|なき)/

export interface MotifMatch {
  motif: Motif
  /** 文の中に出てきた言葉 */
  word: string
  index: number
  /** 「海のない街」のように、無いと書かれている */
  absent: boolean
}

/** 文の中の言葉を辞書と突き合わせる。長い言葉が使った文字は、短い言葉では使わない */
export function matchMotifs(text: string): MotifMatch[] {
  const source = String(text ?? '')
  const lower = source.toLowerCase()
  const used = new Uint8Array(source.length)
  const out: MotifMatch[] = []
  for (const { key, motif } of KEY_TABLE) {
    const needle = key.toLowerCase()
    let at = lower.indexOf(needle)
    while (at !== -1) {
      let free = true
      for (let i = at; i < at + needle.length; i++) if (used[i]) { free = false; break }
      if (free && standsAlone(source, at, key)) {
        for (let i = at; i < at + needle.length; i++) used[i] = 1
        out.push({
          motif,
          word: source.slice(at, at + needle.length),
          index: at,
          absent: ABSENT.test(source.slice(at + needle.length, at + needle.length + 4)),
        })
      }
      at = lower.indexOf(needle, at + 1)
    }
  }
  return out.sort((a, b) => a.index - b.index)
}
