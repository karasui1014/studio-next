import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Ear } from 'lucide-react'

import { recordActivity } from '@/core/storage/activity'
import { useDraft } from '@/core/storage/draft'
import { ToolHeader, useReveal } from '../ui'
import { InputForm } from './InputForm'
import { analyze } from './lib/analyze'
import { compareSteps, remember } from './lib/compare'
import { cleanInput, createEmptySaved, lastUndo, type Passed, type Undo } from './lib/saved'
import { validateInput, type Choice, type ProducerInput, type Stage, type Step } from './lib/types'
import { ResultView } from './ResultView'

/**
 * AIプロデューサー。
 * 「いまの段階」と「困りごと」を選ぶと、次にやることが順番に出る。
 *
 * すべて端末の中のルールで動く。AIは呼ばず、外へは何も送らない。
 * 結果は残さず、入力だけを残して毎回計算し直す（ルールを直したら、古い結果が残らないように）。
 */
export function AiProducerPage() {
  const { value: saved, setValue: setSaved, restored, clear, saveFailed } = useDraft('ai-producer', createEmptySaved)
  const [errors, setErrors] = useState<string[]>([])
  const [asking, setAsking] = useState(false)
  const { ref: headingRef, reveal } = useReveal<HTMLHeadingElement>()
  const formRef = useRef<HTMLDivElement>(null)

  const form = useMemo(() => cleanInput(saved.form), [saved.form])
  const seen = useMemo(() => (saved.seen ? cleanInput(saved.seen) : null), [saved.seen])
  const result = useMemo(() => (seen ? analyze(seen) : null), [seen])
  const progress = useMemo(
    () => (result && Array.isArray(saved.before) ? compareSteps(saved.before, remember(result.steps)) : null),
    [result, saved.before],
  )
  const undo = useMemo(() => lastUndo(saved.undo, form), [saved.undo, form])
  const stale = seen !== null && JSON.stringify(form) !== JSON.stringify(seen)

  const change = (patch: Partial<ProducerInput>) => {
    setErrors([])
    setSaved((prev) => {
      const now = cleanInput(prev.form)
      // 次の段階へ進むときは、「できた」にした困りごとを連れていかない
      const troubles = patch.stage && patch.stage !== now.stage && prev.seen?.stage === now.stage
        ? now.troubles.filter((id) => prev.passed[`trouble-${id}`] !== 'done')
        : now.troubles
      // 札を外したら、その札で答えた「気になること」も、もう一度読み直す
      const noteAnswered = patch.troubles && patch.troubles.length < now.troubles.length ? '' : now.noteAnswered
      return { ...prev, form: { ...now, troubles, noteAnswered, ...patch } }
    })
  }

  /** 入力から見つけたものの「できた」は、見直してまだ残っていれば外す。本人の作業の印は残す */
  const keepMarks = (passed: Passed, next: ProducerInput): Passed => {
    const steps = analyze(next).steps
    return Object.fromEntries(Object.entries(passed).filter(([id, mark]) => {
      const step = steps.find((s) => s.id === id)
      return step && !(step.detected && mark === 'done')
    }))
  }

  const show = (next: ProducerInput, { replaced, compare = true }: { replaced?: Undo; compare?: boolean } = {}) => {
    const found = validateInput(next)
    setErrors(found)
    if (found.length > 0) return
    const sameWork = seen !== null && seen.stage === next.stage && seen.songId === next.songId
    setSaved((prev) => ({
      // 残しすぎると端末の保存が重くなるので、新しいほうから5つまで
      undo: replaced ? [...(Array.isArray(prev.undo) ? prev.undo : []), replaced].slice(-5) : prev.undo,
      form: next, seen: next,
      // 段階や曲が変わったときは、前の結果と比べても意味がない
      before: compare && sameWork && result ? remember(result.steps) : null,
      passed: sameWork ? keepMarks(prev.passed, next) : {},
    }))
    recordActivity({
      id: 'ai-producer', kind: 'tool', label: 'AIプロデューサー', to: '/tools/ai-producer', url: null,
    })
    reveal()
  }

  const run = () => show(form)

  /** 候補から選んだものを、入力にも結果にもすぐ入れる */
  const patchBoth = (patch: Partial<ProducerInput>) => {
    if (!result) return
    const before = saved.before ?? remember(result.steps)
    setSaved((prev) => ({
      ...prev, before,
      form: { ...cleanInput(prev.form), ...patch },
      seen: { ...cleanInput(prev.seen), ...patch },
    }))
    reveal()
  }

  const pick = (choice: Choice, value: string) => {
    if (choice.field === 'singer') {
      const [singer, quality = ''] = value.split(':')
      patchBoth({ singer, quality })
    } else {
      patchBoth({ [choice.field]: value })
    }
  }

  /** 読めなかった「気になること」に、近い困りごとを選んでもらった。同じ文で、もう一度は聞かない */
  const chooseNear = (near: NonNullable<Step['near']>[number]) => {
    show({
      ...form,
      troubles: form.troubles.includes(near.id) ? form.troubles : [...form.troubles, near.id],
      noteAnswered: [...form.noteAnswered.split('\n').filter(Boolean), near.for].join('\n'),
      // 札を選んだだけで「新しく出た」と言うと、悪くなったように見える
    }, { compare: false })
  }

  const apply = (field: 'sunoPrompt' | 'lyrics', value: string) => {
    if (!result) return
    // 書いてもらったものを置き換えるので、いつでも戻せるようにしておく
    show({ ...form, [field]: value }, { replaced: form[field].trim() ? { field, value: form[field], applied: value } : undefined })
  }

  const pass = (id: string, mark: 'done' | 'later' | null) => {
    setSaved((prev) => {
      const passed = { ...prev.passed }
      if (mark) passed[id] = mark
      else delete passed[id]
      return { ...prev, passed }
    })
    reveal()
  }

  const goToForm = () => {
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  const changeStage = (stage: Stage) => {
    change({ stage })
    goToForm()
  }

  return (
    <div className="animate-fade-in pb-6">
      <ToolHeader
        title="AIプロデューサー"
        description="いまの段階と困りごとを選ぶと、次にやることが順番に出ます。"
      />
      <p className="mt-3 flex items-start gap-2 rounded-lg bg-muted px-3 py-2.5 text-[12.5px] leading-relaxed">
        <Ear className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <span>音は聴いていません。書いてもらった内容だけで見ています。</span>
      </p>

      <div className="mt-5 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div ref={formRef} className="min-w-0 scroll-mt-20">
          {restored && (
            <p className="mb-3 text-[12px] text-muted-foreground">
              {/* 保存できなかったことは、画面の帯が知らせる。ここでは重ねて言わず、事実と違う「残っています」だけをやめる */}
              前回の続きです。{!saveFailed && '書いた内容は、この端末の中にだけ残っています。'}
            </p>
          )}
          <InputForm
            input={form}
            errors={errors}
            hasResult={result !== null}
            onChange={change}
            onLoadSong={(next) => {
              setErrors([])
              setSaved({ form: next, seen: null, before: null, passed: {}, undo: [] })
            }}
            onRun={run}
            onClear={() => setAsking(true)}
          />
          {asking && (
            <div role="alert" className="mt-3 rounded-lg border border-border bg-card p-3">
              <p className="text-[12.5px]">入力と結果を消して、はじめからにします。曲一覧の曲は消えません。</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg border border-destructive/50 px-4 text-[12.5px] font-semibold text-destructive"
                  onClick={() => { clear(); setErrors([]); setAsking(false) }}
                >
                  消して、はじめから
                </button>
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg border border-border px-4 text-[12.5px] font-semibold"
                  onClick={() => setAsking(false)}
                >
                  やめる
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0">
          {result && seen ? (
            <ResultView
              headingRef={headingRef}
              input={seen} result={result} progress={progress} passed={saved.passed} stale={stale}
              undo={undo && !stale ? {
                label: undo.field === 'sunoPrompt' ? 'Sunoプロンプトを、直したものに入れ替えました。元の文に戻せます。' : '歌詞を、見出しを足したものに入れ替えました。元の歌詞に戻せます。',
                run: () => {
                  const back = { ...form, [undo.field]: undo.value }
                  setSaved((prev) => ({ ...prev, form: back, seen: back, before: null, undo: prev.undo.filter((u) => u !== undo) }))
                  reveal()
                },
              } : null}
              onPass={pass} onPick={pick}
              onUnpick={(field) => patchBoth(field === 'singer' ? { singer: '', quality: '' } : { [field]: '' })}
              onNear={chooseNear} onApply={apply} onRerun={run} onEdit={goToForm} onStage={changeStage}
            />
          ) : (
            <div className="hidden rounded-xl border border-dashed border-border p-6 text-[12.5px] leading-relaxed text-muted-foreground xl:block">
              ここに、次にやることが順番に出ます。
              <br />
              「まず、これ1つ」から始めて、終わったら次へ進めます。
            </div>
          )}
        </div>
      </div>

      <Link to="/tools" className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        制作ツールへ戻る
      </Link>
    </div>
  )
}
