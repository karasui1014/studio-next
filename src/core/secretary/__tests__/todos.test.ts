import { describe, expect, it } from 'vitest'

import type { Song, SongStatus } from '@/core/storage/songs'
import { buildSecretaryMessage, songTodos } from '../message'
import {
  DEFAULT_SECRETARY_SETTINGS, normalizeSettings, type CheerStyle, type SpeakingStyle,
} from '../types'

function song(patch: Partial<Song> & { title: string; status: SongStatus }): Song {
  return {
    id: `s-${patch.title}`,
    genre: '', mood: '', lyrics: '', sunoPrompt: '', mvPrompt: '', memo: '',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  }
}

const songs = [
  song({ title: '歌詞なし', status: 'idea' }),
  song({ title: 'プロンプトなし', status: 'lyrics', lyrics: 'あ' }),
  song({ title: 'MVなし', status: 'suno', lyrics: 'あ', sunoPrompt: 'x' }),
  song({ title: '歌なしかも', status: 'suno', sunoPrompt: 'x', mvPrompt: 'y' }),
  song({ title: '準備できた', status: 'mv', lyrics: 'あ', sunoPrompt: 'x', mvPrompt: 'y' }),
  song({ title: '公開した', status: 'published' }),
]

const talk = (
  list: Song[], now = new Date(2026, 11, 28, 10), speakingStyle: SpeakingStyle = 'polite', cheerStyle: CheerStyle = 'gentle',
) => buildSecretaryMessage({
  songs: list, streak: 1, celebratedMilestones: [], now,
  settings: { ...DEFAULT_SECRETARY_SETTINGS, speakingStyle, cheerStyle },
})

const id = (title: string) => encodeURIComponent(`s-${title}`)

describe('止まっている曲を拾う', () => {
  it('公開していない曲を全部拾い、次の一歩とボタンの行き先を付ける', () => {
    expect(songTodos(songs).map((t) => [t.title, t.step, t.action.to])).toEqual([
      ['歌詞なし', 'lyrics', `/tools/lyrics-review?song=${id('歌詞なし')}`],
      ['プロンプトなし', 'prompt', `/prompts?song=${id('プロンプトなし')}`],
      ['MVなし', 'mv', `/tools/mv-idea?song=${id('MVなし')}`],
      ['歌なしかも', 'lyrics-check', `/songs/${id('歌なしかも')}`],
      ['準備できた', 'publish', `/songs/${id('準備できた')}`],
    ])
  })

  it('歌詞のない曲だけでも、曲名を挙げて提案し、ボタンが付く', () => {
    const m = talk([songs[0]])
    expect(m.text).toContain('歌詞なし')
    expect(m.action?.to).toContain('/tools/lyrics-review?song=')
  })

  it('日が変わると、話題にする曲も変わる', () => {
    const seen = [1, 2, 3, 4, 5, 6].map((d) => talk(songs, new Date(2026, 11, d, 8)).songId)
    expect(new Set(seen).size).toBe(6)
  })

  it('同じ日のうちは、何時に開いても話が変わらない', () => {
    const at = (h: number) => talk(songs, new Date(2026, 11, 28, h, 30)).text
    expect(at(8)).toBe(at(10))
    expect(at(0)).toBe(at(23))
  })

  it('話し方3種が、どの曲・どの日の提案にも効く', () => {
    for (const s of songs) {
      for (const cheer of ['gentle', 'energetic', 'stoic'] as const) {
        for (let day = 1; day <= 8; day++) {
          const now = new Date(2026, 11, day)
          const polite = talk([s], now, 'polite', cheer).text
          const friendly = talk([s], now, 'friendly', cheer).text
          const cool = talk([s], now, 'cool', cheer).text
          expect(new Set([polite, friendly, cool]).size, polite).toBe(3)
          // ていねい以外に「です・ます」が混ざらない
          expect(friendly).not.toMatch(/です|ます|ません|ください/)
          expect(cool).not.toMatch(/です|ます|ません|ください|だよ|だね/)
        }
      }
    }
  })

  it('曲に書いた雰囲気を使うことがある。書いていなければ使わない', () => {
    const week = (s: Song) => Array.from({ length: 8 }, (_, d) => talk([s], new Date(2026, 11, d + 1)).text).join('')
    expect(week(song({ title: 'a', status: 'idea', mood: '切ない' }))).toContain('雰囲気は「切ない」')
    expect(week(song({ title: 'a', status: 'idea' }))).not.toContain('雰囲気は')
  })

  it('曲名が空でも「無題の曲」と呼ぶ', () => {
    expect(talk([song({ title: ' ', status: 'idea' })]).text).toContain('「無題の曲」')
  })
})

describe('壊れた設定', () => {
  it('欠けた項目や知らない話し方は、初期値で補う', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SECRETARY_SETTINGS)
    expect(normalizeSettings({ name: 5, speakingStyle: 'toString', cheerStyle: 'stoic' }))
      .toMatchObject({ name: 'アシスタント', speakingStyle: 'polite', cheerStyle: 'stoic' })
  })
})
