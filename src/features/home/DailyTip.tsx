import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Lightbulb, RefreshCw } from 'lucide-react'

import { dayKey, dayNumber } from '@/core/content/daily'
import type { DailyTip as Tip } from '@/core/content/types'
import { CheckedAt } from '@/features/tools/ui'

/**
 * その日に出す一言を選ぶ。
 *
 * 日付を指定したものがあればそれを優先し、無ければ「たね」を日替わりで巡回する。
 * こうしておくと毎日書かなくても毎日変わるので、運営が止まらない。
 *
 * skip は「ほかの案を見る」を押した回数。有料の機能や、もう知っている話が出た日にも、
 * 試せるものが見つかるようにするため（出すのはいつも1つだけ）。
 */
export function pickDailyTip(tips: Tip[], now = new Date(), skip = 0): Tip | null {
  const pool = tips.filter((t) => !t.date)
  const fixed = tips.find((t) => t.date === dayKey(now))
  if (fixed && skip === 0) return fixed
  if (pool.length === 0) return fixed ?? null
  // 日付指定の日は、1回目の「ほかの案」で、その日の本来の一言が出る
  return pool[(dayNumber(now) + skip - (fixed ? 1 : 0)) % pool.length]
}

const actionClass =
  'inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-premium/35 px-3.5 text-[12.5px] font-semibold text-premium'

/** 今日試すこと。ここが「今日ひらく理由」になる。 */
export function DailyTipCard({ tips }: { tips: Tip[] }) {
  const [skip, setSkip] = useState(0)
  const tip = pickDailyTip(tips, new Date(), skip)
  if (!tip) return null

  const action = tip.actionLabel && (tip.to || tip.url)

  return (
    <article className="rounded-2xl border border-premium/25 bg-gradient-to-r from-premium/[0.10] to-transparent p-4">
      <div className="flex items-start gap-3.5" aria-live="polite">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-premium/15">
          <Lightbulb className="h-[18px] w-[18px] text-premium" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold tracking-wide text-premium">
            {tip.label}
            {tip.plan && (
              <span className="rounded bg-muted px-1.5 py-px font-semibold tracking-normal text-foreground">
                {tip.plan}
              </span>
            )}
          </p>
          {tip.title && (
            <h3 className="mt-1 text-[15px] font-bold leading-snug [overflow-wrap:anywhere]">{tip.title}</h3>
          )}
          <p className="mt-1.5 text-[13px] leading-relaxed [overflow-wrap:anywhere]">{tip.message}</p>
          {tip.checkedAt && (
            <p className="mt-1.5">
              <CheckedAt date={tip.checkedAt} sourceUrl={tip.sourceUrl} sourceLabel="出典を見る" />
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-[50px]">
        {action && (
          tip.to ? (
            <Link to={tip.to} className={actionClass}>
              {tip.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <a
              href={tip.url ?? undefined}
              target="_blank"
              rel="noopener noreferrer external"
              referrerPolicy="no-referrer"
              className={actionClass}
            >
              {tip.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          )
        )}
        {tips.length > 1 && (
          <button
            type="button"
            onClick={() => setSkip((n) => n + 1)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-muted-foreground hover:bg-accent"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            ほかの案を見る
          </button>
        )}
      </div>
    </article>
  )
}
