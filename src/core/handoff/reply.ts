/**
 * ほかのAIに頼んだ返事を、ツールに戻すときの約束。
 *
 * ■ 進み方
 * 1. ツールが作る「AIに渡す文」に、返事の書き方（目印）を入れておく
 * 2. 本人がAIに貼り、返事をコピーして、ツールに貼り戻す
 * 3. 目印のあいだだけを取り出す。前後の説明や、あいさつは使わない
 *
 * ■ なぜ、この目印か
 * コードの囲み（```）は、AIの画面から文字を選んでコピーすると消える。
 * 文字で書いた目印なら、画面からコピーしても、「コピー」ボタンでも残る。
 */
const PLACEHOLDER = '（ここに'
const MAX_REPLY = 60_000

/** 「この形で返してください」と頼む部分。body には、何を書くかを入れる */
export function replyFormat(name: string, body: string): string {
  return `===${name}ここから===\n${PLACEHOLDER}、${body}）\n===${name}ここまで===`
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 飾り（** や ＝ の全角、空白）が付いて返ってきても読む */
const mark = (name: string, end: string) => new RegExp(`^[\\s*_#>\`]*[=＝]{2,}\\s*${escaped(name)}\\s*${end}\\s*[=＝]{2,}[\\s*_\`]*$`)

/**
 * 返事の中から、目印のあいだを取り出す。無ければ null。
 * 会話を丸ごと貼ると、頼んだ文の見本や、直す前の案も入っているので、いちばん後ろのものを使う。
 */
export function readReply(reply: string, name: string): string | null {
  const lines = reply.slice(-MAX_REPLY).replace(/\r\n?/g, '\n').split('\n')
  const from = mark(name, 'ここから')
  const to = mark(name, 'ここまで')
  let found: string | null = null
  for (let i = 0; i < lines.length; i += 1) {
    if (!from.test(lines[i])) continue
    const body: string[] = []
    let j = i + 1
    // 終わりの目印を忘れて返ってくることもある。そのときは、次の目印か最後まで
    while (j < lines.length && !to.test(lines[j]) && !/^[\s*_]*[=＝]{2,}.+[=＝]{2,}[\s*_]*$/.test(lines[j])) {
      if (!/^\s*```/.test(lines[j])) body.push(lines[j].trimEnd())
      j += 1
    }
    const text = body.join('\n').trim()
    if (text && !text.startsWith(PLACEHOLDER)) found = text
    i = j - 1
  }
  return found
}
