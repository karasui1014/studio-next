import { useMemo, useState } from 'react'
import { Plus, Undo2, X } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { motifLabel, searchMotifs } from '../lib/motifPick'
import type { MvEvidence } from '../lib/types'
import { buttonClass, fieldClass, KIND_LABEL, Notice } from './common'

const KINDS = Object.keys(KIND_LABEL) as MvEvidence['kind'][]

/**
 * この曲から拾ったものの札。
 * 規則で拾っているので、取り違えることがある。違うものは外し、足りないものは足せるようにする。
 */
export function MotifTags({
  found, missing, guesses, off, onRemove, onRestore, onAdd, onWriteMore,
}: {
  found: MvEvidence[]
  missing: string[]
  /** 曲に書いていないので、仮に置いた場所や物 */
  guesses: MvEvidence[]
  /** 外したものの id */
  off: string[]
  onRemove: (item: MvEvidence) => void
  onRestore: (id: string) => void
  onAdd: (id: string) => void
  /** 説明の欄へ戻る */
  onWriteMore: () => void
}) {
  const [adding, setAdding] = useState(false)
  const [kind, setKind] = useState<MvEvidence['kind']>('place')
  const [word, setWord] = useState('')
  const used = useMemo(() => new Set([...found.map((f) => f.id), ...guesses.map((f) => f.id), ...off]), [found, guesses, off])
  const options = useMemo(() => (adding ? searchMotifs(word, kind, used) : []), [adding, word, kind, used])

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h3 className="text-[13.5px] font-bold">この曲から拾ったもの</h3>
      {found.length > 0 ? (
        <>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
            下の3案は、この言葉から組み立てています。違うものは×で外すと、すぐに案が変わります。
          </p>
          <ul className="mt-2.5 flex flex-wrap gap-2">
            {found.map((f) => {
              const typed = f.sourceLabel === '入力した条件' || f.sourceLabel === '直した内容'
              return (
                <li key={f.id} className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-muted/50 pl-3 text-[12.5px]">
                  <span className="mr-1.5 text-[10.5px] text-muted-foreground">{KIND_LABEL[f.kind]}</span>
                  <span className="font-semibold">{f.label}</span>
                  {typed ? (
                    // 入力欄に書いたものは、欄のほうを直してもらう（札だけ外すと、欄と食い違う）
                    <span className="px-3 text-[10.5px] text-muted-foreground">{f.sourceLabel === '直した内容' ? '直した話から' : '入力欄から'}</span>
                  ) : (
                    <button type="button" onClick={() => onRemove(f)} aria-label={`「${f.label}」を外す`} title={`${f.sourceLabel}の「${f.word}」から`}
                      className="grid h-11 w-10 place-items-center rounded-full text-muted-foreground hover:text-destructive">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <Notice tone="warn" className="mt-2.5">
          <p className="font-bold">場所・人・物を拾えませんでした</p>
          <p className="mt-1">
            下の3案は、ジャンルや感情から仮に組んだもので、ほかの曲でも同じような案になります。
            曲の説明に「だれが・どこで・何をする」を1文足すと、この曲だけの案に変わります。
          </p>
          <button type="button" className={cn(buttonClass, 'mt-2.5 bg-card')} onClick={onWriteMore}>曲の説明を書き足す</button>
        </Notice>
      )}

      {(guesses.length > 0 || (found.length > 0 && missing.length > 0)) && (
        <div className="mt-3 rounded-lg bg-muted/60 px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
          <p className="font-semibold text-foreground">仮に決めている所</p>
          {guesses.length > 0 && (
            <>
              <p className="mt-0.5">曲に書いていないので、仮に置いたものです。×を押すと、別のものに替わります。</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {guesses.map((f) => (
                  <li key={f.id} className="inline-flex min-h-[44px] items-center rounded-full border border-dashed border-border bg-card pl-3 text-[12.5px]">
                    <span className="mr-1.5 text-[10.5px]">{KIND_LABEL[f.kind]}</span>
                    <span className="font-semibold text-foreground">{f.label}</span>
                    <button type="button" onClick={() => onRemove(f)} aria-label={`仮の「${f.label}」を別のものに替える`}
                      className="grid h-11 w-10 place-items-center rounded-full hover:text-destructive">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {found.length > 0 && missing.length > 0 && <ul className="mt-2 space-y-0.5">{missing.map((m) => <li key={m}>・{m}</li>)}</ul>}
        </div>
      )}

      {off.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11.5px] text-muted-foreground">外したもの</span>
          {off.map((id) => (
            <button key={id} type="button" onClick={() => onRestore(id)} aria-label={`「${motifLabel(id)}」を戻す`}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-dashed border-border px-3 text-[12px] text-muted-foreground">
              <span className="line-through">{motifLabel(id)}</span><Undo2 className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      )}

      <button type="button" aria-expanded={adding} onClick={() => setAdding((v) => !v)} className={cn(buttonClass, 'mt-3')}>
        <Plus className="h-3.5 w-3.5" />場所や物を足す
      </button>

      {adding && (
        <div className="mt-3 rounded-lg border border-border p-3">
          <input className={fieldClass} value={word} onChange={(e) => setWord(e.target.value)} aria-label="足したい言葉" placeholder="足したい言葉（例：観覧車）" />
          {!word.trim() && (
            <div role="group" aria-label="種類" className="mt-2 flex flex-wrap gap-1.5">
              {KINDS.map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                  className={cn('min-h-[44px] rounded-full border px-3.5 text-[12px] font-semibold', kind === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground')}>
                  {KIND_LABEL[k]}
                </button>
              ))}
            </div>
          )}
          {options.length > 0 ? (
            <div className="mt-2.5 flex max-h-60 flex-wrap gap-1.5 overflow-y-auto">
              {options.map((m) => (
                <button key={m.id} type="button" onClick={() => { onAdd(m.id); setWord('') }}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-border px-3 text-[12.5px] hover:border-primary/40">
                  <Plus className="h-3 w-3 text-muted-foreground" />{m.ja}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground">
              「{word}」は手持ちの言葉にありませんでした。「くわしく伝える」の舞台や登場人物に書くと、そのまま使います。
            </p>
          )}
        </div>
      )}
    </div>
  )
}
