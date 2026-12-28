/**
 * カタカナの続き（「スラップベース」「データベース」）を、語の切れ目で分ける。
 *
 * ■ なぜ作ったか
 * 「含まれていれば当たり」で読むと、スラップ→ラップ、バロック→ロック、データベース→ベース のように、
 * 語の途中から切り取って、書いていない指定がスタイル欄に入っていた。
 *
 * ■ 決まり
 * 続きの全部を、知っている言葉だけで分けられるときに限り、その切れ目から先を読む。
 * 1か所でも知らない言葉が残るなら（ポップ＋コーン、メタル＋フレーム）、まるごと別の言葉とみなして、中は読まない。
 */

const KANA = /[ァ-ヺー]/
const RUN = /[ァ-ヺー]+/g

/** 続きを、いちばん少ない語数で分ける。分けられなければ null。返すのは切れ目の位置（両端をふくむ） */
export function splitKana(run: string, words: ReadonlySet<string>): number[] | null {
  const best: (number[] | null)[] = [[0]]
  for (let end = 1; end <= run.length; end += 1) {
    best[end] = null
    for (let start = 0; start < end; start += 1) {
      const head = best[start]
      if (!head || !words.has(run.slice(start, end))) continue
      if (!best[end] || head.length + 1 < best[end]!.length) best[end] = [...head, end]
    }
  }
  return best[run.length]
}

/** その場所（from〜to）が、語の途中を切り取っていないかを調べる関数を作る */
export function kanaGuard(text: string, words: ReadonlySet<string>): (from: number, to: number) => boolean {
  const cuts = new Set<number>()
  for (const m of text.matchAll(RUN)) {
    for (const at of splitKana(m[0], words) ?? [0, m[0].length]) cuts.add(m.index + at)
  }
  const inside = (at: number) => at > 0 && at < text.length && KANA.test(text[at - 1]) && KANA.test(text[at]) && !cuts.has(at)
  return (from, to) => !inside(from) && !inside(to)
}
