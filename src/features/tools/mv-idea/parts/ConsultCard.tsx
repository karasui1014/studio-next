import { ChevronDown } from 'lucide-react'

import { CopyButton } from '../../ui'

/** ChatGPT や Claude に貼って相談するための文。AIプロデューサー・歌詞レビューと同じ形で出す */
export function ConsultCard({ text, hasLyrics, chosen }: { text: string; hasLyrics: boolean; chosen: boolean }) {
  return (
    <section aria-labelledby="mv-consult" className="rounded-xl border border-border bg-card p-4">
      <h3 id="mv-consult" className="text-[14px] font-bold">AIに相談する文</h3>
      <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
        曲の説明と{hasLyrics ? '歌詞、' : ''}読み取った話、{chosen ? '選んだ案' : '3つの案'}をまとめて、「この曲だけの企画を3案、ショット表の形で」と頼む文です。
        コピーして、ふだん使っている ChatGPT や Claude に貼ってください。
        {hasLyrics ? '歌詞も入っているので、貼る前に中身を確かめてください。' : '曲の説明がそのまま入っているので、貼る前に中身を確かめてください。'}
      </p>
      <details className="group mt-2 rounded-lg border border-border">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3 text-[12.5px] font-semibold [&::-webkit-details-marker]:hidden">
          中身を見る
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <p className="max-h-80 select-text overflow-y-auto whitespace-pre-wrap break-words border-t border-border p-3 text-[12px] leading-relaxed">{text}</p>
      </details>
      <div className="mt-2.5"><CopyButton text={text} label="相談する文をコピー" /></div>
    </section>
  )
}
