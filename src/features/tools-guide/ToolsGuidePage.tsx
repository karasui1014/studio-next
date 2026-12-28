import { useMemo, useState } from 'react'
import { ExternalLink, TriangleAlert } from 'lucide-react'

import { useHome } from '@/core/content/load'
import type { ToolPick } from '@/core/content/types'
import { recordActivity } from '@/core/storage/activity'
import { cn } from '@/core/ui/cn'
import { CheckedAt } from '@/features/tools/ui'
import { ToolVideo } from './ToolVideo'

/**
 * AIツール図鑑。
 * 実際に使ったツールだけを、用途で引けるようにまとめた場所。
 * 中身は public/content/home.json の toolsGuide を編集すれば増やせる。
 *
 * AIツールは月ごとに変わるので、1件ずつ「いつ確かめたか」を出す。
 * 確かめていないものは「未確認」と書き、新しい情報のふりをしない。
 */
export function ToolsGuidePage() {
  const { data, error, loading } = useHome()
  const [category, setCategory] = useState('')

  const tools = useMemo(() => data?.toolsGuide ?? [], [data])
  const categories = useMemo(
    () => [...new Set(tools.map((t) => t.category).filter(Boolean))],
    [tools],
  )
  const visible = category ? tools.filter((t) => t.category === category) : tools

  return (
    <div className="animate-fade-in">
      <h1 className="text-xl font-bold">AIツール図鑑</h1>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        実際に使ってみたものだけを載せています。いまの版・無料でできること・注意と、それを確かめた日を書いています。
      </p>

      {categories.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {['', ...categories].map((c) => (
            <button
              key={c || 'all'}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={cn(
                'min-h-[44px] rounded-full border px-4 text-[13px] font-semibold transition-colors',
                category === c
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground',
              )}
            >
              {c || 'すべて'}
            </button>
          ))}
        </div>
      )}

      {loading && <p className="py-10 text-center text-sm text-muted-foreground">読み込んでいます…</p>}
      {error && <p className="py-10 text-center text-sm text-destructive">{error}</p>}

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((t) => (
          <ToolCard key={t.id} tool={t} />
        ))}
      </div>

      {!loading && !error && visible.length === 0 && (
        <p className="py-14 text-center text-sm text-muted-foreground">
          この条件のツールはまだありません。
        </p>
      )}

      {visible.length > 0 && (
        <p className="mt-5 text-[11.5px] leading-relaxed text-muted-foreground">
          料金や版は、確認した日のあとに変わることがあります。お金を払う前に、公式サイトも見てください。
          紹介動画は各サービスのサイトにあるもので、いまの版で作られたものとは限りません。
        </p>
      )}
    </div>
  )
}

/** 1枚のツールカード。上半分がリンク、下に版・無料の範囲・注意・確認日を置く */
function ToolCard({ tool: t }: { tool: ToolPick }) {
  return (
    <div
      className={cn(
        'flex flex-col rounded-xl border bg-card transition-colors',
        t.warn ? 'border-amber-500/40' : 'border-border hover:border-primary/40',
      )}
    >
      <a
        href={t.url}
        target="_blank"
        rel="noopener noreferrer external"
        referrerPolicy="no-referrer"
        onClick={() =>
          recordActivity({ id: t.id, kind: 'external', label: t.name, to: null, url: t.url })
        }
        className="flex items-start gap-3 p-4 pb-3"
      >
        <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-xl">
          <span>{t.emoji}</span>
          {t.logo && (
            <img
              src={t.logo}
              alt=""
              className="absolute inset-0 h-full w-full bg-white object-contain p-2"
              onError={(e) => e.currentTarget.remove()}
            />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="text-[14px] font-bold">{t.name}</span>
            <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5 text-[10.5px]">
            {t.category && (
              <span className="rounded bg-muted px-1.5 py-px text-muted-foreground">{t.category}</span>
            )}
            {t.version && (
              <span className="rounded bg-primary/10 px-1.5 py-px font-semibold text-primary">
                {t.version}
              </span>
            )}
            {t.warn && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-px font-bold text-amber-700 dark:text-amber-400">
                <TriangleAlert className="h-3 w-3" />
                いまは注意が必要
              </span>
            )}
          </span>
        </span>
      </a>

      <div className="flex flex-1 flex-col px-4 pb-4">
        <p className="text-[12.5px] leading-relaxed">{t.description}</p>
        <dl className="mt-2.5 space-y-1.5 text-[12px] leading-relaxed">
          {t.free && <Row label="無料" text={t.free} />}
          {t.caution && <Row label="注意" text={t.caution} />}
        </dl>
        <p className="mt-2.5">
          {t.checkedAt ? (
            <CheckedAt date={t.checkedAt} sourceUrl={t.sourceUrl} sourceLabel="出典を見る" />
          ) : (
            <span className="text-[11px] text-amber-700 dark:text-amber-400">
              未確認（いまの情報は確かめていません）
            </span>
          )}
        </p>
        {/* 動画は、となりのカードと下端をそろえる */}
        {t.video && <div className="mt-auto"><ToolVideo name={t.name} src={t.video} /></div>}
      </div>
    </div>
  )
}

function Row({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-8 shrink-0 font-bold">{label}</dt>
      <dd className="min-w-0 flex-1 text-muted-foreground">{text}</dd>
    </div>
  )
}
