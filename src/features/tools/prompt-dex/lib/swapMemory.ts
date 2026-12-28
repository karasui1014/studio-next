import { BPM_MAX, BPM_MIN, SWAP_VOICE_LABELS, type Swap } from './swap'

/**
 * 差し替えの内容を、タブを閉じるまで覚える。
 *
 * 選び直したあと、曲の画面などへ行って戻ると、知らせなしに元の文へ戻っていた。
 * 見本1枚ぶんだけを覚える。何枚も覚えると、あとで開いた見本が、なぜか変わっているように見えるため。
 */
const KEY = 'studio-next:prompt-dex:last-swap'

export const isEmptySwap = (swap: Swap) => !swap.bpm && !swap.voice && !swap.instrument?.to

export function rememberSwap(id: string, swap: Swap): void {
  try {
    if (isEmptySwap(swap)) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, JSON.stringify({ id, swap }))
  } catch {
    /* 覚えられなくても使える */
  }
}

/** その1枚の差し替え。無い・読めないときは空（何も変えていない）。知らない値は捨てる */
export function recallSwap(id: string): Swap {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { id?: unknown; swap?: Record<string, unknown> } | null
    return saved?.id === id ? readSwap(saved.swap) : {}
  } catch {
    return {}
  }
}

/** 覚えておいた差し替えを読む。知らない値は捨てる */
export function readSwap(saved: unknown): Swap {
  if (typeof saved !== 'object' || saved === null) return {}
  const { bpm, voice, instrument } = saved as Record<string, unknown>
  const pair = instrument as { from?: unknown; to?: unknown } | null | undefined
  return {
    ...(typeof bpm === 'number' && bpm >= BPM_MIN && bpm <= BPM_MAX ? { bpm } : {}),
    ...(typeof voice === 'string' && Object.hasOwn(SWAP_VOICE_LABELS, voice) ? { voice: voice as Swap['voice'] } : {}),
    ...(typeof pair?.to === 'string' && (pair.from === null || typeof pair.from === 'string')
      ? { instrument: { from: pair.from, to: pair.to } }
      : {}),
  }
}
