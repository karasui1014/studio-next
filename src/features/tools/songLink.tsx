import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { readSongs, trySaveSong, useSongs, type Song } from '@/core/storage/songs'
import { inputClass } from './ui'

/**
 * 曲データと制作ツールのつなぎ。
 *
 * 曲に書いた歌詞を、ツールごとに貼り直してもらっていた。
 * ここで「曲から読み込む」と「曲に保存する」を共通の部品にして、どのツールでも同じ動きにする。
 *
 * 守ること：利用者の作品を黙って上書きしない。中身があるときは必ず聞く。
 */

const buttonClass =
  'min-h-[44px] rounded-lg border border-border px-3 text-[12.5px] font-semibold transition-colors hover:border-primary/40'

/**
 * 「曲から読み込む」の帯。入力欄のいちばん上に置く。曲が1つも無ければ何も出さない。
 *
 * - 曲の画面から ?song=<id> で来たときは、自動で読み込む
 * - 書きかけがあって、曲の内容と違うときは、置き換えてよいかを先に聞く
 */
export function SongBar({
  songId, hasContent, isSame, onLoad,
}: {
  /** いまの入力が、どの曲から来たものか（下書きと一緒に残しておく）。無ければ null */
  songId: string | null
  /** 読み込むと消えてしまう書きかけがあるか */
  hasContent: boolean
  /**
   * いまの入力が、その曲の内容とすでに同じか。
   * 曲の側だけを直してから戻ってきたときに、古い書きかけを黙って見せないために使う。
   */
  isSame: (song: Song) => boolean
  onLoad: (song: Song) => void
}) {
  const { songs } = useSongs()
  const [params, setParams] = useSearchParams()
  const requested = params.get('song')
  const [asking, setAsking] = useState<Song | null>(null)
  const handled = useRef<string | null>(null)

  const load = (song: Song) => {
    setAsking(null)
    onLoad(song)
  }

  const pick = (song: Song) => {
    if (song.id === songId && isSame(song)) setAsking(null)
    else if (hasContent && !isSame(song)) setAsking(song)
    else load(song)
  }

  useEffect(() => {
    if (!requested || handled.current === requested) return
    const song = songs.find((s) => s.id === requested)
    if (!song) return
    handled.current = requested
    pick(song)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 曲が読めたとき・行き先が変わったときだけ動かす
  }, [requested, songs])

  const current = useMemo(() => songs.find((s) => s.id === songId) ?? null, [songs, songId])

  if (songs.length === 0) return null

  const keepWriting = () => {
    setAsking(null)
    // 「続ける」と決めたあとに再読み込みしても、また聞かないようにする
    if (requested) {
      setParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('song')
        return next
      }, { replace: true })
    }
  }

  return (
    <div className="rounded-lg border border-border bg-muted/50 p-3">
      <label className="block">
        <span className="text-[12px] font-semibold">曲一覧から読み込む</span>
        <select
          className={`${inputClass} mt-1 min-h-[44px]`}
          value={current?.id ?? ''}
          onChange={(e) => {
            const song = songs.find((s) => s.id === e.target.value)
            if (song) pick(song)
          }}
        >
          <option value="">曲を選ぶ</option>
          {songs.map((s) => <option key={s.id} value={s.id}>{s.title.trim() || '無題の曲'}</option>)}
        </select>
      </label>

      {asking && (
        <div role="alert" className="mt-2.5 rounded-lg bg-card p-3">
          <p className="text-[12.5px] leading-relaxed">
            {asking.id === songId
              ? `「${asking.title.trim() || '無題の曲'}」の内容が、ここにある書きかけと違います。曲のほうを読み込みますか？`
              : `「${asking.title.trim() || '無題の曲'}」を読み込むと、いまの書きかけと置き換わります。`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={buttonClass} onClick={() => load(asking)}>読み込む</button>
            <button type="button" className={buttonClass} onClick={keepWriting}>書きかけを続ける</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** 曲へ書き戻せる欄 */
export type SongTextField = 'lyrics' | 'sunoPrompt' | 'mvPrompt'

const FIELD_LABEL: Record<SongTextField, string> = {
  lyrics: '歌詞', sunoPrompt: 'Sunoプロンプト', mvPrompt: 'MVプロンプト',
}

/**
 * 「この曲に保存」。曲の側にすでに文章があるときは、置き換えるか・後ろに足すかを必ず聞く。
 * 曲が1つも無ければ何も出さない。
 */
export function SaveToSong({
  songId, field, value, label = '曲に保存する', allowAppend = field !== 'lyrics',
}: {
  /** はじめに選んでおく曲。無ければ、保存先を選んでもらう */
  songId: string | null
  field: SongTextField
  value: string
  label?: string
  /** 「後ろに足す」を出すか。歌詞は足すと二重になるので、初期値では出さない */
  allowAppend?: boolean
}) {
  const { songs } = useSongs()
  const [chosen, setChosen] = useState('')
  const [asking, setAsking] = useState(false)
  const [savedTo, setSavedTo] = useState<{ id: string; title: string; value: string } | null>(null)

  if (songs.length === 0 || !value.trim()) return null

  const targetId = chosen || (songs.some((s) => s.id === songId) ? songId! : '')
  const target = songs.find((s) => s.id === targetId) ?? null

  const write = (mode: 'replace' | 'append') => {
    // 画面を開いている間に別の場所で書き換わっているかもしれないので、保存の直前に読み直す
    const fresh = readSongs().find((s) => s.id === targetId)
    if (!fresh) return
    const before = fresh[field]
    const next = mode === 'append' && before.trim() ? `${before.trimEnd()}\n\n${value}` : value
    const { ok } = trySaveSong({ ...fresh, [field]: next })
    setAsking(false)
    // 保存できなかったのに「保存しました」と出さない（知らせは画面の帯が出す）
    if (!ok) return
    setSavedTo({ id: fresh.id, title: fresh.title.trim() || '無題の曲', value })
  }

  const start = () => {
    const before = readSongs().find((s) => s.id === targetId)?.[field] ?? ''
    if (before.trim() && before.trim() !== value.trim()) setAsking(true)
    else write('replace')
  }

  const done = savedTo?.id === targetId && savedTo.value === value

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!songs.some((s) => s.id === songId) && (
          <select
            aria-label="保存する曲"
            className={`${inputClass} min-h-[44px] w-auto max-w-full`}
            value={targetId}
            onChange={(e) => { setChosen(e.target.value); setAsking(false) }}
          >
            <option value="">保存する曲を選ぶ</option>
            {songs.map((s) => <option key={s.id} value={s.id}>{s.title.trim() || '無題の曲'}</option>)}
          </select>
        )}
        <button type="button" className={`${buttonClass} disabled:opacity-40`} disabled={!target} onClick={start}>
          {label}
        </button>
      </div>

      {asking && target && (
        <div role="alert" className="rounded-lg bg-muted p-3">
          <p className="text-[12.5px] leading-relaxed">
            「{target.title.trim() || '無題の曲'}」の{FIELD_LABEL[field]}には、もう文章が入っています。どうしますか？
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={buttonClass} onClick={() => write('replace')}>置き換える</button>
            {allowAppend && (
              <button type="button" className={buttonClass} onClick={() => write('append')}>後ろに足す</button>
            )}
            <button type="button" className={buttonClass} onClick={() => setAsking(false)}>やめる</button>
          </div>
        </div>
      )}

      {done && !asking && (
        <div aria-live="polite" className="flex flex-wrap items-center gap-x-3 text-[12px] text-muted-foreground">
          <p className="[overflow-wrap:anywhere]">「{savedTo.title}」の{FIELD_LABEL[field]}に保存しました。</p>
          <Link
            to={`/songs/${savedTo.id}`}
            className="inline-flex min-h-[44px] items-center whitespace-nowrap px-1 font-semibold text-primary underline underline-offset-2"
          >
            曲を開く
          </Link>
        </div>
      )}
    </div>
  )
}
