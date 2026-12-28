import { describe, expect, it } from 'vitest'

import { AI_CHATS } from '@/core/facts/aiChats'
import { readReply, replyFormat } from '../reply'

describe('ほかのAIの返事を読む', () => {
  it('目印のあいだだけを取り出す。前後のあいさつは使わない', () => {
    expect(readReply('直しました！\n\n===歌詞ここから===\n[Verse 1]\n雨の駅\n\n[Chorus]\n走れ\n===歌詞ここまで===\nいかがでしょう？', '歌詞'))
      .toBe('[Verse 1]\n雨の駅\n\n[Chorus]\n走れ')
  })
  it('会話を丸ごと貼っても、頼んだ文の見本や、前の案ではなく、いちばん新しい返事を使う', () => {
    const asked = `お願いします\n${replyFormat('スタイル', '直したスタイルの全文')}`
    expect(readReply(asked, 'スタイル')).toBeNull()
    expect(readReply(`${asked}\n===スタイルここから===\nJ-pop\n===スタイルここまで===\nもっと明るく\n===スタイルここから===\nbright J-pop\n===スタイルここまで===`, 'スタイル')).toBe('bright J-pop')
    // 新しい返事の途中で、見本だけがもう一度出てきても、前の返事を消さない
    expect(readReply(`===スタイルここから===\nJ-pop\n===スタイルここまで===\n${asked}`, 'スタイル')).toBe('J-pop')
  })
  it('飾りや全角の＝、コードの囲み、終わりの書き忘れがあっても読む', () => {
    expect(readReply('**===スタイルここから===**\n```\nJ-pop, piano\n```\n**===スタイルここまで===**', 'スタイル')).toBe('J-pop, piano')
    expect(readReply('＝＝＝スタイル ここから＝＝＝\nJ-pop', 'スタイル')).toBe('J-pop')
    expect(readReply('===スタイルここから===\nJ-pop\n===歌詞ここから===\n雨\n===歌詞ここまで===', 'スタイル')).toBe('J-pop')
  })
  it('目印が無いときは、かってに使わない', () => {
    expect(readReply('J-pop がいいと思います', 'スタイル')).toBeNull()
    expect(readReply('', '歌詞')).toBeNull()
  })
  it('AIを開くアドレスに、書いた内容を付ける形がない', () => {
    for (const c of AI_CHATS) expect(new URL(c.url).search + new URL(c.url).hash, c.name).toBe('')
  })
})
