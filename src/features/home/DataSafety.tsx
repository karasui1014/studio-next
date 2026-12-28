import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'

import { readLastExport } from '@/core/storage/backup'
import { useSongs } from '@/core/storage/songs'
import { daysSinceExport, exportAgo } from '../data/exportAgo'

/** この日数を過ぎたら、書き出しをおすすめする文に変える */
const REMIND_DAYS = 30

/**
 * ホームのいちばん下に置く、データ管理への入口。
 *
 * スマホの下のタブにはデータ管理が無く、「いつでも書き出せます」と書いてあるのに
 * たどり着く道が無かった（「マイ」の行き先は仕様書 §12 で未決定なので、タブは変えない）。
 */
export function DataSafety() {
  const { songs } = useSongs()
  const [last] = useState(readLastExport)

  const overdue = songs.length > 0 && (!last || daysSinceExport(last) >= REMIND_DAYS)
  const text = !songs.length
    ? '作ったものは、この端末の中だけに保存されます。ここからいつでも書き出せます。'
    : !last
      ? `曲が${songs.length}曲あります。まだ書き出していないので、一度控えを取っておくと安心です。`
      : overdue
        ? `前回の書き出しは${exportAgo(last)}です。そろそろ控えを取り直しませんか？`
        : `前回の書き出しは${exportAgo(last)}です。`

  return (
    <section className="mt-8">
      <Link
        to="/data"
        className="flex min-h-[44px] items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40"
      >
        <ShieldCheck className={overdue ? 'h-5 w-5 shrink-0 text-premium' : 'h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400'} />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold">データを守る（書き出し・読み込み）</span>
          <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">{text}</span>
        </span>
        <span aria-hidden className="shrink-0 text-[13px] font-semibold text-primary">→</span>
      </Link>
    </section>
  )
}
