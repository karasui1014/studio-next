/**
 * ショット表の「文を直す」・人物と色の設定・英語の欄に、書きかけた内容。
 *
 * ■ なぜ作ったか
 * 書きかけは欄の中だけで持っていたので、カットを閉じる・別の画面へ移る・読み込み直すだけで消えていた。
 * 「この内容にする」を押すまでは企画に入れず、書きかけとして別に残す。
 *
 * ■ しくみ
 * 欄ごとに「書きはじめたときの文（from）」と「いまの文（to）」を持つ。
 * 元の文が別のものに変わっていたら（別の場面にした・別の人の画面で直したなど）、その書きかけは使わない。
 */
export type Typed = Record<string, { from: string; to: string }>

export interface Typing {
  /** カットのID → 欄 */
  shots: Record<string, Typed>
  /** 人物・色・画風の設定 */
  look: Typed
  /** 英語にできなかった言葉 → 英語 */
  words: Typed
}

/** 企画のID → 書きかけ */
export type TypingBook = Record<string, Typing>

export const NO_TYPING: Typing = { shots: {}, look: {}, words: {} }

/** 書きかけを覚えておく企画の数。企画は10件ほどで入れかわるので、それより少し多く持つ */
const MAX_BOOK = 20

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isTypedField = (v: unknown): v is { from: string; to: string } => isRec(v) && typeof v.from === 'string' && typeof v.to === 'string'
const cleanTyped = (v: unknown): Typed => (isRec(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, Typed[string]] => isTypedField(e[1]))) : {})
const isEmpty = (t: Typing) => Object.keys(t.shots).length + Object.keys(t.look).length + Object.keys(t.words).length === 0

/** その企画の書きかけ。知らない形のものは使わない */
export function typingOf(book: unknown, runId: string | null | undefined): Typing {
  const raw = runId && isRec(book) && Object.hasOwn(book, runId) ? book[runId] : null
  if (!isRec(raw)) return NO_TYPING
  const shots = isRec(raw.shots) ? Object.fromEntries(Object.entries(raw.shots).map(([id, t]) => [id, cleanTyped(t)] as const).filter(([, t]) => Object.keys(t).length > 0)) : {}
  return { shots, look: cleanTyped(raw.look), words: cleanTyped(raw.words) }
}

/** 書きかけを入れかえる。何も書いていない企画は、覚えておかない */
export function withTyping(book: TypingBook, runId: string, change: Partial<Typing>): TypingBook {
  const next: Typing = { ...typingOf(book, runId), ...change }
  const { [runId]: _old, ...rest } = book
  const kept = isEmpty(next) ? rest : { ...rest, [runId]: next }
  return Object.fromEntries(Object.entries(kept).slice(-MAX_BOOK))
}

/** 1つのカットの書きかけを入れかえる */
export function withShotTyping(typing: Typing, shotId: string, typed: Typed): Typing['shots'] {
  const { [shotId]: _old, ...rest } = typing.shots
  return Object.keys(typed).length > 0 ? { ...rest, [shotId]: typed } : rest
}

/** 保存してある文に、書きかけを重ねる。元の文が変わっている欄は、保存してあるほうを使う */
export function restore<T extends Record<string, string>>(saved: T, typed: Typed | undefined): T {
  const out: Record<string, string> = { ...saved }
  for (const [key, value] of Object.entries(typed ?? {})) if (Object.hasOwn(saved, key) && saved[key] === value.from) out[key] = value.to
  return out as T
}

/** 保存してある文と、いまの欄のちがう所だけを取り出す */
export function differ(saved: Record<string, string>, now: Record<string, string>): Typed {
  return Object.fromEntries(Object.keys(now).filter((k) => now[k] !== (saved[k] ?? '')).map((k) => [k, { from: saved[k] ?? '', to: now[k] }]))
}

/** いまも使える書きかけが残っているか */
export const hasTyping = (saved: Record<string, string>, typed: Typed | undefined): boolean =>
  Object.keys(differ(saved, restore(saved, typed))).length > 0
