import { AiHandoff } from '../../AiHandoff'

/** 企画そのものを、会話のできるAIと考え直すときの文。ショット表を直すほうは PlanView にある */
export function ConsultCard({ text, hasLyrics, chosen }: { text: string; hasLyrics: boolean; chosen: boolean }) {
  return (
    <AiHandoff
      title="ほかのAIと、企画から考える"
      about={`曲の説明と${hasLyrics ? '歌詞、' : ''}読み取った話、${chosen ? '選んだ案' : '3つの案'}をまとめて、「この曲だけの企画を3案、ショット表の形で」と頼む文です。${chosen ? 'いまの案のカットだけを直したいときは、上の「ほかのAIと、このショット表を直す」を使ってください。' : ''}`}
      text={text}
      copyLabel="相談する文をコピー"
      caution={hasLyrics ? 'この文には、曲の説明と歌詞の全文が入っています。' : 'この文には、曲の説明が入っています。'}
    />
  )
}
