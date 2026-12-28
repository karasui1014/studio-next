import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, X } from 'lucide-react'

import { SAVE_FAILED } from '@/core/storage/write'

/**
 * 「保存できませんでした」の帯。どの画面で失敗しても、ここが1か所で受けて知らせる。
 * 黙っていると、保存されたと思って画面を閉じ、書いたものが消えてしまう。
 */
export function SaveFailedNotice() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(SAVE_FAILED, show)
    return () => window.removeEventListener(SAVE_FAILED, show)
  }, [])

  if (!open) return null

  return (
    <div
      role="alert"
      className="fixed inset-x-3 bottom-[76px] z-50 mx-auto flex max-w-xl items-start gap-3 rounded-xl border border-destructive/50 bg-card p-4 shadow-lg lg:bottom-5"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
        <p className="font-bold">いまの入力を保存できませんでした</p>
        <p className="mt-1 text-muted-foreground">
          端末の空きが足りないか、保存できない開き方（プライベートブラウズなど）かもしれません。
          このまま閉じると、いま書いた分は消えます。文章をコピーして、メモ帳などに控えてください。
        </p>
        <Link to="/data" onClick={() => setOpen(false)} className="mt-1 inline-flex min-h-[44px] items-center font-semibold text-primary">
          保存ずみのデータを書き出しておく →
        </Link>
      </div>
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="この知らせを閉じる"
        className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
