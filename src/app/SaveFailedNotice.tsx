import { useEffect } from 'react'
import { AlertTriangle, ExternalLink, X } from 'lucide-react'

import { closeSaveNotice, retrySaves, useSaveState, type SaveKind } from '@/core/storage/saveState'

/** 何が残っていないかで、言うことを変える。記録だけのときに「いまの入力を」と言うと、書いたものが消えたように読める */
const TEXT: Record<SaveKind, { title: string; body: string; short: string }> = {
  input: {
    title: 'いまの入力を保存できませんでした',
    body: 'ページを閉じると、書いた分は消えます。文章をコピーして、控えてください。',
    short: '文章をコピーして、控えてください。',
  },
  action: {
    title: 'いまの操作を保存できませんでした',
    body: 'いまの変更は、端末に残っていません。空きを作ってから、もう一度お試しください。',
    short: '空きを作って、もう一度お試しください。',
  },
  record: {
    title: 'この端末に、いま保存できません',
    body: 'これから書くものが、残らないかもしれません。大事な文章は、メモ帳などにも控えてください。',
    short: '書くものが、残らないかもしれません。',
  },
}

/**
 * 「保存できませんでした」の帯。どの画面で失敗しても、ここが1か所で知らせる。
 * 黙っていると、保存されたと思って画面を閉じ、書いたものが消えてしまう。
 *
 * 閉じたあとは、上の帯の「未保存」の印（Topbar）が引きつぐ。保存できたら、どちらも自分から消える。
 */
export function SaveFailedNotice() {
  const { notice, unsaved } = useSaveState()
  const waiting = unsaved.length > 0

  // 別のタブで空きを作って戻ってきたら、もう一度保存してみる
  useEffect(() => {
    window.addEventListener('focus', retrySaves)
    return () => window.removeEventListener('focus', retrySaves)
  }, [])

  // 残せていない文章があるままページを閉じようとしたら、ブラウザの確認を出す
  useEffect(() => {
    if (!waiting) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [waiting])

  if (!notice) return null
  const text = TEXT[notice]

  return (
    <div
      role="alert"
      // 高さの低いPC画面（1366×650など）では、4行の帯が下のボタンに重なる。大事なことだけの1行にする
      className="fixed inset-x-3 bottom-[76px] z-50 mx-auto flex max-w-xl items-start gap-3 rounded-xl border border-destructive/50 bg-card p-4 shadow-lg lg:bottom-5 [@media(min-width:1024px)_and_(max-height:719px)]:bottom-2 [@media(min-width:1024px)_and_(max-height:719px)]:max-w-4xl [@media(min-width:1024px)_and_(max-height:719px)]:items-center [@media(min-width:1024px)_and_(max-height:719px)]:py-1"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive [@media(min-width:1024px)_and_(max-height:719px)]:mt-0" />
      <div className="min-w-0 flex-1 text-[13px] leading-relaxed [@media(min-width:1024px)_and_(max-height:719px)]:flex [@media(min-width:1024px)_and_(max-height:719px)]:items-center [@media(min-width:1024px)_and_(max-height:719px)]:gap-3 [@media(min-width:1024px)_and_(max-height:719px)]:whitespace-nowrap">
        <p className="font-bold">{text.title}</p>
        <p className="hidden text-muted-foreground [@media(min-width:1024px)_and_(max-height:719px)]:block">{text.short}</p>
        <p className="mt-1 text-muted-foreground [@media(min-width:1024px)_and_(max-height:719px)]:hidden">
          端末の空きが足りないか、履歴を残さない開き方（プライベートブラウズ）のようです。{text.body}
        </p>
        {/* 同じタブで移ると、まだ残せていない文章が画面から無くなる。別のタブで開く */}
        <a href="#/data" target="_blank" rel="noopener" className="mt-1 inline-flex min-h-[44px] items-center gap-1 font-semibold text-primary [@media(min-width:1024px)_and_(max-height:719px)]:mt-0">
          データを書き出す（別のタブ）
          <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
        </a>
      </div>
      <button
        type="button"
        onClick={closeSaveNotice}
        aria-label="この知らせを閉じる"
        className="-mr-2 -mt-2 [@media(min-width:1024px)_and_(max-height:719px)]:mt-0 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
