import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Construction, Lock, Sparkles, SquareArrowOutUpRight } from 'lucide-react'

import { recordActivity } from '@/core/storage/activity'
import {
  ROLE_LABEL, satisfiesRole, useRole, youtubeTierFor, type Role,
} from '@/core/entitlement/role'
import { cn } from '@/core/ui/cn'
import { AI_GUIDE_ID, AiHandoffGuide } from './AiHandoffGuide'
import { EXTERNAL_TOOLS, TOOLS, type ExternalTool } from './catalog'

/** ロック表示に現れるのは有料プランだけ（free のツールは誰にもロックされない） */
type PaidRole = Exclude<Role, 'free'>

/**
 * アップグレード案内の手順。
 *
 * YouTube側の商品名は `role.ts` の YOUTUBE_TIERS から引く。ここに直接書くと、
 * YouTubeで改名したときに古い名前が残る——実際 2026-08-19 の改名まで
 * 「AIでMVを作りたい部」という旧名がこの場所に固定で書かれていた。
 */
function upgradeSteps(required: PaidRole): string[] {
  const plan = ROLE_LABEL[required]
  const youtubeName = youtubeTierFor(required)?.youtubeName ?? plan
  return [
    `YouTubeメンバーシップ「${youtubeName}」に加入・変更する`,
    `公式LINEで「チャンネル名」と「${plan}に加入した」旨を送る`,
    'こちらでメンバーシップを確認し、新しいライセンスキーをお送りします',
    '「プラン」画面でキーを入力する',
  ]
}

/** プランごとの配色。Premium=琥珀／Creator=翠／Master=紅 */
function tierTone(required: PaidRole) {
  if (required === 'master') return { text: 'text-master', bg: 'bg-master', border: 'border-master/30', tint: 'bg-master/[0.04]', chip: 'bg-master/12' }
  if (required === 'creator') return { text: 'text-creator', bg: 'bg-creator', border: 'border-creator/30', tint: 'bg-creator/[0.04]', chip: 'bg-creator/12' }
  return { text: 'text-premium', bg: 'bg-premium', border: 'border-premium/30', tint: 'bg-premium/[0.04]', chip: 'bg-premium/12' }
}

/** ロックされたツール共通のカード。ネイティブ・外部どちらの表示にも使う。 */
function LockedCard({
  emoji,
  name,
  desc,
  note,
  requires,
}: {
  emoji: string
  name: string
  desc: string
  note?: string
  requires: PaidRole
}) {
  const [expanded, setExpanded] = useState(false)
  // 「使えません」ではなく「どのプランなら使えるか」を言う。
  // 閉じた状態でも解放条件が分かるようにしておく（2026-08-19）
  const plan = ROLE_LABEL[requires]
  const steps = upgradeSteps(requires)
  const tone = tierTone(requires)

  return (
    <div className={cn('rounded-xl border p-4', tone.border, tone.tint)}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-start gap-3.5 text-left"
      >
        <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl text-xl', tone.chip)}>
          {emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[14px] font-bold">
            {name}
            <Lock className={cn('h-3.5 w-3.5', tone.text)} />
          </span>
          {/* 何の道具かが分からないと、使いたいかどうかも決められない */}
          <ToolDesc desc={desc} note={note} />
          <span className="mt-1.5 block text-[12px] leading-relaxed text-muted-foreground">
            <span className={cn('font-semibold', tone.text)}>{plan}</span>
            で利用できます。タップで詳しく
          </span>
        </span>
      </button>

      {expanded && (
        <div className="mt-3 rounded-lg border border-border bg-card p-3 text-[12.5px] leading-relaxed">
          <p className={cn('font-bold', tone.text)}>{plan}へのアップグレード</p>
          <p className="mt-1.5 text-muted-foreground">
            {name}は {plan} でご利用いただけます。
            アップグレードの流れは以下のとおりです。
          </p>
          <ol className="mt-2 space-y-1 text-muted-foreground">
            {steps.map((s, i) => (
              <li key={s}>{i + 1}. {s}</li>
            ))}
          </ol>
          <Link
            to="/plans"
            className={cn(
              'mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-[12.5px] font-bold text-white',
              tone.bg,
            )}
          >
            {plan}を見る
          </Link>
        </div>
      )}
    </div>
  )
}

/** 道具の説明。入力の送り先など、先に知らせておくことがあれば続けて出す */
function ToolDesc({ desc, note }: { desc: string; note?: string }) {
  return (
    <>
      <span className="mt-1 block text-[12px] leading-relaxed text-muted-foreground">{desc}</span>
      {note && (
        <span className="mt-1 block text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-400">
          {note}
        </span>
      )}
    </>
  )
}

function ExternalToolCard({ tool, role }: { tool: ExternalTool; role: Role }) {
  const locked = !satisfiesRole(role, tool.requires)

  if (!locked) {
    return (
      <a
        href={tool.url}
        target="_blank"
        rel="noopener noreferrer external"
        referrerPolicy="no-referrer"
        onClick={() => recordActivity({ id: tool.id, kind: 'tool', label: tool.name, to: null, url: tool.url })}
        className="flex items-start gap-3.5 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-muted text-xl">
          {tool.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[14px] font-bold">
            {tool.name}
            <SquareArrowOutUpRight className="h-3.5 w-3.5 text-muted-foreground" />
          </span>
          <ToolDesc desc={tool.desc} note={tool.note} />
        </span>
      </a>
    )
  }

  // requires が 'free' なら誰にとってもロックされない（above の !locked 分岐で必ず拾われる）
  return (
    <LockedCard
      emoji={tool.emoji}
      name={tool.name}
      desc={tool.desc}
      note={tool.note}
      requires={tool.requires as PaidRole}
    />
  )
}

export function ToolsPage() {
  const { role } = useRole()
  const [params] = useSearchParams()
  const wanted = params.get('tool')

  // 検索から来たときは、そのツールの所まで動かす。
  // 画面を移ったときの「先頭に戻す」（AppShell）より後に動かすため、少し待つ
  useEffect(() => {
    if (!wanted) return
    const t = setTimeout(() => {
      document.getElementById(`tool-${wanted}`)?.scrollIntoView({ block: wanted === AI_GUIDE_ID ? 'start' : 'center' })
    }, 80)
    return () => clearTimeout(t)
  }, [wanted])

  // 鍵つきツールをなるべく下に揃える（2026-08-10決定）。ロック状態が同じもの同士の順序は変えない。
  const sortedExternalTools = [...EXTERNAL_TOOLS].sort((a, b) => {
    const aLocked = satisfiesRole(role, a.requires) ? 0 : 1
    const bLocked = satisfiesRole(role, b.requires) ? 0 : 1
    return aLocked - bLocked
  })

  return (
    <div className="animate-fade-in">
      <h1 className="text-xl font-bold">制作ツール</h1>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        ここにある4つは、すべて端末の中だけで動きます。この4つに入力した内容が、外部に送られることはありません。
      </p>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
        {TOOLS.map((t) => {
          // 無料プランでも、制作ツールは1日1回その日いっぱい試せる（2026-10-20〜）。
          // 以前はここでロックカードを出しており、ツールの中を一度も見られなかった。
          const free = role === 'free'

          const body = (
            <>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-muted text-xl">
                {t.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[14px] font-bold">{t.name}</span>
                  {free && t.to && (
                    <span className="inline-flex items-center gap-1 rounded bg-premium/12 px-1.5 py-px text-[11px] font-bold text-premium">
                      <Sparkles className="h-3 w-3" />
                      1日1回 無料で試せます
                    </span>
                  )}
                  {t.phase && (
                    <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-px text-[10px] font-bold text-muted-foreground">
                      <Construction className="h-3 w-3" />
                      {t.phase}
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-[12px] leading-relaxed text-muted-foreground">
                  {t.desc}
                </span>
              </span>
            </>
          )

          const className = cn(
            'flex items-start gap-3.5 rounded-xl border border-border bg-card p-4 transition-colors',
            t.to ? 'hover:border-primary/40' : 'opacity-60',
          )

          return t.to ? (
            <Link
              key={t.id}
              to={t.to}
              onClick={() =>
                recordActivity({ id: t.id, kind: 'tool', label: t.name, to: t.to, url: null })
              }
              className={className}
            >
              {body}
            </Link>
          ) : (
            <div key={t.id} className={className}>{body}</div>
          )
        })}
      </div>

      <AiHandoffGuide wanted={wanted === AI_GUIDE_ID} />

      <p className="mt-8 flex items-center gap-2 text-[10.5px] font-bold tracking-wide text-muted-foreground">
        外部ツール（別サイトが開きます）
        <span className="h-px flex-1 bg-border" />
      </p>
      <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
        Studio の外にある道具です。歌詞や音源の扱いは、開いた先の画面の説明も見てください。
      </p>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
        {sortedExternalTools.map((t) => (
          <div
            key={t.id}
            id={`tool-${t.id}`}
            className={cn('rounded-xl', wanted === t.id && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
          >
            <ExternalToolCard tool={t} role={role} />
          </div>
        ))}
      </div>
    </div>
  )
}
