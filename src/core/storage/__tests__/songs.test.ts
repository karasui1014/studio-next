import { afterEach, describe, expect, it, vi } from 'vitest'

import { recordActivity, readFavorites, readRecent, toggleFavorite } from '../activity'
import { createSongEdits } from '../songEdits'
import {
  byRecent, createSong, deleteSong, nextStep, nextStepFor, normalizeSong, readSongs, repairSongs, saveSong,
  SONGS_KEY, songTitle, updateSong, type Song,
} from '../songs'
import { readSaveState } from '../saveState'
import { installBrowser } from './memoryBrowser'

afterEach(() => vi.unstubAllGlobals())

const base: Song = {
  id: 's1', title: '海辺', status: 'idea', genre: '', mood: '', lyrics: '', sunoPrompt: '', mvPrompt: '', memo: '',
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z',
}

describe('曲の形をそろえる', () => {
  it('欄の無い曲でも、全部の欄がそろう', () => {
    const s = normalizeSong({ id: 'x1', title: '別アプリの曲' })!
    expect(s).toMatchObject({ id: 'x1', title: '別アプリの曲', status: 'idea', lyrics: '', sunoPrompt: '', mvPrompt: '', memo: '' })
    expect(Number.isNaN(Date.parse(s.updatedAt))).toBe(false)
  })

  it('旧Studioの曲は落ちずに読め、いま使わない項目も消さない', () => {
    const s = normalizeSong({
      id: 'v1-1', title: '旧Studioの曲', status: 'done', lyrics: '夜の高速', sunoPrompts: [{ id: 'p1', text: 'city pop' }],
      createdAt: '2026-07-01T00:00:00.000Z',
    })!
    expect(s.status).toBe('idea')
    expect(s.updatedAt).toBe('2026-07-01T00:00:00.000Z')
    expect((s as unknown as { sunoPrompts: unknown }).sunoPrompts).toEqual([{ id: 'p1', text: 'city pop' }])
  })

  it('数字は文字にし、文字にできない値や壊れた日付は使わない', () => {
    const s = normalizeSong({ id: 7, title: null, lyrics: 5, memo: { a: 1 }, updatedAt: 'きのう' })!
    expect(s.id).toBe('7')
    expect(s.lyrics).toBe('5')
    expect(s.memo).toBe('')
    expect(songTitle(s)).toBe('無題の曲')
  })

  it('IDが無くても中身があれば救い、読むたびに同じIDになる', () => {
    const a = normalizeSong({ title: '名無し', lyrics: 'あ' })!
    expect(a.id).toBe(normalizeSong({ title: '名無し', lyrics: 'あ' })!.id)
    expect(a.id).not.toBe(normalizeSong({ title: '名無し', lyrics: 'い' })!.id)
  })

  it('曲として救えないものは捨てる', () => {
    for (const v of [null, undefined, 3, '曲', [], {}, { title: '  ' }]) expect(normalizeSong(v)).toBeNull()
  })

  it('壊れた曲がすでに保存されていても、読める', () => {
    installBrowser({ [SONGS_KEY]: [{ id: 'x1', title: '別アプリの曲' }, null, 'ごみ', base] })
    const songs = byRecent(readSongs())
    expect(songs.map((s) => s.id).sort()).toEqual(['s1', 'x1'])
    expect(() => songs.map(nextStepFor)).not.toThrow()
  })

  it('日付の無い曲には、起動時に一度だけ日付を入れる', () => {
    const b = installBrowser({ [SONGS_KEY]: [{ id: 'x1', title: 'a' }] })
    repairSongs()
    expect((b.get(SONGS_KEY) as Song[])[0].updatedAt).toBeTruthy()
    const writes = b.control.writes
    repairSongs()
    expect(b.control.writes).toBe(writes)
  })
})

describe('保存', () => {
  it('変えた項目だけを書きかえ、ほかの場所で保存された内容を消さない', () => {
    installBrowser({ [SONGS_KEY]: [base] })
    const edits = createSongEdits('s1')
    edits.edit({ lyrics: '夜の海' })
    // 別のタブやツールから、同じ曲のプロンプトが保存された
    saveSong({ ...readSongs()[0], sunoPrompt: 'city pop' })
    expect(edits.flush()).toBe('saved')
    expect(readSongs()[0]).toMatchObject({ lyrics: '夜の海', sunoPrompt: 'city pop' })
  })

  it('開いただけ・同じ内容なら、更新日時は変わらない', () => {
    const b = installBrowser({ [SONGS_KEY]: [base] })
    const edits = createSongEdits('s1')
    expect(edits.flush()).toBe('same')
    edits.edit({ title: '海辺' })
    expect(edits.flush()).toBe('same')
    expect(b.control.writes).toBe(0)
    expect(readSongs()[0].updatedAt).toBe(base.updatedAt)
  })

  it('削除した曲は、書きかけの保存で復活しない', () => {
    installBrowser({ [SONGS_KEY]: [base] })
    const edits = createSongEdits('s1')
    edits.edit({ memo: '書きかけ' })
    deleteSong('s1')
    expect(edits.flush()).toBe('missing')
    expect(readSongs()).toEqual([])
    expect(updateSong('s1', { memo: 'x' })).toBe('missing')
  })

  it('保存に失敗したら知らせを出し、書きかえを持ったままにして次に試す', () => {
    const b = installBrowser({ [SONGS_KEY]: [base] })
    const edits = createSongEdits('s1')
    edits.edit({ lyrics: '長い歌詞' })
    b.control.full = true
    expect(edits.flush()).toBe('failed')
    expect(readSaveState()).toEqual({ notice: 'input', unsaved: [`${SONGS_KEY}#s1`] })
    expect(readSongs()[0].lyrics).toBe('')
    b.control.full = false
    expect(edits.flush()).toBe('saved')
    expect(readSongs()[0].lyrics).toBe('長い歌詞')
    expect(readSaveState()).toEqual({ notice: null, unsaved: [] })
  })

  it('曲を消すと、最近ひらいたものとお気に入りからも消える', () => {
    installBrowser({ [SONGS_KEY]: [base] })
    recordActivity({ id: 's1', kind: 'song', label: '海辺', to: '/songs/s1', url: null })
    recordActivity({ id: 's1', kind: 'tool', label: '同じidの別物', to: '/tools', url: null })
    toggleFavorite({ id: 's1', kind: 'song', label: '海辺', to: '/songs/s1', url: null })
    deleteSong('s1')
    expect(readRecent().map((a) => a.kind)).toEqual(['tool'])
    expect(readFavorites()).toEqual([])
  })
})

describe('次の一歩', () => {
  const song = (p: Partial<Song>): Song => ({ ...createSong('x'), ...p })
  it('足りないものを順に言う', () => {
    expect(nextStep(song({}))).toBe('lyrics')
    expect(nextStep(song({ lyrics: 'あ' }))).toBe('prompt')
    expect(nextStep(song({ lyrics: 'あ', sunoPrompt: 'p' }))).toBe('mv')
    expect(nextStep(song({ lyrics: 'あ', sunoPrompt: 'p', mvPrompt: 'm' }))).toBe('publish')
  })
  it('空白だけの欄は、書いたことにしない', () => {
    expect(nextStep(song({ lyrics: ' \n ' }))).toBe('lyrics')
  })
  it('歌なしかもしれない曲には、先にMVをすすめる', () => {
    expect(nextStep(song({ sunoPrompt: 'ambient' }))).toBe('mv')
    expect(nextStepFor(song({ sunoPrompt: 'ambient', mvPrompt: 'm' }))).toContain('歌なし')
  })
  it('公開した曲に、空の欄を催促しない', () => {
    expect(nextStepFor(song({ status: 'published' }))).toBe('公開済みです')
  })
})
