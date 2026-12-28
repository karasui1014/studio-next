import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, Flame, Moon, Search, Sparkles, Sun } from 'lucide-react'

import { openSaveNotice, useSaveState } from '@/core/storage/saveState'
import { cn } from '@/core/ui/cn'
import { THEME_LABEL, useTheme, type Theme } from '@/core/ui/useTheme'
import { useRole } from '@/core/entitlement/role'

import { SearchDialog } from './SearchDialog'

const THEME_ICON: Record<Theme, typeof Sun> = {
  light: Sun,
  dark: Moon,
  amber: Flame,
}

const THEME_ORDER: Theme[] = ['light', 'dark', 'amber']

function ThemePicker() {
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const Icon = THEME_ICON[theme]

  // 外側クリックで閉じる。毎日開くUIなので、開けっ放しは邪魔になる
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="表示テーマを切り替える"
        aria-expanded={open}
        className="grid h-11 w-11 place-items-center rounded-lg text-muted-foreground hover:bg-accent lg:h-9 lg:w-9"
      >
        <Icon className="h-[18px] w-[18px]" />
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-40 overflow-hidden rounded-xl border border-border bg-card p-1 shadow-lg">
          {THEME_ORDER.map((t) => {
            const OptIcon = THEME_ICON[t]
            return (
              <button
                key={t}
                type="button"
                onClick={() => { setTheme(t); setOpen(false) }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium hover:bg-accent',
                  theme === t && 'text-primary',
                )}
              >
                <OptIcon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{THEME_LABEL[t]}</span>
                {theme === t && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/**
 * まだ端末に残せていない入力があるときの印。知らせの帯を閉じたあとも、ここだけは残す。
 * 押すと、くわしい知らせがもう一度開く。
 */
function UnsavedMark() {
  const { notice, unsaved } = useSaveState()
  if (unsaved.length === 0 || notice === 'input') return null
  return (
    <button
      type="button"
      onClick={openSaveNotice}
      aria-label="未保存の入力があります。くわしく見る"
      className="inline-flex h-11 shrink-0 items-center gap-1 rounded-lg border border-destructive/50 px-2.5 text-xs font-bold text-red-700 hover:bg-destructive/10 dark:text-red-300 lg:h-9"
    >
      <AlertTriangle aria-hidden className="h-3.5 w-3.5" />
      {/* とても狭い画面では、検索のボタンがつぶれないよう、印だけにする */}
      <span className="max-[359px]:hidden">未保存</span>
    </button>
  )
}

export function Topbar() {
  const { role, label } = useRole()
  const [searching, setSearching] = useState(false)
  const closeSearch = useCallback(() => setSearching(false), [])

  // PCでは「/」か ⌘K（Ctrl+K）でも開ける。文字を打っている途中では反応しない
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')
      const shortcut = (e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.isComposing)
      if (!shortcut) return
      e.preventDefault()
      setSearching(true)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-[1420px] items-center gap-3 px-4 py-2.5 lg:px-7">
        <button
          type="button"
          onClick={() => setSearching(true)}
          aria-haspopup="dialog"
          className="flex h-11 min-w-11 max-w-[420px] flex-1 items-center gap-2 rounded-lg border border-border bg-muted px-3 text-left text-[13px] text-muted-foreground transition-colors hover:border-primary/40 lg:h-9"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate sm:hidden">検索</span>
          <span className="hidden flex-1 truncate sm:block">曲・歌詞・ニュース・ツールを検索</span>
          <kbd className="hidden rounded border border-border bg-card px-1.5 font-sans text-[11px] lg:block">/</kbd>
        </button>

        <div className="hidden flex-1 sm:block" />

        <UnsavedMark />

        {/*
          無料の人には「見に行きたくなる」入口として出す。
          派手にはせず、Studioの世界観に合う淡い金色にとどめる。
          有料の人には、いま何のプランかを静かに示すだけにする。
        */}
        <Link
          to="/plans"
          className={cn(
            'relative inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors',
            // 見た目は小さいまま、押せる範囲だけ上下に広げる
            "before:absolute before:-inset-y-[7px] before:inset-x-0 before:content-['']",
            role === 'free' &&
              'border-premium/30 bg-premium/10 text-premium hover:border-premium/60 hover:bg-premium/15',
            role === 'premium' && 'border-premium/35 bg-premium/15 text-premium',
            role === 'creator' && 'border-creator/35 bg-creator/15 text-creator',
            role === 'master' && 'border-master/35 bg-master/15 text-master',
          )}
        >
          {role === 'free' ? (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              Premiumを見る
            </>
          ) : (
            label
          )}
        </Link>

        <ThemePicker />
      </div>

      {searching && <SearchDialog onClose={closeSearch} />}
    </header>
  )
}
