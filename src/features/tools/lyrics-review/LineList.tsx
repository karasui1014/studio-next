import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { inputClass } from '../ui'
import { checkWritten, kanaMora, readingChoices, readLine, type ReadingOverrides, type ReadToken } from './lib/reading'
import { classifyLine } from './lib/structure'
import type { LineView, LyricsReview } from './lib/review'
import type { ReviewFocus } from './lib/types'

/** 韻の色。同じ色の行は、行末の響きがそろっている */
const RHYME_STYLE = [
  'border-mv/50 bg-mv/15', 'border-suno/50 bg-suno/15', 'border-creator/50 bg-creator/15',
  'border-master/50 bg-master/15', 'border-substack/50 bg-substack/15',
]
export const smallButton =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-[12.5px] font-semibold transition-colors hover:border-primary/40 disabled:opacity-40'

/** 直した内容を親へ伝える口 */
export interface LineActions {
  /** 読みだけを直す（歌詞は変えない） */
  setReading: (token: ReadToken, reading: string) => void
  /** 歌詞の語を、書いた読みのかなにする */
  openWord: (line: LineView, tokenIndex: number, kana: string) => void
  /** 行を書き直す。lines は書き直す行の番号 */
  rewrite: (lines: number[], text: string) => void
  /** 書き直している途中の文。無ければ undefined */
  pendingOf: (line: LineView) => string | undefined
  /** 途中の文を覚える。null で忘れる */
  setPending: (line: LineView, text: string | null) => void
}

/** 読みの色分け。推定は点線と色、読めない語は漢字のまま「？」を付ける。直した読みは色だけ */
function Reading({ line }: { line: LineView }) {
  if (!line.reading) return null
  return (
    <span className="text-[12px] leading-relaxed text-muted-foreground">
      {line.reading.tokens.map((t) => {
        if (t.kind === 'symbol') return /\s/.test(t.surface) ? ' ' : null
        const guess = t.source === 'guess' && t.kind !== 'english'
        return (
          <span
            key={t.start}
            className={cn(
              guess && 'font-semibold text-amber-700 underline decoration-dotted decoration-2 underline-offset-4 dark:text-amber-400',
              t.source === 'user' && 'font-semibold text-primary',
            )}
          >
            {t.unknown ? `${t.surface}？` : t.reading}
          </span>
        )
      })}
    </span>
  )
}

/** 語1つの読みを直す欄 */
function TokenReading({
  line, index, onReading, onOpen,
}: { line: LineView; index: number; onReading: (reading: string) => void; onOpen: (kana: string) => void }) {
  const token = line.reading!.tokens[index]
  const saved = token.unknown ? '' : token.reading
  const [seen, setSeen] = useState(saved)
  const [text, setText] = useState(saved)
  const [error, setError] = useState<string | null>(null)
  // 読みが外から変わったら、欄にも映す。欄ごと作り直すと、書いてすぐ隣のボタンを押したときに、その1回が効かなくなる
  if (seen !== saved) {
    setSeen(saved)
    setText(saved)
    setError(null)
  }
  const choices = (readingChoices(line.reading!, index)?.candidates ?? []).map((c) => c.reading).filter((r) => r !== token.reading)
  const written = checkWritten(token, text)

  const commit = (value: string) => {
    if (value.trim() === saved) { setError(null); return }
    const result = checkWritten(token, value)
    if ('error' in result) { setError(result.error); return }
    setError(null)
    onReading(result.kana)
  }
  const open = () => {
    if ('error' in written) { setError(written.error); return }
    onOpen(written.kana)
  }

  return (
    <div className="rounded-lg border border-border bg-card p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-[2.75rem] text-[14px] font-semibold">{token.surface}</span>
        <input
          aria-label={`「${token.surface}」の読み`}
          className={cn(inputClass, 'min-h-[44px] w-20 min-w-0 flex-1')}
          value={text}
          placeholder={token.unknown ? '読みを書く' : undefined}
          autoCapitalize="none"
          onChange={(e) => { setText(e.target.value); setError(null) }}
          onBlur={() => commit(text)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) commit(text) }}
        />
        <span className="text-[12px] tabular-nums text-muted-foreground">
          {text.trim() !== saved && 'kana' in written ? kanaMora(written.kana) : token.mora}拍{token.unknown && text.trim() === '' && '（仮）'}
        </span>
        {!line.kept && (
          <button type="button" className={cn(smallButton, 'px-2.5')} onClick={open} title="歌詞のこの語を、かなに書きかえます">歌詞もかなに</button>
        )}
      </div>
      {choices.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-muted-foreground">ほかの読み</span>
          {choices.map((r) => (
            <button key={r} type="button" className={smallButton} onClick={() => { setText(r); commit(r) }}>{r}</button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="mt-1.5 text-[11.5px] text-destructive">{error}</p>}
    </div>
  )
}

/** 行を開いたときの中身。読みを直す・行を書き直す */
function LineEditor({
  line, same, peer, overrides, actions,
}: { line: LineView; same: number[]; peer: string | null; overrides: ReadingOverrides; actions: LineActions }) {
  // 書きかけは親が持つ。この部品だけで持つと、別の行を開いたときに黙って消えてしまう
  const text = actions.pendingOf(line) ?? line.text
  const [all, setAll] = useState(true)
  const tokens = line.reading!.tokens
    .map((token, index) => ({ token, index }))
    .filter(({ token }) => ['word', 'verb', 'number', 'acronym', 'english'].includes(token.kind))
  const mora = readLine(classifyLine(text).sung, overrides).mora
  const changed = text !== line.text && text.trim() !== ''

  return (
    <div className="space-y-4 border-t border-border bg-muted/40 px-3 py-3.5">
      <div>
        <label className="block">
          <span className="text-[12.5px] font-semibold">この行を書き直す</span>
          {peer && <span className="ml-1.5 text-[11.5px] text-muted-foreground">{peer}</span>}
          <textarea
            className={cn(inputClass, 'mt-1 resize-y')} rows={2} value={text}
            onChange={(e) => actions.setPending(line, e.target.value === line.text ? null : e.target.value)}
          />
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span aria-live="polite" className="text-[13px] font-bold tabular-nums">
            {text.includes('\n') ? `${text.split('\n').map((l) => readLine(classifyLine(l).sung, overrides).mora).join('＋')}拍` : `${mora}拍`}
            {changed && !text.includes('\n') && mora !== line.mora && (
              <span className="ml-1 font-normal text-muted-foreground">（元は{line.mora}拍）</span>
            )}
          </span>
          {same.length > 1 && (
            <label className="inline-flex min-h-[44px] items-center gap-2 text-[12.5px]">
              <input type="checkbox" className="h-5 w-5" checked={all} onChange={(e) => setAll(e.target.checked)} />
              同じ行（{same.length}か所）をまとめて直す
            </label>
          )}
          <button
            type="button" disabled={!changed} className={cn(smallButton, changed && 'border-primary bg-primary text-primary-foreground')}
            onClick={() => actions.rewrite(all ? same : [line.index], text)}
          >
            この行に反映する
          </button>
          {text !== line.text && (
            <button type="button" className={cn(smallButton, 'text-muted-foreground')} onClick={() => actions.setPending(line, null)}>書きかけをやめる</button>
          )}
        </div>
      </div>

      {tokens.length > 0 && (
        <div>
          <p className="text-[12.5px] font-semibold">読みを直す</p>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
            直すと拍数がすぐ変わります。直した読みはこの端末に覚えて、ほかの曲でも使います。
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {tokens.map(({ token, index }) => (
              <TokenReading
                key={`${token.start}-${token.surface}`} line={line} index={index}
                onReading={(r) => actions.setReading(token, r)} onOpen={(kana) => actions.openWord(line, index, kana)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function Row({
  line, max, gap, open, writing, onToggle, focus, children,
}: { line: LineView; max: number; gap: number; open: boolean; writing: boolean; onToggle: () => void; focus: ReviewFocus; children: React.ReactNode }) {
  const showRhyme = line.rhyme && (focus === 'all' || focus === 'rhyme')
  const showReading = focus !== 'rhyme' && focus !== 'words'
  return (
    <li id={`review-line-${line.index}`} className="scroll-mt-20 border-t border-border first:border-t-0">
      <button
        type="button" aria-expanded={open} onClick={onToggle}
        className={cn('block min-h-[44px] w-full px-3 py-2.5 text-left transition-colors hover:bg-muted/50', open && 'bg-muted/50')}
      >
        <span className="flex items-start gap-2.5">
          <span className="w-4 shrink-0 pt-0.5 text-right text-[11px] tabular-nums text-muted-foreground">{line.number}</span>
          <span className="min-w-0 flex-1">
            <span className="block break-words text-[14px] leading-snug">{line.text.trim()}</span>
            {showReading && <span className="mt-0.5 block break-words"><Reading line={line} /></span>}
            {writing && !open && <span className="mt-1 block text-[11px] font-semibold text-primary">書きかけがあります（まだ反映していません）</span>}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2.5">
            {showRhyme && (
              <span className={cn(
                'order-2 whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-semibold sm:order-none',
                line.rhyme!.kind === 'vowel' ? RHYME_STYLE[line.rhyme!.group % RHYME_STYLE.length] : 'border-dashed border-border text-muted-foreground',
              )}>
                <span className="sr-only">行末の響き </span>{line.rhyme!.label}
              </span>
            )}
            <span className={cn('whitespace-nowrap text-[13px] font-bold tabular-nums', line.long && 'text-destructive')}>
              {gap !== 0 && (focus === 'all' || focus === 'length') && (
                <span className="mr-1.5 rounded bg-amber-500/15 px-1.5 py-px text-[10.5px] font-semibold text-foreground">
                  <span className="sr-only">くらべた行との差 </span>{gap > 0 ? `＋${gap}` : `−${-gap}`}
                </span>
              )}{' '}
              {line.mora}拍{line.long && <span className="ml-1 text-[10.5px]">長め</span>}
            </span>
          </span>
        </span>
        <span aria-hidden className="ml-[26px] mt-1.5 block h-1.5 rounded-full bg-muted">
          <span
            className={cn('block h-full rounded-full', line.long ? 'bg-destructive/70' : 'bg-primary/60')}
            style={{ width: `${Math.max(3, (line.mora / max) * 100)}%` }}
          />
        </span>
      </button>
      {open && children}
    </li>
  )
}

/** 行ごとの拍数と読み。この画面の主役 */
export function LineList({
  review, focus, overrides, openLine, setOpenLine, openSections, setOpenSections, actions,
}: {
  review: LyricsReview
  focus: ReviewFocus
  overrides: ReadingOverrides
  openLine: number | null
  setOpenLine: (index: number | null) => void
  openSections: ReadonlySet<number>
  setOpenSections: (next: Set<number>) => void
  actions: LineActions
}) {
  const max = Math.max(review.limit, ...review.lines.map((l) => l.mora))
  const shown = review.sections.map((s, i) => ({ s, i })).filter(({ s }) => s.lines.length > 0)

  /** 1番（はじめに出てくるほう）の同じ行と、2拍以上ちがうときの差 */
  const gaps = new Map(review.comparisons.flatMap((c) => c.diffs.map((d) => [d.other, d.diff] as const)))

  /** 書き直すときの目安に、1番（または2番）の同じ行の拍数を出す */
  const peerOf = (line: LineView): string | null => {
    for (const c of review.comparisons) {
      if (!c.sameCount || (c.base !== line.section && c.other !== line.section)) continue
      const other = review.sections[c.base === line.section ? c.other : c.base]
      const peer = review.lines[other.lines[line.number - 1]]
      return `${other.name}の同じ行は${peer.mora}拍`
    }
    return null
  }

  return (
    <div className="space-y-2.5">
      {shown.map(({ s, i }) => {
        const open = openSections.has(i)
        const moras = s.lines.map((l) => review.lines[l].mora)
        const low = Math.min(...moras)
        const high = Math.max(...moras)
        return (
          <div key={i} className="overflow-hidden rounded-xl border border-border bg-card">
            <button
              type="button" aria-expanded={open}
              onClick={() => {
                const next = new Set(openSections)
                if (open) next.delete(i)
                else next.add(i)
                setOpenSections(next)
              }}
              className="flex min-h-[44px] w-full items-center gap-2 bg-muted/60 px-3 py-2 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="text-[13px] font-bold">{s.name}</span>
                {s.estimated && <span className="ml-1.5 text-[11px] text-muted-foreground">推定</span>}
                <span className="ml-2 text-[11.5px] tabular-nums text-muted-foreground">
                  {s.lines.length}行・{low === high ? low : `${low}〜${high}`}拍
                  {s.sameAs && `・${s.sameAs}と同じ歌詞`}
                </span>
              </span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
            </button>
            {open && (
              <>
                <ol>
                  {s.lines.map((index) => {
                    const line = review.lines[index]
                    return (
                      <Row
                        key={index} line={line} max={max} gap={gaps.get(index) ?? 0} focus={focus} open={openLine === index}
                        writing={actions.pendingOf(line) !== undefined}
                        onToggle={() => setOpenLine(openLine === index ? null : index)}
                      >
                        <LineEditor
                          key={line.text} line={line} peer={peerOf(line)} overrides={overrides} actions={actions}
                          same={review.lines.filter((l) => l.number > 0 && l.text === line.text).map((l) => l.index)}
                        />
                      </Row>
                    )
                  })}
                </ol>
                {(focus === 'rhyme' || (focus === 'all' && s.rhymes.some((r) => r.kind === 'vowel'))) && (
                  <ul className="space-y-1 border-t border-border px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
                    {s.rhymes.filter((r) => focus === 'rhyme' || r.kind === 'vowel').map((r) => (
                      <li key={`${r.numbers.join()}-${r.label}`}>
                        {r.kind === 'vowel'
                          ? `${r.numbers.join('・')}行目の終わりが「${r.label}」の響きでそろっています（${r.tails.join('／')}）`
                          : `${r.numbers.join('・')}行目は、同じ言葉で終わっています（〜${r.tails[0]}）`}
                      </li>
                    ))}
                    {s.rhymes.length === 0 && <li>行末の響きがそろっている行はありません。韻を踏まない歌も多いので、このままで大丈夫です。</li>}
                  </ul>
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
