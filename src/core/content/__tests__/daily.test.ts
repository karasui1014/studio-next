import { describe, expect, it } from 'vitest'

import { pickDailyTip } from '@/features/home/DailyTip'
import { dayKey, pickOfDay } from '../daily'
import type { DailyTip } from '../types'

const list = Array.from({ length: 10 }, (_, i) => i)
const day = (n: number, h = 12) => new Date(2026, 11, 28 + n, h)

describe('日替わりの選び方', () => {
  it('同じ日なら、朝でも夜でも同じものが出る', () => {
    expect(pickOfDay(list, 3, day(0, 0))).toEqual(pickOfDay(list, 3, day(0, 23)))
  })

  it('次の日は、前の日と1つも重ならない', () => {
    for (let n = 0; n < 40; n++) {
      const a = pickOfDay(list, 3, day(n))
      const b = pickOfDay(list, 3, day(n + 1))
      expect(new Set([...a, ...b]).size).toBe(6)
    }
  })

  it('続けて開けば、全部が出てくる', () => {
    const seen = new Set(Array.from({ length: 10 }, (_, n) => pickOfDay(list, 3, day(n))).flat())
    expect(seen.size).toBe(10)
  })

  it('件数が足りなくても、同じものを2回出さない', () => {
    expect(pickOfDay([], 3)).toEqual([])
    expect(pickOfDay(['a', 'b'], 3).sort()).toEqual(['a', 'b'])
  })
})

describe('今日試すこと', () => {
  const tip = (id: string, date = '') => ({ id, date, message: id }) as DailyTip
  const tips = [tip('a'), tip('b'), tip('c')]

  it('日が変われば変わり、「ほかの案」で全部を見て回れる', () => {
    expect(pickDailyTip(tips, day(0))?.id).not.toBe(pickDailyTip(tips, day(1))?.id)
    expect(new Set([0, 1, 2].map((s) => pickDailyTip(tips, day(0), s)?.id)).size).toBe(3)
  })

  it('日付を決めたものは、その日にだけ出る', () => {
    const fixed = [...tips, tip('x', dayKey(day(0)))]
    expect(pickDailyTip(fixed, day(0))?.id).toBe('x')
    expect(pickDailyTip(fixed, day(1))?.id).not.toBe('x')
    // 「ほかの案」の1つめは、その日に本来出るはずだったもの
    expect(pickDailyTip(fixed, day(0), 1)?.id).toBe(pickDailyTip(tips, day(0))?.id)
  })

  it('何も無ければ null', () => {
    expect(pickDailyTip([])).toBeNull()
  })
})
