import { useMemo } from 'react'
import { Undo2 } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { Field } from '../../ui'
import { fixFrom, storyForm } from '../lib/generate'
import type { StoryField, StoryFix } from '../lib/story/fix'
import { STORY_FIX_LENGTHS, type MvIdeaInput } from '../lib/types'
import { buttonClass, fieldClass, primaryClass } from './common'

const FIELDS: { key: StoryField; label: string; hint: string; example: string; long?: boolean }[] = [
  { key: 'hero', label: '主人公', hint: '', example: '例：女探偵' },
  { key: 'other', label: '相手', hint: 'いなければ、空のまま', example: '例：仮面の怪盗' },
  { key: 'place', label: '場所', hint: '', example: '例：水の都' },
  { key: 'core', label: '見せ場で起きること', hint: 'サビで見せる場面', example: '例：怪盗を追いかけて、屋根の上を走る', long: true },
  { key: 'end', label: '最後に起きること', hint: '決めていなければ、空のまま', example: '例：怪盗が、仮面を外す', long: true },
]

export interface FixDraft { now: Record<StoryField, string>; off: string[] }

/**
 * 読み取った話を、その場で直す欄。
 * 読み取った内容が入った状態で開くので、違う所だけを書きかえればよい。
 */
export function StoryFixForm({ input, draft, onDraft, onApply, onClose }: {
  input: MvIdeaInput
  /** 書きかけ。まだ触っていなければ null */
  draft: FixDraft | null
  onDraft: (next: FixDraft | null) => void
  onApply: (fix: StoryFix | undefined) => void
  onClose: () => void
}) {
  const form = useMemo(() => storyForm(input), [input])
  const { now, off } = draft ?? form
  const next = fixFrom(form, now, off)
  const used = fixFrom(form, form.now, form.off)
  const same = JSON.stringify(next) === JSON.stringify(used)
  const back = () => { if (used) onApply(undefined); else onDraft(null) }

  return (
    <form className="mt-3 space-y-3.5 border-t border-border pt-3.5" onSubmit={(e) => { e.preventDefault(); if (!same) onApply(next) }}>
      <p className="text-[12px] leading-relaxed text-muted-foreground">
        違う所だけ書きかえてください。空にすると「なし」になります。直すと、3案もショット表も、英語のプロンプトも、この内容で作り直します。
      </p>
      {FIELDS.map(({ key, label, hint, example, long }) => {
        const changed = now[key].trim() !== form.read[key].trim()
        const props = {
          name: `fix-${key}`, value: now[key], maxLength: STORY_FIX_LENGTHS[key], placeholder: example, className: fieldClass, autoComplete: 'off',
          onChange: (e: { target: { value: string } }) => onDraft({ now: { ...now, [key]: e.target.value }, off }),
        }
        return (
          <div key={key}>
            <Field label={label} hint={hint}>{long ? <textarea rows={2} {...props} /> : <input type="text" {...props} />}</Field>
            {changed && <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">読み取ったとき：{form.read[key] || 'なし'}</p>}
          </div>
        )
      })}
      {form.rest.length > 0 && (
        <fieldset>
          <legend className="text-[12.5px] font-semibold">ほかに読み取った場面<span className="ml-1.5 text-[11px] font-normal text-muted-foreground">違うものは、チェックを外す</span></legend>
          <div className="mt-1">
            {form.rest.map((t) => (
              <label key={t} className="flex min-h-[44px] items-center gap-2.5 text-[12.5px] leading-relaxed">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" checked={!off.includes(t)}
                  onChange={(e) => onDraft({ now, off: e.target.checked ? off.filter((x) => x !== t) : [...off, t] })} />
                <span className="min-w-0">{t}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="submit" className={primaryClass} disabled={same}>この内容で作り直す</button>
        {(used || !same) && <button type="button" className={buttonClass} onClick={back}><Undo2 className="h-3.5 w-3.5" />元の読み取りに戻す</button>}
        <button type="button" className={cn(buttonClass, 'border-transparent')} onClick={onClose}>とじる</button>
      </div>
    </form>
  )
}
