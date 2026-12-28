import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ExternalLink, Info, Search, Sparkles, X } from 'lucide-react'

import { loadHome, loadNews } from '@/core/content/load'
import type { HomeContent, NewsItem } from '@/core/content/types'
import { GROUP_LABEL, highlight, lookUp, type SearchGroup, type SearchHit, type SearchResult } from '@/core/search/search'
import { recordActivity } from '@/core/storage/activity'
import { readOwnPrompts } from '@/core/storage/backup'
import { byRecent, readSongs } from '@/core/storage/songs'
import { CopyButton } from '@/features/tools/ui'

import { loadDexCounter } from './dexCount'
import { NAV_GROUPS } from './navigation'
import { buildSearchDocs } from './searchDocs'
import { intentsOf } from './searchIntents'

const HIT = 'data-search-hit'

function Marked({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlight(text, query).map((p, i) =>
        p.on ? <mark key={i} className="rounded-sm bg-premium/30 text-foreground">{p.text}</mark> : p.text)}
    </>
  )
}

function Hit({ hit, query, onDone }: { hit: SearchHit; query: string; onDone: () => void }) {
  const { doc, snippet } = hit
  const body = (
    <span className="min-w-0 flex-1">
      <span className="flex items-start gap-1.5 text-[13.5px] font-semibold leading-snug">
        <span className="line-clamp-2 [overflow-wrap:anywhere]"><Marked text={doc.title} query={query} /></span>
        {doc.url && <ExternalLink aria-label="別サイトが開きます" className="mt-1 h-3 w-3 shrink-0 text-muted-foreground" />}
      </span>
      {snippet && (
        <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {snippet.label && <span className="mr-1 font-semibold">{snippet.label}：</span>}
          <Marked text={snippet.text} query={query} />
        </span>
      )}
      {doc.sub && !(snippet && doc.group === 'guide') && (
        <span className={`mt-0.5 block text-[11.5px] text-muted-foreground ${doc.hidden ? 'leading-relaxed' : 'line-clamp-1'}`}>{doc.sub}</span>
      )}
    </span>
  )
  const className =
    'flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-primary/40'

  if (doc.copy) {
    return (
      <div className="flex items-center gap-3 rounded-lg px-3 py-2">
        {body}
        <CopyButton text={doc.copy} label="コピー" className="shrink-0" />
      </div>
    )
  }
  if (doc.to) {
    return <Link to={doc.to} onClick={onDone} className={className} {...{ [HIT]: '' }}>{body}</Link>
  }
  // 行き先が無く、やり方だけを知らせるもの
  if (!doc.url) {
    return (
      <div className="flex items-start gap-2.5 rounded-lg px-3 py-2">
        <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        {body}
      </div>
    )
  }
  return (
    <a
      href={doc.url}
      target="_blank"
      rel="noopener noreferrer external"
      referrerPolicy="no-referrer"
      onClick={() => {
        // 図鑑のツールは、図鑑やホームから開いたときと同じように「続きから」に残す
        if (doc.group === 'guide' && doc.url) {
          recordActivity({ id: doc.id.replace(/^guide:/, ''), kind: 'external', label: doc.title, to: null, url: doc.url })
        }
      }}
      className={className}
      {...{ [HIT]: '' }}
    >
      {body}
    </a>
  )
}

function Results({ results, query, onDone, onMore }: {
  results: SearchResult[]
  query: string
  onDone: () => void
  /** その種類を、全部見る */
  onMore: (group: SearchGroup) => void
}) {
  const more = (e: MouseEvent<HTMLButtonElement>, group: SearchGroup) => {
    // 押したボタンは消えるので、続きの1件目へ移す（キーボードの人が、窓の先頭からやり直しにならないように）
    const section = e.currentTarget.parentElement
    const at = [...(section?.querySelectorAll<HTMLElement>(`[${HIT}]`) ?? [])].indexOf(e.currentTarget)
    onMore(group)
    requestAnimationFrame(() => section?.querySelectorAll<HTMLElement>(`[${HIT}]`)[at]?.focus())
  }
  return (
    <>
      {results.map((r) => (
        <section key={r.group} aria-label={GROUP_LABEL[r.group]} className="py-1.5">
          <h3 className="flex items-baseline gap-2 px-3 pb-0.5 pt-1.5 text-[11.5px] font-bold text-muted-foreground">
            {GROUP_LABEL[r.group]}
            <span className="font-normal tabular-nums">{r.total}件</span>
          </h3>
          {r.hits.map((h) => <Hit key={h.doc.id} hit={h} query={query} onDone={onDone} />)}
          {r.group === 'news' && r.total > r.hits.length && (
            <Link
              to={`/news?q=${encodeURIComponent(query.trim())}`}
              onClick={onDone}
              className="flex min-h-[44px] items-center px-3 text-[12.5px] font-semibold text-primary"
              {...{ [HIT]: '' }}
            >
              ニュースで見つかった{r.total}件をすべて見る →
            </Link>
          )}
          {r.group !== 'news' && r.total > r.hits.length && (
            <button
              type="button"
              onClick={(e) => more(e, r.group)}
              className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-[12.5px] font-semibold text-primary outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary/40"
              {...{ [HIT]: '' }}
            >
              ほかの{r.total - r.hits.length}件も見る
            </button>
          )}
        </section>
      ))}
    </>
  )
}

/**
 * どこからでも開ける検索。曲・歌詞・画面・プロンプト・図鑑・ニュースを、端末の中で探す。
 *
 * 中身は開いたときに読み込む（ホームの表示を重くしないため）。
 * 何も打っていないときは画面の一覧を出す。下のタブに無い画面へも、スマホから行けるようにするため。
 */
export function SearchDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { pathname, search: params } = useLocation()
  const opened = useRef(pathname + params)

  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const [songs] = useState(() => byRecent(readSongs()))
  const [ownPrompts] = useState(readOwnPrompts)
  const [home, setHome] = useState<HomeContent | null>(null)
  const [news, setNews] = useState<NewsItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [countSamples, setCountSamples] = useState<((query: string) => number) | null>(null)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    inputRef.current?.focus()
    // 後ろの画面が一緒に動かないようにする
    const before = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = before }
  }, [])

  useEffect(() => {
    let alive = true
    loadHome().then((d) => alive && setHome(d)).catch(() => alive && setFailed(true))
    loadNews().then((d) => alive && setNews(d.items)).catch(() => alive && setFailed(true))
    // 読み込めなくても、ほかの検索はそのまま使える
    loadDexCounter().then((f) => alive && setCountSamples(() => f)).catch(() => {})
    return () => { alive = false }
  }, [])

  // スマホの「戻る」などで画面が変わったら閉じる
  useEffect(() => {
    if (pathname + params !== opened.current) onClose()
  }, [pathname, params, onClose])

  const docs = useMemo(
    () => buildSearchDocs({ songs, ownPrompts, home, news: news ?? [] }),
    [songs, ownPrompts, home, news],
  )
  const intents = useMemo(() => intentsOf(deferred), [deferred])
  const samples = useMemo(() => (countSamples && intents.length === 0 ? countSamples(deferred) : 0), [countSamples, intents, deferred])
  const { results: first, clues, unused } = useMemo(
    () => lookUp(docs, deferred, intents, { music: samples > 0 }),
    [docs, deferred, intents, samples],
  )
  /** 「ほかの○件も見る」を押した種類。言葉を変えたら、また5件からにする */
  const [wide, setWide] = useState<{ query: string; groups: SearchGroup[] }>({ query: '', groups: [] })
  const results = useMemo(() => {
    const groups = wide.query === deferred ? wide.groups : []
    if (groups.length === 0) return first
    const all = lookUp(docs, deferred, intents, { music: samples > 0, limit: Infinity }).results
    return first.map((r) => (groups.includes(r.group) ? all.find((a) => a.group === r.group) ?? r : r))
  }, [wide, first, docs, deferred, intents, samples])
  // 言葉を取り出して探したときは、光らせる所も「すべて見る」の先も、その言葉に合わせる
  const words = clues ? clues.join(' ') : deferred
  const loading = !failed && (home === null || news === null)

  /** 窓そのものを閉じる（親へは onClose で伝わる）。親だけに伝えると、開く前にいた場所へ焦点が戻らない */
  const close = () => ref.current?.close()

  /** 上下の矢印で結果を移る */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    const inInput = e.target === inputRef.current
    const step = e.key === 'ArrowDown' || (inInput && e.key === 'Enter') ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    const items = [...(ref.current?.querySelectorAll<HTMLElement>(`[${HIT}]`) ?? [])]
    const next = items.indexOf(document.activeElement as HTMLElement) + step
    e.preventDefault()
    if (next < 0) inputRef.current?.focus()
    else items[Math.min(next, items.length - 1)]?.focus()
  }

  return (
    <dialog
      ref={ref}
      aria-label="検索"
      onClose={onClose}
      onKeyDown={onKeyDown}
      // 枠の外を押したら閉じる
      onClick={(e) => { if (e.target === ref.current) close() }}
      className="m-0 h-[100dvh] max-h-none w-full max-w-none bg-transparent p-0 text-foreground backdrop:bg-black/50 sm:mx-auto sm:mt-[8vh] sm:h-auto sm:max-w-[640px]"
    >
      <div className="flex h-full flex-col overflow-hidden bg-card sm:max-h-[80vh] sm:rounded-2xl sm:border sm:border-border sm:shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <Search className="ml-1 h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="探す言葉"
            placeholder="曲名・歌詞・ニュース・ツール名"
            autoComplete="off"
            enterKeyHint="search"
            // 16px より小さいと、iPhone で入力欄を押したときに画面が拡大される
            className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="button"
            onClick={close}
            aria-label="検索を閉じる"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pb-6 pt-1 sm:pb-2">
          {query.trim() === '' ? (
            <div className="px-3 py-3">
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                歌詞の一節でも、「曲が消えた」「料金」のような、困りごとややりたいことでも探せます。
                探した言葉が外に送られることはありません。
              </p>
              {NAV_GROUPS.map((g, i) => (
                <div key={g.label ?? i} className="mt-3">
                  {g.label && <p className="text-[11.5px] font-bold text-muted-foreground">{g.label}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {g.items.map((n) => (
                      <Link
                        key={n.to}
                        to={n.to}
                        onClick={onClose}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border px-3.5 text-[13px] font-semibold hover:border-primary/40"
                        {...{ [HIT]: '' }}
                      >
                        <n.icon className="h-4 w-4 text-muted-foreground" />
                        {n.label}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {clues && (
                <p className="px-3 pt-2.5 text-[12px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                  文のままでは見つからなかったので、「{clues.join('」「')}」で探しました。
                  {unused.length > 0 && `「${unused.join('」「')}」は使っていません。`}
                </p>
              )}
              <Results
                results={results}
                query={words}
                onDone={onClose}
                onMore={(group) => setWide((v) => ({ query: deferred, groups: [...(v.query === deferred ? v.groups : []), group] }))}
              />
              {samples > 0 && (
                <Link
                  to={`/prompts?q=${encodeURIComponent(deferred.trim())}`}
                  onClick={onClose}
                  className="mx-1.5 my-1.5 flex min-h-[48px] items-center gap-2.5 rounded-lg border border-border px-3 py-2 text-[13px] font-semibold leading-snug outline-none hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/40"
                  {...{ [HIT]: '' }}
                >
                  <Sparkles aria-hidden className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">プロンプト工房に、近い見本が{samples}件あります →</span>
                </Link>
              )}
              <div aria-live="polite">
                {loading && <p className="px-3 py-3 text-[12.5px] text-muted-foreground">ニュースと図鑑を読み込んでいます…</p>}
                {failed && (
                  <p className="px-3 py-3 text-[12.5px] text-muted-foreground">
                    ニュースか図鑑を読み込めませんでした。電波の良い所で開き直してください。
                  </p>
                )}
                {!loading && results.length === 0 && samples === 0 && query === deferred && (
                  <div className="px-3 py-10 text-center">
                    <p className="text-[13.5px] font-semibold [overflow-wrap:anywhere]">「{query.trim()}」は見つかりませんでした</p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                      短い言葉にするか、ひらがな・英語など別の書き方でお試しください。
                      「曲が消えた」「歌詞をチェックしたい」のような、やりたいことでも探せます。
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
