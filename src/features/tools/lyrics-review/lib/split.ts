import type { LineReading } from './reading'

/**
 * 長い行の分け方。
 *
 * ■ 切ってよいのは、日本語として言い切れる所だけ
 * 以前は「が」ならどこでも切っていたので、「ひろが／るせかい」「なが／い」と語の途中で割れていた。
 * いまは、語に分けたあとの境目だけを使う。順番は「空白・読点」→「〜て・〜なら などの節の終わり」→「語＋助詞のうしろ」。
 * どちらも無ければ null を返し、機械では決めない。
 */
export interface SplitPlan {
  first: string
  second: string
  /** それぞれの拍数 */
  moras: [number, number]
}

/** うしろで切ってよい助詞。「の」「と」は次の語とのつながりが強いので使わない */
const BREAK_AFTER = new Set(['が', 'を', 'に', 'は', 'で', 'へ', 'から', 'まで', 'には', 'では', 'からは', 'までは'])
/** 「気に入る」「手に入れる」「目を閉じる」のように、ひとまとまりで使う語 */
const SET_PHRASE = /[気手目身息口耳腹]$/

/** ここから新しい文節が始まると言い切れる、かなの言葉 */
const FRESH = /^(?:まだ|もう|ずっと|きっと|そっと|もっと|やっと|ただ|いつも|いつか|また|ここ|そこ|どこ|あの|この|その|みんな|ひとり|ふたり|なぜ|こんな|そんな|どんな)/

/** ここで意味がひと区切りになる終わり方（剣を掲げて／未来を切り拓け） */
const CLAUSE_END = /(?:て|なら|たら|れば|けど|のに|ながら|なんて)$/
/** 行の頭には来ない、助詞の字 */
const PARTICLE_HEAD = /^(?:を|が(?!ん)|は(?![なるじ])|に(?![じげお])|の(?![びぼこぞ])|で(?![きも])|も(?![うっし])|と(?![きてお])|へ)/

const isLatinWord = (kind: string | undefined): boolean => kind === 'english' || kind === 'acronym'

/** その位置が、かっこの中かどうか（0なら外） */
function depthAt(text: string, at: number): number {
  let depth = 0
  for (const ch of text.slice(0, at)) {
    if ('（(「『[［【'.includes(ch)) depth += 1
    if ('）)」』]］】'.includes(ch)) depth -= 1
  }
  return depth
}

/** @param raw もとの行（reading.text は [ ] を空白にしたものなので、文字はこちらから取る） */
export function planSplit(raw: string, reading: LineReading): SplitPlan | null {
  const { tokens, mora: total } = reading
  const cuts: { at: number; before: number; rank: 0 | 1 | 2 }[] = []
  let before = 0
  tokens.forEach((token, i) => {
    before += token.mora
    const next = tokens[i + 1]
    if (!next) return
    const at = token.start + token.surface.length
    if (depthAt(raw, at) !== 0) return
    if (token.kind === 'symbol') {
      if (!/^[\s、，,]+$/.test(raw.slice(token.start, at))) return
      // 英語の単語のあいだの空白は、文の切れ目とは限らない（読点のうしろなら切れる）
      const prev = tokens.slice(0, i).reverse().find((t) => t.kind !== 'symbol')
      const follow = tokens.slice(i + 1).find((t) => t.kind !== 'symbol')
      const comma = /[、,，]/.test(raw.slice(prev ? prev.start + prev.surface.length : 0, at))
      if (isLatinWord(prev?.kind) && isLatinWord(follow?.kind) && !comma) return
      // 「運命の ticket を握って」の空白は、英語の前後をあけただけ
      if (follow && PARTICLE_HEAD.test(follow.surface) && (follow.surface[0] === 'を' || isLatinWord(prev?.kind))) return
      if (prev?.surface === 'の') return
      cuts.push({ at, before, rank: 2 })
      return
    }
    if (next.kind !== 'word' && next.kind !== 'verb' && !(next.kind === 'kana' && FRESH.test(next.surface))) return
    if (next.kind === 'word' && token.kind !== 'word' && CLAUSE_END.test(token.surface)) {
      cuts.push({ at, before, rank: 1 })
      return
    }
    const prev = tokens[i - 1]
    if (token.kind === 'particle' && BREAK_AFTER.has(token.surface)) {
      // 「会いに行く」の「に」は、前後がひと続き
      if (prev?.kind === 'verb' && token.surface === 'に') return
      if (prev && SET_PHRASE.test(prev.surface)) return
      cuts.push({ at, before, rank: 0 })
    } else if (token.kind === 'kana' && token.surface.endsWith('を')) {
      cuts.push({ at, before, rank: 0 })
    }
  })
  // 片方だけ極端に短いと、かえって歌いにくい
  const usable = cuts.filter((c) => Math.min(c.before, total - c.before) >= Math.max(4, total * 0.3))
  const top = Math.max(...usable.map((c) => c.rank))
  const pool = usable.filter((c) => c.rank === top)
  if (pool.length === 0) return null
  const best = pool.reduce((a, b) => (Math.abs(b.before - total / 2) < Math.abs(a.before - total / 2) ? b : a))
  const first = raw.slice(0, best.at).replace(/[\s、，,]+$/, '')
  const second = raw.slice(best.at).replace(/^[\s、，,]+/, '')
  return first && second ? { first, second, moras: [best.before, total - best.before] } : null
}
