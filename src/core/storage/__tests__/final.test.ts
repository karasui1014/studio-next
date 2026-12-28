import { afterEach, describe, expect, it, vi } from 'vitest'

import { applyBackup, collectBackup, parseBackup } from '../backup'
import { draftKey, otherDraftId } from '../draft'
import {
  closeBrokenSongsNotice, createSong, hasBrokenSongsToTell, readBrokenSongs, readSongs, rescueSongs, restoreBrokenSongs, SONGS_KEY,
  trySaveSong, type Song,
} from '../songs'
import { installBrowser } from './memoryBrowser'

/** 仕上げの点検（保存まわり）で見つかった所 */

afterEach(() => vi.unstubAllGlobals())

const song = (n: number): Song => ({ ...createSong(`${n}曲目`), id: `s${n}`, lyrics: `${n}番の歌詞\n「夜」の{海}と\\道` })
const three = JSON.stringify([song(1), song(2), song(3)])

describe('曲のデータが壊れて読めないとき', () => {
  it('曲を足しても、元の文字を消さずに控える', () => {
    const cut = three.slice(0, -40)
    const b = installBrowser({ [SONGS_KEY]: cut })
    expect(readSongs()).toEqual([])
    expect(hasBrokenSongsToTell()).toBe(true)
    expect(trySaveSong(createSong('新しい曲')).ok).toBe(true)
    expect(localStorage.getItem(`${SONGS_KEY}:unreadable`)).toBe(cut)
    expect(readSongs().map((s) => s.title)).toEqual(['新しい曲'])
    expect(readBrokenSongs()).toEqual([cut])
    // もう一度壊れても、前の控えを上書きしない
    localStorage.setItem(SONGS_KEY, '{"a":')
    trySaveSong(createSong('もう1つ'))
    expect(readBrokenSongs()).toEqual([cut, '{"a":'])
    expect(b.keys()).toContain(`${SONGS_KEY}:unreadable:2`)
  })

  it('読める曲を取り出して戻せる。途中で切れた最後の曲も、書いてあった所まで読む', () => {
    const at = three.indexOf('3番の歌詞') + 3
    installBrowser({ [SONGS_KEY]: three.slice(0, at) })
    trySaveSong(createSong('新しい曲'))
    expect(restoreBrokenSongs()).toBe(3)
    expect(readSongs().map((s) => s.title)).toEqual(['新しい曲', '1曲目', '2曲目', '3曲目'])
    expect(readSongs().find((s) => s.id === 's1')?.lyrics).toBe(song(1).lyrics)
    expect(readSongs().find((s) => s.id === 's3')?.lyrics).toBe('3番の')
    // 2回押しても増えない
    expect(restoreBrokenSongs()).toBe(0)
  })

  it('どこで切れても落ちず、無事な曲を取り出せる', () => {
    const second = three.indexOf('"s2"')
    for (let at = 1; at <= three.length; at += 1) {
      const got = rescueSongs(three.slice(0, at))
      if (at > second) expect(got[0]?.lyrics, String(at)).toBe(song(1).lyrics)
      expect(got.length).toBeLessThanOrEqual(3)
    }
  })

  it('知らせを閉じたら出さない。ふつうのデータでは出さない', () => {
    installBrowser({ [SONGS_KEY]: '[{' })
    closeBrokenSongsNotice()
    expect(hasBrokenSongsToTell()).toBe(false)
    installBrowser({ [SONGS_KEY]: three })
    expect(hasBrokenSongsToTell()).toBe(false)
    trySaveSong(createSong('x'))
    expect(readBrokenSongs()).toEqual([])
    installBrowser()
    expect(hasBrokenSongsToTell()).toBe(false)
  })

  it('控えを取れないほど空きが無いときは、元の文字を残したまま失敗を伝える', () => {
    const b = installBrowser({ [SONGS_KEY]: '[{"id":"a"' })
    const set = localStorage.setItem
    vi.stubGlobal('localStorage', { ...localStorage, getItem: localStorage.getItem, removeItem: localStorage.removeItem, setItem: (k: string, v: string) => {
      if (k !== SONGS_KEY || v !== '[{"id":"a"') throw new Error('full')
      set(k, v)
    } })
    expect(trySaveSong(createSong('x')).ok).toBe(false)
    expect(b.keys()).toEqual([SONGS_KEY])
    expect(localStorage.getItem(SONGS_KEY)).toBe('[{"id":"a"')
  })
})

describe('同じツールを2つのタブで開いたとき', () => {
  /** タブごとに別の画面なので、部品も別々に読み込む */
  const openTab = async () => {
    vi.resetModules()
    return import('../draft')
  }
  const blank = { lyrics: '' }
  const tool = 'lyrics-review'

  it('あとから書いたほうだけでなく、先に書いたほうも残り、入れかえられる', async () => {
    const b = installBrowser()
    const [one, two] = [await openTab(), await openTab()]
    one.openDraft(tool, blank)
    two.openDraft(tool, blank)
    // 画面は、合図が来たときに見なおす。その時点で、もう「ある」と見えること
    const told: boolean[] = []
    two.subscribeOtherDraft(() => told.push(two.hasOtherDraft(tool)))
    one.saveDraft(tool, { lyrics: '夜の海' }, blank)
    two.saveDraft(tool, { lyrics: '朝の山' }, blank)
    expect(told).toEqual([true])
    expect(b.get(draftKey(tool))).toEqual({ lyrics: '朝の山' })
    expect(b.get(draftKey(otherDraftId(tool)))).toEqual({ lyrics: '夜の海' })
    // 先に書いたタブの画面には、もう出ている中身なので知らせない
    expect([one.hasOtherDraft(tool), two.hasOtherDraft(tool)]).toEqual([false, true])

    expect(two.swapOtherDraft(tool)).toBe(true)
    expect(two.openDraft(tool, blank).value).toEqual({ lyrics: '夜の海' })
    expect(b.get(draftKey(otherDraftId(tool)))).toEqual({ lyrics: '朝の山' })
  })

  it('別のタブの分も、書き出して別の端末へ移せる', async () => {
    installBrowser({ [draftKey(tool)]: { lyrics: '朝の山' }, [draftKey(otherDraftId(tool))]: { lyrics: '夜の海' } })
    const file = JSON.stringify(collectBackup(null))
    const b = installBrowser()
    applyBackup(parseBackup(file), { items: 'newer', secretary: false, drafts: false, lyricsReadings: false, mvRuns: false, mvWords: false }, null)
    expect(b.get(draftKey(otherDraftId(tool)))).toEqual({ lyrics: '夜の海' })
  })

  it('交互に書き続けても、どちらの最新も残る', async () => {
    const b = installBrowser()
    const [one, two] = [await openTab(), await openTab()]
    one.openDraft(tool, blank)
    two.openDraft(tool, blank)
    for (const n of [1, 2, 3]) {
      one.saveDraft(tool, { lyrics: `海${n}` }, blank)
      two.saveDraft(tool, { lyrics: `山${n}` }, blank)
    }
    expect([b.get(draftKey(tool)), b.get(draftKey(otherDraftId(tool)))]).toEqual([{ lyrics: '山3' }, { lyrics: '海3' }])
  })

  it('見ただけ・1つのタブで書き続けただけでは、何もよけない', async () => {
    const b = installBrowser()
    const [one, two] = [await openTab(), await openTab()]
    one.openDraft(tool, blank)
    one.saveDraft(tool, { lyrics: 'あ' }, blank)
    two.openDraft(tool, blank)
    one.saveDraft(tool, { lyrics: 'あい' }, blank)
    expect(b.keys()).toEqual([draftKey(tool)])
    // 何も書いていない空の書きかけは、残すまでもない
    two.saveDraft(tool, blank, blank)
    one.saveDraft(tool, { lyrics: 'あいう' }, blank)
    expect(b.get(draftKey(tool))).toEqual({ lyrics: 'あいう' })
  })

  it('「まっさらにする」で、別のタブの書きかけまで消さない', async () => {
    const b = installBrowser()
    const [one, two] = [await openTab(), await openTab()]
    one.openDraft(tool, blank)
    two.openDraft(tool, blank)
    one.saveDraft(tool, { lyrics: '夜の海' }, blank)
    two.discardDraft(tool)
    expect(b.get(draftKey(otherDraftId(tool)))).toEqual({ lyrics: '夜の海' })
  })
})
