import { readReply, replyFormat } from '@/core/handoff/reply'
import { DESTINATIONS, OWN_PARTS, SONG_VERSIONS } from '@/core/facts/release'
import { SUNO_LIMITS, SUNO_MODELS } from '@/core/facts/suno'
import { troubleById } from './fixRoutes'
import { STAGES, SUNO_PLANS, type ProducerInput, type ProducerResult } from './types'

/**
 * ふだん使っているチャットAIに貼る相談文。
 * ここでは文を作るだけ。外へ出るのは、本人がコピーして貼ったときだけ。
 */
export function buildConsult(input: ProducerInput, result: ProducerResult): string {
  const labels = (ids: string[], list: readonly { id: string; label: string }[]) =>
    ids.map((id) => list.find((x) => x.id === id)?.label).filter(Boolean).join('、')
  const stage = STAGES.find((s) => s.id === result.stage)!.label
  const plan = SUNO_PLANS.find((p) => p.id === input.plan)?.label

  const facts: [string, string][] = [
    ['いまの段階', stage],
    ['曲名', input.title],
    ['狙い', input.aim],
    ['聴いてほしい人', input.audience],
    ['ジャンル', input.genre],
    ['雰囲気', input.mood],
    ['BPM', input.bpm],
    ['長さ', input.duration],
    ['困っていること', input.troubles.map((id) => troubleById(id)?.label).filter(Boolean).join('、')],
    ['ほかに気になること', input.note],
    ['変えたくない所', input.keep],
    ['公開先', labels(input.destinations, DESTINATIONS)],
    ['作った Suno の版', labels(input.version ? [input.version] : [], SONG_VERSIONS)],
    ['自分で作った部分', labels(input.ownParts, OWN_PARTS)],
    ['Suno のプラン', plan ?? ''],
  ]
  const parts = [
    `Suno で作っている曲について相談させてください。いまの最新版は ${SUNO_MODELS.latest} です。音源は渡していないので、文章から分かることだけで答えてください。`,
    `■ 曲のこと\n${facts.filter(([, v]) => v.trim()).map(([k, v]) => `・${k}：${v.trim()}`).join('\n')}`,
  ]
  if (input.sunoPrompt.trim()) parts.push(`■ いまのスタイル欄\n${input.sunoPrompt.trim()}`)
  if (result.sheet?.style && result.sheet.style !== input.sunoPrompt.trim()) {
    parts.push(`■ ${input.sunoPrompt.trim() ? '直した' : ''}スタイル欄の案\n${result.sheet.style}`)
  }
  if (input.lyrics.trim()) parts.push(`■ 歌詞\n${input.lyrics.trim()}`)
  if (result.steps.length > 0) {
    parts.push(`■ 手元のツールで出た、次にやることの順番\n${result.steps.slice(0, 6).map((s, i) => `${i + 1}. ${s.title}`).join('\n')}`)
  }
  const asks = result.stage === 'release'
    ? [
      '公開の前に、ほかに確かめておくべきことはありますか。',
      '規約やルールの話は、必ず公式ページのURLと、確かめた日を付けてください。確かめられないことは「分からない」と書いてください。',
    ]
    : [
      'この順番でよいか、理由と一緒に教えてください。違うなら、最初にやることを1つだけ選んでください。',
      `スタイル欄を直すなら、英語で ${SUNO_LIMITS.style.toLocaleString()}字以内にしてください。実在のアーティスト名は使わないでください。`,
      '歌詞は、勝手に書き替えないでください。直したい行があれば、元の行と案を並べて見せてください。',
      '確かでないことは「分からない」と書いてください。',
    ]
  parts.push(`■ お願い\n${asks.map((a, i) => `${i + 1}. ${a}`).join('\n')}`)
  if (result.stage !== 'release') {
    parts.push([
      '■ 返事の書き方\n理由や案は、ふつうに書いてください。最後に、おすすめのスタイル欄の全文を次の形で書いてください。手元のツールに、そのまま戻せます。',
      replyFormat(REPLY.style, 'スタイル欄に貼る英語の全文だけを書く'),
      ...(input.lyrics.trim() ? ['私が「歌詞も直して」と頼んだときだけ、歌詞の全文も次の形で書いてください。', replyFormat(REPLY.lyrics, '歌詞の全文。[ ] の見出しも残す')] : []),
    ].join('\n'))
  }
  return parts.join('\n\n')
}

const REPLY = { style: 'スタイル', lyrics: '歌詞' } as const

/** AIの返事から、スタイル欄と歌詞を取り出す。無かったものは null */
export function readProducerReply(reply: string): { style: string | null; lyrics: string | null } {
  return { style: readReply(reply, REPLY.style)?.replace(/\s*\n\s*/g, ' ') ?? null, lyrics: readReply(reply, REPLY.lyrics) }
}
