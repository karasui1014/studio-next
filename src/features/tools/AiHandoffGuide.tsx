import { Link } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'

import { AI_CHAT_NAMES, AI_CHATS } from '@/core/facts/aiChats'
import { cn } from '@/core/ui/cn'

export const AI_GUIDE_ID = 'ai-handoff'

/** どの道具から、何を頼めて、何が戻るか。道具の中の見出しと同じ順にしておく */
const USES: { to: string; name: string; ask: string; back: string }[] = [
  { to: '/tools/lyrics-review', name: '歌詞レビュー', ask: '長い行の言い換え、サビの書き直し', back: '直した歌詞が入り、拍数と読みを数え直します' },
  { to: '/tools/ai-producer', name: 'AIプロデューサー', ask: 'イメージと違う理由、スタイルの別の案', back: 'スタイル欄や歌詞が入れ替わり、次にやることを出し直します' },
  { to: '/tools/mv-idea', name: 'MVアイデア', ask: '曲に合わないカットの直し', back: '直したカットが入り、動画AI用の英語も作り直します' },
  { to: '/prompts', name: 'プロンプト工房', ask: '見本を、自分の曲に合わせて直す', back: '「自分用」の入力欄に入ります。見本は残ります' },
]

const STEPS = [
  ['コピー', '道具の中の「AIに渡す文をコピー」を押す'],
  ['貼る', `${AI_CHAT_NAMES}などに貼って、話しながら決める`],
  ['戻す', 'AIの返事をまるごと貼ると、使う所だけを取り込みます'],
]

/** ほかのAIと一緒に使うと何が良いか、どう使うかの案内。検索からもここへ来る */
export function AiHandoffGuide({ wanted }: { wanted: boolean }) {
  return (
    <section
      id={`tool-${AI_GUIDE_ID}`} aria-labelledby="ai-guide-title"
      className={cn('mt-5 scroll-mt-20 rounded-xl border border-primary/30 bg-primary/[0.04] p-4', wanted && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
    >
      <h2 id="ai-guide-title" className="text-[14px] font-bold">ほかのAIと一緒に使うと、もっと便利です</h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        Studio は、数える・整える・残しておくのが得意です。言い換えや、話しながらの相談は、{AI_CHAT_NAMES}のような会話できるAIが得意です。
        Studio で調べたことを付けて渡すので、はじめから説明し直さなくて済みます。
      </p>

      <ol className="mt-3 grid gap-2 sm:grid-cols-3">
        {STEPS.map(([name, how], i) => (
          <li key={name} className="flex gap-2 rounded-lg bg-card p-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-[12px] font-bold text-primary" aria-hidden>{i + 1}</span>
            <span className="min-w-0 text-[12px] leading-relaxed"><span className="block text-[12.5px] font-bold leading-6">{name}</span>{how}</span>
          </li>
        ))}
      </ol>

      <h3 className="mt-4 text-[12.5px] font-bold">頼めること</h3>
      <ul className="mt-1.5 grid gap-2 sm:grid-cols-2">
        {USES.map((u) => (
          <li key={u.to}>
            <Link to={u.to} className="block h-full rounded-lg border border-border bg-card p-3 text-[12px] leading-relaxed transition-colors hover:border-primary/40">
              <span className="block text-[12.5px] font-bold text-primary">{u.name}</span>
              {u.ask}
              <span className="mt-0.5 block text-muted-foreground">→ {u.back}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
        外部ツールの「スタイルプロンプト工房」「楽曲批評ツール」「シーダンス2.5 プロンプト工房」「絵コンテツール」にも、AIに渡すボタンがあります。
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {AI_CHATS.map((c) => (
          <a
            key={c.id} href={c.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-[12.5px] font-semibold transition-colors hover:border-primary/40"
          >
            {c.name}を開く<ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        ))}
      </div>
      <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
        Studio から勝手に送ることはありません。自分で貼った文だけが、そのAIの会社に送られます。出したくない言葉は、貼る前に消してください。
        それぞれのAIの登録や料金は、Studio のプランとは別です。
      </p>
    </section>
  )
}
