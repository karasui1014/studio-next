import { beforeEach, describe, expect, it, vi } from 'vitest'

import { recordActivity } from '../activity'
import { discardDraft, draftKey, openDraft, saveDraft } from '../draft'
import { closeSaveNotice, openSaveNotice, readSaveState, reportSave, resetSaveState, retrySaves } from '../saveState'
import { createSongEdits } from '../songEdits'
import { createSong, deleteSong, readSongs, SONGS_KEY, trySaveSong } from '../songs'
import { recordVisit } from '../streak'
import { writeJson } from '../write'
import { installBrowser } from './memoryBrowser'

const song = (id: string) => ({ ...createSong(id), id })
const empty = { lyrics: '' }
const notice = () => readSaveState().notice

beforeEach(() => resetSaveState())

describe('保存できなかったときの知らせ', () => {
  it('帯を閉じたら、書き続けても開きなおさない。未保存の印は残る', () => {
    const b = installBrowser()
    b.control.full = true
    saveDraft('t1', { lyrics: 'あ' })
    expect(notice()).toBe('input')
    closeSaveNotice()
    saveDraft('t1', { lyrics: 'あい' })
    saveDraft('t1', { lyrics: 'あいう' })
    expect(readSaveState()).toEqual({ notice: null, unsaved: [draftKey('t1')] })
    openSaveNotice()
    expect(notice()).toBe('input')
    discardDraft('t1')
  })

  it('保存できるようになったら、帯も印も自分から消える', () => {
    const b = installBrowser()
    b.control.full = true
    saveDraft('t1', { lyrics: 'あ' })
    b.control.full = false
    saveDraft('t1', { lyrics: 'あい' })
    expect(readSaveState()).toEqual({ notice: null, unsaved: [] })
  })

  it('別のものが残せなくなったら、もう一度知らせる。1つ直っても、残りがあれば消さない', () => {
    const b = installBrowser()
    b.control.full = true
    saveDraft('t1', { lyrics: 'あ' })
    closeSaveNotice()
    saveDraft('t2', { lyrics: 'い' })
    expect(notice()).toBe('input')
    discardDraft('t2')
    expect(readSaveState()).toEqual({ notice: 'input', unsaved: [draftKey('t1')] })
    discardDraft('t1')
    expect(notice()).toBeNull()
  })

  it('開いた日や履歴だけのときは「入力を」と言わず、1回だけ知らせる', () => {
    const b = installBrowser()
    b.control.full = true
    recordVisit()
    expect(readSaveState()).toEqual({ notice: 'record', unsaved: [] })
    closeSaveNotice()
    recordActivity({ id: 'x', kind: 'tool', label: 'x', to: '/tools', url: null })
    expect(notice()).toBeNull()
  })

  it('押した操作が失敗したときは、押すたびに知らせ、成功したら消える', () => {
    const b = installBrowser({ [SONGS_KEY]: [song('s1')] })
    b.control.full = true
    expect(trySaveSong(song('s1')).ok).toBe(false)
    expect(notice()).toBe('action')
    closeSaveNotice()
    trySaveSong(song('s1'))
    expect(notice()).toBe('action')
    b.control.full = false
    // 関係のない保存ができても、消さない
    writeJson('studio-next:other', 1)
    expect(notice()).toBe('action')
    trySaveSong(song('s1'))
    expect(notice()).toBeNull()
  })

  it('入力が残せていない知らせを、軽い知らせで置き換えない', () => {
    const b = installBrowser()
    b.control.full = true
    saveDraft('t1', { lyrics: 'あ' })
    reportSave('star', false)
    recordVisit()
    expect(notice()).toBe('input')
    discardDraft('t1')
  })
})

describe('残せなかった入力を失わない', () => {
  it('別の画面へ移って戻っても、書きかけが続きから出る', () => {
    const b = installBrowser({ [draftKey('t1')]: { lyrics: '前に残せた分' } })
    b.control.full = true
    saveDraft('t1', { lyrics: '残せなかった続き' })
    expect(openDraft('t1', empty)).toEqual({ value: { lyrics: '残せなかった続き' }, restored: true })
    discardDraft('t1')
    expect(openDraft('t1', empty)).toEqual({ value: empty, restored: false })
  })

  it('曲を消して空きができたら、書きかけも曲の書きかえも自動で入る', () => {
    const b = installBrowser({ [SONGS_KEY]: [song('s1'), song('s2')] })
    b.control.full = true
    saveDraft('t1', { lyrics: '書きかけ' })
    const edits = createSongEdits('s1')
    edits.edit({ lyrics: '残せなかった歌詞' })
    expect(edits.flush()).toBe('failed')
    // 画面を離れて、同じ曲を開きなおす
    expect(createSongEdits('s1').pending()).toEqual({ lyrics: '残せなかった歌詞' })
    b.control.full = false
    deleteSong('s2')
    expect(readSongs().map((s) => [s.id, s.lyrics])).toEqual([['s1', '残せなかった歌詞']])
    expect(b.get(draftKey('t1'))).toEqual({ lyrics: '書きかけ' })
    expect(readSaveState()).toEqual({ notice: null, unsaved: [] })
    expect(createSongEdits('s1').pending()).toEqual({})
  })

  it('ある曲が残せないまま別の曲を保存できても、先の曲を「残せた」ことにしない', () => {
    const b = installBrowser({ [SONGS_KEY]: [song('s1'), song('s2')] })
    b.control.full = true
    const edits = createSongEdits('s1')
    edits.edit({ memo: '長いメモ' })
    edits.flush()
    // s2 を書いた時だけ入る（s1 の分は、まだ大きすぎて入らない）
    const real = localStorage.setItem
    vi.stubGlobal('localStorage', { ...localStorage, setItem: (k: string, v: string) => {
      if (v.includes('長いメモ')) throw new Error('full')
      b.control.full = false
      real(k, v)
    } })
    const other = createSongEdits('s2')
    other.edit({ memo: '短い' })
    expect(other.flush()).toBe('saved')
    expect(readSaveState().unsaved).toEqual([`${SONGS_KEY}#s1`])
    edits.discard()
  })

  it('消した曲の書きかえは、預かり分からも消える', () => {
    const b = installBrowser({ [SONGS_KEY]: [song('s1')] })
    b.control.full = true
    const edits = createSongEdits('s1')
    edits.edit({ memo: 'x' })
    edits.flush()
    edits.discard()
    b.control.full = false
    deleteSong('s1')
    retrySaves()
    expect(readSongs()).toEqual([])
    expect(readSaveState().unsaved).toEqual([])
  })
})
