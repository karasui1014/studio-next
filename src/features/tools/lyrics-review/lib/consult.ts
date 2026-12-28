import { readReply, replyFormat } from '@/core/handoff/reply'
import { diffText } from './compare'
import { longReason, openMisreads, placesOf, type LyricsReview } from './review'
import { parseBpm } from './tempo'
import { splitPhrases, type ReviewInput } from './types'

/**
 * AI に相談するときの文。
 *
 * 言い換えや書き直しは、規則で作ると日本語が壊れる。そこは会話のできる AI のほうが得意なので、
 * こちらは「数えて分かったこと」を添えて渡す役に回る。
 * この文は端末の中で作るだけ。外へ出るのは、本人がどこかに貼ったときだけ。
 */
export type ConsultGoal = 'fix' | 'match' | 'chorus' | 'rewrite'

export const CONSULT_GOALS: { id: ConsultGoal; label: string }[] = [
  { id: 'fix', label: '気になる行だけ直したい' },
  { id: 'match', label: '2番を1番の長さに合わせたい' },
  { id: 'chorus', label: 'サビを強くしたい' },
  { id: 'rewrite', label: '全体を作り直したい' },
]

const ASK: Record<ConsultGoal, string[]> = {
  fix: [
    '「数えて分かったこと」に出てくる行について、直し案を1行につき3つずつ出してください。',
    'ほかの行は変えないでください。',
  ],
  match: [
    '1番と2番で拍数がずれている行について、2番を1番の拍数に合わせた案を、1行につき3つずつ出してください。',
    '意味と場面は変えず、差が1拍以内になるようにしてください。',
  ],
  chorus: [
    'サビの1行目をもっと覚えやすくする案を、5つ出してください。',
    'それぞれ、拍数と、どこが耳に残るかを一言添えてください。サビのほかの行は、いまの長さを保ってください。',
  ],
  rewrite: [
    'テーマ・語り手・場面を保ったまま、歌詞全体を書き直した案を2つ出してください。',
    '1つはいまの言葉をできるだけ残したもの、もう1つは思いきって変えたものにしてください。',
    '1番と2番の同じ行は、拍数の差を1拍以内にしてください。',
  ],
}

const LIST_LIMIT = 12
const listed = (items: string[]): string[] =>
  items.length > LIST_LIMIT ? [...items.slice(0, LIST_LIMIT), `- ほか${items.length - LIST_LIMIT}件`] : items

export function consultText(review: LyricsReview, input: ReviewInput, goal: ConsultGoal, confirmed: readonly string[]): string {
  const about = [
    input.title.trim() && `- 曲名：${input.title.trim()}`,
    input.genre.trim() && `- ジャンル：${input.genre.trim()}`,
    parseBpm(input.bpm) && `- テンポ：BPM${parseBpm(input.bpm)}`,
  ].filter((v): v is string => Boolean(v))

  const facts: string[] = []
  for (const c of review.comparisons) {
    const base = review.sections[c.base].name
    const other = review.sections[c.other].name
    if (!c.sameCount) facts.push(`- ${base}と${other}は行数が違う（${c.baseCount}行と${c.otherCount}行）`)
    for (const d of c.diffs) facts.push(`- ${diffText(d, base, other)}`)
  }
  for (const l of review.long) facts.push(`- ${placesOf(review, l.same)}は${l.mora}拍。${longReason(l, input, review.rap)}`)
  if (review.firstPersons.length > 1) facts.push(`- 自分を指す言葉が混ざっている（${review.firstPersons.map((p) => p.person).join('・')}）`)
  for (const r of review.repeated) facts.push(`- 「${r.word}」が${r.lines.length}行に出てくる`)
  for (const a of review.avoid) if (a.lines.length > 0) facts.push(`- 使いたくない「${a.word}」が、${placesOf(review, a.lines)}にある`)
  if (!review.structure.explicit && review.sections.length > 1) facts.push('- 見出しが無いので、構成は空行からの推定')

  const open = openMisreads(review, confirmed)
  const readings = [...new Set(open.filter((m) => m.current).map((m) => `${m.surface}＝${m.current}${m.reason === 'guess' ? '（推定）' : ''}`))]
  const unread = [...new Set(open.filter((m) => m.reason === 'unknown').map((m) => `「${m.surface}」`))]
  const keep = splitPhrases(input.keepPhrases)
  const avoid = splitPhrases(input.avoidWords)

  return [
    '日本語の歌詞について相談させてください。あなたは、歌いやすさに詳しい作詞の編集者です。',
    ...(about.length > 0 ? ['', '# 曲について', ...about] : []),
    '', '# お願いしたいこと', ...ASK[goal].map((a) => `- ${a}`),
    '', '# 守ってほしいこと',
    '- 書き手の言葉づかいと雰囲気を残す',
    '- 直し案には、ひらがなの読みと拍数を付ける（「きゃ」は1拍、「っ」「ん」「ー」もそれぞれ1拍）',
    '- [ ] の中は曲への指示なので、変えない',
    ...(keep.length > 0 ? [`- 次の表現は残す：${keep.map((k) => `「${k}」`).join('')}`] : []),
    ...(avoid.length > 0 ? [`- 次の表現は使わない：${avoid.map((k) => `「${k}」`).join('')}`] : []),
    '', '# 数えて分かったこと',
    ...(facts.length > 0 ? listed(facts) : ['- 拍数の大きなずれや、長すぎる行は見つかっていない']),
    ...(readings.length > 0 ? [`- 読みはこう数えている：${readings.slice(0, 15).join('、')}`] : []),
    ...(unread.length > 0 ? [`- 読みが分からず、1字2拍の仮の数で数えた語：${unread.slice(0, 15).join('')}`] : []),
    '', '# 歌詞（行の頭の数字は拍数）',
    ...review.lines.map((l) => (l.number > 0 ? `${l.mora}　${l.text.trim()}` : l.text.trim())),
    '', '# 返事の書き方',
    '- 案と理由は、ふつうに書いてください',
    '- 最後に、いちばんおすすめの案を入れた歌詞の全文を、次の形で書いてください。手元のツールに、そのまま戻せます',
    '- 私が別の案を選んだら、同じ形でもう一度書いてください',
    replyFormat(REPLY_NAME, '歌詞の全文。[ ] の見出しと空の行も、元のまま残す。拍数・読み・番号は書かない'),
  ].join('\n').trimEnd()
}

const REPLY_NAME = '歌詞'

/** AIの返事から、直した歌詞の全文を取り出す。渡した文と同じ「17　」のような拍数が付いていたら外す */
export function readLyricsReply(reply: string): string | null {
  const text = readReply(reply, REPLY_NAME)
  if (text === null) return null
  const lines = text.split('\n')
  const sung = lines.filter((l) => l.trim() && !/^\s*[[［]/.test(l))
  const counted = /^\s*\d{1,2}[　\t]\s*/
  const numbered = sung.length > 0 && sung.filter((l) => counted.test(l)).length > sung.length / 2
  return numbered ? lines.map((l) => l.replace(counted, '')).join('\n') : text
}

