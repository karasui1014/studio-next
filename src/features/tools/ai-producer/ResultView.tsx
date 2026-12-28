import { useMemo, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowDown, Check, ChevronDown, ExternalLink, RotateCcw, X } from 'lucide-react'

import { SUNO_CHECKED_AT, SUNO_LIMITS } from '@/core/facts/suno'
import { cn } from '@/core/ui/cn'
import { AiHandoff } from '../AiHandoff'
import { SaveToSong } from '../songLink'
import { CheckedAt, CopyButton } from '../ui'
import { narrowingHint } from './lib/analyze'
import type { Progress } from './lib/compare'
import { buildConsult, readProducerReply } from './lib/consult'
import { cueGuide } from './lib/lyrics'
import type { Unused } from './lib/unused'
import type { Passed } from './lib/saved'
import { STAGES, TARGET_LABEL, type Choice, type ProducerInput, type ProducerResult, type Sheet, type Stage, type Step } from './lib/types'

const KOUBOU = 'https://karasui1014.github.io/lofi-detective-website/style-prompt-koubou/'

const cardClass = 'rounded-xl border border-border bg-card p-4'
const smallButton =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-border px-3.5 text-[12.5px] font-semibold transition-colors hover:border-primary/40'

const SEVERITY_LABEL = { stop: '出せないことがあります', must: '出す前に必ず', care: '確かめる', know: '知っておく' } as const

function Fold({ title, note, children, open }: { title: ReactNode; note?: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-xl border border-border bg-card">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-[13px] font-bold leading-snug">{title}</span>
          {note && <span className="mt-0.5 block text-[11px] text-muted-foreground">{note}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-border p-4">{children}</div>
    </details>
  )
}

function Tags({ step }: { step: Step }) {
  return (
    <span className="flex flex-wrap gap-1.5 text-[11px]">
      <span className="rounded-full bg-muted px-2 py-0.5 text-foreground/80">{step.service ?? TARGET_LABEL[step.target]}</span>
      {step.severity && <SeverityTag severity={step.severity} />}
    </span>
  )
}

/**
 * 急ぎ度の札。「出せないことがあります」は、いちばん見落としてほしくないもの。
 * 赤い文字は暗い配色で読みにくいので、文字はふつうの色にして、枠と印で目立たせる。
 */
function SeverityTag({ severity }: { severity: NonNullable<Step['severity']> }) {
  if (severity !== 'stop') {
    return <span className="rounded-full bg-muted px-2 py-0.5 text-foreground/80">{SEVERITY_LABEL[severity]}</span>
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-destructive bg-destructive/15 px-2 py-0.5 text-[12px] font-bold text-foreground">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
      {SEVERITY_LABEL.stop}
    </span>
  )
}

/** 公式の説明へのリンクと、確認日 */
function Sources({ items, asOf }: { items: NonNullable<Step['sources']>; asOf?: string }) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {items.map((s) => (
        <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className={smallButton}>
          {s.label}を開く<ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      ))}
      {asOf && <CheckedAt date={asOf} />}
    </div>
  )
}

function ChoiceButtons({ choice, onPick }: { choice: Choice; onPick: (choice: Choice, value: string) => void }) {
  return (
    <div className="mt-3 rounded-lg bg-muted/60 p-3">
      <p className="text-[12px] leading-relaxed text-muted-foreground">{choice.reason}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {choice.options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onPick(choice, o.value)}
            className="min-h-[44px] rounded-full border border-primary/40 bg-card px-4 text-[13px] font-semibold transition-colors hover:bg-primary/10"
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

type Near = NonNullable<Step['near']>[number]

/** 「気になること」が読めなかったときに、近い困りごとから選んでもらう */
function NearButtons({ items, onNear }: { items: Near[]; onNear: (near: Near) => void }) {
  return (
    <div role="group" aria-label="近い困りごと" className="mt-3 flex flex-wrap gap-2">
      {items.map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => onNear(n)}
          className="min-h-[44px] rounded-full border border-primary/40 bg-card px-4 text-left text-[13px] font-semibold transition-colors hover:bg-primary/10"
        >
          {n.label}
        </button>
      ))}
    </div>
  )
}

const UNUSED_TITLE: Record<Unused['kind'], string> = {
  word: '読み取れなかった言葉', name: '作品や歌手の名前らしい言葉', over: '読めたけれど、しぼった言葉',
}
const UNUSED_SHOWN = 6

/** 狙いの文のうち、使わなかった所。黙って捨てると「伝わった」と思ってしまうので、書かれたままの言葉で見せる */
function UnusedList({ groups }: { groups: Unused[] }) {
  return (
    <div className="mt-3 border-t border-border pt-3">
      <p className="text-[12.5px] font-bold">使っていない所</p>
      <dl className="mt-1.5 space-y-2.5 text-[12.5px] leading-relaxed">
        {groups.map((g) => (
          <div key={`${g.kind}-${g.reason}`}>
            <dt className="text-[11.5px] text-muted-foreground">{UNUSED_TITLE[g.kind]}</dt>
            <dd>
              <span className="break-words font-semibold">{g.items.slice(0, UNUSED_SHOWN).map((i) => `「${i}」`).join('')}</span>
              {g.items.length > UNUSED_SHOWN && (
                <details className="group">
                  <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-1 text-[12px] font-semibold underline underline-offset-2 [&::-webkit-details-marker]:hidden">
                    ほかの{g.items.length - UNUSED_SHOWN}個も見る
                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <span className="break-words font-semibold">{g.items.slice(UNUSED_SHOWN).map((i) => `「${i}」`).join('')}</span>
                </details>
              )}
              <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{g.reason}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** 「下のスタイル欄」のように、用意したものを指している手順か */
const MENTIONS_SHEET = /下[のに]「(スタイル欄|歌詞欄|Suno)|下に、見出し/

/** 手順の中身。「まずこれ」でも、続きの一覧でも、同じ形で出す */
function StepBody({
  step, hasSheet, onPick, onNear,
}: { step: Step; hasSheet: boolean; onPick: (choice: Choice, value: string) => void; onNear: (near: Near) => void }) {
  return (
    <div className="text-[13px] leading-relaxed">
      <p className="text-muted-foreground">{step.why}</p>
      {step.example && <p className="mt-1.5 break-words rounded-lg bg-muted px-3 py-2 text-[12.5px]">{step.example}</p>}
      {step.near && step.near.length > 0 && <NearButtons items={step.near} onNear={onNear} />}
      {step.how.length === 1
        ? <p className="mt-2">{step.how[0]}</p>
        : (
          <ol className="mt-2 list-decimal space-y-1 pl-5 marker:text-muted-foreground">
            {step.how.map((h) => <li key={h} className="break-words">{h}</li>)}
          </ol>
        )}
      {hasSheet && MENTIONS_SHEET.test(step.how.join('')) && (
        <button
          type="button" className={cn(smallButton, 'mt-2.5')}
          onClick={() => document.getElementById('producer-sheet')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
        >
          用意したものを見る<ArrowDown className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
      {step.choice && <ChoiceButtons choice={step.choice} onPick={onPick} />}
      {step.check && (
        <p className="mt-2.5 rounded-lg bg-primary/5 px-3 py-2 text-[12.5px]">
          <span className="font-semibold">うまくいったかの見分け方：</span>{step.check}
        </p>
      )}
      {step.fallback && (
        <details className="group mt-2.5 rounded-lg border border-border">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-3 text-[12.5px] font-semibold [&::-webkit-details-marker]:hidden">
            <span>だめなら：{step.fallback.title}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ol className="list-decimal space-y-1 border-t border-border py-2.5 pl-8 pr-3 text-[12.5px] marker:text-muted-foreground">
            {step.fallback.how.map((h) => <li key={h}>{h}</li>)}
          </ol>
          {step.fallback.sources && step.fallback.sources.length > 0 && (
            <div className="px-3 pb-3"><Sources items={step.fallback.sources} asOf={step.asOf} /></div>
          )}
        </details>
      )}
      {step.notes && step.notes.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-[11.5px] text-muted-foreground">
          {step.notes.map((n) => <li key={n}>※ {n}</li>)}
        </ul>
      )}
      {step.sources && <Sources items={step.sources} asOf={step.asOf} />}
    </div>
  )
}

function SheetBlock({ title, note, text, children }: { title: string; note?: ReactNode; text: string; children?: ReactNode }) {
  return (
    <div className="border-t border-border pt-3.5 first:border-t-0 first:pt-0">
      <p className="text-[13px] font-bold">{title}</p>
      <p className="mt-1.5 max-h-72 select-text overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2.5 text-[13px] leading-relaxed">
        {text}
      </p>
      {note && <div className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{note}</div>}
      <div className="mt-2 flex flex-wrap items-start gap-2">
        <CopyButton text={text} />
        {children}
      </div>
    </div>
  )
}

function SheetCard({
  sheet, input, onApply,
}: { sheet: Sheet; input: ProducerInput; onApply: (field: 'sunoPrompt' | 'lyrics', value: string) => void }) {
  const same = sheet.style === input.sunoPrompt.trim()
  return (
    <section aria-labelledby="producer-sheet" className={cardClass}>
      <h3 id="producer-sheet" className="scroll-mt-20 text-[15px] font-bold">Suno に入れるもの</h3>
      <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
        Suno の画面の欄ごとに分けてあります。それぞれコピーして、同じ名前の欄に貼ってください。
      </p>

      <div className="mt-3.5 space-y-4">
        {sheet.style && (
          <SheetBlock
            title="スタイル欄（Styles）" text={sheet.style}
            note={(
              <>
                <ul className="space-y-0.5">{sheet.styleNotes.map((n) => <li key={n}>・{n}</li>)}</ul>
                {sheet.untranslated.length > 0 && (
                  <p className="mt-1">英語にできなかった言葉：{sheet.untranslated.join('、')}</p>
                )}
                <p className="mt-1">{sheet.style.length.toLocaleString()}字／目安 {SUNO_LIMITS.style.toLocaleString()}字</p>
              </>
            )}
          >
            {!same && (
              <button type="button" className={smallButton} onClick={() => onApply('sunoPrompt', sheet.style)}>
                入力欄にも入れて、見直す
              </button>
            )}
            <SaveToSong songId={input.songId} field="sunoPrompt" value={sheet.style} />
          </SheetBlock>
        )}

        {sheet.lyrics ? (
          <SheetBlock title="歌詞欄（見出しと指示を足したもの）" text={sheet.lyrics} note={(
            <>
              {sheet.lyricsNote}
              {sheet.cues.length > 0 && (
                <ul className="mt-1 space-y-0.5">{sheet.cues.map((c) => <li key={c.line}>・{c.line} … {c.why}</li>)}</ul>
              )}
            </>
          )}>
            <button type="button" className={smallButton} onClick={() => onApply('lyrics', sheet.lyrics)}>
              入力欄にも入れて、見直す
            </button>
            <SaveToSong songId={input.songId} field="lyrics" value={sheet.lyrics} />
          </SheetBlock>
        ) : sheet.cues.length > 0 && (
          <SheetBlock
            title="歌詞欄に入れる指示" text={sheet.cues.map((c) => c.line).join('\n')}
            note={(
              <>
                <ul className="space-y-0.5">{sheet.cues.map((c) => <li key={c.line}>・{c.line} … {c.why}</li>)}</ul>
                <p className="mt-1">{cueGuide(sheet.cues.map((c) => c.line))}</p>
              </>
            )}
          />
        )}

        {sheet.exclude ? (
          <SheetBlock
            title="入れない音（Exclude）" text={sheet.exclude}
            note={<>Advanced Options の中の欄です。{sheet.excludeNote}</>}
          />
        ) : sheet.excludeNote && (
          // 入れるものが無くても、「なぜ入れなかったか」は伝える
          <div className="border-t border-border pt-3.5 first:border-t-0 first:pt-0">
            <p className="text-[13px] font-bold">入れない音（Exclude）</p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">今回は、空のままにします。{sheet.excludeNote}</p>
          </div>
        )}

        <div className="border-t border-border pt-3.5 first:border-t-0 first:pt-0">
          <p className="text-[13px] font-bold">おすすめの設定</p>
          <dl className="mt-1.5 space-y-2 text-[12.5px] leading-relaxed">
            {sheet.settings.map((s) => (
              <div key={s.label}>
                <dt className="inline font-semibold">{s.label}：</dt>
                <dd className="inline">
                  <span className="font-bold">{s.value}</span>
                  <span className="block text-[11.5px] text-muted-foreground">{s.why}</span>
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <CopyButton text={sheet.settings.map((s) => `${s.label}: ${s.value}`).join('\n')} />
            <CheckedAt date={SUNO_CHECKED_AT} />
          </div>
        </div>
      </div>
    </section>
  )
}

function ProgressCard({ progress }: { progress: Progress }) {
  const rows = [
    { label: '直った・決まった', items: progress.fixed, tone: 'text-emerald-700 dark:text-emerald-400' },
    { label: '残り', items: progress.left, tone: '' },
    { label: '新しく出た', items: progress.added, tone: 'text-amber-700 dark:text-amber-400' },
  ].filter((r) => r.items.length > 0)
  if (rows.length === 0) return null
  return (
    <div className={cardClass} aria-live="polite">
      <p className="text-[13px] font-bold">前に見たときと比べると</p>
      <dl className="mt-1.5 space-y-1 text-[12.5px] leading-relaxed">
        {rows.map((r) => (
          <div key={r.label}>
            <dt className={cn('inline font-semibold', r.tone)}>{r.label} {r.items.length}：</dt>
            <dd className="inline">{r.items.join('、')}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const NEXT_STAGE: Record<Stage, { to: Stage; text: string; button: string } | null> = {
  make: { to: 'fix', text: '曲ができて、気になる所があったら', button: '「曲はできたが、直したい」に進む' },
  fix: { to: 'release', text: '直し終わったら', button: '「もうすぐ公開」に進む' },
  release: null,
}

export interface ResultViewProps {
  headingRef: Ref<HTMLHeadingElement>
  input: ProducerInput
  result: ProducerResult
  progress: Progress | null
  passed: Passed
  /** 入力が、結果を出したときから変わったか */
  stale: boolean
  undo: { label: string; run: () => void } | null
  onPass: (id: string, mark: 'done' | 'later' | null) => void
  onPick: (choice: Choice, value: string) => void
  onUnpick: (field: Choice['field']) => void
  /** 読めなかった「気になること」に近い困りごとを選んだ */
  onNear: (near: Near) => void
  onApply: (field: 'sunoPrompt' | 'lyrics', value: string) => void
  onRerun: () => void
  onEdit: () => void
  onStage: (stage: Stage) => void
}

export function ResultView({
  headingRef, input, result, progress, passed, stale, undo,
  onPass, onPick, onUnpick, onNear, onApply, onRerun, onEdit, onStage,
}: ResultViewProps) {
  const open = result.steps.filter((s) => !passed[s.id])
  const closed = result.steps.filter((s) => passed[s.id])
  const [first, ...rest] = open
  const number = first ? result.steps.indexOf(first) + 1 : 0
  const consult = useMemo(() => buildConsult(input, result), [input, result])
  const hint = narrowingHint(input)
  const stageLabel = STAGES.find((s) => s.id === result.stage)!.label
  const picked = ([
    ['genre', 'ジャンル', input.genre], ['mood', '雰囲気', input.mood], ['singer', '声', input.singer], ['bpm', 'テンポ', input.bpm],
  ] as const).filter(([, , v]) => v.trim())
  const nextStage = NEXT_STAGE[result.stage]
  const songQuery = input.songId ? `?song=${encodeURIComponent(input.songId)}` : ''

  return (
    <section aria-label="結果" className="space-y-4">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-20 text-[17px] font-bold outline-none">
          次にやること
          <span className="ml-2 text-[12px] font-normal text-muted-foreground">{stageLabel}</span>
        </h2>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
          {result.stage === 'release'
            ? '選んだ公開先に合わせて、先に確かめたいものから並べています。'
            : '音は聴いていません。書いてもらった内容だけで見ています。直るかどうかは、耳で確かめてください。'}
        </p>
      </div>

      {stale && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
          <p className="text-[12.5px]">入力が変わりました。下は、変える前の結果です。</p>
          <button type="button" className={cn(smallButton, 'bg-card')} onClick={onRerun}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />もう一度見る
          </button>
        </div>
      )}

      {undo && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/50 p-3">
          <p className="text-[12.5px]">{undo.label}</p>
          <button type="button" className={cn(smallButton, 'bg-card')} onClick={undo.run}>元に戻す</button>
        </div>
      )}

      {progress && <ProgressCard progress={progress} />}

      {first ? (
        <section aria-labelledby="producer-first" className="rounded-2xl border-2 border-primary bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-primary px-3 py-1 text-[12px] font-bold text-primary-foreground">
              まず、これ1つ
            </span>
            <span className="text-[11.5px] text-muted-foreground">{result.steps.length}個のうち {number}番目</span>
          </div>
          <h3 id="producer-first" className="mt-3 text-[18px] font-bold leading-snug">{first.title}</h3>
          <div className="mt-1.5"><Tags step={first} /></div>
          <div className="mt-3"><StepBody step={first} hasSheet={result.sheet !== null} onPick={onPick} onNear={onNear} /></div>
          <div className="mt-4 flex flex-wrap gap-2">
            {!first.choice && !first.near?.length && (
              <button
                type="button"
                onClick={() => onPass(first.id, 'done')}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-4 text-[13.5px] font-bold text-primary-foreground transition-opacity hover:brightness-110"
              >
                <Check className="h-4 w-4" aria-hidden />できた。次へ
              </button>
            )}
            <button type="button" className={cn(smallButton, 'min-h-[48px]')} onClick={() => onPass(first.id, 'later')}>
              あとにする
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border-2 border-primary bg-card p-4">
          <h3 className="text-[17px] font-bold">ひととおり見終わりました</h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {closed.some((s) => passed[s.id] === 'later')
              ? `「あとにする」にしたものが${closed.filter((s) => passed[s.id] === 'later').length}個あります。下の「済んだもの・あとにしたもの」から戻せます。`
              : '入力を直したときは、もう一度見ると、直った所と残りが分かります。'}
          </p>
          {nextStage && (
            <div className="mt-3">
              <p className="text-[12.5px]">{nextStage.text}</p>
              <button type="button" className={cn(smallButton, 'mt-1.5')} onClick={() => onStage(nextStage.to)}>{nextStage.button}</button>
            </div>
          )}
        </section>
      )}

      {result.stage !== 'release' && (result.reading.length > 0 || picked.length > 0 || result.unused.length > 0) && (
        <section aria-labelledby="producer-reading" className={cardClass}>
          <h3 id="producer-reading" className="text-[13px] font-bold">こう読み取りました</h3>
          {result.reading.length === 0 && result.unused.length > 0 && (
            <p className="mt-1.5 text-[12.5px] leading-relaxed">書いてもらった文から、音の希望は読み取れませんでした。</p>
          )}
          <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
            {result.reading.map((r) => (
              <div key={r.label}>
                <dt className="inline text-muted-foreground">{r.label}：</dt>
                <dd className="inline font-semibold">{r.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
            違うときは、「くわしく伝える」に書くと、そちらを優先します。
          </p>
          {result.unused.length > 0 && <UnusedList groups={result.unused} />}
          {picked.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {picked.map(([field, label]) => (
                <button key={field} type="button" className={smallButton} onClick={() => onUnpick(field)}>
                  <X className="h-3.5 w-3.5" aria-hidden />{label}を選び直す
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {rest.length > 0 && (
        <section aria-labelledby="producer-rest">
          <h3 id="producer-rest" className="text-[14px] font-bold">そのあと（{rest.length}個）</h3>
          <ol className="mt-2 space-y-2">
            {rest.map((s) => (
              <li key={s.id}>
                <Fold
                  title={`${result.steps.indexOf(s) + 1}. ${s.title}`}
                  note={s.severity === 'stop'
                    ? <span className="mt-1 flex"><Tags step={s} /></span>
                    : [s.service ?? TARGET_LABEL[s.target], s.severity ? SEVERITY_LABEL[s.severity] : ''].filter(Boolean).join('・')}
                >
                  <StepBody step={s} hasSheet={result.sheet !== null} onPick={onPick} onNear={onNear} />
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!s.choice && !s.near?.length && <button type="button" className={smallButton} onClick={() => onPass(s.id, 'done')}><Check className="h-3.5 w-3.5" aria-hidden />できた</button>}
                    <button type="button" className={smallButton} onClick={() => onPass(s.id, 'later')}>あとにする</button>
                  </div>
                </Fold>
              </li>
            ))}
          </ol>
        </section>
      )}

      {closed.length > 0 && (
        <Fold title={`済んだもの・あとにしたもの（${closed.length}個）`}>
          <ul className="space-y-2">
            {closed.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="min-w-0">
                  <span className="mr-1.5 text-[11px] text-muted-foreground">{passed[s.id] === 'done' ? '済み' : 'あとで'}</span>
                  {s.title}
                </span>
                <button type="button" className={cn(smallButton, 'shrink-0')} onClick={() => onPass(s.id, null)}>戻す</button>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {result.rulesCheckedAt && (
        <p className="rounded-xl border border-border bg-muted/50 p-3 text-[12px] leading-relaxed">
          公開のルールは変わりやすいものです。いちばん古いものは、<CheckedAt date={result.rulesCheckedAt} className="text-[12px]" />です。
          出せるかどうかの最後の判断は、それぞれの公式の案内でしてください。
          {hint && <span className="mt-1 block text-muted-foreground">{hint}</span>}
        </p>
      )}

      {result.sheet && <SheetCard sheet={result.sheet} input={input} onApply={onApply} />}

      {result.stage !== 'release' && result.good.length > 0 && (
        <section className={cardClass}>
          <h3 className="text-[13px] font-bold">いまの良いところ</h3>
          <ul className="mt-1.5 space-y-1 text-[12.5px] leading-relaxed text-muted-foreground">
            {result.good.map((g) => <li key={g}>・{g}</li>)}
          </ul>
        </section>
      )}

      {(result.chorusIdeas.length > 0 || result.titleIdeas.length > 0) && (
        <Fold title="迷ったときの案" note={[result.chorusIdeas.length > 0 && 'サビ', result.titleIdeas.length > 0 && '曲名'].filter(Boolean).join('・')}>
          {result.chorusIdeas.length > 0 && (
            <>
              <p className="text-[12.5px] font-semibold">サビ</p>
              <ul className="mt-1 space-y-1 text-[12.5px] leading-relaxed text-muted-foreground">
                {result.chorusIdeas.map((t) => <li key={t}>・{t}</li>)}
              </ul>
            </>
          )}
          {result.titleIdeas.length > 0 && (
            <>
              <p className="mt-3 text-[12.5px] font-semibold first:mt-0">曲名（歌詞の言葉から）</p>
              <ul className="mt-1 space-y-1 text-[13px]">{result.titleIdeas.map((t) => <li key={t}>「{t}」</li>)}</ul>
            </>
          )}
        </Fold>
      )}

      {result.know.length > 0 && (
        <Fold
          title={result.stage === 'release' ? `知っておくとよいこと（${result.know.length}件）` : `公開するときに確かめること（${result.know.length}件）`}
          note={result.stage === 'release' ? undefined : 'いまは読まなくても大丈夫です'}
        >
          <ul className="space-y-4">
            {result.know.map((k) => (
              <li key={k.id}>
                <Tags step={k} />
                <p className="mt-1 text-[13px] font-semibold">{k.title}</p>
                <div className="mt-1"><StepBody step={k} hasSheet={false} onPick={onPick} onNear={onNear} /></div>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      <AiHandoff
        about="入力した内容と、上の結果をまとめて渡します。理由を聞いたり、別の案を出してもらったりするのは、会話のできるAIが得意です。"
        text={consult}
        // 歌詞を入れていないのに「入っている」と言うと、どこかで漏れたのかと心配になる
        caution={consult.includes('\n■ 歌詞\n') ? 'この文には、歌詞の全文が入っています。' : '貼る前に、中身を確かめてください。'}
        reply={result.stage === 'release' ? undefined : {
          about: 'AIが直したスタイル欄（頼んだときは歌詞も）を取り込んで、次にやることを出し直します。',
          read: (reply) => {
            const { style, lyrics } = readProducerReply(reply)
            return [
              ...(style === null ? [] : [{
                label: '直したスタイル欄', preview: style, button: 'このスタイルを取り込む',
                note: style.length > SUNO_LIMITS.style
                  ? `${style.length.toLocaleString()}字あります。Suno の欄の目安は${SUNO_LIMITS.style.toLocaleString()}字なので、後ろが入りきらないかもしれません。` : undefined,
                apply: () => { onApply('sunoPrompt', style); return 'スタイル欄を入れ替えて、次にやることを出し直しました。' },
              }]),
              ...(lyrics === null ? [] : [{
                label: '直した歌詞', preview: lyrics, button: 'この歌詞を取り込む',
                apply: () => { onApply('lyrics', lyrics); return '歌詞を入れ替えて、次にやることを出し直しました。' },
              }]),
            ]
          },
        }}
      />

      <section aria-labelledby="producer-links" className={cardClass}>
        <h3 id="producer-links" className="text-[14px] font-bold">ここから続ける</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {result.stage !== 'release' && (
            <Link to={`/tools/lyrics-review${songQuery}`} className={smallButton}>歌詞をくわしく見る（歌詞レビュー）</Link>
          )}
          {result.stage === 'make' && (
            <a href={KOUBOU} target="_blank" rel="noopener noreferrer" className={smallButton}>
              スタイルを一から組み立てる（工房）<ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
          {result.stage !== 'make' && (
            <Link to={`/tools/mv-idea${songQuery}`} className={smallButton}>映像を考える（MVアイデア）</Link>
          )}
          {result.stage === 'release' && (
            <Link to="/tools" className={smallButton}>音の仕上げなど、ほかのツール</Link>
          )}
          <button type="button" className={smallButton} onClick={onEdit}>入力を直す</button>
        </div>
      </section>
    </section>
  )
}
