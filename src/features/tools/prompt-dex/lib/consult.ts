import { SUNO_LIMITS } from '@/core/facts/suno'
import { readReply, replyFormat } from '@/core/handoff/reply'
import { changeForm, formFromSample, type EntryForm } from './userEntries'
import type { Swap } from './swap'
import type { PromptEntry } from './types'

/**
 * 見本を元に、自分の曲に合わせたスタイルを、会話のできるAIと作るときの文。
 * 見本そのものは変えない。返ってきた文は「自分用」の新しい1枚として、確かめてから保存する。
 */
const REPLY = { style: 'スタイル', exclude: '入れたくない音' } as const

export function consultText(entry: PromptEntry, wish: string): string {
  const parts = [
    'Suno（AIで曲を作るサービス）のスタイル欄に貼る文を、私の曲に合わせて一緒に作ってください。',
    ['■ 元にしたい見本', `・題名：${entry.title}`, ...(entry.description ? [`・どんな曲か：${entry.description}`] : []),
      `・スタイル：${entry.prompt}`, ...(entry.exclude ? [`・入れたくない音：${entry.exclude}`] : [])].join('\n'),
    `■ 私が作りたい曲\n${wish.trim() || '（まだ決めていません。どんな曲にしたいかを、先に1つずつ質問してください）'}`,
    ['■ お願い',
      '1. 見本のどの言葉が、どんな音に効きそうかを、短い日本語で教えてください',
      '2. 私の曲に合わせて直したスタイルを、方向の違う3案出してください。変えた言葉と理由も書いてください',
      '3. 私が選んだら、その案を仕上げてください'].join('\n'),
    ['■ 守ってほしいこと',
      '・実在のアーティスト名や曲名は使わず、音の特徴を言葉で書く',
      '・ジャンル、速さ（BPM）、声、主な楽器、雰囲気を入れる。反対の意味の言葉を一緒に入れない',
      `・スタイルは英語で、${SUNO_LIMITS.style.toLocaleString()}字以内`,
      '・Suno の機能について、確かでないことは「分からない」と書く'].join('\n'),
    ['■ 返事の書き方', '説明は、ふつうに書いてください。最後に、いちばんおすすめの案を次の形で書いてください。手元のツールに、そのまま戻せます。私が別の案を選んだら、同じ形でもう一度書いてください。',
      replyFormat(REPLY.style, 'スタイル欄に貼る英語の全文だけを書く'),
      replyFormat(REPLY.exclude, 'Exclude 欄に貼る英語。無ければ「なし」と書く')].join('\n'),
  ]
  return parts.join('\n\n')
}

export interface StyleReply {
  prompt: string
  /** 返事に無かったときは undefined（見本のものを残す）。「なし」なら空 */
  exclude?: string
}

export function readStyleReply(reply: string): StyleReply | null {
  const prompt = readReply(reply, REPLY.style)?.replace(/\s*\n\s*/g, ' ')
  if (!prompt) return null
  const exclude = readReply(reply, REPLY.exclude)?.replace(/\s*\n\s*/g, ' ')
  if (exclude === undefined) return { prompt }
  return { prompt, exclude: /^(なし|無し|none)[。.]?$/i.test(exclude) ? '' : exclude }
}

/** 返ってきた文を、「自分用」の入力欄に入れる形にする。声が変わっていれば「声」の欄も合わせる */
export function formFromReply(entry: PromptEntry, swap: Swap, reply: StyleReply): EntryForm {
  const start = formFromSample(entry, swap)
  return changeForm({ ...start, title: `${entry.title}（AIと直した版）` }, {
    prompt: reply.prompt,
    // 文章で書く版は、見本の音のままなので残さない
    styleLong: '',
    ...(reply.exclude === undefined ? {} : { exclude: reply.exclude }),
  }, start, false)
}
