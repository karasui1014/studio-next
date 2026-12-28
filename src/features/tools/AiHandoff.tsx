import { useId, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ExternalLink } from 'lucide-react'

import { AI_CHATS } from '@/core/facts/aiChats'
import { CopyButton, inputClass } from './ui'

/** 返事の中で見つかった、取り込めるもの1つ */
export interface ReplyFound {
  /** 何が見つかったか（「直した歌詞」など） */
  label: string
  /** 入れる前に見せる中身 */
  preview: string
  /** 気をつけること（文字数が多いなど） */
  note?: string
  button: string
  /** 入れる。返す文は、そのあと画面に出す。「元に戻す」は、それぞれの画面にもとからあるものを使う */
  apply: () => string
}

export interface ReplySpec {
  /** 戻すと何が起きるか */
  about: string
  read: (text: string) => ReplyFound[]
}

const step = 'grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-[12px] font-bold text-primary'
const button = 'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-[12.5px] font-semibold transition-colors hover:border-primary/40'

/**
 * ほかのAI（ChatGPT など）と一緒に使うための、3つの手順。
 * ①文をコピー → ②AIを開いて貼る → ③返事を貼って、ツールに戻す
 *
 * このツールからは何も送らない。外へ出るのは、本人が自分で貼ったときだけ。
 */
export function AiHandoff({ title = 'ほかのAIと一緒に使う', plain, about, text, copyLabel = 'AIに渡す文をコピー', caution, children, reply }: {
  title?: string
  /** すでに枠と題のある所に入れるとき。枠が重なって狭くなるので、付けない */
  plain?: boolean
  about: ReactNode
  text: string
  copyLabel?: string
  /** 文に何が入っているか（歌詞の全文など） */
  caution: string
  /** 文を作る前に選ぶもの */
  children?: ReactNode
  reply?: ReplySpec
}) {
  const id = useId()
  const [pasted, setPasted] = useState('')
  const [done, setDone] = useState('')
  const found = reply && pasted.trim() ? reply.read(pasted) : []

  return (
    <section aria-label={title} className={plain ? undefined : 'rounded-xl border border-border bg-card p-4'}>
      {!plain && <h3 className="text-[14px] font-bold">{title}</h3>}
      <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{about}</p>
      {children && <div className="mt-2.5">{children}</div>}

      <ol className="mt-3 space-y-3.5">
        <li className="flex gap-2.5">
          <span className={step} aria-hidden>1</span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold leading-6">文をコピーする</p>
            <div className="mt-1.5"><CopyButton text={text} label={copyLabel} /></div>
            <details className="group mt-2 rounded-lg border border-border">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3 text-[12.5px] font-semibold [&::-webkit-details-marker]:hidden">
                中身を見る
                <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="max-h-80 select-text overflow-y-auto whitespace-pre-wrap break-words border-t border-border p-3 text-[12px] leading-relaxed">{text}</p>
            </details>
          </div>
        </li>
        <li className="flex gap-2.5">
          <span className={step} aria-hidden>2</span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold leading-6">AIを開いて、貼る</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {AI_CHATS.map((c) => (
                <a key={c.id} href={c.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className={button}>
                  {c.name}を開く<ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              ))}
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{caution}貼った文は、そのAIの会社に送られます。ここから勝手に送ることはありません。</p>
          </div>
        </li>
        {reply && (
          <li className="flex gap-2.5">
            <span className={step} aria-hidden>3</span>
            <div className="min-w-0 flex-1">
              <label htmlFor={`${id}-reply`} className="text-[12.5px] font-semibold leading-6">AIの返事を貼って、ここに戻す</label>
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">{reply.about}</p>
              <textarea
                id={`${id}-reply`} rows={3} className={`${inputClass} mt-1.5`} value={pasted}
                placeholder="返事を、そのまま全部貼ってください（説明が混ざっていても大丈夫です）"
                onChange={(e) => { setPasted(e.target.value); setDone('') }}
              />
              {pasted.trim() && !done && found.length === 0 && (
                <p role="status" className="mt-1.5 rounded-lg bg-muted px-3 py-2 text-[12px] leading-relaxed">
                  取り込める所が見つかりませんでした。AIに「最初に頼んだ形（===で囲む形）で、もう一度書いて」と頼んで、その返事を貼ってください。
                </p>
              )}
              {!done && found.map((f) => (
                <div key={f.label} className="mt-2 rounded-lg border border-primary/30 bg-primary/[0.04] p-3">
                  <p className="text-[12.5px] font-semibold">{f.label}が見つかりました</p>
                  <p className="mt-1.5 max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-[12.5px] leading-relaxed">{f.preview}</p>
                  {f.note && <p className="mt-1.5 text-[11.5px] leading-relaxed text-amber-700 dark:text-amber-400">{f.note}</p>}
                  <button type="button" className={`${button} mt-2`} onClick={() => { setDone(f.apply()); setPasted('') }}>{f.button}</button>
                </div>
              ))}
              {done && (
                <p role="status" className="mt-2 flex items-start gap-1.5 text-[12.5px] leading-relaxed text-emerald-700 dark:text-emerald-400">
                  <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{done}
                </p>
              )}
            </div>
          </li>
        )}
      </ol>
    </section>
  )
}
