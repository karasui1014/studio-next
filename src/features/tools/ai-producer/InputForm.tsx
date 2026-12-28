import { useState, type ReactNode } from 'react'
import { Check, ChevronDown, Sparkles } from 'lucide-react'

import { DESTINATIONS, OWN_PARTS, SONG_VERSIONS } from '@/core/facts/release'
import { SUNO_LIMITS } from '@/core/facts/suno'
import type { Song } from '@/core/storage/songs'
import { cn } from '@/core/ui/cn'
import { SongBar } from '../songLink'
import { Field, inputClass } from '../ui'
import { COMMON_TROUBLES, TROUBLES } from './lib/fixRoutes'
import { EXAMPLES, hasWriting, inputFromSong, sameAsSong } from './lib/saved'
import { STAGES, SUNO_PLANS, type ProducerInput, type Stage } from './lib/types'
import { SINGERS, VOICE_QUALITIES } from './lib/vocab'

interface Option { id: string; label: string }

/** 押すと付いたり消えたりする札。複数選べるもの・1つだけのものの両方に使う */
function Chips({
  label, hint, options, selected, onToggle, common, moreLabel,
}: {
  label: string
  hint?: string
  options: readonly Option[]
  selected: readonly string[]
  onToggle: (id: string) => void
  /** 札が多いときに、はじめから見せるもの。選んだ札は、ここに無くても見せる */
  common?: readonly string[]
  moreLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const shown = common && !open ? options.filter((o) => common.includes(o.id) || selected.includes(o.id)) : options
  const hidden = options.length - shown.length
  return (
    <fieldset>
      <legend className="text-[12.5px] font-semibold">
        {label}
        {hint && <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">{hint}</span>}
      </legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {shown.map((o) => {
          const on = selected.includes(o.id)
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(o.id)}
              className={cn(
                'inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-left text-[12.5px] transition-colors',
                // 選んだ印は枠とチェックで見せる。文字まで主役の色にすると、暗い配色で読みにくい
                on ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:border-primary/40',
              )}
            >
              {on && <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />}
              {o.label}
            </button>
          )
        })}
        {common && (open || hidden > 0) && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="inline-flex min-h-[44px] items-center gap-1 px-2 text-[12.5px] font-semibold underline underline-offset-2"
          >
            {open ? 'よくあるものだけにする' : `${moreLabel ?? 'ほかも見る'}（${hidden}個）`}
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
          </button>
        )}
      </div>
    </fieldset>
  )
}

/** 段階ごとに、はじめから見せる欄。ほかは「くわしく伝える」に畳む */
type FieldId =
  | 'title' | 'aim' | 'prompt' | 'lyrics' | 'troubles' | 'note' | 'destinations' | 'plan' | 'version' | 'own'
  | 'keep' | 'audience' | 'genre' | 'voice'

const MAIN: Record<Stage, FieldId[]> = {
  make: ['aim', 'prompt', 'lyrics'],
  fix: ['troubles', 'note', 'plan', 'keep', 'prompt', 'lyrics'],
  release: ['destinations', 'version', 'own', 'plan'],
}
const ORDER: FieldId[] = [
  'title', 'aim', 'troubles', 'note', 'genre', 'voice', 'keep', 'audience', 'destinations', 'plan', 'prompt', 'lyrics',
]
const FIELD_KEYS: Record<FieldId, (keyof ProducerInput)[]> = {
  title: ['title'], aim: ['aim'], prompt: ['sunoPrompt'], lyrics: ['lyrics'], troubles: ['troubles'], note: ['note'],
  destinations: ['destinations'], plan: ['plan'], version: ['version'], own: ['ownParts'],
  keep: ['keep'], audience: ['audience'], genre: ['genre', 'mood', 'bpm', 'duration'], voice: ['singer', 'quality'],
}

const filled = (input: ProducerInput, id: FieldId) =>
  FIELD_KEYS[id].some((k) => {
    const v = input[k]
    return Array.isArray(v) ? v.length > 0 : Boolean(v && String(v).trim())
  })

export function InputForm({
  input, errors, hasResult, onChange, onLoadSong, onRun, onClear,
}: {
  input: ProducerInput
  errors: string[]
  hasResult: boolean
  onChange: (patch: Partial<ProducerInput>) => void
  onLoadSong: (next: ProducerInput) => void
  onRun: () => void
  onClear: () => void
}) {
  const { stage } = input
  const toggle = (key: 'troubles' | 'destinations', id: string) => {
    const list = input[key]
    onChange({ [key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] })
  }
  const toggleOwn = (id: string) => {
    // 「どれもしていない」と、ほかの答えは同時に選べない
    const rest = input.ownParts.filter((x) => x !== id && x !== 'none')
    onChange({ ownParts: input.ownParts.includes(id) ? rest : id === 'none' ? ['none'] : [...rest, id] })
  }

  const text = (key: 'title' | 'keep' | 'audience' | 'genre' | 'mood' | 'bpm' | 'duration', placeholder: string) => (
    <input
      className={cn(inputClass, 'min-h-[44px]')} value={input[key]} placeholder={placeholder}
      onChange={(e) => onChange({ [key]: e.target.value })}
    />
  )

  const fields: Record<FieldId, ReactNode> = {
    title: <Field label="曲名">{text('title', '例：終電のホーム')}</Field>,
    aim: (
      <Field label="狙い" hint="どんな曲にしたいか。ふだんの言葉で">
        <textarea
          className={cn(inputClass, 'min-h-[88px]')} value={input.aim}
          placeholder="例：夜のドライブで流す、少し切ない曲。女性の声で、ピアノを入れたい"
          onChange={(e) => onChange({ aim: e.target.value })}
        />
      </Field>
    ),
    prompt: (
      <Field label="Sunoプロンプト" hint="スタイル欄に入れるもの。日本語でも読めます">
        <textarea
          className={cn(inputClass, 'min-h-[88px]')} value={input.sunoPrompt}
          placeholder="例：city pop, nostalgic, female vocals, 104 BPM"
          onChange={(e) => onChange({ sunoPrompt: e.target.value })}
        />
        <span className={cn('mt-1 block text-right text-[11px]', input.sunoPrompt.length > SUNO_LIMITS.style ? 'text-destructive' : 'text-muted-foreground')}>
          {input.sunoPrompt.length.toLocaleString()}／目安 {SUNO_LIMITS.style.toLocaleString()}字
        </span>
      </Field>
    ),
    lyrics: (
      <Field label="歌詞" hint="[Verse] などの見出しは、あってもなくても">
        <textarea
          className={cn(inputClass, 'min-h-[140px]')} value={input.lyrics}
          placeholder="ここに貼ってください"
          onChange={(e) => onChange({ lyrics: e.target.value })}
        />
      </Field>
    ),
    troubles: (
      <Chips
        label={stage === 'make' ? '前に困ったこと' : '困りごと'} hint="いくつでも"
        options={TROUBLES} selected={input.troubles} onToggle={(id) => toggle('troubles', id)}
        common={COMMON_TROUBLES} moreLabel="ほかの困りごとも見る"
      />
    ),
    note: (
      <Field label="ほかに気になること" hint="札に無いものは、ここに">
        <textarea
          className={cn(inputClass, 'min-h-[64px]')} value={input.note}
          placeholder="例：2番の「今日」が「こんにち」と歌われる"
          onChange={(e) => onChange({ note: e.target.value })}
        />
      </Field>
    ),
    keep: <Field label="変えたくない所" hint="書くと、残しやすい直し方を先に出します">{text('keep', '例：1番のメロディ、手拍子')}</Field>,
    audience: <Field label="聴いてほしい人・場面">{text('audience', '例：通勤中の会社員')}</Field>,
    destinations: (
      <Chips
        label="公開先" hint="いくつでも" options={DESTINATIONS}
        selected={input.destinations} onToggle={(id) => toggle('destinations', id)}
      />
    ),
    plan: (
      <Chips
        label={stage === 'release' ? 'ダウンロードしたときの Suno のプラン' : '使っている Suno のプラン'}
        hint={stage === 'release' ? '商用に使えるかが変わります' : '使えない直し方を外します'} options={SUNO_PLANS} selected={[input.plan]}
        onToggle={(id) => onChange({ plan: input.plan === id ? '' : (id as ProducerInput['plan']) })}
      />
    ),
    version: (
      <Chips
        label="作った Suno の版" hint="曲の画面に出ています" options={SONG_VERSIONS} selected={[input.version]}
        onToggle={(id) => onChange({ version: input.version === id ? '' : id })}
      />
    ),
    own: <Chips label="自分で作った部分" hint="いくつでも" options={OWN_PARTS} selected={input.ownParts} onToggle={toggleOwn} />,
    genre: (
      <div className="grid grid-cols-2 gap-3">
        <Field label="ジャンル">{text('genre', '例：シティポップ')}</Field>
        <Field label="雰囲気">{text('mood', '例：切ない')}</Field>
        <Field label="BPM" hint="速さ">{text('bpm', '例：104')}</Field>
        <Field label="長さ">{text('duration', '例：3分半')}</Field>
      </div>
    ),
    voice: (
      <div className="grid grid-cols-2 gap-3">
        <Field label="声">
          <select className={cn(inputClass, 'min-h-[44px]')} value={input.singer} onChange={(e) => onChange({ singer: e.target.value })}>
            <option value="">決めていない</option>
            {SINGERS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="声の感じ">
          <select
            className={cn(inputClass, 'min-h-[44px] disabled:opacity-50')} value={input.quality}
            disabled={!input.singer || input.singer === 'inst'} onChange={(e) => onChange({ quality: e.target.value })}
          >
            <option value="">決めていない</option>
            {VOICE_QUALITIES.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
          </select>
        </Field>
      </div>
    ),
  }

  const main: FieldId[] = stage ? [...MAIN[stage]] : []
  // 「雰囲気が違う」を直すには、どんな雰囲気にしたいかが要る
  if (stage === 'fix' && input.troubles.includes('vibe')) main.splice(1, 0, 'aim')
  const more = stage ? ORDER.filter((id) => !main.includes(id)) : []
  const moreCount = more.filter((id) => filled(input, id)).length
  const empty = !hasWriting(input) && input.troubles.length === 0 && input.destinations.length === 0

  return (
    <div className="space-y-4">
      <section aria-labelledby="producer-stage">
        <h2 id="producer-stage" className="text-[14px] font-bold">1. いまは、どの段階ですか？</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
          {STAGES.map((s) => {
            const on = stage === s.id
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ stage: s.id })}
                className={cn(
                  'flex min-h-[56px] items-start gap-2.5 rounded-xl border p-3 text-left transition-colors',
                  on ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/40',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                    on ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                  )}
                >
                  {on && <Check className="h-3 w-3" />}
                </span>
                <span>
                  <span className="block text-[13.5px] font-bold">{s.label}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted-foreground">{s.note}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <SongBar
        songId={input.songId}
        hasContent={hasWriting(input)}
        isSame={(song: Song) => sameAsSong(song, input)}
        onLoad={(song: Song) => onLoadSong(inputFromSong(song, input))}
      />

      {stage && (
        <section aria-labelledby="producer-about" className="space-y-4 rounded-xl border border-border bg-card p-4">
          <div>
            <h2 id="producer-about" className="text-[14px] font-bold">2. 曲のことを教えてください</h2>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
              {stage === 'make' && '狙い・Sunoプロンプト・歌詞のうち、どれか1つだけでも始められます。'}
              {stage === 'fix' && '困りごとを1つ選ぶだけでも始められます。'}
              {stage === 'release' && '公開先を1つ選ぶだけでも始められます。'}
            </p>
            {empty && (
              <button
                type="button"
                onClick={() => onChange(EXAMPLES[stage])}
                className="mt-1 min-h-[44px] text-[12.5px] font-semibold text-primary underline underline-offset-2"
              >
                見本を入れて試してみる
              </button>
            )}
          </div>

          {main.map((id) => <div key={id}>{fields[id]}</div>)}

          <details className="group rounded-lg border border-border">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-3 text-[12.5px] font-semibold [&::-webkit-details-marker]:hidden">
              <span>
                くわしく伝える（任意）
                {moreCount > 0 && <span className="ml-1.5 font-normal text-primary">{moreCount}か所 入力あり</span>}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="space-y-4 border-t border-border p-3">
              {more.map((id) => <div key={id}>{fields[id]}</div>)}
            </div>
          </details>
        </section>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="rounded-lg bg-destructive/10 p-3 text-[12.5px] leading-relaxed text-destructive">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}

      {stage && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRun}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-[14px] font-bold text-primary-foreground transition-opacity hover:brightness-110"
          >
            <Sparkles className="h-4 w-4" aria-hidden />
            {hasResult ? 'もう一度見る' : '次にやることを見る'}
          </button>
          {!empty && (
            <button
              type="button"
              onClick={onClear}
              className="min-h-[44px] px-2 text-[12px] text-muted-foreground underline underline-offset-2"
            >
              入力を空にする
            </button>
          )}
        </div>
      )}
    </div>
  )
}
