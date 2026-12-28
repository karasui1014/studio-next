import type { MvPlanDetail } from './types'

/**
 * 英語にできなかった言葉の、自分で入れた英語。
 *
 * 辞書は、どれだけ足しても曲の数には追いつかない。英語を1回入れたら全部のカットに入り、
 * 次の曲でも同じ言葉なら聞き直さないように、端末に残す（外へは送らない）。
 */
export const WORDS_KEY = 'studio-next:mv-idea:words:v1'

/** 言葉（日本語）→ 英語 */
export type OwnWords = Record<string, string>

const MAX_WORDS = 500
export const MAX_ENGLISH = 160

const JA = /[ぁ-んァ-ヶ一-龯々]/

/** 引用符と改行を落とす。プロンプトの中で、引用の終わりとまちがえられないようにする */
export const tidyEnglish = (text: string): string =>
  text.normalize('NFKC').replace(/[“”"「」]/g, '').replace(/\s+/g, ' ').trim().replace(/[.。,、\s]+$/, '').slice(0, MAX_ENGLISH)

/** プロンプトに入れてよい英語か。日本語が混ざっていると、入れても元と同じになってしまう */
export const isEnglish = (text: string): boolean => /[A-Za-z]/.test(text) && !JA.test(text)

/** 知らない形のものは使わない。`__proto__` のような名前で、ほかの物を書きかえないようにもする */
export function cleanWords(raw: unknown): OwnWords {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const list = Object.entries(raw).filter((e): e is [string, string] => JA.test(e[0]) && typeof e[1] === 'string')
    .map(([ja, en]) => [ja, tidyEnglish(en)] as const).filter(([, en]) => isEnglish(en))
  return Object.fromEntries(list.slice(-MAX_WORDS))
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
function safeStorage(): Store | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

export function readWords(storage: Store | null = safeStorage()): OwnWords {
  try { return cleanWords(JSON.parse(storage?.getItem(WORDS_KEY) ?? 'null')) } catch { return {} }
}

/**
 * 足す・消す。書く直前に読み直すので、別のタブで足した言葉を消さない。
 * 残せなかったときは saved が false。その場合も、いまの画面では使えるように words は返す。
 */
export function changeWords(add: OwnWords, remove: string[] = [], storage: Store | null = safeStorage()): { words: OwnWords; saved: boolean } {
  const gone = new Set([...remove, ...Object.keys(add)])
  const words = cleanWords({ ...Object.fromEntries(Object.entries(readWords(storage)).filter(([ja]) => !gone.has(ja))), ...add })
  try {
    if (!storage) return { words, saved: false }
    storage.setItem(WORDS_KEY, JSON.stringify(words))
    return { words, saved: true }
  } catch {
    return { words, saved: false }
  }
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const ARTICLE = /^(the|a|an)\s+/i
/** 冠詞の要らない書き出し（冠詞つき・持ち主つき・数・固有の名前・前置詞など） */
const BARE = /^(the|a|an|my|your|his|her|their|its|our|this|that|these|those|one|two|three|some|many|every|each|all|no|in|on|at|by|with|under|over|inside|behind|from|of|near|along|to|\d|[A-Z])/

/** 1つのプロンプトの中の “日本語” を、入れた英語に置きかえる */
export function applyWords(prompt: string, words: OwnWords | undefined): string {
  if (!words || !prompt || !JA.test(prompt)) return prompt
  let out = prompt
  for (const [ja, en] of Object.entries(words)) {
    if (!out.includes(ja)) continue
    const quoted = `“${escaped(ja)}”`
    // 「the man (“駅で働く男”)」。人や場所の種類だけ英語にして、書いてあった言葉を添えた形
    out = out.replace(new RegExp(`\\b(the|a|an) (?:[\\w'-]+ ){1,4}\\(${quoted}\\)`, 'gi'),
      (_, a: string) => (BARE.test(en) && !ARTICLE.test(en) ? en : `${a} ${en.replace(ARTICLE, '')}`))
    // 歌う言葉は、曲と同じでないといけないので変えない
    out = out.replace(new RegExp(`(does exactly this: )?(?<!along with it: )${quoted}`, 'g'), (all: string, does: string | undefined, at: number) => {
      const before = out.slice(0, at)
      // うしろに動きが続くときは主語なので、文の頭や見出しのあとでも the が要る
      const named = !BARE.test(en) && /^ (\w+ly )?[a-z]+s\b/.test(out.slice(at + all.length)) ? `the ${en}` : en
      if (does) return /^(?!this\b|his\b|its\b)[a-z]+s\b/.test(en) ? en : `${does}${en}`
      if (/(^|[.!?]\s+|\n)$/.test(before)) return named.charAt(0).toUpperCase() + named.slice(1)
      if (/\b(the|a|an|his|her|their|its|my|another|one|this|that|\d+)\s$/i.test(before)) return en.replace(ARTICLE, '')
      // 文の途中の名前には the を補う。「Setting: 」のような見出しのあとや、並べて書く所には要らない
      return /[a-z]\s$/.test(before) && !BARE.test(en) ? `the ${en}` : named
    })
    // 引用の外に残っているもの
    out = out.split(/(“[^”]*”)/).map((part, i) => (i % 2 ? part : part.replace(new RegExp(`(?<![ぁ-んァ-ヶー一-龯々])${escaped(ja)}(?![ぁ-んァ-ヶー一-龯々])`, 'g'), en))).join('')
  }
  return out
}

/** 企画1つぶんの、英語のプロンプト全部に入れる。参照画像の文は作り直さないので、入れる前の文も持っておく */
export function applyToDetail(detail: MvPlanDetail, words: OwnWords): MvPlanDetail {
  const own = Object.keys(words).length > 0 ? words : undefined
  const put = (t: string) => applyWords(t, own)
  return {
    ...detail,
    words: own,
    shots: detail.shots.map((s) => ({ ...s, imagePrompt: put(s.imagePrompt), videoPrompt: put(s.videoPrompt), negativePrompt: put(s.negativePrompt) })),
    ...(detail.references ? { references: detail.references.map((r) => {
      const raw = r.promptRaw ?? r.prompt
      const prompt = put(raw)
      const { promptRaw: _p, ...rest } = r
      return { ...rest, prompt, ...(prompt !== raw ? { promptRaw: raw } : {}) }
    }) } : {}),
    ...(detail.generations ? { generations: detail.generations.map((g) => ({ ...g, prompt: put(g.prompt) })) } : {}),
  }
}
