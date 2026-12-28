import { describe, expect, it } from 'vitest'

import { createSong, SONG_STATUS, type SongStatus } from '@/core/storage/songs'
import { statusFilters, updatedText } from '../list'

describe('曲一覧の日付', () => {
  const now = new Date(2026, 11, 28, 9, 0)
  const at = (y: number, m: number, d: number, h = 12) => updatedText(new Date(y, m - 1, d, h).toISOString(), now)

  it('今年でない日には、年を付ける', () => {
    expect(at(2025, 12, 29)).toBe('2025年12月29日')
    expect(at(2025, 3, 1)).toBe('2025年3月1日')
    expect(at(2026, 3, 1)).toBe('3月1日')
  })

  it('昨日かどうかは、日付が変わったかで決める', () => {
    expect(at(2026, 12, 28, 1)).toBe('今日')
    expect(at(2026, 12, 27, 23)).toBe('昨日')
    expect(at(2026, 12, 25, 23)).toBe('3日前')
    expect(at(2026, 12, 21, 10)).toBe('12月21日')
  })

  it('年をまたいだ直後でも、近い日は「○日前」のまま。壊れた日付や先の日付でも落ちない', () => {
    expect(updatedText(new Date(2026, 11, 31, 12).toISOString(), new Date(2027, 0, 2, 9))).toBe('2日前')
    expect(updatedText('きのう', now)).toBe('')
    expect(at(2027, 1, 3)).toBe('2027年1月3日')
  })
})

describe('進み具合で絞るボタン', () => {
  const songs = (list: SongStatus[]) => list.map((status, i) => ({ ...createSong(String(i)), status }))

  it('曲が多いときだけ、ある進み具合だけを、決まった順に出す', () => {
    const list = songs(['published', 'idea', 'idea', 'lyrics', 'idea', 'published', 'idea'])
    expect(statusFilters(list, SONG_STATUS)).toEqual([{ id: 'idea', count: 4 }, { id: 'lyrics', count: 1 }, { id: 'published', count: 2 }])
    expect(statusFilters(list.slice(0, 6), SONG_STATUS)).toEqual([])
    expect(statusFilters(songs(Array(9).fill('idea')), SONG_STATUS)).toEqual([])
  })
})
