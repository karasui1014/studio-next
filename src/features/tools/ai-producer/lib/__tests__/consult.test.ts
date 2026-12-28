import { describe, expect, it } from 'vitest'

import { readProducerReply } from '../consult'

const block = (name: string, body: string) => `===${name}ここから===\n${body}\n===${name}ここまで===`

describe('AIプロデューサーに、AIの返事を戻す', () => {
  it('スタイルと歌詞を、あるものだけ読む', () => {
    expect(readProducerReply(`直しました\n${block('スタイル', 'J-pop,\n96 BPM')}`)).toEqual({ style: 'J-pop, 96 BPM', lyrics: null })
    expect(readProducerReply(`${block('スタイル', 'J-pop')}\n${block('歌詞', '[Verse]\n雨\n\n[Chorus]\n走れ')}`))
      .toEqual({ style: 'J-pop', lyrics: '[Verse]\n雨\n\n[Chorus]\n走れ' })
    expect(readProducerReply('J-pop がいいと思います')).toEqual({ style: null, lyrics: null })
  })
})
