import { describe, expect, it } from 'vitest'

import { readLine } from '../reading'
import { planSplit } from '../split'

const split = (line: string) => {
  const p = planSplit(line, readLine(line))
  return p ? `${p.first}／${p.second}` : null
}

describe('行の分け方', () => {
  it.each([
    ['剣を掲げて未来を切り拓け', '剣を掲げて／未来を切り拓け'],
    ['前例がないなら俺が前例になる', '前例がないなら／俺が前例になる'],
    ['限界なんて誰が引いた線だ', '限界なんて／誰が引いた線だ'],
    ['小さな芽が出て葉が開く', '小さな芽が出て／葉が開く'],
    ['首都高を流す金曜の夜', '首都高を／流す金曜の夜'],
    ['ひろがるそらに　てをのばして', 'ひろがるそらに／てをのばして'],
  ])('意味の切れ目で分ける：%s', (line, want) => expect(split(line)).toBe(want))

  it('助詞を次の行の頭に送らない', () => {
    expect(split('運命の ticket を握りしめて')).toBe('運命の ticket を／握りしめて')
  })

  it('空白の無いかなだけの行は、語の切れ目を言い切れないので出さない', () => {
    expect(split('ひろがるそらにてをのばして')).toBeNull()
  })

  it('「の」のうしろの空白では分けない', () => {
    expect(split('ガラス越しの light に手を伸ばす')).not.toBe('ガラス越しの／light に手を伸ばす')
  })
})
