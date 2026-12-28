import { EXTRA_KANJI_SOURCE, JOYO_SOURCE, type KanjiReading } from './data/kanji'
import { ADJECTIVES, GODAN, ICHIDAN } from './data/verbs'
import { WORD_SOURCES } from './data/words'
import { isKanji, joinOn, toHiragana } from './kana'

/** 活用の型。五段は終止形の行（く・ぐ・す…）、1 は一段、い は形容詞、来 は「来る」 */
export type VerbClass = 'く' | 'ぐ' | 'す' | 'つ' | 'ぬ' | 'ぶ' | 'む' | 'る' | 'う' | '1' | 'い' | '来'

export interface VerbEntry {
  /** 送りがなの前まで（開ける なら「開け」、開く なら「開」） */
  stem: string
  reading: string
  cls: VerbClass
}

export interface Dictionary {
  words: ReadonlyMap<string, string>
  verbs: ReadonlyMap<string, readonly VerbEntry[]>
  kanji: ReadonlyMap<string, KanjiReading>
  /** いちばん長い見出しの文字数（探す範囲を区切るため） */
  longest: number
  /** 見出しの数（名詞など＋動詞・形容詞） */
  size: number
}

/**
 * 見出しだけの項目の読みを、漢字表から作る。
 * 漢字だけの語は音をつなぎ（退屈＝たいくつ）、かなの混じる語は訓をつなぐ（走る＝はし＋る）。
 * この決まりどおりに読める語は、辞書に読みを書かずに済む（＝読み込む量が減る）。推定ではなく、確かめた読み。
 */
function deriveReading(surface: string, kanji: ReadonlyMap<string, KanjiReading>): string {
  const chars = [...surface]
  if (chars.length > 1 && chars.every(isKanji)) {
    return joinOn(chars.map((ch) => kanji.get(ch)?.on || kanji.get(ch)?.kun || ''))
  }
  return chars.map((ch) => (isKanji(ch) ? kanji.get(ch)?.kun || kanji.get(ch)?.on || '' : toHiragana(ch))).join('')
}

function each(source: string, kanji: ReadonlyMap<string, KanjiReading>, visit: (surface: string, reading: string) => void) {
  for (const entry of source.split(/\s+/)) {
    if (!entry) continue
    const at = entry.indexOf('/')
    if (at < 0) visit(entry, deriveReading(entry, kanji))
    else visit(entry.slice(0, at), entry.slice(at + 1))
  }
}

export function buildDictionary(): Dictionary {
  const words = new Map<string, string>()
  const verbs = new Map<string, VerbEntry[]>()
  const kanji = new Map<string, KanjiReading>()
  let longest = 1

  for (const entry of (JOYO_SOURCE + EXTRA_KANJI_SOURCE).split(/\s+/)) {
    if (!entry) continue
    const parts = /^(.)([ァ-ヶー]*)([ぁ-ん]*)$/.exec(entry)
    if (parts && !kanji.has(parts[1])) kanji.set(parts[1], { on: toHiragana(parts[2]), kun: parts[3] })
  }

  for (const source of WORD_SOURCES) {
    each(source, kanji, (surface, reading) => {
      // 先に書いたほうを優先する（題材ごとの表の順＝よく使う順）
      if (!words.has(surface)) words.set(surface, reading)
      longest = Math.max(longest, surface.length)
    })
  }

  let verbCount = 0
  const addVerb = (source: string, clsOf: (surface: string) => VerbClass) =>
    each(source, kanji, (surface, reading) => {
      const stem = surface.slice(0, -1)
      const list = verbs.get(stem) ?? []
      list.push({ stem, reading: reading.slice(0, -1), cls: clsOf(surface) })
      verbs.set(stem, list)
      verbCount += 1
      longest = Math.max(longest, stem.length)
    })
  addVerb(GODAN, (s) => s[s.length - 1] as VerbClass)
  addVerb(ICHIDAN, () => '1')
  addVerb(ADJECTIVES, () => 'い')
  verbs.set('来', [{ stem: '来', reading: 'く', cls: '来' }])
  verbCount += 1

  return { words, verbs, kanji, longest, size: words.size + verbCount }
}
