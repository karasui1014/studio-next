import { describe, expect, it } from 'vitest'

import { daysSince, formatChecked, isStale } from '../freshness'
import { SUNO_CHECKED_AT, SUNO_MODELS, SUNO_SOURCES } from '../suno'
import { VIDEO_CHECKED_AT, VIDEO_MODELS } from '../video'

describe('確認日', () => {
  const now = new Date(2026, 11, 28, 23, 50)

  it('日数を、時刻に関係なく日付で数える', () => {
    expect(daysSince('2026-12-28', now)).toBe(0)
    expect(daysSince('2026-12-27', new Date(2026, 11, 28, 0, 5))).toBe(1)
  })

  it('90日を過ぎたら古いとみなす', () => {
    expect(isStale('2026-12-28', new Date(2027, 2, 28))).toBe(false)
    expect(isStale('2026-12-28', new Date(2027, 2, 29))).toBe(true)
  })

  it('読めない日付は、新しいとは言わない', () => {
    for (const bad of ['', '2026/12/28', '2026-13-01', '2026-02-30', 'きのう']) {
      expect(isStale(bad, now)).toBe(true)
      expect(formatChecked(bad)).toBe('')
    }
  })

  it('日本語で読める形にする', () => {
    expect(formatChecked('2026-12-08')).toBe('2026年12月8日')
  })
})

describe('事実の表', () => {
  it('確認日がすべて正しい日付になっている', () => {
    expect(formatChecked(SUNO_CHECKED_AT)).not.toBe('')
    expect(formatChecked(VIDEO_CHECKED_AT)).not.toBe('')
  })

  it('引退した Suno の版が残っていない', () => {
    for (const v of SUNO_MODELS.paid) expect(v.startsWith('v6')).toBe(true)
    expect(SUNO_MODELS.paid).toContain(SUNO_MODELS.latest)
  })

  it('出典はすべて https で、動画AIの長さは最短≦最長', () => {
    for (const url of Object.values(SUNO_SOURCES)) expect(url.startsWith('https://')).toBe(true)
    for (const m of VIDEO_MODELS) {
      expect(m.sourceUrl.startsWith('https://')).toBe(true)
      expect(m.minSec).toBeLessThanOrEqual(m.maxSec)
      expect(m.maxSec).toBeLessThanOrEqual(60)
    }
    expect(new Set(VIDEO_MODELS.map((m) => m.id)).size).toBe(VIDEO_MODELS.length)
  })
})
