import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Music4, Plus } from 'lucide-react'

import { recordActivity } from '@/core/storage/activity'
import { createSong, nextStepFor, SONG_STATUS, songTitle, trySaveSong, useSongs, type SongStatus } from '@/core/storage/songs'
import { cn } from '@/core/ui/cn'
import { inputClass } from '../tools/ui'
import { BrokenSongs } from './BrokenSongs'
import { statusFilters, updatedText } from './list'

const STATUS_STYLE: Record<string, string> = {
  idea: 'bg-muted text-muted-foreground',
  lyrics: 'bg-primary/15 text-primary',
  suno: 'bg-suno/15 text-suno',
  mv: 'bg-mv/15 text-mv',
  published: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
}

function statusLabel(id: string) {
  return SONG_STATUS.find((s) => s.id === id)?.label ?? id
}

/** 曲一覧。制作中のものが上に来る（更新が新しい順）。 */
export function SongsPage() {
  const { songs } = useSongs()
  const [title, setTitle] = useState('')
  const [only, setOnly] = useState<SongStatus | null>(null)
  const filters = statusFilters(songs, SONG_STATUS)
  // 絞っていた進み具合の曲が無くなったら、全部に戻す
  const status = filters.some((f) => f.id === only) ? only : null
  const shown = status ? songs.filter((s) => s.status === status) : songs
  const navigate = useNavigate()

  const add = () => {
    const { song, ok } = trySaveSong(createSong(title))
    // 保存できなかったのに曲の画面へ移ると「見つかりませんでした」になる
    if (!ok) return
    setTitle('')
    recordActivity({
      id: song.id, kind: 'song', label: song.title, to: `/songs/${song.id}`, url: null,
    })
    navigate(`/songs/${song.id}`)
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-xl font-bold">曲一覧</h1>
      <p className="text-[12.5px] text-muted-foreground">
        曲のデータは、この端末の中だけに保存されます。{' '}
        <Link to="/data" className="inline-flex min-h-[44px] items-center font-semibold text-primary">
          いつでも書き出せます →
        </Link>
      </p>

      <BrokenSongs />

      <div className="mt-2 flex flex-wrap gap-2">
        <input
          className={cn(inputClass, 'max-w-md flex-1')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          // 日本語の変換を決める Enter では追加しない
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }}
          aria-label="追加する曲の名前"
          placeholder="曲名を入れて追加（あとから変えられます）"
        />
        <button
          type="button"
          onClick={add}
          className="inline-flex h-[44px] shrink-0 items-center gap-2 rounded-lg bg-primary px-4 text-[13.5px] font-bold text-primary-foreground"
        >
          <Plus className="h-4 w-4" />
          曲を追加
        </button>
      </div>

      {songs.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-border px-5 py-16 text-center">
          <Music4 className="mx-auto h-7 w-7 text-muted-foreground" />
          <p className="mt-3 text-sm font-semibold">まだ曲がありません</p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            1曲つくると、ホームに「続きから」が出るようになります。
          </p>
        </div>
      ) : (
        <>
        {filters.length > 0 && (
          <div role="group" aria-label="進み具合で絞る" className="mt-4 flex flex-wrap gap-2">
            {[{ id: null, count: songs.length }, ...filters].map((f) => (
              <button
                key={f.id ?? 'all'}
                type="button"
                aria-pressed={status === f.id}
                onClick={() => setOnly(f.id)}
                className={cn(
                  'min-h-[44px] rounded-full border px-4 text-[12.5px] font-semibold transition-colors',
                  status === f.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {f.id ? statusLabel(f.id) : 'すべて'}<span className="ml-1.5 tabular-nums">{f.count}</span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <Link
              key={s.id}
              to={`/songs/${s.id}`}
              onClick={() =>
                recordActivity({ id: s.id, kind: 'song', label: songTitle(s), to: `/songs/${s.id}`, url: null })
              }
              className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
            >
              <div className="flex items-center gap-2">
                <span className={cn('rounded px-1.5 py-px text-[10.5px] font-bold', STATUS_STYLE[s.status])}>
                  {statusLabel(s.status)}
                </span>
                <span className="ml-auto text-[11px] text-muted-foreground">{updatedText(s.updatedAt)}</span>
              </div>
              <p className="mt-2 line-clamp-2 text-[14.5px] font-bold leading-snug">{songTitle(s)}</p>
              <p className="mt-1 text-[11.5px] text-muted-foreground">{nextStepFor(s)}</p>
              {(s.genre || s.mood) && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {[s.genre, s.mood].filter(Boolean).join(' / ')}
                </p>
              )}
            </Link>
          ))}
        </div>
        </>
      )}
    </div>
  )
}
