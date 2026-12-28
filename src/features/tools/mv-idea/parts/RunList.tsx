import { FolderOpen, Trash2 } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { formatJst } from '../lib/export'
import { MAX_RUNS, type MvRunSummary } from '../lib/runs'
import { buttonClass, Fold } from './common'

/** 前に作った企画。続きから開ける・消せる */
export function RunList({
  runs, currentId, onOpen, onDelete,
}: { runs: MvRunSummary[]; currentId: string | null; onOpen: (id: string) => void; onDelete: (run: MvRunSummary) => void }) {
  if (runs.length === 0) return null
  return (
    <Fold title={`前に作った企画（${runs.length}件）`} note="この端末に自動で残ります。続きから開けます">
      <ul className="divide-y divide-border">
        {runs.map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold leading-snug">{r.conceptTitle}</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                {r.songTitle || '曲名なし'}・{r.cuts > 0 ? `ショット表 ${r.cuts}カット${r.edited ? '（直しあり）' : ''}` : '3案まで'}・{formatJst(r.updatedAt).replace('（日本時間）', '')}
              </p>
            </div>
            {r.id === currentId ? (
              <span className="shrink-0 text-[11.5px] font-semibold text-primary">表示中</span>
            ) : (
              <button type="button" className={cn(buttonClass, 'shrink-0')} onClick={() => onOpen(r.id)}><FolderOpen className="h-3.5 w-3.5" />開く</button>
            )}
            <button type="button" className={cn(buttonClass, 'w-11 shrink-0 px-0')} onClick={() => onDelete(r)} aria-label={`「${r.conceptTitle}」を消す`}><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
        残るのは新しい{MAX_RUNS}件までです。長く残したい企画は、書き出すか、曲に保存してください。
      </p>
    </Fold>
  )
}
