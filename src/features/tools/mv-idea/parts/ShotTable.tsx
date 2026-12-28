import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { CopyButton } from '../../ui'
import { castOf, shotsBySection, tooLong } from '../lib/edit'
import { makeGenerationsText } from '../lib/export'
import { makeImagePromptsText } from '../lib/handoff'
import { formatSec, type MvGeneration, type MvPlanDetail, type MvShot } from '../lib/types'
import { cutLimit } from '../lib/prompts'
import type { Typed, Typing } from '../lib/typing'
import { accentText, buttonClass, Notice, PromptText } from './common'
import { ShotRow, type Lang, type ShotActions } from './ShotRow'

/** 1つのまとまりを、貼るだけで使える形にする。添付とメモは人が読むものなので、プロンプトには混ぜない */
function GenerationCard({
  gen, lang, children,
}: { gen: MvGeneration; lang: Lang; children: React.ReactNode }) {
  const text = lang === 'ja' ? gen.promptJa : gen.prompt
  return (
    <article className="overflow-hidden rounded-lg border border-border">
      <header className="space-y-2 bg-muted/50 px-3 py-3">
        <p className="text-[12.5px] font-bold">
          生成{gen.no}
          <span className="ml-2 font-normal text-muted-foreground">
            {gen.lengthSec}秒・{gen.shotNos.length}カット・曲の{formatSec(gen.startSec)}〜{formatSec(gen.endSec)}
          </span>
        </p>
        {gen.refs.length > 0 && (
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            いっしょに渡す画像：{gen.refs.map((r) => `${r.tag} ${r.name}`).join('／')}
          </p>
        )}
        {gen.notes.map((n) => <p key={n} className="text-[11.5px] leading-relaxed text-muted-foreground">※{n}</p>)}
        <CopyButton text={text} label="まとめ用プロンプトをコピー" className={cn('border-primary/40 bg-card', accentText)} />
        <details>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[12px] font-semibold text-muted-foreground">プロンプトの中身を見る</summary>
          <PromptText>{text}</PromptText>
        </details>
      </header>
      <div>{children}</div>
    </article>
  )
}

export function ShotTable({
  detail, lang, actions, openShots, openSections, onToggleShot, onToggleSection, typing, onTyped,
}: {
  detail: MvPlanDetail
  lang: Lang
  actions: ShotActions
  openShots: ReadonlySet<string>
  openSections: ReadonlySet<string>
  onToggleShot: (id: string) => void
  onToggleSection: (label: string) => void
  /** カットごとの書きかけ */
  typing: Typing['shots']
  onTyped: (id: string, typed: Typed) => void
}) {
  const [hint] = useState(() => detail.approach === 'still-anime')
  const generations = detail.generations ?? []
  const total = detail.shots.length
  const limit = cutLimit(detail.modelId, detail.approach)
  const long = limit ? tooLong(detail.shots, limit.sec) : []
  const people = castOf(detail)
  const row = (s: MvShot) => (
    <ShotRow
      key={s.id} shot={s} lang={lang} open={openShots.has(s.id)} onToggle={() => onToggleShot(s.id)}
      first={s.no === 1} last={s.no === total} only={total === 1} actions={actions} limit={limit} people={people}
      typed={typing[s.id]} onTyped={(t) => onTyped(s.id, t)}
    />
  )

  return (
    <div className="space-y-2.5">
      {hint && (
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          この案は、一枚絵を編集ソフトで動かして見せます。動画AIは使わないので、カットごとの絵のプロンプトだけを使います。
        </p>
      )}
      {limit && long.length > 0 && (
        <Notice tone="warn">
          <p>
            {long.map((s) => `S${String(s.no).padStart(2, '0')}`).join('・')}は、{limit.name || '多くの動画AI'}が1回で作れる{limit.sec}秒より長くなっています。このままだと、足りない秒数のぶん映像が途切れます。
          </p>
          <button type="button" className={cn(buttonClass, 'mt-2 bg-card')} onClick={() => actions.split(long.map((s) => s.id), limit.sec)}>
            {limit.sec}秒までに分ける
          </button>
        </Notice>
      )}
      {shotsBySection(detail.timeline, detail.shots).map(({ block, shots }) => {
        const nos = new Set(shots.map((s) => s.no))
        const gens = generations.filter((g) => g.shotNos.some((n) => nos.has(n)))
        const open = openSections.has(block.label)
        return (
          <section key={block.id} className="rounded-xl border border-border bg-card">
            <button type="button" aria-expanded={open} onClick={() => onToggleSection(block.label)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className={cn('text-[14px] font-bold', block.kind === 'chorus' && accentText)}>{block.label}</span>
                  <span className="text-[11.5px] tabular-nums text-muted-foreground">
                    {formatSec(block.startSec)}〜{formatSec(block.endSec)}・{shots.length}カット{gens.length > 0 ? `・生成${gens.length}回` : ''}
                  </span>
                </span>
                <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">{block.summary}</span>
              </span>
              <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
            </button>
            {open && (
              <div className="space-y-3 border-t border-border p-3">
                {shots.length === 0 && <p className="text-[12.5px] text-muted-foreground">この区間のカットは、すべて消してあります。</p>}
                {gens.length > 0 ? (
                  <>
                    {gens.map((g) => (
                      <GenerationCard key={g.no} gen={g} lang={lang}>{shots.filter((s) => g.shotNos.includes(s.no)).map(row)}</GenerationCard>
                    ))}
                    {gens.length > 1 && <CopyButton text={makeGenerationsText({ ...detail, generations: gens }, lang)} label={`「${block.label}」のぶんをまとめてコピー`} />}
                  </>
                ) : shots.length > 0 && (
                  <>
                    <div className="overflow-hidden rounded-lg border border-border">{shots.map(row)}</div>
                    <CopyButton text={makeImagePromptsText(shots, lang)} label={`「${block.label}」の絵のプロンプトをまとめてコピー`} />
                  </>
                )}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
