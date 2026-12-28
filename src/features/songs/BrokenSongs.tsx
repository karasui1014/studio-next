import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'

import {
  closeBrokenSongsNotice, hasBrokenSongsToTell, readBrokenSongs, rescueSongs, restoreBrokenSongs, useSongs,
} from '@/core/storage/songs'
import { CopyButton } from '../tools/ui'

const button = 'inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3.5 text-[12.5px] font-semibold hover:border-primary/40'

/**
 * 曲のデータが壊れていて読めなかったとき。
 * 黙って「まだ曲がありません」と出すと、作品が全部消えたように見える。消していないことと、戻し方を伝える。
 */
export function BrokenSongs() {
  const { songs } = useSongs()
  const [done, setDone] = useState<string | null>(null)

  // 曲が変わったときだけ調べる（曲名を1文字打つたびに、全部の曲を読み直さないように）
  const texts = useMemo(() => (songs && hasBrokenSongsToTell() ? readBrokenSongs() : []), [songs])

  if (done) return <p role="status" className="mt-3 rounded-xl border border-border bg-muted p-3.5 text-[13px] leading-relaxed">{done}</p>
  if (texts.length === 0) return null

  const ids = new Set(songs.map((s) => s.id))
  const back = texts.flatMap(rescueSongs).filter((s) => !ids.has(s.id))
  const text = texts.join('\n\n')

  const restore = () => {
    const count = restoreBrokenSongs()
    // 保存できなかったときは、画面全体の帯が知らせる
    if (count === null) return
    closeBrokenSongsNotice()
    setDone(`${count}曲を戻しました。最後の1曲は、途中で切れているかもしれません。中身を確かめてください。`)
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = '読めなかった曲のデータ.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div role="alert" className="my-3 rounded-xl border border-destructive/60 bg-card p-3.5 text-[13px] leading-relaxed">
      <p className="flex items-start gap-1.5 font-bold">
        <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        前に保存した曲のデータを、読めませんでした
      </p>
      <p className="mt-1">
        データの形が壊れているようです。消してはいません。
        {back.length > 0 ? `このうち${back.length}曲は、読み取れました。` : '曲としては読み取れませんでしたが、中身は文字のまま取り出せます。'}
        念のため、先にファイルへ書き出しておくと安心です。
      </p>
      <div className="mt-2 flex flex-wrap items-start gap-2">
        {back.length > 0 && (
          <button type="button" className="inline-flex min-h-[44px] items-center rounded-lg bg-primary px-3.5 text-[12.5px] font-bold text-primary-foreground" onClick={restore}>
            読めた{back.length}曲を戻す
          </button>
        )}
        <button type="button" className={button} onClick={download}>ファイルに書き出す</button>
        <CopyButton text={text} label="中身をコピー" />
        <button type="button" className={button} onClick={closeBrokenSongsNotice}>この知らせを閉じる</button>
      </div>
    </div>
  )
}
