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

/** 別の言葉の中に、辞書の言葉がまるごと入っているもの（「短パン」は焼きたてのパンではない） */
const OTHER_WORDS = /(?<=[ぁ-ん])(まりかえ|りかえ|くりかえ|きかえ)[るらりれっ]|通りすがり|通りがかり|軽トラ|短パン|海パン|綿パン|バタフライピー|ラジオ体操|見舞い?|振る舞い?|仕舞い?|かけら(?=れ|せ)|段ボール|ダンボール|金魚(?=すくい)/g

/** 舞うのが自然の物なら、人の踊りではない（「雪が舞う」「桜の舞う」「舞う花びら」） */
const FLUTTERS = '雪|桜|さくら|サクラ|花|花びら|花吹雪|葉|落ち葉|木の葉|紙|紙片|砂|羽|羽根|蝶|ちょう|ちょうちょ|ほこり|灰|火の粉|光|風|塵|綿毛|シャボン玉|鳥'
const FLUTTER_BEFORE = new RegExp(`(${FLUTTERS})たち?$|(${FLUTTERS})$`)
const FLUTTER_AFTER = new RegExp(`^(${FLUTTERS})`)
function flutters(text: string, at: number, key: string): boolean {
  if (!/^舞[ういっえ]/.test(key)) return false
  const clause = text.slice(Math.max(0, at - 20), at).split(/[、。,.\n\s]/).pop() ?? ''
  const subject = clause.match(/^(.*)[がはもの][^がはもの]*$/)?.[1] ?? clause
  return FLUTTER_BEFORE.test(subject) || FLUTTER_AFTER.test(text.slice(at + key.length))
}

/** 「女騎士」「若侍」の、立場の前につく1字 */
export const PERSON_PREFIX = /(?:^|[^一-龯々])([女男若老新])$/

/** 「海のない街」のように、無いと書かれているもの */
const ABSENT = /^(の|が|は|も)?(ない|無い|無き|なき)/

/** 「教室に行けない」「故郷へ帰れない」のように、いまはいない場所だと分かる言い方 */
export const OUT_OF_REACH = /^(の中)?(に|へ|には|へは|まで)?(は|も)?(もう|まだ)?(行け|行か|入れ|入ら|戻れ|戻ら|帰れ|帰ら|通え|通わ|いられ|いなく|出られ|たどり着け|着け|近づけ)(ない|なかった|なく|ず|ません)/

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
  for (const m of source.matchAll(OTHER_WORDS)) used.fill(1, m.index, m.index + m[0].length)
  for (const { key, motif } of KEY_TABLE) {
    const needle = key.toLowerCase()
    let at = lower.indexOf(needle)
    while (at !== -1) {
      let free = true
      for (let i = at; i < at + needle.length; i++) if (used[i]) { free = false; break }
      const alone = standsAlone(source, at, key)
        || (motif.kind === 'who' && key.length === 1 && PERSON_PREFIX.test(source.slice(Math.max(0, at - 2), at)) && !isKanji(source[at + 1] ?? ''))
      if (free && alone && !flutters(source, at, key)) {
        for (let i = at; i < at + needle.length; i++) used[i] = 1
        out.push({
          motif,
          word: source.slice(at, at + needle.length),
          index: at,
          absent: ABSENT.test(source.slice(at + needle.length, at + needle.length + 4))
            // 「教室に行けない」「故郷へ帰れない」の場所は、いまいる所ではない
            || (motif.kind === 'place' && OUT_OF_REACH.test(source.slice(at + needle.length, at + needle.length + 14))),
        })
      }
      at = lower.indexOf(needle, at + 1)
    }
  }
  return out.sort((a, b) => a.index - b.index)
}
