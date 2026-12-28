import { useState } from 'react'
import { Check } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { Field } from '../../ui'
import type { MvConsistency } from '../lib/types'
import { fieldClass, Fold, primaryClass } from './common'

type Key = Exclude<keyof MvConsistency, 'en' | 'stage' | 'other' | 'twin'>

const PEOPLE: [Key, string, string][] = [
  ['characters', '人物', '黒髪の少女'], ['ageRange', '年齢', '10代後半'], ['hair', '髪型', '肩までの黒髪、水色の髪どめ'],
  ['outfit', '服', '紺のセーラー服'], ['expression', '表情', '口数の少ない、おだやかな顔'],
]
const LOOK: [Key, string, string][] = [
  ['colors', '色', '夕焼けのオレンジと紺'], ['light', '光', '横からの弱い光'], ['texture', '画風', '手描きの2Dアニメ'],
  ['era', '時代', '昭和'], ['forbidden', '出さないもの', '涙、看板の文字'],
]

/**
 * 全部のカットに共通の設定。
 * 見た目を1か所で決めると、カットごとに別人・別の色になりにくい。
 */
export function ConsistencyPanel({
  value, hasPeople, onApply,
}: { value: MvConsistency; hasPeople: boolean; onApply: (c: MvConsistency) => void }) {
  const [form, setForm] = useState(value)
  const [source, setSource] = useState(value)
  const [applied, setApplied] = useState(false)
  // 「元に戻す」などで外から変わったら、欄もそれに合わせる
  if (source !== value) { setSource(value); setForm(value) }
  const fields = [...(hasPeople ? PEOPLE : []), ...LOOK]
  const changed = fields.some(([k]) => form[k] !== value[k]) || (form.other ?? '') !== (value.other ?? '')

  return (
    <Fold title="人物・色・画風の設定" note="ここを直すと、全部のカットと参照画像のプロンプトが変わります">
      <form onSubmit={(e) => { e.preventDefault(); onApply(form); setApplied(true) }}>
        {hasPeople && (
          <p className="mb-3 text-[12px] leading-relaxed text-muted-foreground">
            髪型・服・年齢を具体的に書くほど、カットごとに別人になりにくくなります。
            主役や舞台そのものを変えたいときは、「くわしく伝える」に書いて案を出し直してください。
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map(([k, label, placeholder]) => (
            <Field key={k} label={label}>
              <input name={`c-${k}`} className={fieldClass} maxLength={300} value={form[k]} placeholder={`例：${placeholder}`}
                onChange={(e) => { setApplied(false); setForm((f) => ({ ...f, [k]: e.target.value })) }} />
            </Field>
          ))}
          {hasPeople && value.other !== undefined && (
            <Field label="2人目の見た目">
              <input name="c-other" className={fieldClass} maxLength={300} value={form.other ?? ''} placeholder="例：短い金髪、赤い上着"
                onChange={(e) => { setApplied(false); setForm((f) => ({ ...f, other: e.target.value })) }} />
            </Field>
          )}
        </div>
        <div className="mt-3.5 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={!changed} className={cn(primaryClass, 'text-[13px]')}>全部のカットに反映する</button>
          <span aria-live="polite" className="text-[12px] text-emerald-600 dark:text-emerald-400">
            {applied && !changed && <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" />反映しました</span>}
          </span>
        </div>
      </form>
    </Fold>
  )
}
