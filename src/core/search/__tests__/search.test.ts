import { describe, expect, it } from 'vitest'

import { buildSearchDocs } from '@/app/searchDocs'
import type { HomeContent, NewsItem } from '@/core/content/types'
import { createSong } from '@/core/storage/songs'
import { highlight, search } from '../search'

const news = (id: string, titleJa: string, summary = ''): NewsItem => ({
  id, title: `original ${id}`, titleJa, url: `https://example.com/${id}`, summary: '', summaryJa: summary,
  published: '2026-12-27T00:00:00Z', source: 'テスト新聞', via: null, category: 'global', lang: 'en', coverage: 1, score: 0,
})

const home = {
  prompts: [
    { id: 'p1', title: '夏の終わり / City Pop', text: 'city pop, slap bass, 108 bpm', premium: false },
    { id: 'p2', title: '中身のないもの', text: '', premium: true },
  ],
  toolsGuide: [{ id: 'seedance', name: 'Seedance', emoji: '', description: '絵を動かす', url: 'https://example.com/s', category: '動画生成' }],
} as unknown as HomeContent

const docs = buildSearchDocs({
  songs: [
    { ...createSong('海辺のうた'), id: 'umi', lyrics: '[Verse]\n夜の高速 灯りが流れる\nぼくらはまだ帰らない', genre: 'Lo-fi' },
    { ...createSong('夜明け'), id: 'yoake', lyrics: 'ですので' },
  ],
  ownPrompts: [{ id: 'u1', title: '自作の雨', prompt: 'rainy lofi' }],
  home,
  news: [
    news('n1', 'Suno が新しい版を公開'), news('n2', '著作権の話', '灯りについて'),
    ...Array.from({ length: 9 }, (_, i) => news(`m${i}`, `動画AI その${i}`)),
  ],
})
const find = (q: string) => search(docs, q)
const titles = (q: string, group: string) => find(q).find((r) => r.group === group)?.hits.map((h) => h.doc.title) ?? []

describe('検索', () => {
  it('歌詞の一節から曲が見つかり、その前後が出る', () => {
    const r = find('灯りが')[0]
    expect(r.group).toBe('song')
    expect(r.hits[0].doc.to).toBe('/songs/umi')
    expect(r.hits[0].snippet).toMatchObject({ label: '歌詞' })
    expect(r.hits[0].snippet!.text).toContain('灯りが流れる')
  })

  it('空白で区切ると、全部を満たすものだけになる', () => {
    expect(titles('海辺 高速', 'song')).toEqual(['海辺のうた'])
    expect(titles('夜明け 高速', 'song')).toEqual([])
  })

  it('画面は、思い出せない名前の代わりの言葉でも見つかる', () => {
    expect(titles('バックアップ', 'screen')).toEqual(['データ管理'])
    expect(titles('機種変更', 'screen')).toEqual(['データ管理'])
    expect(titles('料金', 'screen')).toEqual(['プラン'])
    expect(titles('絵コンテ', 'screen')).toContain('ストーリーボード')
  })

  it('全角・大文字・カタカナの違いを気にしない', () => {
    expect(titles('ＳＵＮＯ', 'news')).toEqual(['Suno が新しい版を公開'])
    expect(titles('シーダンス', 'guide')).toEqual(['Seedance'])
    expect(titles('ぷろんぷと', 'screen')).toContain('プロンプト工房')
  })

  it('短いカタカナが、関係のないひらがなに当たらない', () => {
    expect(titles('スノ', 'song')).toEqual([])
    expect(titles('スノ', 'news')).toEqual(['Suno が新しい版を公開'])
  })

  it('プロンプトはその場でコピーできる形で返し、中身のないものは出さない', () => {
    expect(find('slap bass')[0].hits[0].doc.copy).toContain('slap bass')
    expect(titles('自作の雨', 'prompt')).toEqual(['自作の雨'])
    expect(find('中身のないもの')).toEqual([])
  })

  it('件数が多いときは先頭だけ出して、全体の数を添える', () => {
    const r = find('動画AI').find((g) => g.group === 'news')!
    expect(r.hits).toHaveLength(5)
    expect(r.total).toBe(9)
  })

  it('外部ツールは直接開かず、案内のある一覧へ送る', () => {
    const hit = find('マスタリング').find((r) => r.group === 'screen')!.hits[0]
    expect(hit.doc.to).toMatch(/^\/tools\?tool=/)
    expect(hit.doc.url).toBeUndefined()
  })

  it('空の言葉・記号だけでも落ちない', () => {
    expect(find('')).toEqual([])
    expect(find('　 ')).toEqual([])
    expect(() => find('(*[')).not.toThrow()
    expect(highlight('a(b', '(').map((p) => p.on)).toEqual([false, true, false])
  })
})
