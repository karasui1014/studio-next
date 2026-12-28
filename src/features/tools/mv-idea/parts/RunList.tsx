import { FolderOpen, Trash2 } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { formatJst } from '../lib/export'
import { MAX_RUNS, oldEditedRuns, type MvRunSummary } from '../lib/runs'
import { accentText, buttonClass, Fold, Notice } from './common'

/** 前に作った企画。続きから開ける・消せる */
export function RunList({
  runs, currentId, onOpen, onDelete,
}: { runs: MvRunSummary[]; currentId: string | null; onOpen: (id: string) => void; onDelete: (run: MvRunSummary) => void }) {
  if (runs.length === 0) return null
  const old = oldEditedRuns(runs)
  return (
    <div className="space-y-2.5">
      {old.length > 0 && (
        <Notice tone="warn">
          <p className="font-bold">直した企画が{runs.filter((r) => r.edited).length}件あります</p>
          <p className="mt-1">直した企画は、自動では消しません。増えすぎると端末の空きが足りなくなるので、いらないものを選んで消してください。残したいものは、開いて「ファイルに残す」で書き出せます。</p>
          <ul className="mt-2 space-y-2">
            {old.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 basis-40 font-semibold">{r.songTitle ? `${r.songTitle}：` : ''}{r.conceptTitle}</span>
                {r.id !== currentId && <button type="button" className={cn(buttonClass, 'bg-card')} onClick={() => onOpen(r.id)}>開いて書き出す</button>}
                <button type="button" className={cn(buttonClass, 'bg-card')} onClick={() => onDelete(r)}>消す</button>
              </li>
            ))}
          </ul>
        </Notice>
      )}
      <Fold title={`前に作った企画（${runs.length}件）`} note="この端末に自動で残ります。続きから開けます">
        <ul className="divide-y divide-border">
          {runs.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-snug">{r.conceptTitle}</p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  {r.unsaved && <span className="font-semibold text-amber-700 dark:text-amber-400">未保存・</span>}{r.songTitle || '曲名なし'}・{r.cuts > 0 ? `ショット表 ${r.cuts}カット${r.edited ? '（直しあり）' : ''}` : '3案まで'}・{formatJst(r.updatedAt).replace('（日本時間）', '')}
                </p>
              </div>
              {r.id === currentId ? (
                <span className={cn('shrink-0 text-[11.5px] font-semibold', accentText)}>表示中</span>
              ) : (
                <button type="button" className={cn(buttonClass, 'shrink-0')} onClick={() => onOpen(r.id)}><FolderOpen className="h-3.5 w-3.5" />開く</button>
              )}
              <button type="button" className={cn(buttonClass, 'w-11 shrink-0 px-0')} onClick={() => onDelete(r)} aria-label={`「${r.conceptTitle}」を消す`}><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          {MAX_RUNS}件を超えると、手で直していない古い企画から外れます。直した企画は、自動では消えません。
        </p>
      </Fold>
    </div>
  )
}
