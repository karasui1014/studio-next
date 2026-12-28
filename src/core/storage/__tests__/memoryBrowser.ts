import { vi } from 'vitest'

/** テスト用の、端末の保存領域と window。control.full を true にすると「空きが足りない」状態になる */
export function installBrowser(seed: Record<string, unknown> = {}) {
  const map = new Map<string, string>(
    Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
  )
  const control = { full: false, writes: 0 }
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (control.full) throw new Error('QuotaExceededError')
      control.writes++
      map.set(k, String(v))
    },
    removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size },
  }
  const target = new EventTarget()
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('window', Object.assign(target, { localStorage: storage }))
  return {
    control,
    target,
    get: (k: string) => JSON.parse(map.get(k) ?? 'null') as unknown,
    keys: () => [...map.keys()],
  }
}
