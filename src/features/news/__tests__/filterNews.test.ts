import { beforeAll, expect, it, vi } from 'vitest'

import { buildSearchDocs } from '@/app/searchDocs'
import { loadNews } from '@/core/content/load'
import type { NewsItem } from '@/core/content/types'
import { search } from '@/core/search/search'
import newsText from '../../../../public/content/news.json?raw'

import { filterNews } from '../NewsPage'

/** 実際に配っているニュースで確かめる（中身は自動で入れ替わるので、件数そのものは決めつけない） */
let items: NewsItem[] = []
beforeAll(async () => {
  vi.stubGlobal('window', { location: { href: 'https://example.com/' } })
  vi.stubGlobal('fetch', async () => new Response(newsText))
  items = (await loadNews()).items
  vi.unstubAllGlobals()
})

it.each(['Suno', 'スノ', 'ＳＵＮＯ', 'ユーチューブ', 'らいせんす', '著作権 suno', '　スーノ　', '該当のない言葉xyz'])(
  '「%s」で、検索の窓の件数と、開いた先のニュースの件数が同じ',
  (query) => {
    const docs = buildSearchDocs({ songs: [], ownPrompts: [], home: null, news: items })
    const total = search(docs, query).find((r) => r.group === 'news')?.total ?? 0
    expect(filterNews(items, 'all', query)).toHaveLength(total)
  },
)

it('言葉が空なら全部、種類を選べばその種類だけ', () => {
  expect(items.length).toBeGreaterThan(0)
  expect(filterNews(items, 'all', ' ')).toHaveLength(items.length)
  expect(filterNews(items, 'jp', '').every((i) => i.category === 'jp')).toBe(true)
})
