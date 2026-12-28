import type { ReactNode } from 'react'
import { Pencil } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { tellsMotion } from '../lib/story/advice'
import type { MvStory } from '../lib/types'
import { accentText, buttonClass } from './common'

const ROLE = new Map<MvStory['steps'][number]['role'], string>([
  ['past', '昔のこと'], ['before', '見せ場の前'], ['peak', '見せ場'], ['then', '見せ場のあと'], ['end', 'おわり'],
])

/**
 * 説明から読み取った話。3案とも、この話を見せるので、案より先に確かめてもらう。
 * 読めなかった文は黙って捨てず、そのまま見せて、書き直し方を出す。
 */
export function StoryNote({ story, unused, onWriteMore, open, onOpen, fixed, children }: {
  story?: MvStory
  unused?: string[]
  onWriteMore: () => void
  /** 「直す」の欄を開いているか */
  open: boolean
  onOpen: (open: boolean) => void
  /** 読み取りを直してあるか（話が無くなっているときの言い方に使う） */
  fixed: boolean
  /** 直す欄 */
  children: ReactNode
}) {
  // 前の形で保存した企画には、話の記録が無い。「読めなかった」とは言わない
  if (!story && !unused) return null
  const left = unused ?? []
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 text-[13.5px] font-bold">{story?.fixed ? '直した話' : story?.from === 'lyrics' ? '歌詞から読み取った話' : '読み取った話'}</h3>
        <button type="button" className={cn(buttonClass, 'shrink-0')} aria-expanded={open} onClick={() => onOpen(!open)}><Pencil className="h-3.5 w-3.5" />{story ? '話を直す' : '話を書く'}</button>
      </div>
      {story ? (
        <>
          <p className="mt-1.5 text-[14px] font-semibold leading-relaxed">{story.gist}</p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">3案とも、この話を見せます。違うのは、見せ方です。{!story.fixed && '読み違えていたら、「話を直す」で直せます。'}</p>
          <ol className="mt-2.5 space-y-1.5">
            {story.steps.map((s, i) => (
              <li key={`${i}-${s.text}`} className="flex flex-col text-[12.5px] leading-relaxed sm:flex-row sm:gap-2.5">
                <span className={cn('shrink-0 text-[11px] font-semibold leading-relaxed sm:w-[5.5rem] sm:pt-px', s.role === 'peak' ? accentText : 'text-muted-foreground')}>{ROLE.get(s.role)}</span>
                <span className={cn('min-w-0', s.role === 'peak' && 'font-semibold')}>{s.text}</span>
              </li>
            ))}
          </ol>
          {story.sounds.length > 0 && (
            <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground">
              「{story.sounds.join('」「')}」は音のこととして読んだので、画面には出していません。
            </p>
          )}
        </>
      ) : (
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
          {fixed ? '見せ場が「なし」になっているので、曲の雰囲気から組んでいます。' : '「だれが、何をする」が見つからなかったので、曲の雰囲気から組んでいます。'}
          「話を書く」で、見せ場に「駅で手紙を読む」のように1文書くと、その場面が見せ場になります。
        </p>
      )}
      {open && children}
      {left.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[12.5px] leading-relaxed">
          <p className="font-bold">この部分は、使えていません</p>
          <ul className="mt-1 space-y-0.5">{left.map((u) => <li key={u}>・{u}</li>)}</ul>
          {left.some(tellsMotion) && (
            <p className="mt-1.5">
              もう動きで書いてある文は、短く1文に分けると読めることがあります。
              それでも出るときは、「走る」「見る」「渡す」のような、よく使う動きの言葉に変えてみてください。
            </p>
          )}
          {left.some((u) => !tellsMotion(u)) && <p className="mt-1.5">
            「だれが、どこで、何をする」の形に書き直すと、使えるようになります。
            たとえば「さびしい」なら「女性が、空の郵便受けをのぞく」のように、目に見える動きで書いてください。
          </p>}
          <button type="button" className={cn(buttonClass, 'mt-2 bg-card')} onClick={onWriteMore}>曲の説明を書き直す</button>
        </div>
      )}
    </div>
  )
}
