import { useEffect, useState } from 'react'

import { formatChecked } from '@/core/facts/freshness'
import type {
  HomeContent, NewsContent, NewsItem, NewsCategory, PicksContent, SubstackPick, ToolPick,
} from './types'

/**
 * コンテンツの読み込み。
 *
 * ■ 安全のうえで大事なこと
 * ここで読むのは外部サイトの文章を集めたJSON。画面に出す前に必ず
 *   - リンクは http / https のみ許可（javascript: を弾く）
 *   - 文字数の上限を切る
 * を通す。表示側では絶対に innerHTML を使わない（Reactの既定どおり）。
 */

const CATEGORIES: NewsCategory[] = ['jp', 'global', 'official', 'youtube']

function safeUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null
  try {
    const u = new URL(url, window.location.href)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function strOrNull(value: unknown, max: number): string | null {
  const s = str(value, max)
  return s ? s : null
}

/** 動画ファイルの直接URL（.mp4 / .webm のみ）。<video src>にそのまま使うので拡張子を確認する。 */
function videoUrl(value: unknown): string | undefined {
  const u = safeUrl(value)
  return u && /\.(mp4|webm)(\?|$)/i.test(u) ? u : undefined
}

function toItem(raw: unknown): NewsItem | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>

  const url = safeUrl(r.url)
  const title = str(r.title, 300).trim()
  if (!url || !title) return null

  const category = CATEGORIES.includes(r.category as NewsCategory)
    ? (r.category as NewsCategory)
    : 'global'

  return {
    id: str(r.id, 64) || url,
    title,
    titleJa: strOrNull(r.titleJa, 300),
    url,
    summary: str(r.summary, 400),
    summaryJa: strOrNull(r.summaryJa, 400),
    published: strOrNull(r.published, 40),
    source: str(r.source, 60),
    via: strOrNull(r.via, 30),
    category,
    lang: r.lang === 'ja' ? 'ja' : 'en',
    coverage: Math.min(Math.max(Number(r.coverage) || 1, 1), 99),
    score: Number(r.score) || 0,
  }
}

export async function loadNews(): Promise<NewsContent> {
  const res = await fetch(`${import.meta.env.BASE_URL}content/news.json`, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`ニュースを読み込めませんでした (HTTP ${res.status})`)

  const data = (await res.json()) as Record<string, unknown>
  const items = Array.isArray(data.items)
    ? data.items.map(toItem).filter((v): v is NewsItem => v !== null)
    : []

  return {
    generatedAt: strOrNull(data.generatedAt, 40),
    items,
    ranking: Array.isArray(data.ranking)
      ? data.ranking.filter((v): v is string => typeof v === 'string')
      : [],
    sources: Array.isArray(data.sources) ? (data.sources as NewsContent['sources']) : [],
    xLinks: Array.isArray(data.xLinks)
      ? (data.xLinks as { name: string; url: string }[]).filter((l) => l && l.name && safeUrl(l.url))
      : [],
  }
}

interface AsyncState<T> {
  data: T | null
  error: string | null
  loading: boolean
}

/** ニュースを読み込むフック。画面が表に戻ったときに取り直す。 */
export function useNews(): AsyncState<NewsContent> {
  const [state, setState] = useState<AsyncState<NewsContent>>({
    data: null,
    error: null,
    loading: true,
  })

  useEffect(() => {
    let alive = true

    const run = () => {
      loadNews()
        .then((data) => alive && setState({ data, error: null, loading: false }))
        .catch((err: Error) => alive && setState({ data: null, error: err.message, loading: false }))
    }

    run()

    const onVisible = () => {
      if (document.visibilityState === 'visible') run()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return state
}

// ---------------------------------------------------------------
// トップページの手書きコンテンツ
// ---------------------------------------------------------------

function toArray<T>(value: unknown, map: (raw: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
    .map(map)
    .filter((v): v is T => v !== null)
}

/**
 * 確認日。形が違うもの・存在しない日付は「無い」扱いにする。
 * 書き間違えた日付のせいで、確かめていない情報が新しく見えるのを防ぐため。
 */
function checked(value: unknown): string | undefined {
  const s = str(value, 10)
  return formatChecked(s) ? s : undefined
}

/** 図鑑の1件 */
function toTool(r: Record<string, unknown>): ToolPick | null {
  const url = safeUrl(r.url)
  const name = str(r.name, 80)
  if (!url || !name) return null
  return {
    id: str(r.id, 64) || name,
    name,
    emoji: str(r.emoji, 8) || '🛠',
    logo: safeUrl(r.logo) || undefined,
    video: videoUrl(r.video),
    description: str(r.description, 400),
    url,
    category: str(r.category, 30),
    version: str(r.version, 60) || undefined,
    free: str(r.free, 200) || undefined,
    caution: str(r.caution, 300) || undefined,
    warn: r.warn === true,
    checkedAt: checked(r.checkedAt),
    sourceUrl: safeUrl(r.sourceUrl) || undefined,
  }
}

export async function loadHome(): Promise<HomeContent> {
  const res = await fetch(`${import.meta.env.BASE_URL}content/home.json`, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`トップページの内容を読み込めませんでした (HTTP ${res.status})`)
  return parseHome((await res.json()) as Record<string, unknown>)
}

/** home.json の中身を、画面で使える形にする（テストからも使う） */
export function parseHome(d: Record<string, unknown>): HomeContent {
  const sub = (d.substack ?? null) as Record<string, unknown> | null
  const subUrl = sub ? safeUrl(sub.url) : null

  return {
    daily: toArray(d.daily, (r) => {
      const message = str(r.message, 300)
      if (!message) return null
      return {
        id: str(r.id, 64) || message.slice(0, 24),
        date: str(r.date, 20),
        label: str(r.label, 30) || '今日試すこと',
        title: str(r.title, 60),
        message,
        plan: str(r.plan, 30),
        actionLabel: str(r.actionLabel, 30),
        // 画面の中の行き先は「/」1つで始まるものだけ（//example.com のような外への道を弾く）
        to: /^\/(?!\/)/.test(str(r.to, 120)) ? str(r.to, 120) : null,
        url: safeUrl(r.url),
        checkedAt: checked(r.checkedAt),
        sourceUrl: safeUrl(r.sourceUrl) || undefined,
      }
    }),
    toolsGuide: toArray(d.toolsGuide, toTool),
    prompts: toArray(d.prompts, (r) => {
      const title = str(r.title, 80)
      const text = str(r.text, 1000)
      // 本文の無いものは、出しても使えないので捨てる
      if (!title || !text) return null
      return {
        id: str(r.id, 64) || title,
        title,
        note: str(r.note, 200),
        text,
        cue: str(r.cue, 400),
        exclude: str(r.exclude, 200),
      }
    }),
    substack:
      sub && subUrl && sub.enabled !== false
        ? {
            enabled: true,
            url: subUrl,
            title: str(sub.title, 200) || 'AI音楽部の記事を読む',
            description: str(sub.description, 400),
            note: str(sub.note, 200),
            buttonLabel: str(sub.buttonLabel, 30) || '無料で登録する',
          }
        : null,
  }
}

// ---------------------------------------------------------------
// カラスイ Picks（Substackから自動取得したもの）
// ---------------------------------------------------------------

/**
 * Substackの記事と、制作メモの「有無」を突き合わせる。
 * 記事は自動で増え、メモは手で足す、という分担にしている。
 *
 * ■ 本文はここで扱わない
 * 制作メモの本文は Premium 限定なので、公開JSON（public/content/）には置かない。
 * ここで読むのは home.json の pickNoteIds ＝「どの記事にメモがあるか」の一覧だけで、
 * 本文は権限を検証したAPIからしか降ってこない（src/core/entitlement/api.ts）。
 */
export async function loadPicks(): Promise<PicksContent> {
  const [picksRes, home] = await Promise.all([
    fetch(`${import.meta.env.BASE_URL}content/picks.json`, { cache: 'no-cache' }),
    loadHomeRaw(),
  ])
  if (!picksRes.ok) throw new Error(`記事を読み込めませんでした (HTTP ${picksRes.status})`)

  const d = (await picksRes.json()) as Record<string, unknown>
  const noteIds = new Set(
    (Array.isArray(home.pickNoteIds) ? home.pickNoteIds : []).filter(
      (v): v is string => typeof v === 'string',
    ),
  )

  const items = toArray<SubstackPick>(d.items, (r) => {
    const url = safeUrl(r.url)
    const title = str(r.title, 200)
    if (!url || !title) return null
    const id = str(r.id, 80) || url
    return {
      id,
      title,
      url,
      excerpt: str(r.excerpt, 400),
      image: safeUrl(r.image) ?? '',
      published: strOrNull(r.published, 40),
      hasNote: noteIds.has(id),
    }
  })

  return { generatedAt: strOrNull(d.generatedAt, 40), items }
}

/** home.json の生データ（pickNoteIds を読むためだけに使う） */
async function loadHomeRaw(): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}content/home.json`, { cache: 'no-cache' })
    return res.ok ? ((await res.json()) as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** カラスイ Picks を読み込むフック */
export function usePicks(): AsyncState<PicksContent> {
  const [state, setState] = useState<AsyncState<PicksContent>>({
    data: null, error: null, loading: true,
  })

  useEffect(() => {
    let alive = true
    loadPicks()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((err: Error) => alive && setState({ data: null, error: err.message, loading: false }))
    return () => { alive = false }
  }, [])

  return state
}

/** トップページの内容を読み込むフック */
export function useHome(): AsyncState<HomeContent> {
  const [state, setState] = useState<AsyncState<HomeContent>>({
    data: null, error: null, loading: true,
  })

  useEffect(() => {
    let alive = true
    loadHome()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((err: Error) => alive && setState({ data: null, error: err.message, loading: false }))
    return () => { alive = false }
  }, [])

  return state
}
