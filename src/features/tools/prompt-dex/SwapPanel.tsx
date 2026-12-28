import { Minus, Plus } from 'lucide-react'

import { inputClass } from '../ui'
import {
  BPM_MAX, BPM_MIN, isJapaneseStyle, SWAP_VOICE_LABELS, swapSources, swapTargets, swapVoices, type Swap, type Swapped,
} from './lib/swap'
import { vocalLabel, type PromptEntry } from './lib/types'
import { ActionButton, Pill } from './parts'

/** BPM・声・楽器を選び直す。文は、下の「スタイル」にそのまま反映される */
export function SwapPanel({
  entry, swap, swapped, onChange, onSave,
}: {
  entry: PromptEntry
  swap: Swap
  swapped: Swapped
  onChange: (swap: Swap) => void
  onSave: () => void
}) {
  const voices = swapVoices(entry)
  const sources = swapSources(entry)
  const targets = swapTargets(entry)
  const bpm = swap.bpm ?? entry.bpmNumber
  const from = swap.instrument ? swap.instrument.from : (sources[0]?.key ?? null)

  const setBpm = (n: number) => {
    const next = Math.min(BPM_MAX, Math.max(BPM_MIN, n))
    onChange({ ...swap, bpm: next === entry.bpmNumber ? undefined : next })
  }

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">
        選び直すと、下の文が変わります。もとの文はそのまま残ります。どんな音になるかは、Suno で聴いて確かめてください。
      </p>

      <div>
        <p className="font-semibold">速さ（BPM）</p>
        <div className="mt-1 flex items-center gap-2">
          <ActionButton aria-label="BPMを5下げる" className="w-11 px-0" onClick={() => setBpm((bpm ?? 100) - 5)}>
            <Minus className="h-4 w-4" />
          </ActionButton>
          <span aria-live="polite" className="min-w-[4.5rem] text-center text-[15px] font-bold">{bpm ?? '指定なし'}</span>
          <ActionButton aria-label="BPMを5上げる" className="w-11 px-0" onClick={() => setBpm((bpm ?? 100) + 5)}>
            <Plus className="h-4 w-4" />
          </ActionButton>
        </div>
      </div>

      {voices.length > 0 && (
        <div>
          <p className="font-semibold">声</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Pill on={!swap.voice} aria-pressed={!swap.voice} onClick={() => onChange({ ...swap, voice: undefined })}>
              {`そのまま${entry.vocal ? `（${vocalLabel(entry.vocal)}）` : ''}`}
            </Pill>
            {voices.map((v) => (
              <Pill key={v} on={swap.voice === v} aria-pressed={swap.voice === v} onClick={() => onChange({ ...swap, voice: v })}>
                {SWAP_VOICE_LABELS[v]}
              </Pill>
            ))}
          </div>
        </div>
      )}

      {isJapaneseStyle(entry) && (
        <p>声と楽器の入れ替えは、英語で書いたスタイルだけで使えます。日本語のものは「編集する」で直してください。</p>
      )}

      {targets.length > 0 && <div>
        <p className="font-semibold">楽器</p>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          <label className="min-w-0">
            <span className="text-[11.5px] text-muted-foreground">これを</span>
            <select
              className={`${inputClass} min-h-[44px]`}
              value={from ?? ''}
              onChange={(e) => {
                const next = e.target.value || null
                const to = swap.instrument?.to ?? ''
                onChange({ ...swap, instrument: { from: next, to: to === next ? '' : to } })
              }}
            >
              {sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              <option value="">入れ替えずに足す</option>
            </select>
          </label>
          <label className="min-w-0">
            <span className="text-[11.5px] text-muted-foreground">{from ? 'これに替える' : 'これを足す'}</span>
            <select
              className={`${inputClass} min-h-[44px]`}
              value={swap.instrument?.to ?? ''}
              onChange={(e) => onChange({ ...swap, instrument: { from, to: e.target.value } })}
            >
              <option value="">そのまま</option>
              {targets.filter((t) => t.key !== from).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
        </div>
      </div>}

      {swapped.changes.length > 0 && (
        <div className="rounded-lg bg-muted p-3">
          <p aria-live="polite" className="font-semibold">{`変えたところ：${swapped.changes.join('・')}`}</p>
          {swapped.notes.map((n) => <p key={n} className="mt-1 text-muted-foreground">{n}</p>)}
          <div className="mt-2 flex flex-wrap gap-2">
            <ActionButton tone="primary" onClick={onSave}>自分用に保存</ActionButton>
            <ActionButton className="bg-card" onClick={() => onChange({})}>元に戻す</ActionButton>
          </div>
        </div>
      )}
    </div>
  )
}
