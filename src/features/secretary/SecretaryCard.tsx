import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronDown, Settings2, Sparkles } from 'lucide-react'

import { useRole } from '@/core/entitlement/role'
import { getProgress } from '@/core/secretary/leveling'
import { buildSecretaryMessage, songTodos, type SongTodo } from '@/core/secretary/message'
import { useSecretaryStore } from '@/core/secretary/store'
import { suggestTheme } from '@/core/secretary/themes'
import type { SpeakingStyle } from '@/core/secretary/types'
import { useSongs, type Song } from '@/core/storage/songs'
import { currentStreak } from '@/core/storage/streak'

import { SecretaryAvatar } from './SecretaryAvatar'

/** 次の曲のテーマ提案。気に入らなければ何度でも引き直せる。 */
function ThemeSuggestionBox({ songs, style }: { songs: Song[]; style: SpeakingStyle }) {
  const [suggestion, setSuggestion] = useState(() => suggestTheme(songs, [], style))
  const [exclude, setExclude] = useState<string[]>([])

  const regenerate = () => {
    const nextExclude = [...exclude, suggestion.key].slice(-8)
    setExclude(nextExclude)
    setSuggestion(suggestTheme(songs, nextExclude, style))
  }

  return (
    <div className="mt-3 rounded-xl bg-muted/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11.5px] font-semibold text-muted-foreground">次の曲のテーマ提案</p>
        <button
          type="button"
          onClick={regenerate}
          className="-my-2 min-h-[44px] shrink-0 px-2 text-[12px] font-semibold text-primary hover:underline"
        >
          他には？
        </button>
      </div>
      <p className="mt-1 text-[13px] leading-relaxed">{suggestion.text}</p>
    </div>
  )
}

/** 一度に見せる「ほかの止まっている曲」の数。多いときは曲一覧へ */
const MAX_TODOS = 8

/** ひとことに出した曲のほかに、止まっている曲。ふだんは畳んでおき、見たいときだけ開く */
function OtherTodos({ todos }: { todos: SongTodo[] }) {
  if (todos.length === 0) return null
  return (
    <details className="group mt-2.5">
      <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground [&::-webkit-details-marker]:hidden">
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
        ほかの作りかけの曲（{todos.length}曲）
      </summary>
      <ul className="mt-1 divide-y divide-border rounded-xl border border-border">
        {todos.slice(0, MAX_TODOS).map((t) => (
          <li key={t.songId} className="flex flex-wrap items-center gap-x-3 px-3 py-1.5">
            <Link to={`/songs/${encodeURIComponent(t.songId)}`} className="flex min-h-[44px] min-w-[150px] flex-1 flex-col justify-center">
              <span className="block text-[13px] font-semibold [overflow-wrap:anywhere]">{t.title}</span>
              <span className="block text-[11.5px] text-muted-foreground">{t.note}</span>
            </Link>
            {/* 行き先が曲そのもののときは、曲名と同じなのでボタンを重ねない */}
            {!t.action.to.startsWith('/songs/') && (
              <Link to={t.action.to} className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-[12.5px] font-semibold text-primary">
                {t.action.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {todos.length > MAX_TODOS && (
        <Link to="/songs" className="inline-flex min-h-[44px] items-center text-[12.5px] font-semibold text-primary">
          曲一覧ですべて見る →
        </Link>
      )}
    </details>
  )
}

/**
 * ホームに出る秘書のひとこと。V1の `SecretaryCard` から移植。
 *
 * ■ 有料プランの人にだけ出す
 * 秘書の話す内容は曲データが元になっていて、曲の管理は Premium 以上の機能。
 * 無料の人に出しても「今日は何から作りますか？」しか言えず、
 * 押した先はロック画面——という行き止まりになるので、最初から出さない。
 */
export function SecretaryCard() {
  const { paid } = useRole()
  const { songs } = useSongs()
  const settings = useSecretaryStore((s) => s.settings)
  const celebratedMilestones = useSecretaryStore((s) => s.celebratedMilestones)
  const markMilestoneCelebrated = useSecretaryStore((s) => s.markMilestoneCelebrated)
  const hydrated = useSecretaryStore((s) => s.hydrated)
  const hydrate = useSecretaryStore((s) => s.hydrate)

  const [streak, setStreak] = useState(0)

  useEffect(() => {
    void hydrate()
    setStreak(currentStreak())
  }, [hydrate])

  // 画面を開いた時点の「お祝いずみ」。
  // 祝ったと記録したあとの値で文を作り直すと、お祝いが一度も見えないうちに次の話へ変わってしまう
  const [celebratedAtOpen, setCelebratedAtOpen] = useState<number[] | null>(null)
  if (hydrated && celebratedAtOpen === null) setCelebratedAtOpen(celebratedMilestones)

  const progress = useMemo(() => getProgress(songs), [songs])
  const message = useMemo(
    () => buildSecretaryMessage({ songs, settings, streak, celebratedMilestones: celebratedAtOpen ?? [] }),
    [songs, settings, streak, celebratedAtOpen],
  )

  const others = useMemo(
    () => songTodos(songs).filter((t) => t.songId !== message.songId),
    [songs, message.songId],
  )

  // 節目を祝ったら「祝った」と記録して、翌日から同じ報告をしないようにする
  // （画面に出していない人の分まで済みにすると、有料プランになった日にお祝いが出ない）
  useEffect(() => {
    if (paid && hydrated && message.milestone) markMilestoneCelebrated(message.milestone)
  }, [paid, hydrated, message.milestone, markMilestoneCelebrated])

  if (!paid || !hydrated) return null

  return (
    <section className="mt-8">
      <div className="flex items-start gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <SecretaryAvatar className="h-14 w-14 shrink-0" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[13.5px] font-bold">{settings.name}</p>
              <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-px text-[10.5px] font-bold text-primary">
                <Sparkles className="h-3 w-3" />
                Lv.{progress.level} {progress.title}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {streak >= 2 && (
                <span className="text-[11px] text-muted-foreground">{streak}日連続</span>
              )}
              <Link
                to="/secretary"
                aria-label="AI秘書の設定"
                className="-my-2 grid h-11 w-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <p className="mt-1.5 text-[13.5px] leading-relaxed">{message.text}</p>

          {message.action && (
            <Link
              to={message.action.to}
              className="mt-2.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-bold text-primary-foreground"
            >
              {message.action.label}
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}

          <OtherTodos todos={others} />

          {!progress.isMaxLevel && (
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              次のレベルまであと{progress.songsToNextLevel}曲
            </p>
          )}

          {progress.completedCount > 0 && (
            // 話し方を変えたら、提案の言い方も作り直す
            <ThemeSuggestionBox key={settings.speakingStyle} songs={songs} style={settings.speakingStyle} />
          )}
        </div>
      </div>
    </section>
  )
}
