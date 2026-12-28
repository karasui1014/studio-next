import { useDeferredValue, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ListChecks } from 'lucide-react'

import { SUNO_LIMITS } from '@/core/facts/suno'
import { recordActivity } from '@/core/storage/activity'
import { useDraft } from '@/core/storage/draft'
import { cn } from '@/core/ui/cn'
import { SongBar } from '../songLink'
import { Field, inputClass, ToolHeader, useReveal } from '../ui'
import { smallButton } from './LineList'
import { ReviewResult } from './ReviewResult'
import { startWork, workText } from './lib/document'
import { overrideFor, readLine, type ReadToken } from './lib/reading'
import { readReadings, writeReadings } from './lib/readingStore'
import { reviewLyrics } from './lib/review'
import { createSampleDraft } from './lib/sample'
import { classifyLine } from './lib/structure'
import { isRapGenre, parseBpm, secondsText, singingSeconds } from './lib/tempo'
import { createEmptyDraft, isReviewWork, type ReviewDraft } from './lib/types'

const plain = (text: string): string => text.replace(/\r\n?/g, '\n')
const tallInput = cn(inputClass, 'min-h-[44px]')

/** 文字数と、BPM があれば歌う長さの目安 */
function LyricsMeter({ lyrics, bpm, genre }: { lyrics: string; bpm: string; genre: string }) {
  const later = useDeferredValue(lyrics)
  const count = [...later].length
  const seconds = useMemo(() => {
    if (!parseBpm(bpm)) return null
    const moras = later.split('\n').map(classifyLine).map((l) => (l.type === 'lyric' ? readLine(l.sung).mora : 0))
    return singingSeconds(moras, bpm, isRapGenre(genre))
  }, [later, bpm, genre])
  const over = count > SUNO_LIMITS.lyrics
  return (
    <div className={cn('mt-1 text-[11.5px] leading-relaxed text-muted-foreground', over && 'text-destructive')}>
      <p className="tabular-nums">{count.toLocaleString()}／{SUNO_LIMITS.lyrics.toLocaleString()}字（目安）</p>
      {over && <p>Suno に貼ると、後ろが入りきらないかもしれません。</p>}
      {seconds !== null && seconds > 0 && (
        <p>
          歌っている所だけで約{secondsText(seconds)}（1行を2小節として。前奏や間奏は別）
          {seconds > SUNO_LIMITS.songMinutes * 60 && `。1回で作れる長さ（最長${SUNO_LIMITS.songMinutes}分）を超えそうです`}
        </p>
      )}
    </div>
  )
}

/**
 * 歌詞レビュー。
 *
 * 言い換えを書くのではなく、数えて確かめる。行ごとの拍数・1番と2番のずれ・行末の響き・読み違いしそうな語を、
 * 同じ歌詞なら必ず同じ答えで出す。歌詞は端末の外へ出ない。
 */
export function LyricsReviewPage() {
  const { value: draft, setValue: setDraft, restored, clear } = useDraft('lyrics-review', createEmptyDraft)
  const [readings, setReadings] = useState(() => readReadings())
  const [asking, setAsking] = useState<'clear' | 'rerun' | null>(null)
  const [empty, setEmpty] = useState(false)
  /** 結果の開き閉じや取り消しを、レビューをやり直すたびに新しくする */
  const [round, setRound] = useState(0)
  const { ref, reveal } = useReveal<HTMLHeadingElement>()

  const patch = (next: Partial<ReviewDraft>) => setDraft((prev) => ({ ...prev, ...next }))
  const work = isReviewWork(draft.work) ? draft.work : null
  const { title, genre, bpm, keepPhrases, avoidWords } = draft

  const review = useMemo(
    () => (work ? reviewLyrics(work.lines, { lyrics: '', title, genre, bpm, keepPhrases, avoidWords }, readings) : null),
    [work, title, genre, bpm, keepPhrases, avoidWords, readings],
  )
  const edited = work ? workText(work.lines) : ''
  const hasEdits = work !== null && edited !== work.source
  const stale = work !== null && draft.lyrics !== work.source

  const start = (lyrics: string) => {
    setAsking(null)
    setEmpty(false)
    patch({ lyrics, work: { source: lyrics, lines: startWork(lyrics) } })
    setRound((n) => n + 1)
    recordActivity({ id: 'lyrics-review', kind: 'tool', label: '歌詞レビュー', to: '/tools/lyrics-review', url: null })
    reveal()
  }

  const run = () => {
    const sings = draft.lyrics.split('\n').some((l) => classifyLine(l).type === 'lyric')
    setEmpty(!sings)
    if (!sings) return
    // 歌詞が同じなら、直した分を残したまま結果へ戻るだけにする
    if (work && !stale) { reveal(); return }
    if (hasEdits && draft.lyrics !== edited) { setAsking('rerun'); return }
    start(draft.lyrics)
  }

  const keepReadings = (next: Record<string, string>) => {
    setReadings(next)
    writeReadings(next)
  }
  const setReading = (token: ReadToken, value: string) => {
    const { key, reading } = overrideFor(token, value)
    keepReadings({ ...readings, [key]: reading })
  }
  const removeReading = (key: string) => {
    const next = { ...readings }
    delete next[key]
    keepReadings(next)
  }

  const hasContent = draft.lyrics.trim() !== '' || hasEdits

  return (
    <div className="animate-fade-in pb-6">
      <Link to="/tools" className="inline-flex min-h-[44px] items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
        <ArrowLeft className="h-3.5 w-3.5" />
        制作ツール
      </Link>

      <ToolHeader
        title="歌詞レビュー"
        description="行ごとの拍数・1番と2番のずれ・行末の韻・読み違いしそうな語を数えて、歌う前に確かめます。"
      />

      <div className={cn('mt-5 grid items-start gap-6', work && 'xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]')}>
        {/* ---------------- 入力 ---------------- */}
        <div className={cn('min-w-0 space-y-3', work && 'xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto')}>
          <SongBar
            songId={draft.songId}
            hasContent={hasContent}
            isSame={(song) => plain(song.lyrics) === draft.lyrics || (work !== null && plain(song.lyrics) === edited)}
            onLoad={(song) => {
              setAsking(null)
              setEmpty(false)
              patch({ lyrics: plain(song.lyrics), title: song.title, genre: song.genre, songId: song.id, work: null })
            }}
          />

          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14px] font-bold">歌詞</h2>
              {!hasContent && (
                <button type="button" className={smallButton} onClick={() => setDraft(createSampleDraft())}>見本を入れる</button>
              )}
              {hasContent && asking !== 'clear' && (
                <button type="button" className={cn(smallButton, 'text-muted-foreground')} onClick={() => setAsking('clear')}>まっさらにする</button>
              )}
            </div>
            {restored && hasContent && <p className="mb-1.5 text-[11.5px] text-muted-foreground">前回の続きから始めています。</p>}
            {asking === 'clear' && (
              <div role="alert" className="mb-2.5 rounded-lg bg-muted p-3">
                <p className="text-[12.5px] leading-relaxed">ここに書いた歌詞と条件、直した内容を消します（曲一覧の歌詞は消えません）。</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className={smallButton} onClick={() => { clear(); setAsking(null); setEmpty(false) }}>消す</button>
                  <button type="button" className={smallButton} onClick={() => setAsking(null)}>やめる</button>
                </div>
              </div>
            )}

            <div className="mt-1 space-y-3">
              <div>
                <textarea
                  aria-label="歌詞"
                  value={draft.lyrics}
                  onChange={(e) => { patch({ lyrics: plain(e.target.value) }); setEmpty(false) }}
                  rows={12}
                  placeholder={'[Verse 1]\nここに歌詞を貼ってください\n\n[Chorus]\n見出しは無くても大丈夫です'}
                  className={cn(inputClass, 'resize-y leading-relaxed')}
                />
                <LyricsMeter lyrics={draft.lyrics} bpm={bpm} genre={genre} />
              </div>

              <details className="rounded-lg border border-border px-3">
                <summary className="flex min-h-[44px] cursor-pointer items-center text-[12.5px] font-semibold">くわしく伝える（任意）</summary>
                <div className="space-y-3 pb-3">
                  <div className={cn('grid gap-3 sm:grid-cols-3', work && 'xl:grid-cols-1')}>
                    <Field label="曲名">
                      <input className={tallInput} value={title} onChange={(e) => patch({ title: e.target.value })} />
                    </Field>
                    <Field label="ジャンル" hint="ラップなら長めに見ます">
                      <input className={tallInput} value={genre} onChange={(e) => patch({ genre: e.target.value })} placeholder="J-POP" />
                    </Field>
                    <Field label="BPM" hint="曲の速さ">
                      <input className={tallInput} inputMode="numeric" value={bpm} onChange={(e) => patch({ bpm: e.target.value })} placeholder="90" />
                    </Field>
                  </div>
                  {bpm.trim() !== '' && !parseBpm(bpm) && (
                    <p role="alert" className="text-[11.5px] text-destructive">BPMは40〜220の数字で入れてください。いまは使わずに数えています。</p>
                  )}
                  <Field label="残したい表現" hint="読点で区切る。直す候補を出しません">
                    <input className={tallInput} value={keepPhrases} onChange={(e) => patch({ keepPhrases: e.target.value })} />
                  </Field>
                  <Field label="使いたくない表現" hint="読点で区切る。どこにあるか知らせます">
                    <input className={tallInput} value={avoidWords} onChange={(e) => patch({ avoidWords: e.target.value })} />
                  </Field>
                </div>
              </details>

              {empty && (
                <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">
                  歌詞を入れてください。見出しや [ ] の指示だけでは数えられません。
                </p>
              )}

              {asking === 'rerun' && (
                <div role="alert" className="rounded-lg bg-muted p-3">
                  <p className="text-[12.5px] leading-relaxed">結果の画面で直した内容が、まだ入力欄の歌詞に入っていません。どちらの歌詞で数えますか？</p>
                  <div className="mt-2 flex flex-col gap-2">
                    <button type="button" className={smallButton} onClick={() => start(draft.lyrics)}>入力欄の歌詞（直した分は消えます）</button>
                    <button type="button" className={smallButton} onClick={() => start(edited)}>直した歌詞（入力欄と置き換わります）</button>
                    <button type="button" className={smallButton} onClick={() => setAsking(null)}>やめる</button>
                  </div>
                </div>
              )}

              <button
                type="button" onClick={run}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-primary text-[14px] font-bold text-primary-foreground"
              >
                <ListChecks className="h-4 w-4" />
                {!work ? '歌詞をレビューする' : stale ? '変えた歌詞で数え直す' : '結果を見る'}
              </button>
            </div>
          </div>
        </div>

        {/* ---------------- 結果 ---------------- */}
        {work && review && (
          <div className="min-w-0">
            {stale && (
              <p role="status" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[12.5px] leading-relaxed">
                入力欄の歌詞が変わりました。下の結果は、変える前の歌詞のものです。「変えた歌詞で数え直す」を押すと新しくなります。
              </p>
            )}
            <ReviewResult
              key={round} headingRef={ref} review={review} draft={draft} work={work} readings={readings}
              setWork={(lines) => patch({ work: { ...work, lines } })} setDraft={patch}
              setReading={setReading} removeReading={removeReading} restart={start}
            />
          </div>
        )}
      </div>
    </div>
  )
}
