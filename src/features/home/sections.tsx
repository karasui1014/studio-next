import { Link } from 'react-router-dom'
import { ChevronDown, Star, X } from 'lucide-react'
import { useCallback, useState } from 'react'

import type { PromptPick, SubstackConfig } from '@/core/content/types'
import { recordActivity, useFavorite } from '@/core/storage/activity'
import { cn } from '@/core/ui/cn'
import { CopyButton } from '@/features/tools/ui'

/** セクションの見出し。右端に「もっと見る」を置ける。 */
export function SectionHead({
  title, note, moreTo, moreLabel,
}: { title: string; note?: string; moreTo?: string; moreLabel?: string }) {
  return (
    // スマホでは、題名が途中で折れないように、添え書きを次の行へ送る
    <div className="mb-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 sm:flex-nowrap">
      <h2 className="text-[15px] font-bold">{title}</h2>
      {note && (
        <span className="order-last w-full text-[11.5px] text-muted-foreground sm:order-none sm:w-auto">{note}</span>
      )}
      {moreTo && (
        // 見た目の高さは変えずに、指で押せる範囲だけ上下左右に広げる
        <Link to={moreTo} className="-my-3.5 -mr-2 ml-auto shrink-0 px-2 py-3.5 text-xs font-semibold text-primary">
          {moreLabel ?? 'すべて見る'} →
        </Link>
      )}
    </div>
  )
}

/* ---------------- おすすめプロンプト ---------------- */

/** ホームで、そのプロンプトの全文を開く行き先 */
export function promptLink(id: string): string {
  return `/?prompt=${encodeURIComponent(id)}`
}

/**
 * 今日のおすすめプロンプト1件。
 *
 * 見えているのは「どんな曲になるか」と、スタイル欄に貼る文だけ。
 * 歌詞欄に足す指示と、外す音は、開けば出る（最初から全部見せると、どれを貼るのか迷うため）。
 * full は、お気に入りなどから選んで開いたとき。最初から全部を見せる。
 */
export function PromptCard({ prompt, full = false }: { prompt: PromptPick; full?: boolean }) {
  const build = useCallback(
    () => ({ id: prompt.id, kind: 'prompt' as const, label: prompt.title, to: promptLink(prompt.id), url: null }),
    [prompt.id, prompt.title],
  )
  const fav = useFavorite('prompt', prompt.id, build)
  const used = () => recordActivity(build()) // 使ったプロンプトは「続きから」に出す

  return (
    <div className="flex flex-col gap-2 rounded-[11px] border border-border bg-card px-3.5 py-3">
      <div className="flex items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold">{prompt.title}</p>
          {prompt.note && (
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{prompt.note}</p>
          )}
        </div>
        <button
          type="button"
          onClick={fav.toggle}
          aria-pressed={fav.on}
          aria-label={`${prompt.title}を${fav.on ? 'お気に入りから外す' : 'お気に入りに入れる'}`}
          className="-mr-2.5 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent"
        >
          <Star className={cn('h-4 w-4', fav.on && 'fill-premium text-premium')} />
        </button>
      </div>

      {full ? (
        <div className="space-y-3 text-[12px]">
          <Part title="スタイル欄に貼る文" text={prompt.text} copyLabel="スタイルをコピー" onCopied={used} />
          <Extras prompt={prompt} onCopied={used} />
        </div>
      ) : (
        <>
          {/* 余白は外側に付ける。同じ要素に付けると、隠したはずの次の行が余白からのぞく */}
          <div className="rounded-lg bg-muted px-2.5 py-2.5">
            <p className="line-clamp-4 font-mono text-[11.5px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
              {prompt.text}
            </p>
          </div>
          <CopyButton text={prompt.text} label="スタイルをコピー" onCopied={used} />

          <details className="group text-[12px]">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-1 font-semibold text-primary [&::-webkit-details-marker]:hidden">
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
              全文と、歌詞欄に足す指示を見る
            </summary>
            <div className="space-y-3 pb-1">
              <Part title="スタイル欄に貼る文" text={prompt.text} />
              <Extras prompt={prompt} onCopied={used} />
            </div>
          </details>
        </>
      )}
    </div>
  )
}

/** スタイル欄のほかに入れるもの */
function Extras({ prompt, onCopied }: { prompt: PromptPick; onCopied: () => void }) {
  return (
    <>
      {prompt.cue && (
        <Part
          title="歌詞欄に足す指示"
          hint="角かっこごと、変化がほしい行の前に入れます。いらない行は消してかまいません。"
          text={prompt.cue}
          copyLabel="指示をコピー"
          onCopied={onCopied}
        />
      )}
      {prompt.exclude && (
        <Part
          title="Exclude（外す音）"
          hint="Suno の Advanced Options にある Exclude に入れます。"
          text={prompt.exclude}
          copyLabel="外す音をコピー"
          onCopied={onCopied}
        />
      )}
    </>
  )
}

function Part({
  title, hint, text, copyLabel, onCopied,
}: { title: string; hint?: string; text: string; copyLabel?: string; onCopied?: () => void }) {
  return (
    <div>
      <p className="font-bold">{title}</p>
      {hint && <p className="mt-0.5 leading-relaxed text-muted-foreground">{hint}</p>}
      <p className="mb-1.5 mt-1 whitespace-pre-line rounded-lg bg-muted px-2.5 py-2 font-mono text-[11.5px] leading-relaxed [overflow-wrap:anywhere]">
        {text}
      </p>
      {copyLabel && <CopyButton text={text} label={copyLabel} onCopied={onCopied} />}
    </div>
  )
}

/* ---------------- Substack ---------------- */

const SUBSTACK_DISMISSED = 'studio.substackDismissed'
const HIDE_DAYS = 30

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(SUBSTACK_DISMISSED))
    return Boolean(at) && Date.now() - at < HIDE_DAYS * 86400000
  } catch {
    return false
  }
}

/**
 * Substackへの導線。
 * ・ニュースとPicksを読み終わった位置に1枚だけ置く（モーダルは使わない）
 * ・閉じたら30日出さない
 * ・**プランに関わらず全員に出す**（2026-08-08 変更）
 *   以前は有料会員に出していなかったが、Substackは3つの場所を一緒に育てる導線であり、
 *   有料の人にも読んでほしいため、権限による出し分けをやめた。
 * 開発憲章の「制作の邪魔をしない」を守るための設計。
 */
export function SubstackCard({ config }: { config: SubstackConfig }) {
  const [hidden, setHidden] = useState(dismissedRecently)

  if (hidden) return null

  const dismiss = () => {
    try { localStorage.setItem(SUBSTACK_DISMISSED, String(Date.now())) } catch { /* noop */ }
    setHidden(true)
  }

  return (
    <div className="relative flex flex-wrap items-center gap-3.5 rounded-lg border border-substack/30 bg-substack/[0.06] px-4 py-4">
      <button
        type="button"
        onClick={dismiss}
        aria-label="この案内を閉じる"
        className="absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-md text-muted-foreground hover:bg-accent"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] bg-substack text-lg font-extrabold text-white">
        S
      </div>
      <div className="min-w-[220px] flex-1 pr-9">
        <p className="text-sm font-bold">{config.title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{config.description}</p>
        {config.note && (
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{config.note}</p>
        )}
      </div>
      <a
        href={config.url}
        target="_blank"
        rel="noopener noreferrer external"
        referrerPolicy="no-referrer"
        className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-lg bg-substack px-4 text-center text-[13.5px] font-semibold text-white sm:mr-8 sm:w-auto"
      >
        {config.buttonLabel}
      </a>
    </div>
  )
}
