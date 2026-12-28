import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { inputClass } from '../../ui'
import type { MvEvidence } from '../lib/types'

/** このツールの中だけで使う、小さな見た目の部品 */

export const buttonClass =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] font-semibold '
  + 'transition-colors hover:border-primary/40 disabled:opacity-40 disabled:hover:border-border'

/** 入力欄。指で押しやすい高さにする */
export const fieldClass = `${inputClass} min-h-[44px]`

export const primaryClass =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-4 text-[14px] font-bold text-primary-foreground '
  + 'transition-opacity hover:brightness-110 disabled:opacity-40'

/** 小さな文字に使うテーマ色。暗い画面では、そのままだと背景に沈んで読みにくいので、白を少し混ぜる（琥珀の画面でも同じように効く） */
export const accentText = 'text-primary dark:text-[color:color-mix(in_srgb,hsl(var(--primary))_65%,white)]'

export const KIND_LABEL: Record<MvEvidence['kind'], string> = {
  who: '人', place: '場所', prop: '物', nature: '自然', time: '時間', act: '動き',
}

/** 押すと開く区切り。閉じていても、何が入っているかが分かる見出しにする */
export function Fold({
  title, note, children, open, className,
}: { title: ReactNode; note?: ReactNode; children: ReactNode; open?: boolean; className?: string }) {
  return (
    <details open={open} className={cn('group rounded-xl border border-border bg-card', className)}>
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold">{title}</span>
          {note && <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted-foreground">{note}</span>}
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-border px-4 py-3.5">{children}</div>
    </details>
  )
}

export function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
      {items.map((t, i) => <li key={`${i}-${t}`} className="flex gap-1.5"><span aria-hidden>・</span><span className="min-w-0">{t}</span></li>)}
    </ul>
  )
}

/** プロンプトの中身。長いので、枠の中だけを動かせるようにする */
export function PromptText({ children }: { children: string }) {
  return (
    <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2.5 font-mono text-[11.5px] leading-relaxed">
      {children}
    </p>
  )
}

export function Notice({ tone = 'info', children, className }: { tone?: 'info' | 'warn'; children: ReactNode; className?: string }) {
  return (
    <div className={cn(
      'rounded-xl border p-3.5 text-[12.5px] leading-relaxed',
      tone === 'warn' ? 'border-amber-500/40 bg-amber-500/10' : 'border-primary/25 bg-primary/[0.06]',
      className,
    )}>
      {children}
    </div>
  )
}
