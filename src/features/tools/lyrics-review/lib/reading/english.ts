import { ACRONYMS, ENGLISH, LETTERS } from './data/english'
import { kanaMora } from './kana'

/**
 * つづりから数えた音節の数。母音のかたまりを数え、読まない e などを引く。
 * あくまで目安なので、表に無い語では必ず「推定」の印を付ける。
 */
export function countSyllables(word: string): number {
  const w = word.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')
  if (!w) return 0
  if (w.length <= 2) return 1
  let count = (w.replace(/^y/, '').match(/[aeiouy]+/g) ?? []).length
  // 語末の読まない e（make）。table・little のように「子音＋le」で終わる語は読む
  if (/[^aeiouy]e$/.test(w) && !/[^aeiouyl]le$/.test(w)) count -= 1
  // moved・smiled の ed は読まない（wanted・needed は読む）
  if (/[^aeiouytd]ed$/.test(w)) count -= 1
  // times・lives の es も読まない（kisses・changes は読む）
  if (/[^aeiouyszxcgh]es$/.test(w) || /[^cs]hes$/.test(w)) count -= 1
  // going・crying・being は、母音が続いていても2つに分かれる
  if (/[aeiouy]ing/.test(w)) count += 1
  return Math.max(1, count)
}

interface EnglishEntry {
  kana: string
  syllables: number
}

const TABLE = new Map<string, EnglishEntry>()
for (const entry of ENGLISH.split(/\s+/)) {
  if (!entry) continue
  const [word, rest] = entry.split('/')
  const [kana, count] = rest.split(':')
  TABLE.set(word, { kana, syllables: count ? Number(count) : countSyllables(word) })
}

export function lookupEnglish(word: string): EnglishEntry | null {
  const w = word.toLowerCase()
  const hit = TABLE.get(w)
  if (hit) return hit
  // singin' → singing、dancin' → dancing
  if (w.endsWith("in'")) return TABLE.get(`${w.slice(0, -1)}g`) ?? null
  // friend's・love's のような 's は音節を増やさない（語の終わりが s・z の音のときを除く）
  if (/[^sxz]'s$/.test(w)) {
    const base = TABLE.get(w.slice(0, -2))
    if (base) return { kana: `${base.kana}ず`, syllables: base.syllables }
  }
  return null
}

/** 略語として読むなら、その読み。ふつうの英単語なら null */
export function readAcronym(word: string): string | null {
  if (!/^[A-Z]{1,6}$/.test(word)) return null
  if (ACRONYMS[word]) return ACRONYMS[word]
  // OK・I・LOVE のように、英単語の表にある語は単語として読む
  if (TABLE.has(word.toLowerCase())) return null
  if (word.length <= 3 || !/[AEIOUY]/.test(word)) return [...word].map((ch) => LETTERS[ch]).join('')
  return null
}

export interface EnglishReading {
  kind: 'english' | 'acronym'
  reading: string
  mora: number
  known: boolean
}

export function readEnglish(word: string): EnglishReading {
  const acronym = readAcronym(word)
  if (acronym) return { kind: 'acronym', reading: acronym, mora: kanaMora(acronym), known: true }
  const entry = lookupEnglish(word)
  if (entry) return { kind: 'english', reading: entry.kana, mora: entry.syllables, known: true }
  return { kind: 'english', reading: word.toLowerCase(), mora: countSyllables(word), known: false }
}
