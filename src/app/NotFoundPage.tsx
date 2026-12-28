import { Link } from 'react-router-dom'

/** 古いリンクや打ち間違いで、無い画面を開いたとき。行き止まりにしない */
export function NotFoundPage() {
  return (
    <div className="py-10 text-center">
      <h1 className="text-lg font-bold">ページが見つかりません</h1>
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        リンクが古いか、途中で切れているかもしれません。
        作ったものは、この端末に残っています。
      </p>
      <Link
        to="/"
        className="mt-5 inline-flex h-11 items-center rounded-lg bg-primary px-5 text-[13.5px] font-bold text-primary-foreground"
      >
        ホームへ
      </Link>
    </div>
  )
}
