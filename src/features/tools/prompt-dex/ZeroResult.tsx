import { useMemo } from 'react'

import { adviseZero } from './lib/search'
import type { PromptEntry, PromptFilters } from './lib/types'
import { createEmptyFilters } from './lib/types'
import { ActionButton, Pill } from './parts'

/** 何も見つからなかったとき。ここで行き止まりにせず、押せば必ず何か出る次の一手を並べる */
export function ZeroResult({
  entries, filters, isFavorite, onChange, onReplace, onAdd,
}: {
  entries: PromptEntry[]
  filters: PromptFilters
  isFavorite: (id: string) => boolean
  onChange: (patch: Partial<PromptFilters>) => void
  /** いまの条件を全部捨てて、これだけにする */
  onReplace: (filters: PromptFilters) => void
  onAdd: () => void
}) {
  const advice = useMemo(() => adviseZero(entries, filters, isFavorite), [entries, filters, isFavorite])
  const only = (patch: Partial<PromptFilters>) => onReplace({ ...createEmptyFilters(), ...patch })

  const noMine = filters.owner === 'mine' && !entries.some((e) => e.source !== 'builtin')
  const noFavorite = filters.favoritesOnly && !entries.some((e) => isFavorite(e.id))
  if (noMine || noFavorite) {
    return (
      <div className="mt-4 rounded-xl border border-border bg-card p-4 text-[13px] leading-relaxed">
        <p className="font-bold">{noMine ? '自分用のプロンプトは、まだありません。' : '★を付けたプロンプトは、まだありません。'}</p>
        <p className="mt-1 text-muted-foreground">
          {noMine
            ? '自分で書いたものを足すか、見本の「くわしく」から「写して自分用に直す」を押すと、ここに貯まります。'
            : '気に入ったものの右上の★を押すと、ここに集まります。'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {noMine && <ActionButton tone="primary" onClick={onAdd}>自分のプロンプトを足す</ActionButton>}
          <ActionButton onClick={() => onReplace(createEmptyFilters())}>見本を全部見る</ActionButton>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-4 space-y-3.5 rounded-xl border border-border bg-card p-4 text-[13px] leading-relaxed">
      <p className="font-bold">
        {filters.keyword.trim() ? `「${filters.keyword.trim()}」に合うものは、見つかりませんでした。` : 'この条件に合うものは、見つかりませんでした。'}
      </p>

      {advice.didYouMean.length > 0 && (
        <div>
          <p>もしかして</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {advice.didYouMean.map((w) => <Pill key={w} onClick={() => only({ keyword: w })}>{w}</Pill>)}
          </div>
        </div>
      )}

      {advice.relax.length > 0 && (
        <div>
          <p>条件をゆるめる</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {advice.relax.map((r) => (
              <Pill key={r.label} className="py-1.5 text-left" onClick={() => onChange(r.patch)}>{`${r.label}（${r.count}件）`}</Pill>
            ))}
          </div>
        </div>
      )}

      {advice.genres.length > 0 && (
        <div>
          <p>近い分野を見る</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {advice.genres.map((g) => <Pill key={g.name} onClick={() => only({ genre: g.name })}>{`${g.name}（${g.count}件）`}</Pill>)}
          </div>
        </div>
      )}

      <p className="text-[12px] text-muted-foreground">
        歌手や曲の名前では見つかりません。「切ない」「夜」「ピアノ」のように、曲の感じを表す言葉で探してみてください。
      </p>
      <div className="flex flex-wrap gap-2">
        <ActionButton onClick={() => onReplace(createEmptyFilters())}>条件をクリア</ActionButton>
        <ActionButton onClick={onAdd}>自分のプロンプトを足す</ActionButton>
      </div>
    </div>
  )
}
