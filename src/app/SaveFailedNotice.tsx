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
      // 高さの低いPC画面（1366×650など）では、4行の帯が下のボタンに重なる。大事なことだけの1行にする
      className="fixed inset-x-3 bottom-[76px] z-50 mx-auto flex max-w-xl items-start gap-3 rounded-xl border border-destructive/50 bg-card p-4 shadow-lg lg:bottom-5 [@media(min-width:1024px)_and_(max-height:719px)]:bottom-2 [@media(min-width:1024px)_and_(max-height:719px)]:max-w-4xl [@media(min-width:1024px)_and_(max-height:719px)]:items-center [@media(min-width:1024px)_and_(max-height:719px)]:py-1"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive [@media(min-width:1024px)_and_(max-height:719px)]:mt-0" />
      <div className="min-w-0 flex-1 text-[13px] leading-relaxed [@media(min-width:1024px)_and_(max-height:719px)]:flex [@media(min-width:1024px)_and_(max-height:719px)]:items-center [@media(min-width:1024px)_and_(max-height:719px)]:gap-3 [@media(min-width:1024px)_and_(max-height:719px)]:whitespace-nowrap">
        <p className="font-bold">いまの入力を保存できませんでした</p>
        <p className="hidden text-muted-foreground [@media(min-width:1024px)_and_(max-height:719px)]:block">文章をコピーして、控えてください。</p>
        <p className="mt-1 text-muted-foreground [@media(min-width:1024px)_and_(max-height:719px)]:hidden">
          端末の空きが足りないか、保存できない開き方（プライベートブラウズなど）かもしれません。
          このまま閉じると、いま書いた分は消えます。文章をコピーして、メモ帳などに控えてください。
        </p>
        <Link to="/data" onClick={() => setOpen(false)} className="mt-1 inline-flex min-h-[44px] items-center font-semibold text-primary [@media(min-width:1024px)_and_(max-height:719px)]:mt-0">
          保存ずみのデータを書き出しておく →
        </Link>
      </div>
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="この知らせを閉じる"
        className="-mr-2 -mt-2 [@media(min-width:1024px)_and_(max-height:719px)]:mt-0 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
