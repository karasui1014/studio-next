import { useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Star } from 'lucide-react'

import { SUNO_LIMITS } from '@/core/facts/suno'
import { recordActivity } from '@/core/storage/activity'
import { cn } from '@/core/ui/cn'
import { AiHandoff } from '../AiHandoff'
import { SaveToSong } from '../songLink'
import { CopyButton, inputClass } from '../ui'
import { consultText, readStyleReply, type StyleReply } from './lib/consult'
import { markChanges } from './lib/marks'
import { relatedEntries } from './lib/search'
import { settingsLines } from './lib/settings'
import { applySwap, type Swap, type Swapped } from './lib/swap'
import { recallSwap, rememberSwap } from './lib/swapMemory'
import { UNSORTED_GENRE, verificationLabel, vocalLabel, wordLabel, type PromptEntry } from './lib/types'
import { ActionButton, Fold, Pill, Tag } from './parts'
import { SwapPanel } from './SwapPanel'

export interface CardActions {
  onToggleFavorite: (entry: PromptEntry) => void
  onOpen: (id: string | null) => void
  /** 近い見本へ移る */
  onJump: (id: string) => void
  /** 直せる欄に入れる。差し替えている途中なら、差し替えたあとの文を入れる */
  onCopyToEdit: (entry: PromptEntry, swap: Swap) => void
  onEdit: (entry: PromptEntry, swap: Swap) => void
  onDelete: (entry: PromptEntry) => void
  onSaveSwap: (entry: PromptEntry, swapped: Swapped) => void
  onCompare: (style: string) => void
  /** ほかのAIが直した文を、自分用の入力欄に入れる */
  onAdopt: (entry: PromptEntry, swap: Swap, reply: StyleReply) => void
}

/** 「続きから」には、コピーした見本そのものへ戻れる行き先を残す */
const record = (e: PromptEntry) => recordActivity({
  id: e.id, kind: 'prompt', label: e.title, to: `/prompts?id=${encodeURIComponent(e.id)}`, url: null,
})

/**
 * プロンプト1枚。
 * 最初は、選ぶのに必要な分だけを出す。Suno に貼る部品やコツは「くわしく」で開く。
 */
export function PromptCard({
  entry, entries, open, favorite, songId, actions,
}: {
  entry: PromptEntry
  entries: PromptEntry[]
  open: boolean
  favorite: boolean
  songId: string | null
  actions: CardActions
}) {
  const card = useRef<HTMLElement>(null)
  const check = verificationLabel(entry)
  const tags = [entry.genre === UNSORTED_GENRE ? '' : entry.genre, vocalLabel(entry.vocal), entry.bpmNumber ? `${entry.bpmNumber} BPM` : '', wordLabel(entry.emotions[0] ?? '')]

  const toggle = () => {
    actions.onOpen(open ? null : entry.id)
    // 長い中身を閉じると画面の位置がずれるので、このカードの所へ戻す
    if (open) requestAnimationFrame(() => card.current?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <article
      ref={card}
      id={`prompt-${entry.id}`}
      tabIndex={-1}
      className={cn(
        'min-w-0 scroll-mt-20 rounded-xl border bg-card p-3.5 outline-none',
        // 開いたら横幅いっぱいに。2列のままだと、となりが長い空きになる
        open ? 'border-primary/50 lg:col-span-full' : 'border-border',
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-[14.5px] font-bold leading-snug">{entry.title}</h2>
          {entry.description && (
            <p className="mt-0.5 break-words text-[12px] leading-relaxed text-muted-foreground">{entry.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => actions.onToggleFavorite(entry)}
          aria-pressed={favorite}
          aria-label={favorite ? 'お気に入りから外す' : 'お気に入りに入れる'}
          className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
        >
          <Star className={cn('h-5 w-5', favorite && 'fill-premium text-premium')} />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {entry.source !== 'builtin' && <Tag strong>自分用</Tag>}
        {[...new Set(tags.filter(Boolean))].map((t) => <Tag key={t}>{t}</Tag>)}
        {check && <Tag>{check}</Tag>}
      </div>

      {open ? (
        <Detail key={`${entry.id}-${entry.updatedAt}`} entry={entry} entries={entries} songId={songId} actions={actions} />
      ) : (
        <p className="mt-2.5 line-clamp-2 break-words text-[12.5px] leading-relaxed text-muted-foreground">
          {entry.prompt}
        </p>
      )}

      <div className={cn('flex flex-wrap items-start gap-2', open ? 'mt-4' : 'mt-2.5')}>
        {!open && <CopyButton text={entry.prompt} label="コピー" onCopied={() => record(entry)} />}
        <ActionButton aria-expanded={open} onClick={toggle}>
          {open ? '閉じる' : 'くわしく'}
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </ActionButton>
      </div>
    </article>
  )
}

/** Suno の欄1つぶん。貼る場所・本文・コピーをひとまとめにする */
function Block({ title, where, before, text, onCopied, children }: {
  title: string
  where: string
  /** 差し替える前の文。違っていれば、変わった言葉に印が付く */
  before: string
  text: string
  onCopied: () => void
  children?: ReactNode
}) {
  const parts = useMemo(() => markChanges(before, text), [before, text])
  return (
    <section>
      <h3 className="text-[13px] font-bold">
        {title}
        <span className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">{where}</span>
      </h3>
      {children}
      <p className="mt-1.5 whitespace-pre-line break-words rounded-lg bg-muted px-3 py-2.5 text-[13px] leading-relaxed">
        {/* 骨組みの空き行は、画面では詰めて見せる（コピーする文はそのまま） */}
        {parts.map((p, i) => (p.changed
          ? <mark key={i} className="rounded bg-primary/20 px-0.5 font-semibold text-foreground">{p.text}</mark>
          : <span key={i}>{p.text.replace(/\n{2,}/g, '\n')}</span>))}
      </p>
      <div className="mt-1.5">
        <CopyButton text={text} label={`${title}をコピー`} onCopied={onCopied} />
      </div>
    </section>
  )
}

function Detail({ entry, entries, songId, actions }: {
  entry: PromptEntry
  entries: PromptEntry[]
  songId: string | null
  actions: CardActions
}) {
  const [swap, setSwap] = useState<Swap>(() => recallSwap(entry.id))
  // 前の差し替えが残っているときは、何を変えたかが見えるように開いておく
  const [swapOpen] = useState(() => Object.keys(swap).length > 0)
  const [wanted, setWanted] = useState<'tags' | 'text'>('tags')
  const [deleting, setDeleting] = useState(false)
  const [wish, setWish] = useState('')

  const changeSwap = (next: Swap) => {
    setSwap(next)
    rememberSwap(entry.id, next)
  }

  const swapped = useMemo(() => applySwap(entry, swap), [entry, swap])
  const now = swapped.entry
  // 歌なしに替えると、文章で書く版が無くなることがある。そのときはタグで書く版を見せる
  const asText = wanted === 'text' && Boolean(now.styleLong)
  const style = asText ? now.styleLong! : now.prompt
  const before = asText ? (entry.styleLong ?? '') : entry.prompt

  const settings = settingsLines(now)
  const related = useMemo(() => relatedEntries(entry, entries, 3), [entries, entry])
  const copied = () => record(entry)
  const tips = [
    { name: 'この言葉のねらい', list: now.successPoints },
    { name: 'つまずきやすい点', list: now.failurePoints },
    { name: '調整のしかた', list: now.adjustments },
  ].filter((t) => t.list.length > 0)

  return (
    <div className="mt-3 grid items-start gap-4 border-t border-border pt-3 text-[12.5px] leading-relaxed lg:grid-cols-2 lg:gap-5">
      <div className="min-w-0 space-y-4">
        <Fold title="BPM・声・楽器を変える" open={swapOpen}>
          <SwapPanel
            entry={entry}
            swap={swap}
            swapped={swapped}
            onChange={changeSwap}
            onSave={() => actions.onSaveSwap(entry, swapped)}
          />
        </Fold>

        <Block title="スタイル" where="スタイル欄に貼る" before={before} text={style} onCopied={copied}>
          {entry.styleLong && (
            <>
              <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="スタイルの書き方">
                <Pill on={!asText} aria-pressed={!asText} onClick={() => setWanted('tags')}>タグで書く版</Pill>
                <Pill on={asText} aria-pressed={asText} disabled={!now.styleLong} onClick={() => setWanted('text')}>
                  文章で書く版
                </Pill>
              </div>
              <p className="mt-1 text-[11.5px] text-muted-foreground">どちらか片方だけを貼ります。</p>
            </>
          )}
        </Block>
        <SaveToSong songId={songId} field="sunoPrompt" value={style} label="このスタイルを曲に保存" />
      </div>

      <div className="min-w-0 space-y-4">
        {now.exclude && (
          <Block title="入れたくない音" where="Exclude 欄に貼る" before={entry.exclude ?? ''} text={now.exclude} onCopied={copied} />
        )}
        {now.lyricTemplate && (
          <Block title="歌詞の骨組み" where="歌詞欄に貼る" before={entry.lyricTemplate ?? ''} text={now.lyricTemplate} onCopied={copied}>
            {now.settings?.instrumental && (
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                歌なし（Instrumental オン）のときに歌詞欄が使えるかは、まだ確かめていません。使えなければ、貼らなくてかまいません。
              </p>
            )}
          </Block>
        )}

        {settings.length > 0 && (
          <Fold title="設定の目安">
            <dl className="space-y-1.5">
              {settings.map((s) => (
                <div key={s.label}>
                  <dt className="inline font-semibold">{`${s.label}：${s.value}`}</dt>
                  <dd className="ml-1.5 inline text-muted-foreground">{s.meaning}</dd>
                </div>
              ))}
            </dl>
            {now.settings?.note && <p className="mt-2">{now.settings.note}</p>}
          </Fold>
        )}

        {tips.length > 0 && (
          <Fold title="コツ">
            <div className="space-y-2.5">
              {tips.map(({ name, list }) => (
                <div key={name}>
                  <p className="font-semibold">{name}</p>
                  <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {list.map((t) => <li key={t} className="break-words">{t}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </Fold>
        )}

        <div className="flex flex-wrap gap-2">
          {entry.source === 'builtin' ? (
            <ActionButton onClick={() => actions.onCopyToEdit(entry, swap)}>写して自分用に直す</ActionButton>
          ) : (
            <>
              <ActionButton onClick={() => actions.onEdit(entry, swap)}>編集する</ActionButton>
              <ActionButton onClick={() => actions.onCopyToEdit(entry, swap)}>写してもう1つ作る</ActionButton>
              <ActionButton tone="danger" onClick={() => setDeleting(true)}>削除する</ActionButton>
            </>
          )}
          <ActionButton onClick={() => actions.onCompare(style)}>できた曲のスタイルとくらべる</ActionButton>
      </div>

      {deleting && (
        <div role="alert" className="rounded-lg bg-muted p-3">
          <p className="break-words">{`「${entry.title}」を削除します。よろしいですか？`}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <ActionButton tone="danger" onClick={() => actions.onDelete(entry)}>はい、削除する</ActionButton>
            <ActionButton className="bg-card" onClick={() => setDeleting(false)}>やめる</ActionButton>
          </div>
        </div>
      )}

      <Fold title="ほかのAIと、自分の曲に合わせて直す">
        <AiHandoff
          plain
          title="この見本を元に、ほかのAIと作る"
          about="見本と、作りたい曲のことをまとめて渡します。見本の言葉の意味を聞いたり、自分の曲に合う言い方を相談したりできます。"
          text={consultText(now, wish)}
          caution="貼る前に、中身を確かめてください。"
          reply={{
            about: '直したスタイルを「自分用」の入力欄に入れます。見本は、そのまま残ります。',
            read: (text) => {
              const reply = readStyleReply(text)
              return reply ? [{
                label: '直したスタイル', preview: [reply.prompt, reply.exclude ? `入れたくない音：${reply.exclude}` : ''].filter(Boolean).join('\n\n'),
                note: reply.prompt.length > SUNO_LIMITS.style
                  ? `${reply.prompt.length.toLocaleString()}字あります。Suno の欄の目安は${SUNO_LIMITS.style.toLocaleString()}字なので、後ろが入りきらないかもしれません。` : undefined,
                button: '自分用の入力欄に入れる',
                apply: () => { actions.onAdopt(entry, swap, reply); return '上の入力欄に入れました。確かめてから「保存」を押してください。' },
              }] : []
            },
          }}
        >
          <label className="block">
            <span className="text-[12.5px] font-semibold">作りたい曲（空でもかまいません）</span>
            <textarea rows={2} className={`${inputClass} mt-1`} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="例：夏の終わりの夜、バス停で別れる2人の歌。女性の声で、サビは力強く" />
          </label>
        </AiHandoff>
      </Fold>

      {related.length > 0 && (
        <div>
          <h3 className="text-[13px] font-bold">近いプロンプト</h3>
          <div className="mt-1.5 flex flex-col items-start gap-1.5">
            {related.map((r) => (
              <Pill key={r.id} className="max-w-full py-1.5 text-left" onClick={() => actions.onJump(r.id)}>{r.title}</Pill>
            ))}
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
