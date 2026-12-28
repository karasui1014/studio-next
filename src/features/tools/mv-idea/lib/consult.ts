import { fixLines } from './story/fix'
import { formatChecked } from '@/core/facts/freshness'
import { VIDEO_CHECKED_AT, videoModel } from '@/core/facts/video'
import { formatSec, MV_PLAN_MODES, parseDurationSec, type MvConcept, type MvIdeaInput, type MvIdeaResult, type MvPlanDetail, type MvStory } from './types'

/**
 * ふだん使っているチャットAIに貼る相談文。「この曲だけの企画を3案、ショット表の形で」と頼む。
 * ここでは文を作るだけ。外へ出るのは、本人がコピーして貼ったときだけ。
 *
 * 手元で読めなかった部分も、そのまま渡す。このツールが苦手な言い回しでも、チャットAIなら読めることがあるため。
 */

const ROLE = new Map<MvStory['steps'][number]['role'], string>([
  ['past', '昔のこと'], ['before', '見せ場の前'], ['peak', '見せ場'], ['then', '見せ場のあと'], ['end', 'おわり'],
])

const row = (label: string, value: string | undefined) => (value?.trim() ? `・${label}：${value.trim()}` : '')
const lines = (list: string[]) => list.filter(Boolean).join('\n')

function conceptLines(c: MvConcept, detail: MvPlanDetail | null): string {
  return lines([
    row('題', c.conceptTitle), row('一文で', c.oneLiner), row('世界観', c.world),
    row('冒頭3秒', detail?.opening3s ?? c.opening3s), row('サビの見せ場', detail?.chorusHighlight ?? c.chorusHighlight), row('最後', detail?.lastScene ?? c.ending),
  ])
}

/** 使う動画AIの決まり。分からないことは、分からないと書いて渡す */
function modelLines(id: string, still: boolean): string {
  if (still) return '・動画AIは使わず、絵を並べて作ります。1カットに絵を1枚ずつ考えてください'
  const m = videoModel(id)
  if (!m) {
    return lines([
      '・使う動画AIは、まだ決めていません。どの動画AIでも作りやすいよう、1回の生成は15秒以内にしてください',
      '・参照画像（人物・場所・小道具の絵）は、1回に3枚までで考えてください',
    ])
  }
  return lines([
    row('使う動画AI', m.name),
    `・1回に作れる長さ：${m.minSec}〜${m.maxSec}秒`,
    m.refs === null ? '・1回に渡せる参照画像の数：確認できていません。3枚までで考えてください' : `・1回に渡せる参照（画像など）の数：${m.refs}まで`,
    m.singing === 'no' ? '・歌に口を合わせる動画は作れません。口元が大きく映る歌うカットは避けてください' : row('歌に口を合わせられるか', m.singingNote),
    row('知っておくこと', m.note),
    `（${formatChecked(VIDEO_CHECKED_AT)}に確かめた内容です。変わっていることがあるので、違うと分かったら教えてください）`,
  ])
}

export function buildConsult(input: MvIdeaInput, result: MvIdeaResult, detail: MvPlanDetail | null, modelId: string): string {
  const chosen = detail ? result.concepts.find((c) => c.id === result.selectedConceptId) : undefined
  const lyrics = input.lyrics.trim() || input.timedLyrics?.trim() || ''
  const sec = detail?.durationSec ?? parseDurationSec(input.durationText)
  const vertical = (detail?.orientation ?? input.orientation) === 'vertical' || (!detail && !input.orientation && input.mode === 'shorts')
  const story = result.story
  const unused = result.unused ?? []

  const parts = [
    '下の曲のミュージックビデオの企画を、一緒に考えてください。音源は渡していないので、文章から分かることだけで考えてください。',
    `■ 曲のこと\n${lines([
      row('曲名', input.title), row('曲の説明', input.description), row('ジャンル', input.genre), row('雰囲気', input.mood), row('BPM', input.bpm),
      sec ? `・映像の長さ：${formatSec(sec)}（${vertical ? '縦型 9:16' : '横型 16:9'}）` : row('長さ', input.durationText),
      row('作り方', MV_PLAN_MODES.find((m) => m.id === input.mode)?.label),
      row('観てほしい人', input.audience), row('登場人物', input.characters), row('舞台', input.stage), row('時代', input.era), row('色', input.colorMood),
      row('希望する映像', input.visualStyle), row('使える素材', input.availableAssets), row('出したくないもの', input.avoid),
    ])}`,
  ]
  if (lyrics) parts.push(`■ 歌詞\n${lyrics}`)
  if (story) {
    parts.push(`${story.fixed ? '■ この曲の話（私が直したもの。上の説明と違う所は、こちらに合わせてください）' : `■ 手元のツールが読み取った話（${story.from === 'lyrics' ? '歌詞' : '曲の説明'}から）`}\n${lines([
      `・まとめ：${story.gist}`,
      ...story.steps.map((s) => `・${ROLE.get(s.role)}：${s.text}`),
      ...(story.fixed ? fixLines(input.storyFix).filter((t) => /^(主人公|相手|場所)/.test(t)).map((t) => `・${t.replace(': ', '：')}`) : []),
      story.sounds.length > 0 ? `・音のこととして読んだもの：${story.sounds.join('、')}` : '',
    ])}`)
  }
  if (unused.length > 0) parts.push(`■ 手元のツールでは使えなかった部分\n${unused.map((u) => `・${u}`).join('\n')}`)
  if (chosen) parts.push(`■ いま選んでいる案\n${conceptLines(chosen, detail)}`)
  else parts.push(`■ 手元のツールが出した案\n${result.concepts.map((c, i) => `${i + 1}. ${c.conceptTitle}：${c.oneLiner}`).join('\n')}`)
  if (detail && detail.timeline.length > 0) {
    parts.push(`■ 曲の区切り（始まりの時刻は動かさないでください）\n${detail.timeline.map((b) => `・${b.label}：${formatSec(b.startSec)}〜${formatSec(b.endSec)}`).join('\n')}`)
  }
  parts.push(`■ 動画AIの決まり\n${modelLines(modelId, detail?.approach === 'still-anime')}`)

  const asks = [
    story
      ? '読み取った話が、曲の説明や歌詞と違っていたら、先に教えてください。'
      : 'まず、この曲がだれの、どんな話なのかを2〜3文でまとめてください。分からない所は、私に質問してください。',
    `この曲だけの企画を3案、ショット表の形で出してください。${chosen ? '1案めは、いま選んでいる案をもっとこの曲らしくしたもの、2案めと3案めは、見せ方の違うものにしてください。' : '3案は、見せ方がはっきり違うものにしてください。'}`,
    'ショット表の列は「番号・時刻・秒数・だれがどこで何をするか・構図・カメラの動き・渡す参照画像・英語のプロンプト」にしてください。長くて一度に出せないときは、1案ずつ最後まで出してください。',
    ...(unused.length > 0 ? ['「使えなかった部分」にも大事な意味があるかもしれません。画にできるものは、どこかのカットで見せてください。'] : []),
  ]
  parts.push(`■ お願い\n${asks.map((a, i) => `${i + 1}. ${a}`).join('\n')}`)
  parts.push(`■ 守ってほしいこと\n${[
    '曲の説明や歌詞に無いのに、ほかの曲でもそのまま使えるような場面（スマホを見る、空を見上げる、ただ歩く など）で埋めないでください。',
    '人物のカットを続けず、物・場所・手もとのカットを間に入れてください。同じ構図とカメラの動きも続けないでください。',
    '画面に文字を描かせないでください（歌詞と曲名は、編集で載せます）。',
    ...(lyrics ? ['歌詞は、書き替えないでください。'] : []),
    '実在の人物・作家・作品の名前は使わず、特徴を言葉で書いてください。',
    '確かでないことは「分からない」と書いてください。',
  ].map((t) => `・${t}`).join('\n')}`)
  return parts.join('\n\n')
}
