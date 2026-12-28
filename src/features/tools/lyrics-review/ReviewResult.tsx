import { useEffect, useMemo, useState, type ReactNode, type Ref } from 'react'
import { ArrowRight } from 'lucide-react'

import { SUNO_CHECKED_AT, SUNO_EDIT_LYRICS, SUNO_SOURCES } from '@/core/facts/suno'
import { cn } from '@/core/ui/cn'
import { AiHandoff } from '../AiHandoff'
import { SaveToSong } from '../songLink'
import { CheckedAt, CopyButton, inputClass } from '../ui'
import { LineList, smallButton } from './LineList'
import { diffText } from './lib/compare'
import { CONSULT_GOALS, consultText, readLyricsReply, type ConsultGoal } from './lib/consult'
import { adoptText, changesOf, pendingCount, pendingKey, replaceLines, revertLine, startWork, workText, type WorkLine } from './lib/document'
import { openTokens, type MisreadGroup } from './lib/misreadGroups'
import { checkWritten, type ReadingOverrides, type ReadToken } from './lib/reading'
import {
  firstStep, longReason, openMisreads, placeOf, placesOf, type LineView, type LyricsReview,
} from './lib/review'
import { classifyLine, parseLyricsStructure } from './lib/structure'
import { withEstimatedHeadings } from './lib/tags'
import { barsPerLine, parseBpm } from './lib/tempo'
import { REVIEW_FOCUSES, type ReviewDraft, type ReviewFocus, type ReviewWork } from './lib/types'

type Area = 'lines' | 'compare' | 'misread' | 'notes' | 'changes'

const areaId = (area: string): string => `review-${area}`

/** 絞り込みごとに、出す場所 */
const SHOWN: Record<Exclude<ReviewFocus, 'all'>, Area[]> = {
  length: ['lines', 'compare', 'notes'],
  rhyme: ['lines'],
  reading: ['lines', 'misread'],
  structure: ['compare', 'notes'],
  words: ['notes'],
}

function Card({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section id={areaId(id)} className="scroll-mt-20">
      <h3 className="text-[15px] font-bold">{title}</h3>
      {note && <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{note}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  )
}

const panel = 'rounded-xl border border-border bg-card p-3.5'

/** 読みを確かめたい語1つ */
function MisreadCard({
  item, review, onOpen, onReading, onConfirm,
}: {
  item: MisreadGroup
  review: LyricsReview
  onOpen: (reading: string, lines: number[]) => void
  onReading: (token: ReadToken, reading: string) => void
  onConfirm: () => void
}) {
  const lines = [...new Set(item.at.map((a) => a.line))]
  const [chosen, setChosen] = useState<number[]>(lines)
  // 読めない語・推定の語は、正しい読みを書いてもらうしかないので、はじめから欄を出す
  const [writing, setWriting] = useState(item.candidates.length === 0)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  // 同じ語でも、行によって読みを変えたいことがある（「生の声」と「生と死」）
  const texts = new Set(lines.map((l) => review.lines[l].text.trim()))
  const token = review.lines[item.at[0].line].reading!.tokens[item.at[0].token]

  /** 書いた読みが使えるときだけ進む */
  const withWritten = (then: (kana: string) => void) => {
    const result = checkWritten(token, text)
    if ('error' in result) { setError(result.error); return }
    setError(null)
    then(result.kana)
  }

  return (
    <li className={panel}>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[16px] font-bold">{item.surface}</span>
        <span className="text-[12.5px] text-muted-foreground">
          {item.reason === 'unknown'
            ? `読みが分かりません（仮に${token.mora}拍と数えています）`
            : `いまは「${item.current}」と数えています${item.reason === 'guess' ? '（推定）' : ''}`}
        </span>
      </p>
      <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{item.note}。</p>

      {texts.size > 1 ? (
        <fieldset className="mt-2">
          <legend className="sr-only">かなにする行</legend>
          {lines.map((l) => (
            <label key={l} className="flex min-h-[44px] items-center gap-2 text-[13px]">
              <input
                type="checkbox" className="h-5 w-5 shrink-0" checked={chosen.includes(l)}
                onChange={(e) => setChosen(e.target.checked ? [...chosen, l] : chosen.filter((c) => c !== l))}
              />
              <span className="min-w-0 break-words">{review.lines[l].text.trim()}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="mt-2 text-[13px]">
          {review.lines[lines[0]].text.trim()}
          {lines.length > 1 && <span className="ml-1.5 text-[11.5px] text-muted-foreground">（{lines.length}か所）</span>}
        </p>
      )}

      {item.candidates.length > 0 && (
        <>
          <p className="mt-2 text-[11.5px] text-muted-foreground">押すと、歌詞のその語がかなになります</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {item.candidates.map((c) => (
              <button
                key={c.reading} type="button" disabled={chosen.length === 0} onClick={() => onOpen(c.reading, chosen)}
                className={cn(smallButton, 'flex-col items-start gap-0 py-1.5 text-left', c.reading === item.current && 'border-primary/50')}
              >
                <span className="text-[13.5px]">{c.reading}</span>
                <span className="text-[11px] font-normal text-muted-foreground">{c.hint}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {writing && (
        <div className="mt-2.5">
          <label className="block">
            <span className="text-[12.5px] font-semibold">「{item.surface}」の正しい読み</span>
            <input
              className={cn(inputClass, 'mt-1 min-h-[44px]')} value={text} placeholder="ひらがなで書く" autoCapitalize="none"
              onChange={(e) => { setText(e.target.value); setError(null) }}
            />
          </label>
          {error && <p role="alert" className="mt-1 text-[11.5px] text-destructive">{error}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={smallButton} disabled={text.trim() === ''} onClick={() => withWritten((kana) => onReading(token, kana))}>
              拍数だけ直す
            </button>
            <button type="button" className={smallButton} disabled={text.trim() === '' || chosen.length === 0} onClick={() => withWritten((kana) => onOpen(kana, chosen))}>
              歌詞もこのかなにする
            </button>
          </div>
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        {!writing && <button type="button" className={cn(smallButton, 'text-muted-foreground')} onClick={() => setWriting(true)}>ほかの読みを書く</button>}
        <button type="button" className={cn(smallButton, 'text-muted-foreground')} onClick={onConfirm}>このままでよい</button>
      </div>
    </li>
  )
}

export function ReviewResult({
  headingRef, review, draft, work, readings, setWork, setDraft, setReading, removeReading, inputChanged, restart,
}: {
  headingRef: Ref<HTMLHeadingElement>
  review: LyricsReview
  draft: ReviewDraft
  work: ReviewWork
  readings: ReadingOverrides
  setWork: (lines: WorkLine[]) => void
  setDraft: (patch: Partial<ReviewDraft>) => void
  setReading: (token: ReadToken, reading: string) => void
  removeReading: (key: string) => void
  /** 入力欄に、ここには無い歌詞が書かれているか。数え直すと消えるので、先に聞く */
  inputChanged: boolean
  /** この歌詞を入力欄に入れて、はじめから数え直す */
  restart: (lyrics: string) => void
}) {
  const [focus, setFocus] = useState<ReviewFocus>('all')
  const [openLine, setOpenLine] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ area: Area; text: string; before: WorkLine[] } | null>(null)
  const [scroll, setScroll] = useState<{ id: string } | null>(null)
  const [goal, setGoal] = useState<ConsultGoal>('fix')
  const [showSeldom, setShowSeldom] = useState(false)
  const [addHeadings, setAddHeadings] = useState(false)
  const [askReset, setAskReset] = useState(false)
  const [askRestart, setAskRestart] = useState(false)
  const [openSections, setOpenSections] = useState<Set<number>>(() => {
    // 長い歌を全部開くと、下のくらべる所まで届かない。はじめは2つまで、同じサビは畳んでおく
    const own = review.sections.flatMap((s, i) => (s.lines.length > 0 && !s.sameAs ? [i] : []))
    return new Set(review.sungCount > 20 ? own.slice(0, 2) : own)
  })

  useEffect(() => {
    if (!scroll) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById(scroll.id)?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  }, [scroll])

  const visible = (area: Area) => focus === 'all' || SHOWN[focus].includes(area)
  const go = (id: string) => {
    setFocus('all')
    setScroll({ id: areaId(id) })
  }
  /** くらべる所や長い行から、その行の書き直しへ飛ぶ */
  const goLine = (index: number) => {
    if (focus !== 'all' && focus !== 'length') setFocus('all')
    setOpenSections(new Set([...openSections, review.lines[index].section]))
    setOpenLine(index)
    setScroll({ id: `review-line-${index}` })
  }

  const sungSections = review.sections.flatMap((s, i) => (s.lines.length > 0 ? [i] : []))
  const allOpen = sungSections.every((i) => openSections.has(i))
  const lines = work.lines
  const changes = useMemo(() => changesOf(lines, work.source), [lines, work.source])
  const lyricChanges = changes.filter((c) => classifyLine(c.before).type === 'lyric')
  const places = lyricChanges.reduce((n, c) => n + c.from.length, 0)
  const edited = workText(lines)
  const finalText = addHeadings && !review.structure.explicit ? withEstimatedHeadings(review.structure) : edited
  const misreads = openMisreads(review, draft.confirmed)
  const seldom = review.misreads.filter((m) => m.seldom && !draft.confirmed.includes(m.key))
  const step = firstStep(review, draft.confirmed)
  const consult = useMemo(() => consultText(review, draft, goal, draft.confirmed), [review, draft, goal])
  const savedReadings = Object.entries(readings)

  /** 元の歌詞での場所の呼び名。直しで行が増えても変わらないように、元の歌詞から作る */
  const sourcePlace = useMemo(() => {
    const structure = parseLyricsStructure(work.source)
    return (from: number): string => {
      const section = structure.sections.find((s) => from >= s.startLine && from <= s.endLine)
      if (!section || structure.info[from].type !== 'lyric') return '見出し・指示の行'
      const n = structure.info.slice(section.startLine, from + 1).filter((l) => l.type === 'lyric').length
      return `${section.name}の${n}行目`
    }
  }, [work.source])

  const waiting = pendingCount(lines, draft.pending)
  const needsAsk = inputChanged || waiting > 0
  /** 書きかけを覚える・忘れる。行の文が変わったときは、新しい文の名前へ引っこす */
  const keepPending = (change: (next: Record<string, string>) => void) => {
    const next = { ...draft.pending }
    change(next)
    setDraft({ pending: next })
  }

  const edit = (edits: ReadonlyMap<number, string>, area: Area, text: string, written = false) => {
    setNotice({ area, text, before: lines })
    setWork(replaceLines(lines, edits))
    if (waiting > 0) {
      keepPending((next) => {
        for (const [i, after] of edits) {
          const key = pendingKey(lines[i])
          const own = next[key]
          if (own === undefined) continue
          // 2行に分けたときは引っこす先が無いので、元の名前のまま残す（取り消すと戻る）
          if (written) delete next[key]
          else if (!after.includes('\n')) { delete next[key]; next[pendingKey({ from: lines[i].from, text: after })] = own }
        }
      })
    }
    // 行を分けると番号が動くので、開いていた行は閉じる
    setOpenLine(null)
  }

  const openGroup = (item: MisreadGroup, reading: string, chosen: number[]) => {
    const edits = new Map<number, string>()
    for (const index of chosen) {
      const line = review.lines[index]
      edits.set(index, openTokens(line.text, line.reading!, item.at.filter((a) => a.line === index).map((a) => a.token), reading))
    }
    edit(edits, 'misread', `「${item.surface}」を「${reading}」にしました（${chosen.length}か所）。`)
  }

  const openWord = (line: LineView, tokenIndex: number, kana: string) => {
    const token = line.reading!.tokens[tokenIndex]
    const same = review.lines.filter((l) => l.number > 0 && l.text === line.text)
    edit(
      new Map(same.map((l) => [l.index, openTokens(l.text, l.reading!, [tokenIndex], kana)])),
      'lines', `「${token.surface}」を「${kana}」にしました${same.length > 1 ? `（同じ行 ${same.length}か所）` : ''}。`,
    )
  }

  const noticeFor = (area: Area) => notice?.area === area && (
    <div role="status" className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-primary/30 bg-primary/[0.06] px-3 py-2">
      <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed">{notice.text}</span>
      <span className="flex flex-wrap gap-2">
        <button type="button" className={smallButton} onClick={() => { setWork(notice.before); setNotice(null) }}>取り消す</button>
        <button type="button" className={smallButton} onClick={() => go('changes')}>直した歌詞を見る</button>
      </span>
    </div>
  )

  const goButton = (index: number) => (
    <button type="button" className={smallButton} onClick={() => goLine(index)}>この行を書き直す</button>
  )

  const tiles: { label: string; value: number; unit: string; id: string; sub?: string }[] = [
    { label: '歌う行', value: review.sungCount, unit: '行', id: 'lines' },
    { label: '1番と2番のずれ', value: review.diffCount, unit: 'か所', id: 'compare' },
    { label: '読みを確かめたい語', value: misreads.length, unit: '語', id: 'misread' },
    { label: '長めの行', value: review.long.length, unit: '行', id: 'notes-length' },
  ]

  const showLong = focus === 'all' || focus === 'length'
  const showStructure = focus === 'all' || focus === 'structure'
  const showWords = focus === 'all' || focus === 'words'
  const persons = review.firstPersons
  const seconds = review.secondPersons
  const spelled = [...persons, ...seconds].filter((p) => p.spellings.length > 1)
  const hasWords = persons.length > 1 || seconds.length > 1 || spelled.length > 0 || review.repeated.length > 0
    || review.avoid.length > 0 || review.title !== null

  return (
    <div className="space-y-6">
      {/* ---------- まとめ ---------- */}
      <section>
        <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-20 text-[17px] font-bold outline-none">数えた結果</h2>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
          音は聴いていません。歌詞の文字から、読みと拍数を数えています。
        </p>
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map((t) => (
            <button
              key={t.id} type="button" onClick={() => go(t.id)}
              className="min-h-[64px] rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40"
            >
              <span className="block text-[11.5px] leading-tight text-muted-foreground">{t.label}</span>
              <span className="mt-1 block text-[20px] font-bold leading-none tabular-nums">
                {t.value}<span className="ml-0.5 text-[12px] font-semibold">{t.unit}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="mt-2.5 rounded-xl border border-primary/30 bg-primary/[0.06] p-4">
          <p className="text-[11.5px] font-bold text-primary">まずここから</p>
          <p className="mt-1 text-[15px] font-bold leading-snug">{step.title}</p>
          <p className="mt-1 text-[13px] leading-relaxed">{step.text}</p>
          {step.goto && (
            <button type="button" className={cn(smallButton, 'mt-2.5')} onClick={() => go(step.goto!)}>
              見てみる<ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div role="group" aria-label="見る項目" className="mt-3 flex flex-wrap gap-1 sm:gap-1.5">
          {REVIEW_FOCUSES.map((f) => (
            <button
              key={f.id} type="button" aria-pressed={focus === f.id} onClick={() => setFocus(f.id)}
              className={cn(
                'min-h-[44px] rounded-full border px-3 text-[12.5px] sm:px-4 font-semibold transition-colors',
                focus === f.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-primary/40',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {/* ---------- 行ごとの拍数と読み ---------- */}
      {visible('lines') && (
        <Card
          id="lines" title={focus === 'rhyme' ? '行末の響き' : '行ごとの拍数と読み'}
          note={focus === 'rhyme'
            ? '行の終わりの母音をくらべて、同じ響きの行に同じ色を付けています。良し悪しではなく、どこがそろっているかを見るためのものです。'
            : <>拍数は、かなで書いたときの音の数です（「きゃ」は1拍、「っ」「ん」「ー」も1拍ずつ。英語は音節の数）。行を押すと、読みを直したり書き直したりできます。
              {review.guessCount > 0 && <><span className="font-semibold text-amber-700 underline decoration-dotted decoration-2 underline-offset-4 dark:text-amber-400">点線の読み</span>は推定です。</>}{review.unknownCount > 0 && '「？」の付いた語は読みが分からないので、1字を2拍として仮に数えています。'}</>}
        >
          {noticeFor('lines')}
          {sungSections.length > 2 && (
            <div className="mb-2 flex justify-end">
              <button
                type="button" className={smallButton}
                onClick={() => setOpenSections(new Set(allOpen ? [] : sungSections))}
              >
                {allOpen ? 'すべてたたむ' : 'すべて開く'}
              </button>
            </div>
          )}
          <LineList
            review={review} focus={focus} overrides={readings} openLine={openLine} setOpenLine={setOpenLine}
            openSections={openSections} setOpenSections={setOpenSections}
            actions={{
              setReading, openWord,
              rewrite: (indexes, text) => edit(
                new Map(indexes.map((i) => [i, text.trimEnd()])), 'lines',
                `${placesOf(review, indexes)}を書き直しました。`, true,
              ),
              pendingOf: (line) => draft.pending[pendingKey(lines[line.index])],
              setPending: (line, text) => keepPending((next) => {
                const key = pendingKey(lines[line.index])
                if (text === null) delete next[key]
                else next[key] = text
              }),
            }}
          />
        </Card>
      )}

      {/* ---------- 1番と2番のずれ ---------- */}
      {visible('compare') && (
        <Card
          id="compare" title="1番と2番のずれ"
          note="同じ種類のまとまりを、行の順にくらべています。2拍以上ちがう行を出します。わざと崩している所や、のばして歌う所なら、そのままで大丈夫です。"
        >
          {noticeFor('compare')}
          {review.comparisons.length === 0 && (
            <p className={cn(panel, 'text-[13px] leading-relaxed')}>
              くらべられるまとまりがありませんでした。[Verse 1] と [Verse 2] のように、同じ種類の見出しが2つ以上あるとくらべます（歌詞がまったく同じサビは、くらべていません）。
            </p>
          )}
          <div className="space-y-2.5">
            {review.comparisons.map((c) => {
              const base = review.sections[c.base].name
              const other = review.sections[c.other].name
              return (
                <div key={`${c.base}-${c.other}`} className={panel}>
                  <p className="text-[13.5px] font-bold">{base}と{other}</p>
                  {!c.sameCount && <p className="mt-1 text-[13px]">行数が違います（{c.baseCount}行と{c.otherCount}行）</p>}
                  {c.sameCount && c.diffs.length === 0 && <p className="mt-1 text-[13px]">{c.baseCount}行とも、拍数がだいたいそろっています。</p>}
                  {c.diffs.length > 0 && (
                    <ul className="mt-1 divide-y divide-border">
                      {c.diffs.map((d) => (
                        <li key={d.number} className="py-2.5 last:pb-0">
                          <p className="text-[13px] font-semibold leading-relaxed">{diffText(d, base, other)}</p>
                          <div className="mt-1.5 grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[13px] leading-snug">
                            <span className="text-right tabular-nums text-muted-foreground">{d.baseMora}拍</span>
                            <span className="break-words">{review.lines[d.base].text.trim()}</span>
                            <span className="text-right font-bold tabular-nums">{d.otherMora}拍</span>
                            <span className="break-words">{review.lines[d.other].text.trim()}</span>
                          </div>
                          <div className="mt-2">{goButton(d.other)}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {/* ---------- 読み違いしそうな語 ---------- */}
      {visible('misread') && (
        <Card
          id="misread" title="読み違いしそうな語"
          note={<>Suno v6.1 で発音は良くなったと案内されていますが、日本語の漢字がどこまで直ったかは分かっていません。読みが分かれる語は、かなにしておくと伝わりやすくなります。<CheckedAt date={SUNO_CHECKED_AT} sourceUrl={SUNO_SOURCES.v61} /></>}
        >
          {noticeFor('misread')}
          {misreads.length === 0 && (
            <p className={cn(panel, 'text-[13px] leading-relaxed')}>いま確かめておきたい語はありません。</p>
          )}
          <ul className="grid items-start gap-2.5 lg:grid-cols-2">
            {misreads.map((m) => (
              <MisreadCard
                key={`${m.key}|${m.at.map((a) => a.line).join()}`} item={m} review={review}
                onOpen={(reading, chosen) => openGroup(m, reading, chosen)} onReading={setReading}
                onConfirm={() => setDraft({ confirmed: [...draft.confirmed, m.key] })}
              />
            ))}
          </ul>
          {seldom.length > 0 && (
            <div className="mt-2.5">
              <button type="button" aria-expanded={showSeldom} className={smallButton} onClick={() => setShowSeldom(!showSeldom)}>
                {showSeldom ? '念のための語をたたむ' : `念のため、ほかの読みもある語を見る（${seldom.length}語）`}
              </button>
              {showSeldom && (
                <ul className="mt-2.5 grid items-start gap-2.5 lg:grid-cols-2">
                  {seldom.map((m) => (
                    <MisreadCard
                      key={`${m.key}|${m.at.map((a) => a.line).join()}`} item={m} review={review}
                      onOpen={(reading, chosen) => openGroup(m, reading, chosen)} onReading={setReading}
                      onConfirm={() => setDraft({ confirmed: [...draft.confirmed, m.key] })}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}
          {review.misreads.some((m) => draft.confirmed.includes(m.key)) && (
            <div className="mt-2.5">
              <button type="button" className={cn(smallButton, 'text-muted-foreground')} onClick={() => setDraft({ confirmed: [] })}>
                「このままでよい」にした語をもう一度見る
              </button>
            </div>
          )}
          {savedReadings.length > 0 && (
            <details className="mt-2.5 rounded-xl border border-border bg-card px-3.5">
              <summary className="flex min-h-[44px] cursor-pointer items-center text-[12.5px] font-semibold">
                この端末に覚えている読み（{savedReadings.length}）
              </summary>
              <ul className="divide-y divide-border pb-2">
                {savedReadings.map(([key, value]) => (
                  <li key={key} className="flex items-center justify-between gap-2 py-1 text-[13px]">
                    <span>{key} ＝ {value}</span>
                    <button type="button" className={smallButton} onClick={() => removeReading(key)}>忘れる</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}

      {/* ---------- 気になるところ ---------- */}
      {visible('notes') && (
        <Card
          id="notes" title="気になるところ"
          note="見つかった事実だけを並べています。わざとそうしているなら、直さなくて大丈夫です。言い換えは出しません。"
        >
          {noticeFor('notes')}
          <div className="space-y-2.5">
            {showLong && (
              <div id={areaId('notes-length')} className={cn(panel, 'scroll-mt-20')}>
                <p className="text-[13.5px] font-bold">長めの行</p>
                {review.long.length === 0 && (
                  <p className="mt-1 text-[13px] leading-relaxed">ありません。1行の目安は{review.limit}拍くらいとして見ています{parseBpm(draft.bpm) && `（BPM${parseBpm(draft.bpm)}、1行を${barsPerLine(draft.bpm, draft.bars)}小節として）`}。</p>
                )}
                <ul className="divide-y divide-border">
                  {review.long.map((l) => (
                    <li key={l.index} className="py-2.5 last:pb-0">
                      <p className="break-words text-[13.5px]">{review.lines[l.index].text.trim()}</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                        {placesOf(review, l.same)}・<span className="font-semibold text-foreground">{l.mora}拍</span>。{longReason(l, draft, review.rap)}
                      </p>
                      {l.plan ? (
                        <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-[13px] leading-relaxed">
                          {l.plan.first}<span className="ml-1.5 text-[11.5px] text-muted-foreground">{l.plan.moras[0]}拍</span><br />
                          {l.plan.second}<span className="ml-1.5 text-[11.5px] text-muted-foreground">{l.plan.moras[1]}拍</span>
                        </p>
                      ) : !review.lines[l.index].kept && (
                        <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                          機械で言い切れる切れ目が見つかりませんでした。歌ってみて、息をつぎたくなる所で分けてみてください。
                        </p>
                      )}
                      {review.lines[l.index].kept
                        ? <p className="mt-1.5 text-[12px] text-muted-foreground">残したい表現がふくまれるので、直す候補は出していません。</p>
                        : (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {l.plan && (
                              <button
                                type="button" className={smallButton}
                                onClick={() => edit(
                                  new Map(l.same.map((i) => [i, `${l.plan!.first}\n${l.plan!.second}`])), 'notes',
                                  `${placesOf(review, l.same)}を2行に分けました。`,
                                )}
                              >
                                ここで2行に分ける{l.same.length > 1 && `（${l.same.length}か所）`}
                              </button>
                            )}
                            {goButton(l.index)}
                          </div>
                        )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {showStructure && (
              <div id={areaId('notes-structure')} className={cn(panel, 'scroll-mt-20')}>
                <p className="text-[13.5px] font-bold">構成と [ ] の指示</p>
                <p className="mt-1 text-[12.5px] leading-relaxed">
                  {review.sections.map((s) => s.name).join(' → ')}
                  {!review.structure.explicit && <span className="ml-1 text-muted-foreground">（推定）</span>}
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                  Suno は、使える指示の一覧を公式に出していません。ここで言うのは「こう書いてあります」までで、まちがいという意味ではありません。
                </p>
                <ul className="divide-y divide-border">
                  {review.notes.map((n) => (
                    <li key={n.id} className="py-2.5 last:pb-0">
                      <p className="text-[13px] font-semibold">{n.title}</p>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{n.detail}</p>
                      {n.lines.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 rounded-lg bg-muted px-3 py-2 text-[12.5px]">
                          {n.lines.slice(0, 8).map((i) => {
                            const after = n.fix?.edits.find((e) => e.index === i)?.text
                            return <li key={i} className="break-words">{review.lines[i].text.trim()}{after !== undefined && <> → <span className="whitespace-pre-line font-semibold">{after || '（行を空けます）'}</span></>}</li>
                          })}
                          {n.lines.length > 8 && <li>ほか{n.lines.length - 8}行</li>}
                        </ul>
                      )}
                      {n.fix && (
                        <button
                          type="button" className={cn(smallButton, 'mt-2')}
                          onClick={() => edit(new Map(n.fix!.edits.map((e) => [e.index, e.text])), 'notes', `${n.fix!.edits.length}行を直しました。`)}
                        >
                          {n.fix.label}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {showWords && (
              <div id={areaId('notes-words')} className={cn(panel, 'scroll-mt-20')}>
                <p className="text-[13.5px] font-bold">言葉の使い方</p>
                {!hasWords && <p className="mt-1 text-[13px] leading-relaxed">何度も出てくる語や、呼び方の混ざりは見つかりませんでした。</p>}
                <ul className="divide-y divide-border text-[13px] leading-relaxed">
                  {persons.length > 1 && (
                    <li className="py-2.5 last:pb-0">
                      <p>自分を指す言葉が{persons.length}種類あります。</p>
                      <p className="text-[12px] text-muted-foreground">
                        {persons.map((p) => `「${p.person}」${placesOf(review, p.lines)}`).join('、')}。語り手が変わる歌や会話なら、このままで大丈夫です。
                      </p>
                    </li>
                  )}
                  {seconds.length > 1 && (
                    <li className="py-2.5 last:pb-0">
                      <p>相手を指す言葉が{seconds.length}種類あります。</p>
                      <p className="text-[12px] text-muted-foreground">
                        {seconds.map((p) => `「${p.person}」${placesOf(review, p.lines)}`).join('、')}。別の人を指しているなら、このままで大丈夫です。
                      </p>
                    </li>
                  )}
                  {spelled.map((p) => (
                    <li key={p.person} className="py-2.5 last:pb-0">
                      <p>{p.spellings.map((s) => `「${s}」`).join('と')}の両方の書き方があります。</p>
                      <p className="text-[12px] text-muted-foreground">歌ったときの音は同じです。字幕や歌詞カードにするときに、そろえるか決めておくと迷いません。</p>
                    </li>
                  ))}
                  {review.repeated.map((r) => (
                    <li key={r.word} className="py-2.5 last:pb-0">
                      <p>「{r.word}」が{r.lines.length}行に出てきます。</p>
                      <p className="break-words text-[12px] text-muted-foreground">
                        {r.lines.slice(0, 6).map((i) => review.lines[i].text.trim()).join('／')}{r.lines.length > 6 && ` ほか${r.lines.length - 6}行`}
                        （くり返しのサビは1回と数えています）
                      </p>
                    </li>
                  ))}
                  {review.avoid.map((a) => (
                    <li key={a.word} className="py-2.5 last:pb-0">
                      <p>
                        使いたくない「{a.word}」は、{a.lines.length === 0 ? '歌詞の中にありません。' : `${a.lines.map((i) => placeOf(review, i)).join('、')}にあります。`}
                      </p>
                      {a.lines.length > 0 && <p className="break-words text-[12px] text-muted-foreground">{a.lines.map((i) => review.lines[i].text.trim()).join('／')}</p>}
                    </li>
                  ))}
                  {review.title && (
                    <li className="py-2.5 last:pb-0">
                      <p>
                        曲名「{review.title.word}」は、
                        {review.title.lines.length === 0 ? '歌詞の中には出てきません。' : `${placesOf(review, review.title.lines)}に出てきます。`}
                      </p>
                      {!review.title.inChorus && (
                        <p className="text-[12px] text-muted-foreground">サビに曲名がある歌も、無い歌もあります。曲名を覚えてもらいたいときに、思い出してみてください。</p>
                      )}
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* ---------- 直した歌詞 ---------- */}
      <Card id="changes" title="直した歌詞" note={changes.length === 0 ? 'まだ変えた行はありません。上で直すと、変えた行だけがここに並びます。' : undefined}>
        {noticeFor('changes')}
        {changes.length > 0 && (
          <div className={panel}>
            <p className="text-[13.5px] font-bold">変えた行だけ（歌詞 {places}か所{changes.length > lyricChanges.length && '＋見出し'}）</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
              Suno で出来た曲があるなら、Edit Lyrics（Web版）で、変えた歌詞の新しい版を作れます。元の曲は残り、新しい曲が2つできます。変えていない所も、少し違って聞こえることがあります。
              <CheckedAt date={SUNO_CHECKED_AT} sourceUrl={SUNO_SOURCES.editLyrics} />
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
              {places > SUNO_EDIT_LYRICS.maxPlaces
                ? `変えた所が${SUNO_EDIT_LYRICS.maxPlaces}か所を超えているので、曲全体の歌い直しになるかもしれません。`
                : `変えた所が${SUNO_EDIT_LYRICS.maxPlaces}か所までなら、その周りだけの歌い直しで済む目安です。`}
              この{SUNO_EDIT_LYRICS.maxPlaces}か所は、Suno が外部のAI向けに出している説明（MCP）にある数です。Edit Lyrics の画面でも同じかは分かっていません。
              <CheckedAt date={SUNO_CHECKED_AT} sourceUrl={SUNO_SOURCES.mcp} />
            </p>
            <ul className="mt-1 divide-y divide-border">
              {changes.map((c) => (
                <li key={c.from[0]} className="py-3">
                  <p className="text-[11.5px] text-muted-foreground">
                    {sourcePlace(c.from[0])}{c.from.length > 1 && ` ほか${c.from.length - 1}か所`}
                  </p>
                  <p className="mt-1 break-words text-[13px] text-muted-foreground"><span className="mr-1.5 text-[11px]">変更前</span>{c.before.trim()}</p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[13.5px] font-semibold"><span className="mr-1.5 text-[11px] font-normal text-muted-foreground">変更後</span>{c.after}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <CopyButton text={c.after} label="変更後をコピー" />
                    <CopyButton text={c.before.trim()} label="変更前をコピー" />
                    <button
                      type="button" className={smallButton}
                      onClick={() => {
                        setNotice({ area: 'changes', text: `${c.from.length > 1 ? `${c.from.length}か所` : '1か所'}を元に戻しました。`, before: lines })
                        setWork(c.from.reduce((all, from) => revertLine(all, work.source, from), lines))
                      }}
                    >
                      元に戻す
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <CopyButton
                label="変えた行をまとめてコピー"
                text={changes.map((c) => `${c.before.trim()}\n→ ${c.after.split('\n').join('\n　 ')}`).join('\n\n')}
              />
              {!askReset && <button type="button" className={smallButton} onClick={() => setAskReset(true)}>すべて元に戻す</button>}
            </div>
            {askReset && (
              <div role="alert" className="mt-2.5 rounded-lg bg-muted p-3">
                <p className="text-[12.5px]">変えた行を、全部もとの歌詞に戻します。</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button" className={smallButton}
                    onClick={() => {
                      setNotice({ area: 'changes', text: 'すべて元に戻しました。', before: lines })
                      setWork(startWork(work.source))
                      setAskReset(false)
                    }}
                  >
                    元に戻す
                  </button>
                  <button type="button" className={smallButton} onClick={() => setAskReset(false)}>やめる</button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className={cn(panel, changes.length > 0 && 'mt-2.5')}>
          <p className="text-[13.5px] font-bold">歌詞の全文</p>
          {!review.structure.explicit && review.sections.length > 1 && (
            <label className="mt-1 flex min-h-[44px] items-center gap-2 text-[12.5px]">
              <input type="checkbox" className="h-5 w-5 shrink-0" checked={addHeadings} onChange={(e) => setAddHeadings(e.target.checked)} />
              推定した見出し（[Verse 1]・[Chorus] など）を足す
            </label>
          )}
          <pre className="mt-2 max-h-[320px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2.5 font-sans text-[13px] leading-relaxed">{finalText}</pre>
          <div className="mt-2.5 flex flex-wrap items-start gap-2">
            <CopyButton text={finalText} label="全文をコピー" />
            {finalText !== draft.lyrics && !askRestart && (
              <button type="button" className={smallButton} onClick={() => (needsAsk ? setAskRestart(true) : restart(finalText))}>この全文で数え直す</button>
            )}
          </div>
          {askRestart && (
            <div role="alert" className="mt-2.5 rounded-lg bg-muted p-3">
              <p className="text-[12.5px] leading-relaxed">
                {inputChanged && '入力欄に、ここには無い歌詞が書かれています。数え直すと、入力欄はこの全文に置き換わります。'}
                {waiting > 0 && `反映していない書きかけが${waiting}行あります。数え直すと消えます。`}
              </p>
              <div className="mt-2 flex flex-col gap-2">
                <button type="button" className={smallButton} onClick={() => restart(finalText)}>この全文で数え直す（{inputChanged ? '入力欄に書いた分' : '書きかけ'}は消えます）</button>
                {inputChanged && (
                  <button type="button" className={smallButton} onClick={() => restart(draft.lyrics)}>入力欄の歌詞で数え直す（{changes.length > 0 || waiting > 0 ? '結果の画面で直した分は消えます' : '書いた分が残ります'}）</button>
                )}
                <button type="button" className={smallButton} onClick={() => setAskRestart(false)}>やめる</button>
              </div>
            </div>
          )}
          {finalText !== draft.lyrics && !askRestart && (
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
              「この全文で数え直す」を押すと、この歌詞が入力欄に入り、ここまでの直しが新しい出発点になります。
            </p>
          )}
          <div className="mt-2.5"><SaveToSong songId={draft.songId} field="lyrics" value={finalText} /></div>
        </div>
      </Card>

      {/* ---------- ほかのAIと一緒に ---------- */}
      <div id={areaId('consult')} className="scroll-mt-20">
        <AiHandoff
          about="言い換えや書き直しは、会話のできるAIのほうが得意です。歌詞と、ここで数えた拍数や読みをまとめて渡すと、長さの合った案が返ってきやすくなります。"
          text={consult}
          caution="この文には、歌詞の全文が入っています。"
          reply={{
            about: '直した歌詞を取り込んで、拍数・韻・読みをもう一度数えます。変えた行は「直した歌詞」に並び、1つずつ元に戻せます。',
            read: (reply) => {
              const text = readLyricsReply(reply)
              if (text === null) return []
              const next = adoptText(lines, text)
              const lost = changesOf(adoptText(startWork(edited), text), edited).filter((c) => c.before.trim() && !c.after.trim()).length
              return [{
                label: '直した歌詞', preview: text, button: 'この歌詞を取り込む',
                note: workText(next) === edited ? 'いまの歌詞と同じです。'
                  : lost > 0 ? 'いまの歌詞にあって、この返事に無い行があります。取り込むと、そこは空の行になります。' : undefined,
                apply: () => {
                  setNotice({ area: 'changes', text: 'AIの返事の歌詞を取り込んで、数え直しました。', before: lines })
                  setWork(next)
                  setOpenLine(null)
                  go('changes')
                  return '取り込みました。変えた行は、上の「直した歌詞」で見られます。'
                },
              }]
            },
          }}
        >
          <label className="block">
            <span className="text-[12.5px] font-semibold">頼みたいこと</span>
            <select className={cn(inputClass, 'mt-1 min-h-[44px]')} value={goal} onChange={(e) => setGoal(e.target.value as ConsultGoal)}>
              {CONSULT_GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </label>
        </AiHandoff>
      </div>
    </div>
  )
}
