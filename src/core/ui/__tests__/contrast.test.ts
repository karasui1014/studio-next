// @ts-expect-error node の型は入れていない（使うのは、このテストの中だけ）
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// ?raw で読むと、テストの仕組みが CSS を空にして渡すので、ファイルとして読む
const css: string = readFileSync('src/index.css', 'utf8')

/**
 * 文字の色が、載る地の色に対して読める濃さか（明るさの比4.5以上）。
 * うすい同じ色の地（bg-mv/15 text-mv など）に載せる所が多いので、その組み合わせも確かめる。
 */
type Rgb = [number, number, number]

function toRgb(hsl: string): Rgb {
  const [h, s, l] = hsl.split(' ').map((v) => Number.parseFloat(v))
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0), f(8), f(4)]
}
const lum = (c: Rgb): number => {
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: Rgb, b: Rgb): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
const over = (top: Rgb, under: Rgb, alpha: number): Rgb => top.map((v, i) => v * alpha + under[i] * (1 - alpha)) as Rgb

const block = (selector: string): Record<string, string> => {
  const body = css.slice(css.indexOf(`\n  ${selector} {`)).split('\n  }')[0]
  return Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*([\d.]+ [\d.]+% [\d.]+%);/g)].map((m) => [m[1], m[2]]))
}
const light = block(':root')
const dark = { ...light, ...block('.dark') }
const THEMES: Record<string, Record<string, string>> = { ライト: light, ダーク: dark, 琥珀: { ...dark, ...block('.theme-amber') } }
const COLORS = ['primary', 'suno', 'mv', 'youtube', 'destructive', 'premium', 'creator', 'master']

describe.each(Object.entries(THEMES))('文字の色の読みやすさ（%s）', (_, t) => {
  const rgb = (name: string) => toRgb(t[name])
  const grounds = ['background', 'card', 'muted', 'accent']

  it('ふつうの文字と、うすい説明の文字', () => {
    for (const g of grounds) {
      expect(ratio(rgb('foreground'), rgb(g)), g).toBeGreaterThanOrEqual(4.5)
      expect(ratio(rgb('muted-foreground'), rgb(g)), g).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(COLORS)('%s の文字は、カードの上でも、同じ色のうすい地の上でも読める', (name) => {
    const text = rgb(`${name}-text`)
    expect(ratio(text, rgb('card'))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(text, over(rgb(name), rgb('card'), 0.15))).toBeGreaterThanOrEqual(4.5)
  })

  it('面の色に載せる文字', () => {
    expect(ratio(rgb('primary-foreground'), rgb('primary'))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(rgb('primary-foreground'), rgb('suno'))).toBeGreaterThanOrEqual(4.5)
  })
})
