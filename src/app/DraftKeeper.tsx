import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'

import { hasOtherDraft, removeOtherDraft, subscribeOtherDraft, swapOtherDraft } from '@/core/storage/draft'

const button =
  'inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3.5 text-[12.5px] font-semibold hover:border-primary/40'

/**
 * 同じツールを2つのタブで開いていたとき、もう一方のタブで書いていたものを、ここから取り戻せるようにする。
 *
 * 書きかけの箱はツールごとに1つなので、黙っていると、あとから書いたほうだけが残っていた。
 * どちらも残しておき（core/storage/draft.ts）、入れかえるかどうかは本人が決める。
 */
export function DraftKeeper({ toolId, children }: { toolId: string; children: ReactNode }) {
  const waiting = useSyncExternalStore(subscribeOtherDraft, () => hasOtherDraft(toolId), () => false)
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState(false)
  /** 入れかえる間だけ、ツールの画面を閉じる。書いたばかりの分は、閉じるときに端末へ残る */
  const [swapping, setSwapping] = useState(false)

  useEffect(() => {
    if (!swapping) return
    setFailed(!swapOtherDraft(toolId))
    setSwapping(false)
  }, [swapping, toolId])

  return (
    <>
      {waiting && (
        <div role="status" className="mb-3 rounded-xl border border-border bg-muted p-3.5 text-[12.5px] leading-relaxed">
          <p className="font-bold">別のタブで書いていた内容も、残してあります</p>
          <p className="mt-0.5 text-muted-foreground">
            同じツールを2つのタブで開いていたようです。入れかえても、いま開いている内容は消えません。
          </p>
          {failed && <p className="mt-0.5 font-semibold text-destructive">入れかえられませんでした。端末の空きを作ってから、もう一度お試しください。</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {asking ? (
              <>
                <span>別のタブの内容を消します。よろしいですか？</span>
                <button type="button" className={button} onClick={() => { setAsking(false); removeOtherDraft(toolId) }}>消す</button>
                <button type="button" className={button} onClick={() => setAsking(false)}>やめる</button>
              </>
            ) : (
              <>
                <button type="button" className={button} onClick={() => setSwapping(true)}>入れかえて開く</button>
                <button type="button" className={button} onClick={() => setAsking(true)}>もう要らない</button>
              </>
            )}
          </div>
        </div>
      )}
      {!swapping && children}
    </>
  )
}
