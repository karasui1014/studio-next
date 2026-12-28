import { useEffect, useRef } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { X } from 'lucide-react'

import type { PromptPick } from '@/core/content/types'

import { PromptCard } from './sections'

/**
 * 「続きから」やお気に入りで選んだプロンプトを、全文が見える形で開く。
 *
 * おすすめは日替わりなので、★を付けても翌日には消えていた。名前だけがお気に入りに残り、
 * 押すとプロンプト工房（そのプロンプトは載っていない）へ飛んで、行き止まりになっていた。
 */
export function OpenedPrompt({ prompts }: { prompts: PromptPick[] | null }) {
  const [params, setParams] = useSearchParams()
  const { key } = useLocation()
  const ref = useRef<HTMLElement>(null)
  const id = params.get('prompt')
  const shown = Boolean(id && prompts)

  // 押した場所のすぐ下に出るが、スマホでは画面の外になることがあるので動かす
  useEffect(() => {
    if (shown) ref.current?.scrollIntoView({ block: 'start' })
  }, [shown, id, key])

  if (!id || !prompts) return null
  const prompt = prompts.find((p) => p.id === id)

  return (
    <section
      ref={ref}
      aria-label="選んだプロンプト"
      className="mt-3 scroll-mt-20 rounded-2xl border border-primary/40 bg-card/60 p-4"
    >
      <div className="mb-2 flex items-center gap-2">
        <h2 className="flex-1 text-[15px] font-bold">選んだプロンプト</h2>
        <button
          type="button"
          onClick={() => setParams({}, { replace: true })}
          aria-label="選んだプロンプトを閉じる"
          className="-my-2 -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {prompt ? (
        <PromptCard key={prompt.id} prompt={prompt} open />
      ) : (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          このプロンプトは、いまのおすすめには載っていません。
        </p>
      )}
    </section>
  )
}
