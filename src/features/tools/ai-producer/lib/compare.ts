import type { Step } from './types'

/**
 * 前に見たときと比べて、何が直って、何が残っているか。
 *
 * 入力から見つけたもの（detected）と、困りごとだけを比べる。
 * 「2曲作って聴き比べる」のような最後の一歩や、公開のルールは、直る・直らないの話ではない。
 */
export interface Progress {
  fixed: string[]
  left: string[]
  added: string[]
}

export interface SeenStep { id: string; short: string }

const comparable = (s: Step) => s.detected || s.id.startsWith('trouble-')

export function remember(steps: readonly Step[]): SeenStep[] {
  return steps.filter(comparable).map((s) => ({ id: s.id, short: s.short }))
}

export function compareSteps(before: readonly SeenStep[], after: readonly SeenStep[]): Progress {
  const was = new Set(before.map((s) => s.id))
  const is = new Set(after.map((s) => s.id))
  return {
    fixed: before.filter((s) => !is.has(s.id)).map((s) => s.short),
    left: after.filter((s) => was.has(s.id)).map((s) => s.short),
    added: after.filter((s) => !was.has(s.id)).map((s) => s.short),
  }
}
