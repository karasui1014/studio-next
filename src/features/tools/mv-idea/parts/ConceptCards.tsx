import { cn } from '@/core/ui/cn'
import { BUDGET_META, DIFFICULTY_META, type MvConcept } from '../lib/types'
import { buttonClass, primaryClass } from './common'

/** 3案。まず題と一文、続けて「何が映るか」。手間の目安は下に小さく置く */
export function ConceptCards({
  concepts, selectedId, onOpen,
}: { concepts: MvConcept[]; selectedId: string | null; onOpen: (c: MvConcept) => void }) {
  return (
    <ul className="grid gap-3 lg:grid-cols-3">
      {concepts.map((c, i) => {
        const open = selectedId === c.id
        return (
          <li key={c.id} className={cn('flex flex-col rounded-xl border bg-card p-4', open ? 'border-primary' : 'border-border')}>
            <p className="text-[11px] font-semibold text-muted-foreground">案{i + 1}{c.approachLabel ? `・${c.approachLabel}` : ''}</p>
            <h3 className="mt-0.5 text-[15px] font-bold leading-snug">{c.conceptTitle}</h3>
            <p className="mt-1.5 text-[12.5px] leading-relaxed">{c.oneLiner}</p>
            <dl className="mt-3 flex-1 space-y-2 text-[12px] leading-relaxed">
              {([['はじまり', c.opening3s], ['サビ', c.chorusHighlight], ['おわり', c.ending]] as const).map(([label, text]) => (
                <div key={label}>
                  <dt className="font-semibold">{label}</dt>
                  <dd className="text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              手間：{DIFFICULTY_META[c.difficulty].label}／費用：{BUDGET_META[c.budgetTier].label}／目安：{c.timeEstimate}
            </p>
            <button type="button" onClick={() => onOpen(c)} className={cn(open ? buttonClass : primaryClass, 'mt-3 w-full text-[13px]')}>
              {open ? 'ショット表を見る' : 'この案でショット表を作る'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
