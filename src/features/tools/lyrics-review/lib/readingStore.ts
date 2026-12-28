import { toHiragana } from './reading'

/**
 * 利用者が直した読みを、端末に覚えておく。
 * 次に同じ語が出てきたときも、その読みで拍数を数える。
 */
export const READINGS_KEY = 'studio-next:lyrics-review:readings:v1'

/** ひらがな・カタカナ・のばす音だけ（「ー」だけは不可）。漢字や記号が混ざると拍を数えられない */
export const isKanaReading = (text: string): boolean => /^[ぁ-ゖー]*[ぁ-ゖ][ぁ-ゖー]*$/.test(toHiragana(text.trim()))

export function cleanReadings(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (key && typeof value === 'string' && isKanaReading(value)) out[key] = toHiragana(value.trim())
  }
  return out
}

export function readReadings(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Record<string, string> {
  try {
    return cleanReadings(JSON.parse(storage?.getItem(READINGS_KEY) ?? 'null'))
  } catch {
    return {}
  }
}

/** 覚えられたら true。空き容量が足りないときも、画面の拍数だけは直したままにする */
export function writeReadings(readings: Record<string, string>, storage: Pick<Storage, 'setItem'> | null = safeStorage()): boolean {
  try {
    if (!storage) return false
    storage.setItem(READINGS_KEY, JSON.stringify(readings))
    return true
  } catch {
    return false
  }
}

/** 直した読み1つ。reading が null なら、覚えた読みを忘れる */
export interface ReadingChange {
  key: string
  reading: string | null
}

export function changeReadings(readings: Record<string, string>, changes: readonly ReadingChange[]): Record<string, string> {
  const next = { ...readings }
  for (const { key, reading } of changes) {
    if (reading === null) delete next[key]
    else next[key] = reading
  }
  return next
}

/**
 * 直した読みだけを、いま端末にある読みに足して書く。
 * 画面が開いたときの読みをまるごと書くと、別のタブで直した読みが消える。
 */
export function saveReadings(
  changes: readonly ReadingChange[],
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(),
): { ok: boolean; readings: Record<string, string> } {
  const readings = changeReadings(readReadings(storage), changes)
  return { ok: writeReadings(readings, storage), readings }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
