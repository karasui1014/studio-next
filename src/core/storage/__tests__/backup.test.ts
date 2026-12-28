import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  applyBackup, collectBackup, countStored, describeImport, findConflicts, hasConflicts, mergeKeepingCurrent,
  parseBackup, SAFE_CHOICES, TOOL_KEYS,
} from '../backup'
import { draftKey } from '../draft'
import { readSongs, SONGS_KEY, type Song } from '../songs'
import { installBrowser } from './memoryBrowser'

afterEach(() => vi.unstubAllGlobals())

const song = (p: Partial<Song>): Song => ({
  id: 's1', title: '海辺', status: 'lyrics', genre: 'Lo-fi', mood: '切ない', lyrics: '夜の海', sunoPrompt: 'p', mvPrompt: 'm', memo: 'メモ',
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', ...p,
})

const prompt = (id: string) => ({
  id, title: '自作', prompt: 'city pop, 108 bpm', emotions: ['切ない'], source: 'user', updatedAt: '2026-11-02T00:00:00.000Z',
})

/** 使いこんだ端末。書き出しに入ってほしいものを全部入れる */
const FULL: Record<string, unknown> = {
  [SONGS_KEY]: [song({}), song({ id: 's2', title: '夜明け' })],
  'studio.favorites': [{ id: 'p-citypop', kind: 'prompt', label: '夏の終わり', to: '/prompts', url: null, at: 10 }],
  'studio.recent': [{ id: 's1', kind: 'song', label: '海辺', to: '/songs/s1', url: null, at: 20 }],
  'studio.visits': ['2026-12-26', '2026-12-27', '2026-12-28'],
  'studio-next:secretary:v1': {
    name: 'みどり', firstPerson: 'ボク', speakingStyle: 'cool', personality: '静か', catchphrase: 'ではまた', cheerStyle: 'stoic',
  },
  'studio-next:secretary:milestones:v1': [10],
  [TOOL_KEYS.promptEntries]: [prompt('u1')],
  [TOOL_KEYS.promptFavorites]: ['u1', 'pd-12'],
  [TOOL_KEYS.lyricsReadings]: { 永遠: 'とわ', 運命: 'さだめ' },
  [TOOL_KEYS.mvRuns]: [{ id: 'run-1', title: '雨の街' }],
  [draftKey('lyrics-review')]: { lyrics: '書きかけの歌詞', songId: 's1' },
  [draftKey('mv-idea')]: { theme: '海' },
}

/** 出してはいけないもの。実際のキー名で入れておく */
const SECRETS: Record<string, unknown> = {
  'studio-next:session': 'SECRET-TOKEN-abc',
  'studio-next:role': 'SECRET-master',
  'studio-next:role-source': 'SECRET-youtube',
  'studio-next:trial:mv-idea': 'SECRET-2026-12-28',
  'studio-next:license-key': 'SECRET-KEY',
  'kakei:v1': 'SECRET-家計',
  'studio-next:draft:../role:v1': { a: 'SECRET-変な名前' },
}

const exportText = (avatar: string | null = null) => JSON.stringify(collectBackup(avatar, new Date('2026-12-28T00:00:00Z')))

describe('書き出し→読み込みの往復', () => {
  it('まっさらな端末に、全部そろって戻る', () => {
    installBrowser(FULL)
    const text = exportText('data:image/png;base64,AAAA')

    const fresh = installBrowser()
    const parsed = parseBackup(text)
    expect(hasConflicts(findConflicts(parsed, null))).toBe(false)
    const result = applyBackup(parsed, SAFE_CHOICES, null)

    for (const [key, value] of Object.entries(FULL)) expect(fresh.get(key), key).toEqual(value)
    expect(result.avatar).toBe('data:image/png;base64,AAAA')
    expect(result.failed).toEqual([])

    const message = describeImport(result)
    for (const part of ['曲 2曲', '自分用プロンプト 1件', '★ 2件', 'お気に入り 1件', '直した読み 2件', 'MVの企画 1件', '書きかけ 2件', '3日分', 'AI秘書']) {
      expect(message).toContain(part)
    }
    // もう一度書き出しても、同じ中身になる
    expect(JSON.parse(exportText('data:image/png;base64,AAAA'))).toEqual(JSON.parse(text))
  })

  it('同じファイルを2回読んでも増えない', () => {
    installBrowser(FULL)
    const parsed = parseBackup(exportText())
    expect(hasConflicts(findConflicts(parsed, null))).toBe(false)
    const r = applyBackup(parsed, SAFE_CHOICES, null)
    expect(r.restored).toEqual([])
    expect(describeImport(r)).toContain('もうこの端末に入っています')
    expect(readSongs()).toHaveLength(2)
  })

  it('キー・権限・ほかのアプリの記録は、書き出しに入らない', () => {
    installBrowser({ ...FULL, ...SECRETS })
    const text = exportText()
    expect(text).not.toContain('SECRET')
    expect(text).not.toMatch(/session|role|license|trial|token/i)
  })

  it('ファイルに権限の情報を書き足しても、端末には書きこまない', () => {
    const b = installBrowser()
    applyBackup(parseBackup(JSON.stringify({
      songs: [], role: 'master', 'studio-next:role': 'master', session: 'x',
      drafts: { '../../studio-next:session': { a: 1 }, 'mv-idea': { theme: '海' }, 'A B': { a: 1 } },
    })), SAFE_CHOICES, null)
    expect(b.keys().filter((k) => !k.startsWith('studio.'))).toEqual([draftKey('mv-idea')])
  })
})

describe('古いファイル・壊れたファイル', () => {
  it('8月に書き出した version 2 のファイルが読める', () => {
    const b = installBrowser()
    const r = applyBackup(parseBackup(JSON.stringify({
      app: 'ai-music-club-studio', version: 2, exportedAt: '2026-08-20T00:00:00.000Z',
      songs: [song({})],
      favorites: FULL['studio.favorites'], recent: FULL['studio.recent'],
      secretary: { settings: FULL['studio-next:secretary:v1'], celebratedMilestones: [10], avatar: null },
    })), SAFE_CHOICES, null)
    expect(r.failed).toEqual([])
    expect(readSongs()).toEqual([song({})])
    expect(b.get('studio.favorites')).toEqual(FULL['studio.favorites'])
    expect(b.get('studio-next:secretary:v1')).toEqual(FULL['studio-next:secretary:v1'])
  })

  it('旧Studioの形は落ちずに読み、まだ出せないものがあると伝える', () => {
    installBrowser()
    const r = applyBackup(parseBackup(JSON.stringify({
      app: 'ai-music-studio', version: 1,
      songs: [{ id: 'v1-1', title: '旧', status: 'lyrics', lyrics: 'あ', sunoPrompts: [{ id: 'p', text: 'x' }], mvPrompts: [] }],
    })), SAFE_CHOICES, null)
    expect(readSongs()[0].sunoPrompt).toBe('')
    expect(describeImport(r)).toContain('消さずに持っています')
  })

  it('一部が壊れていても、読める分は戻して、読めなかった件数を言う', () => {
    const b = installBrowser()
    const r = applyBackup(parseBackup(JSON.stringify({
      songs: [{ id: 'x1', title: '別アプリの曲' }, null, 5],
      favorites: [{ id: 'a' }, { id: 'b', kind: 'external', label: '危ない', to: null, url: 'javascript:alert(1)' }],
      recent: 'こわれている', secretary: { settings: 'x' }, promptDex: { entries: [{ id: 1 }], favorites: 'x' }, visits: [1, 'きのう'],
    })), SAFE_CHOICES, null)
    expect(readSongs()).toHaveLength(1)
    expect(describeImport(r)).toContain('2件あり、読み込めませんでした')
    expect(b.get('studio.favorites')).toMatchObject([{ id: 'b', url: null }])
  })

  it('関係のないファイルは、理由を言って断る', () => {
    installBrowser()
    expect(() => parseBackup('{')).toThrow('読み取れませんでした')
    for (const t of ['[]', '3', 'null', '{"kakei":1}']) expect(() => parseBackup(t)).toThrow('ではないようです')
  })

  it('プロンプト工房だけの書き出しも受け取る', () => {
    const b = installBrowser()
    applyBackup(parseBackup(JSON.stringify({ kind: 'prompt-dex', entries: [prompt('u9')], favorites: ['u9'] })), SAFE_CHOICES, null)
    expect(b.get(TOOL_KEYS.promptFavorites)).toEqual(['u9'])
  })
})

describe('いまあるものを消さない', () => {
  const fileWith = (s: Song[]) => parseBackup(JSON.stringify({ songs: s }))

  it('ファイルに無い曲は残る', () => {
    installBrowser({ [SONGS_KEY]: [song({ id: 'mine' })] })
    applyBackup(fileWith([song({ id: 'file' })]), SAFE_CHOICES, null)
    expect(readSongs().map((s) => s.id)).toEqual(['mine', 'file'])
  })

  it('この端末のほうが新しい曲は、古い控えで上書きしない', () => {
    installBrowser({ [SONGS_KEY]: [song({ lyrics: '12月に直した歌詞', updatedAt: '2026-12-20T00:00:00.000Z' })] })
    const p = fileWith([song({ lyrics: '11月の歌詞' })])
    expect(findConflicts(p, null).items).toEqual([{ kind: 'song', title: '海辺' }])
    const r = applyBackup(p, SAFE_CHOICES, null)
    expect(readSongs()[0].lyrics).toBe('12月に直した歌詞')
    expect(describeImport(r)).toContain('いまの内容を残しました')
  })

  it('日付の無い曲は、新しいとは見なさない', () => {
    installBrowser({ [SONGS_KEY]: [song({ lyrics: 'いまの歌詞' })] })
    applyBackup(parseBackup(JSON.stringify({ songs: [{ id: 's1', title: '海辺', lyrics: '' }] })), SAFE_CHOICES, null)
    expect(readSongs()[0].lyrics).toBe('いまの歌詞')
  })

  it('両方残すと、別の曲として増え、2回読んでもそれ以上は増えない', () => {
    installBrowser({ [SONGS_KEY]: [song({ lyrics: 'いま' })] })
    const p = fileWith([song({ lyrics: '控え' })])
    applyBackup(p, { ...SAFE_CHOICES, items: 'both' }, null)
    applyBackup(p, { ...SAFE_CHOICES, items: 'both' }, null)
    expect(readSongs().map((s) => [s.title, s.lyrics])).toEqual([['海辺', 'いま'], ['海辺（読み込んだ分）', '控え']])
  })

  it('秘書の設定と書きかけは、選んだときだけ置きかえる', () => {
    installBrowser(FULL)
    const text = exportText()
    const mine = {
      ...FULL,
      'studio-next:secretary:v1': { ...(FULL['studio-next:secretary:v1'] as object), name: 'いまの秘書' },
      [draftKey('mv-idea')]: { theme: '山' },
    }
    let b = installBrowser(mine)
    expect(findConflicts(parseBackup(text), null)).toMatchObject({ items: [], secretary: true, drafts: ['mv-idea'] })
    applyBackup(parseBackup(text), SAFE_CHOICES, null)
    expect(b.get('studio-next:secretary:v1')).toMatchObject({ name: 'いまの秘書' })
    expect(b.get(draftKey('mv-idea'))).toEqual({ theme: '山' })

    b = installBrowser(mine)
    applyBackup(parseBackup(text), { items: 'newer', secretary: true, drafts: true }, null)
    expect(b.get('studio-next:secretary:v1')).toMatchObject({ name: 'みどり' })
    expect(b.get(draftKey('mv-idea'))).toEqual({ theme: '海' })
  })

  it('秘書を設定していない端末のファイルで、いまの設定を初期値に戻さない', () => {
    installBrowser()
    const text = exportText()
    const b = installBrowser(FULL)
    expect(hasConflicts(findConflicts(parseBackup(text), null))).toBe(false)
    applyBackup(parseBackup(text), { items: 'newer', secretary: true, drafts: true }, null)
    expect(b.get('studio-next:secretary:v1')).toMatchObject({ name: 'みどり' })
  })

  it('直した読みは、いまの読みを優先して足りないものだけ足す', () => {
    expect(mergeKeepingCurrent({ 永遠: 'えいえん' }, { 永遠: 'とわ', 運命: 'さだめ' }))
      .toEqual({ value: { 永遠: 'えいえん', 運命: 'さだめ' }, added: 1 })
    expect(mergeKeepingCurrent([{ id: 'a', v: 1 }], [{ id: 'a', v: 2 }, { id: 'b' }]))
      .toEqual({ value: [{ id: 'a', v: 1 }, { id: 'b' }], added: 1 })
  })
})

describe('保存できないとき', () => {
  it('黙らずに、何が保存できなかったかを言う', () => {
    installBrowser(FULL)
    const text = exportText()
    installBrowser().control.full = true
    const r = applyBackup(parseBackup(text), SAFE_CHOICES, null)
    expect(r.restored).toEqual([])
    for (const v of ['曲', '自分用プロンプト', 'プロンプトの★', 'お気に入り・履歴', '直した読み', 'MVの企画', 'ツールの書きかけ', 'AI秘書の設定']) {
      expect(r.failed).toContain(v)
    }
    expect(describeImport(r)).toContain('保存できませんでした')
  })
})

it('端末にあるものの件数を数える', () => {
  installBrowser(FULL)
  const counts = Object.fromEntries(countStored().map((c) => [c.label, c.count]))
  expect(counts).toMatchObject({
    曲: 2, 自分用プロンプト: 1, 'プロンプト工房の★': 2, 直した読み: 2, MVの企画: 1, ツールの書きかけ: 2, 開いた日の記録: 3,
  })
})
