/**
 * Version 1 から移植したロジックが必要とする最小限の定義。
 * V1 の共有ファイルには関係ない定義も多いので、必要な分だけを写している。
 */

export type SongStatus = 'idea' | 'lyrics' | 'suno' | 'mv' | 'published'

export type AiProviderId = 'mock'

/** localStorage のキー。V1と別の名前空間にして、V1のデータを壊さない。 */
export const STORAGE_KEYS = {
  promptDexUser: 'studio-next:prompt-dex:user:v1',
  promptDexFavorites: 'studio-next:prompt-dex:favorites:v1',
} as const

/** 端末内で使う通し番号の代わり。同じ答えかどうかを比べるときは、id を除いて見る */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}
