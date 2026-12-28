import { hasJapanese, squash } from './text'

/**
 * 効き目の確認：「書いたスタイル」と「Suno の曲ページに出ているスタイル」を、句ごとに比べる。
 *
 * ■ 分かること・分からないこと
 * 分かるのは「書いた言葉が、Suno の側の文に残っているか」だけ。音は聴いていない。
 * だから「見当たらない＝効いていない」とは言わない。曲に入っているかは、聴いて確かめてもらう。
 * 端末の中で文字を比べるだけで、AIは使わない（同じ文なら、いつも同じ答え）。
 */

export interface KeptPhrase {
  written: string
  /** Suno の側で対応していた句 */
  shown: string
  /** 言い方が変わったときや、Suno が言葉を足したときの説明 */
  note?: string
}

export interface PartialPhrase {
  written: string
  shown: string
  kept: string[]
  missing: string[]
  note?: string
}

export interface StyleComparison {
  kept: KeptPhrase[]
  partial: PartialPhrase[]
  /** 見当たらない句 */
  missing: string[]
  /** 見当たらない句のうち、「無し」と「有り」が逆になって出ているもの */
  opposite: { written: string; shown: string }[]
  /** Suno が足した句 */
  added: string[]
  /** 書いた文が、そのままの並びで残っている */
  identical: boolean
  /** 片方だけが日本語で、文字では比べられない */
  languageGap: boolean
}

/** 比べるときに数えない、つなぎの言葉 */
const SKIP = new Set([
  'and', 'with', 'the', 'a', 'an', 'of', 'in', 'on', 'at', 'for', 'to', 'by', 'that', 'is', 'are', 'its', 'it', 'like',
])

/** つなげて1つの言葉になるもの。先にまとめておく（「と」で切ったり、別の言葉に数えたりしないため） */
const JOINED: [RegExp, string][] = [
  [/\bdrum(?:s)? (?:and|&|n) bass\b|\bd&b\b|\bdnb\b/g, 'drumandbass'],
  [/\bcall[- ]and[- ]response\b/g, 'callandresponse'],
  [/\brhythm (?:and|&) blues\b|\br ?(?:&|and|n) ?b\b|\brnb\b/g, 'rnb'],
  [/\brock (?:and|&|n) roll\b/g, 'rockandroll'],
  [/\bjapanese pop\b/g, 'jpop'],
  [/\bjapanese rock\b/g, 'jrock'],
  [/\bkorean pop\b/g, 'kpop'],
]

/** 同じものを指す言い方 */
const SAME_WORD: Record<string, string> = {
  vocalist: 'vocal', singer: 'vocal', voice: 'vocal', vox: 'vocal', singing: 'vocal',
  synthesizer: 'synth', sax: 'saxophone', rhode: 'rhodes', percussive: 'percussion',
  women: 'female', woman: 'female', man: 'male', men: 'male',
  melancholy: 'melancholic', nostalgia: 'nostalgic', clap: 'handclap', emotive: 'emotional',
}

function normalizeText(text: string): string {
  let t = text.normalize('NFKC').toLowerCase().replace(/[’`]/g, "'").replace(/[‐‑‒−]/g, '-')
  for (const [re, word] of JOINED) t = t.replace(re, word)
  return t
    .replace(/(\d)\s*bpm\b/g, '$1 bpm')
    // ハイフンは詰める（mid-tempo ＝ midtempo）。「mid tempo」との差は、2語をつなげた形で吸収する
    .replace(/(\w)-(?=\w)/g, '$1')
}

/** 複数形と言い方の違いをそろえる */
function stem(word: string): string {
  if (SAME_WORD[word]) return SAME_WORD[word]
  const single = word.length > 3 && /[^s]s$/.test(word) && !/(?:us|is|ous|bass|brass)$/.test(word) ? word.slice(0, -1) : word
  return SAME_WORD[single] ?? single
}

interface Token { raw: string; key: string }

/** 打ち消しの言葉。「no drums」の drums は、「drums」とは反対の意味になる */
const NEGATIVE = new Set(['no', 'without', 'non', 'zero'])
const NOT = '!'
const flip = (key: string) => (key.startsWith(NOT) ? key.slice(1) : NOT + key)

const wordsOf = (text: string): string[] =>
  (normalizeText(text).match(/[a-z0-9#'&]+|[ぁ-ゖァ-ヺー一-龠々]+/g) ?? []).filter((w) => !SKIP.has(w))

function tokensOf(phrase: string): Token[] {
  const words = wordsOf(phrase)
  // 打ち消しは、句の終わりまでかかるとみなす。言葉そのものに印を付けて、有り・無しを取り違えないようにする
  const at = words.findIndex((w) => NEGATIVE.has(w))
  if (at < 0 || at === words.length - 1) return words.map((raw) => ({ raw, key: stem(raw) }))
  return words
    .map((raw, i) => (i > at ? { raw: `no ${raw}`, key: NOT + stem(raw) } : { raw, key: stem(raw) }))
    .filter((_, i) => i !== at)
}

/** 句に分ける。カンマ・改行・読点・文の切れ目・and／with で切る */
export function splitStyle(text: string): string[] {
  const guarded = text
    .normalize('NFKC')
    .replace(/\b(drums?|call|rhythm|rock|r)( ?)(and|&|n)\2(bass|response|blues|roll|b)\b/gi, (m) =>
      m.replace(/\s+/g, '\uE000'))
  const seen = new Set<string>()
  return guarded
    .split(/[,、,;\n|]+|[.。](?:\s+|$)|\s+[—–-]\s+|:\s+|\s+(?:and|with|&)\s+/i)
    .map((p) => p.replace(/\uE000/g, ' ').replace(/^(?:and|with|an?|the)\s+/i, '').replace(/^[\s"'“”[\]()]+|[\s"'“”[\]().]+$/g, '').trim())
    .filter((p) => {
      const key = tokensOf(p).map((t) => t.key).join(' ')
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

/** 言葉の集まり。「mid tempo」と「midtempo」のように、間が空いているだけのものも同じとみなす */
function keySet(tokens: Token[]): Set<string> {
  const set = new Set(tokens.map((t) => t.key))
  for (let i = 0; i < tokens.length - 1; i++) set.add(tokens[i].raw + tokens[i + 1].raw)
  return set
}

function matchTokens(tokens: Token[], target: Set<string>): boolean[] {
  const hit = tokens.map((t) => target.has(t.key))
  for (let i = 0; i < tokens.length - 1; i++) {
    if (target.has(tokens[i].raw + tokens[i + 1].raw)) hit[i] = hit[i + 1] = true
  }
  return hit
}

/** 大文字小文字・ハイフン・すき間・複数形だけの違いは「同じ」とみなす */
function looksSame(a: string, b: string): boolean {
  const flat = (t: string) => squash(t.replace(/([A-Za-z]{3,})s\b/g, '$1'))
  return flat(a) === flat(b)
}

const isNumber = (t: Token) => /^\d+$/.test(t.key)

const splitHits = (tokens: Token[], hit: boolean[]) => ({
  kept: tokens.filter((_, i) => hit[i]).map((t) => t.raw),
  missing: tokens.filter((_, i) => !hit[i]).map((t) => t.raw),
})

/** 片方で「無し」と書いてある言葉が、もう片方では全部「有り」になっている */
function isOpposite(a: Token[], b: Token[]): boolean {
  const denied = (x: Token[], y: Token[]) => {
    const no = x.filter((t) => t.key.startsWith(NOT))
    return no.length > 0 && no.every((t) => y.some((o) => o.key === flip(t.key)))
  }
  return denied(a, b) || denied(b, a)
}

/** 言葉そのものは同じ種類でも、それだけでは「残った」と言えないもの */
const WEAK = new Set(['bpm', 'music', 'song', 'style', 'sound', 'production', 'mix', 'feel', 'vibe', 'pop', 'track', 'tempo'])

interface Shown { text: string; tokens: Token[]; keys: Set<string>; used: boolean }

export function compareStyles(written: string, shown: string): StyleComparison {
  const mine = splitStyle(written)
  const theirs: Shown[] = splitStyle(shown).map((text) => {
    const tokens = tokensOf(text)
    return { text, tokens, keys: keySet(tokens), used: false }
  })
  const result: StyleComparison = {
    kept: [], partial: [], missing: [], opposite: [], added: [],
    identical: wordsOf(written).join(' ') === wordsOf(shown).join(' '),
    languageGap: mine.length > 0 && theirs.length > 0 && hasJapanese(written) !== hasJapanese(shown),
  }

  for (const phrase of mine) {
    const tokens = tokensOf(phrase)
    const scored = theirs
      .map((s) => {
        const hit = matchTokens(tokens, s.keys)
        return { s, hit, n: hit.filter(Boolean).length }
      })
      .filter((x) => x.n > 0)
      // 当たりが多い句。同じなら、余分な言葉が少ないほう
      .sort((a, b) => b.n - a.n || a.s.tokens.length - b.s.tokens.length)
    const best = scored[0]

    if (best && best.n === tokens.length) {
      best.s.used = true
      const mineKeys = keySet(tokens)
      const extra = best.s.tokens.filter((t, i, all) =>
        !mineKeys.has(t.key) && !mineKeys.has(t.raw + (all[i + 1]?.raw ?? '')) && !mineKeys.has((all[i - 1]?.raw ?? '') + t.raw))
      const sameText = looksSame(phrase, best.s.text)
      result.kept.push({
        written: phrase,
        shown: best.s.text,
        ...(extra.length ? { note: `Suno の側では、${extra.map((t) => t.raw).join('・')} が付いています` } : sameText ? {} : { note: '言い方が少し変わっています' }),
      })
      continue
    }

    // BPM の数字だけが変わったとき
    const number = tokens.find(isNumber)
    const tempo = number && tokens.some((t) => t.key === 'bpm')
      ? theirs.find((s) => s.keys.has('bpm') && s.tokens.some(isNumber))
      : undefined
    if (number && tempo && !tempo.keys.has(number.key)) {
      tempo.used = true
      const now = tempo.tokens.find(isNumber)!
      result.partial.push({
        written: phrase, shown: tempo.text,
        ...splitHits(tokens, matchTokens(tokens, tempo.keys)),
        note: `速さの数字が ${number.raw} から ${now.raw} に変わっています`,
      })
      continue
    }

    // 長い句が、Suno の側で短い句に分かれていることがある。書いた句にすっぽり入る句は、まとめて対応とみなす
    const mineKeys = keySet(tokens)
    const inside = theirs.filter((s) =>
      s.tokens.every((t) => mineKeys.has(t.key)) && s.tokens.some((t) => !WEAK.has(t.key)))
    if (inside.length > 0) {
      const target = new Set(inside.flatMap((s) => [...s.keys]))
      const hit = matchTokens(tokens, target)
      for (const s of inside) s.used = true
      const text = inside.map((s) => s.text).join(' ／ ')
      if (hit.every(Boolean)) result.kept.push({ written: phrase, shown: text, note: '別々の句に分かれています' })
      else result.partial.push({ written: phrase, shown: text, ...splitHits(tokens, hit) })
      continue
    }

    // 句の中心になる最後の言葉（vocal・guitar など）が残っているか、2語以上かつ半分以上が残っているときだけ「一部」とする。
    // 「warm strings」と「warm bass」の warm だけを拾って「残った」と言わないため
    const useful = best?.hit.some((h, i) => h && !WEAK.has(tokens[i].key))
    if (best && useful && (best.hit[tokens.length - 1] || (best.n >= 2 && best.n * 2 >= tokens.length))) {
      best.s.used = true
      result.partial.push({
        written: phrase,
        shown: best.s.text,
        ...splitHits(tokens, best.hit),
      })
    } else {
      result.missing.push(phrase)
      // 「no drums」と書いて「drums」が出ている（またはその逆）なら、ただ無いのとは違うので知らせる
      const against = theirs.find((s) => isOpposite(tokens, s.tokens))
      if (against) {
        against.used = true
        result.opposite.push({ written: phrase, shown: against.text })
      }
    }
  }

  result.added = theirs.filter((s) => !s.used).map((s) => s.text)
  return result
}

/** 使い方の見本。最初に開いた人が、何を貼ればよいか分かるように */
export const COMPARE_EXAMPLE = {
  written: 'city pop, groovy 110 BPM, funky electric bass and clean guitar, warm electric piano, smooth female vocal, tasteful sax, nostalgic 80s night vibe',
  shown: 'City pop, 112 BPM, funky slap bass, clean guitar licks, warm electric piano, smooth female vocals, lush strings, nostalgic',
}
