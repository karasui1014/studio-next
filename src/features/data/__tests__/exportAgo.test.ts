import { expect, it } from 'vitest'

import { exportAgo } from '../exportAgo'

it('書き出した日を、カレンダーの日で数える', () => {
  const now = new Date(2026, 11, 28, 7, 30)
  expect(exportAgo(new Date(2026, 11, 28, 0, 5).toISOString(), now)).toBe('今日')
  expect(exportAgo(new Date(2026, 11, 27, 23, 50).toISOString(), now)).toBe('昨日')
  expect(exportAgo(new Date(2026, 11, 18).toISOString(), now)).toBe('10日前')
  expect(exportAgo(new Date(2026, 10, 2).toISOString(), now)).toBe('11月2日（56日前）')
})
