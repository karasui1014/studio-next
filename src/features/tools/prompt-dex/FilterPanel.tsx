import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { inputClass } from '../ui'
import { exampleWords, SEARCH_EXAMPLE } from './lib/examples'
import {
  asideText, displayTerm, facetCounts, FILTER_NAMES, parseKeyword, type CountedOption, type FacetKey,
} from './lib/search'
import {
  bpmBandLabel, SORT_LABELS, wordLabel, type PromptEntry, type PromptFilters, type SortKey,
} from './lib/types'
import { activeFilterKeys } from './lib/urlState'
import { ActionButton, Pill } from './parts'

const FACETS: { key: FacetKey; label: string }[] = [
  { key: 'genre', label: 'ジャンル' },
  { key: 'emotion', label: '気分' },
  { key: 'use', label: '用途' },
  { key: 'vocal', label: '声' },
  { key: 'bpm', label: '速さ（BPM）' },
]

const selectClass =
  'mt-0.5 min-h-[44px] w-full rounded-lg border border-border bg-card px-2 text-[13px] outline-none focus:border-primary'

/** 画面に出す名前。中の値（female など）は見せない */
function valueLabel(key: string, value: string): string {
  return key === 'bpm' ? bpmBandLabel(value) : wordLabel(value)
}

function FacetSelect({ facet, value, options, onChange }: {
  facet: { key: FacetKey; label: string }
  value: string
  options: CountedOption[]
  onChange: (v: string) => void
}) {
  return (
    <label className="min-w-0">
      <span className="block text-[11.5px] font-semibold text-muted-foreground">{facet.label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        <option value="">すべて</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{`${valueLabel(facet.key, o.value)}（${o.count}件）`}</option>
        ))}
      </select>
    </label>
  )
}

/** 検索欄と絞り込み。スマホでは検索・★・自分用だけを出し、ほかは畳んでおく */
export function FilterPanel({
  entries, filters, sort, count, isFavorite, onChange, onSort, onClear, children,
}: {
  entries: PromptEntry[]
  filters: PromptFilters
  sort: SortKey
  count: number
  isFavorite: (id: string) => boolean
  onChange: (patch: Partial<PromptFilters>) => void
  onSort: (sort: SortKey) => void
  onClear: () => void
  /** 件数の横に置くボタン */
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [words] = useState(() => exampleWords(new Date().getMonth() + 1))
  const mine = entries.filter((e) => e.source !== 'builtin').length

  const facets = useMemo(
    () => FACETS.map((facet) => ({ facet, options: facetCounts(entries, filters, facet.key, isFavorite) })),
    [entries, filters, isFavorite],
  )
  const parsed = useMemo(() => parseKeyword(filters.keyword, entries), [filters.keyword, entries])

  // 0件のときは、下の「見つかりませんでした」の欄がまとめて伝える
  const asides = count > 0 ? asideText(parsed.asides) : []

  const active = activeFilterKeys(filters)
  // ★だけ・自分用だけは、上のボタンの色で分かるので札にしない
  const chips = active.filter((k) => k !== 'keyword' && k !== 'favoritesOnly' && !(k === 'owner' && filters.owner === 'mine'))

  return (
    <section aria-label="プロンプトを探す" className="rounded-xl border border-border bg-card p-3.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={filters.keyword}
          maxLength={200}
          enterKeyHint="search"
          onChange={(e) => onChange({ keyword: e.target.value })}
          // スマホの「検索」を押したら、キーボードを閉じて結果が見えるようにする（変換の確定では閉じない）
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
          aria-label="思いついた言葉で探す"
          placeholder={`例：${SEARCH_EXAMPLE}`}
          className={cn(inputClass, 'min-h-[44px] pl-9 text-[16px] sm:text-[14px]')}
        />
      </div>

      {active.length === 0 && (
        <div className="-mx-3.5 mt-2.5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {words.map((w) => (
            <Pill key={w} className="shrink-0" onClick={() => onChange({ keyword: w })}>{w}</Pill>
          ))}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Pill
          on={filters.favoritesOnly}
          aria-pressed={filters.favoritesOnly}
          onClick={() => onChange({ favoritesOnly: !filters.favoritesOnly })}
        >
          ★だけ
        </Pill>
        <Pill
          on={filters.owner === 'mine'}
          aria-pressed={filters.owner === 'mine'}
          onClick={() => onChange({ owner: filters.owner === 'mine' ? '' : 'mine' })}
        >
          {`自分用（${mine}）`}
        </Pill>
        <ActionButton className="rounded-full sm:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>
          {`しぼりこむ${chips.length > 0 ? `（${chips.length}）` : ''}`}
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
        </ActionButton>
      </div>

      <div className={cn('mt-3 grid-cols-2 gap-2.5 sm:grid sm:grid-cols-3 xl:grid-cols-6', open ? 'grid' : 'hidden')}>
        {facets.map(({ facet, options }) => (
          <FacetSelect
            key={facet.key}
            facet={facet}
            value={filters[facet.key]}
            options={options}
            onChange={(v) => onChange({ [facet.key]: v })}
          />
        ))}
        <label className="min-w-0">
          <span className="block text-[11.5px] font-semibold text-muted-foreground">並び順</span>
          <select value={sort} onChange={(e) => onSort(e.target.value as SortKey)} className={selectClass}>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => <option key={k} value={k}>{SORT_LABELS[k]}</option>)}
          </select>
        </label>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="mr-auto text-[12.5px]">
          <span className="font-bold">{`${count}件`}</span>
          {parsed.picked && (
            <span className="ml-2 text-muted-foreground">
              {`${parsed.terms.map((t) => `「${displayTerm(t, filters.keyword)}」`).join('')}で探しました`}
            </span>
          )}
        </p>
        {chips.map((k) => (
          <Pill key={k} on aria-label={`${FILTER_NAMES[k] ?? k}の条件を外す`} onClick={() => onChange({ [k]: '' })}>
            {k === 'owner' ? '見本だけ' : valueLabel(k, String(filters[k]))}
            <X className="h-3.5 w-3.5" />
          </Pill>
        ))}
        {active.length > 0 && <Pill onClick={onClear}>条件をクリア</Pill>}
        {children}
      </div>

      {asides.length > 0 && (
        <ul aria-label="探し方の説明" className="mt-2 space-y-1 text-[12px] leading-relaxed text-muted-foreground">
          {asides.map((text) => <li key={text} className="break-words">{text}</li>)}
        </ul>
      )}
    </section>
  )
}
