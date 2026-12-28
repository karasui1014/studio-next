import type { ButtonHTMLAttributes, ReactNode } from 'react'

import { cn } from '@/core/ui/cn'

/** この工房の中だけで使う、小さな部品 */

export function ActionButton({ className, tone = 'plain', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'plain' | 'primary' | 'danger'
}) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold transition-colors disabled:opacity-40',
        tone === 'primary' && 'bg-primary text-primary-foreground hover:bg-primary/90',
        tone === 'plain' && 'border border-border hover:border-primary/40',
        tone === 'danger' && 'border border-destructive/50 text-destructive hover:bg-destructive/10',
        className,
      )}
    />
  )
}

/** 押して選ぶ札 */
export function Pill({ on = false, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-semibold transition-colors disabled:opacity-40',
        on ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:border-primary/40',
        className,
      )}
    />
  )
}

export function Tag({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  return (
    <span
      className={cn(
        'rounded px-1.5 py-0.5 text-[11px]',
        strong ? 'bg-primary/10 font-semibold text-primary' : 'bg-muted text-muted-foreground',
      )}
    >
      {children}
    </span>
  )
}

/** 畳んでおく説明。補足は、必要な人だけが開けるようにする */
export function Fold({ title, children, open }: { title: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="rounded-lg border border-border">
      <summary className="min-h-[44px] cursor-pointer px-3 py-3 text-[12.5px] font-semibold marker:text-muted-foreground">
        {title}
      </summary>
      <div className="px-3 pb-3 text-[12.5px] leading-relaxed">{children}</div>
    </details>
  )
}
