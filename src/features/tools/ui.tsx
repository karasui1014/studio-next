import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'

import { formatChecked, isStale } from '@/core/facts/freshness'
import { cn } from '@/core/ui/cn'

/** 制作ツールで共通に使う入力欄の見た目 */
export const inputClass =
  'w-full rounded-lg border border-border bg-card px-3 py-2 text-[14px] outline-none ' +
  'focus:border-primary focus:ring-2 focus:ring-primary/20'

export function Field({
  label, hint, children,
}: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-[12.5px] font-semibold">{label}</span>
      {hint && <span className="ml-1.5 text-[11px] text-muted-foreground">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  )
}

/** ツール画面の見出し。「端末内で動く」ことを毎回伝える。 */
export function ToolHeader({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        {description}
        <br />
        処理はすべて端末内で行うので、入力した内容が外部に送られることはありません。
      </p>
    </div>
  )
}

/**
 * 文字をクリップボードへ。使えない環境（http で開いた・許可がない）では昔ながらの方法も試す。
 * コピーできたら true。
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 下の方法を試す */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

/**
 * コピーのボタン。押したあと「コピーしました」と必ず返す。
 * できなかったときも黙らず、代わりの方法を伝える。
 */
export function CopyButton({
  text, label = 'コピーする', copiedLabel = 'コピーしました', onCopied, className, disabled,
}: {
  text: string
  label?: string
  copiedLabel?: string
  /** コピーできたときだけ呼ばれる（「続きから」への記録などに使う） */
  onCopied?: () => void
  className?: string
  disabled?: boolean
}) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')

  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), state === 'done' ? 2000 : 6000)
    return () => clearTimeout(timer)
  }, [state])

  const copy = async () => {
    const ok = await copyText(text)
    setState(ok ? 'done' : 'failed')
    if (ok) onCopied?.()
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void copy()}
        disabled={disabled}
        className={cn(
          'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-border px-3.5 text-[12.5px] font-semibold transition-colors',
          'hover:border-primary/40 disabled:opacity-40',
          state === 'done' && 'border-emerald-500/50 text-emerald-600 dark:text-emerald-400',
          className,
        )}
      >
        {state === 'done' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        <span aria-live="polite">{state === 'done' ? copiedLabel : label}</span>
      </button>
      {state === 'failed' && (
        <span role="alert" className="text-[11px] text-destructive">
          コピーできませんでした。文字を長押しで選んでコピーしてください。
        </span>
      )}
    </span>
  )
}

/**
 * 結果が出たら、その見出しまで画面を動かす。
 *
 * スマホでは入力欄の下に結果が出るので、押しても何も起きていないように見えていた。
 * 結果の見出しに ref と tabIndex={-1} を付け、結果を入れたあとに reveal() を呼ぶ。
 *
 *   const { ref, reveal } = useReveal<HTMLHeadingElement>()
 *   <h2 ref={ref} tabIndex={-1} className="scroll-mt-20 outline-none">結果</h2>
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [request, setRequest] = useState(0)

  useEffect(() => {
    if (request === 0 || !ref.current) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ref.current.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
    ref.current.focus({ preventScroll: true })
  }, [request])

  return { ref, reveal: useCallback(() => setRequest((n) => n + 1), []) }
}

/**
 * 「2026年12月28日 確認」の表示。日がたつと、自分から注意を添える。
 * 版・料金・ルールのように変わりやすい情報には、必ず一緒に出すこと。
 */
export function CheckedAt({
  date, sourceUrl, sourceLabel = '公式を見る', className,
}: { date: string; sourceUrl?: string; sourceLabel?: string; className?: string }) {
  const old = isStale(date)
  return (
    <span className={cn('text-[11px]', old ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground', className)}>
      {formatChecked(date)} 確認
      {old && '（日がたっています。変わっているかもしれません）'}
      {sourceUrl && (
        <>
          {' '}
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {sourceLabel}
          </a>
        </>
      )}
    </span>
  )
}
