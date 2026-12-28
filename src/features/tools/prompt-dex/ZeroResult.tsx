import { useMemo } from 'react'

import { adviseZero, asideText, parseKeyword } from './lib/search'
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
  const parsed = useMemo(() => parseKeyword(filters.keyword, entries), [filters.keyword, entries])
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

  const keyword = filters.keyword.trim()
  // 1つも読めなかったときの「使わなかった言葉」は、見出しと同じことの繰り返しになるので出さない
  const read = parsed.picked || parsed.excluded.length > 0
  const asides = asideText(parsed.asides.filter((a) => a.kind !== 'nosample' && (read || a.kind !== 'unused')))
  const saidName = parsed.asides.some((a) => a.kind === 'name')

  return (
    <div className="mt-4 space-y-3.5 rounded-xl border border-border bg-card p-4 text-[13px] leading-relaxed">
      <p className="font-bold">
        {advice.noSample.length > 0
          ? `${advice.noSample.map((w) => `「${w}」`).join('')}の見本は、まだありません。`
          : keyword ? `「${keyword}」に合うものは、見つかりませんでした。` : 'この条件に合うものは、見つかりませんでした。'}
      </p>
      {asides.length > 0 && (
        <ul aria-label="探し方の説明" className="space-y-1 text-[12px] text-muted-foreground">
          {asides.map((text) => <li key={text} className="break-words">{text}</li>)}
        </ul>
      )}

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
          <p>{advice.isNear ? '近い分野を見る' : 'ほかの分野から選ぶ'}</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {advice.genres.map((g) => <Pill key={g.name} onClick={() => only({ genre: g.name })}>{`${g.name}（${g.count}件）`}</Pill>)}
          </div>
        </div>
      )}

      <p className="text-[12px] text-muted-foreground">
        {!saidName && '歌手や曲の名前では見つかりません。'}
        「切ない」「夜」「ピアノ」のように、曲の感じを表す言葉で探してみてください。
      </p>
      <div className="flex flex-wrap gap-2">
        <ActionButton onClick={() => onReplace(createEmptyFilters())}>条件をクリア</ActionButton>
        <ActionButton onClick={onAdd}>自分のプロンプトを足す</ActionButton>
      </div>
    </div>
  )
}
