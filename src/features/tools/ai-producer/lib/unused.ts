import type { Flow } from './flow'
import { EITHER_VOICE, EMPTY_WORDS, ERAS, LIKE_SUFFIX, NOT_A_NAME, TEMPO_EN, TEMPO_JA, type TextRead } from './read'
import { escapeRe, GENRE_EN, INSTRUMENT_EN, MOOD_EN, negationLength, normalize, OTHER_MOOD_EN, scanJapanese, takeWords, VOICE_EN } from './scan'
import { FEELS, SCENES, VOICE_QUALITIES } from './vocab'

/**
 * 狙いの文のうち、どこにも使わなかった所を拾い出す。
 *
 * 規則で読むので、読めない言葉は必ずある。黙って捨てると、書いた人は「伝わった」と思ってしまうので、
 * 使わなかった所を、書かれていたままの言葉で見せる。
 */

/** 使った理由・使わなかった理由ごとに、まとめて見せる */
export interface Unused {
  /** word＝読めなかった／name＝作品や人の名前らしい／over＝読めたが、しぼった */
  kind: 'word' | 'name' | 'over'
  items: string[]
  reason: string
}

const MARK = '\uE000'
/** 声の話をしている言い回し。読めたときは、まとめて「使った」とみなす */
const VOICE_WORDS = /(おじさん|おばさん|おじいさん|おばあさん|おじいちゃん|おばあちゃん|お姉さん|お兄さん|女の人|男の人|女の子|男の子|女性|男性|少女|少年|男女|女|男)(の|が|による)?(?=[^、。]{0,10}?(ラッパー|ラップ|mc|ボーカル|ヴォーカル|歌声|声|歌[うっいわ]|デュエット))|ラッパー|ボーカル|ヴォーカル|歌声|声(?!援)|シンガー|歌手|デュエット|(では?なく|じゃなく)て?[、\s]*(女性|男性|女|男)|(女性|男性|女|男)より(も)?(女性|男性|女|男)/
const NUMBERS = /\d{2,3}\s*([-~〜]\s*\d{2,3})?\s*bpm|bpm\s*[:=]?\s*\d{2,3}|テンポ\s*(は|を)?\s*\d{2,3}|\d{1,2}(\.\d)?\s*分\s*半?(くらい|ぐらい|ほど|程度|前後|以内)?|\d{2,3}\s*秒(くらい|ぐらい|ほど|程度|以内)?/
/** それだけでは音の希望にも物語にもならない、ひらがなの言い回し */
const HIRAGANA_FUNC = /^(?:みたい|よう|っぽ[いくさ]?|という|って|ほし[いく]|したい|りたい|れたい|えたい|ください|くださ|おねがい|します|しました|です|ます|まし|ました|ません|あ[るり]|あって|な[いくし]|なくて|い[るい]|なる|なり|なって|なった|した|して|する|しま|できれば|でき[るた]|でし|れる|られ|けれど|けど|だけど|でも|から|まで|くらい|ぐらい|ほど|とても|すごく|すごい|もっと|ちょっと|すこし|なんか|なんとなく|かなり|ずっと|いい|よい|よく|よさ|これ|それ|あの|この|その|こと|とき|ところ|もの|やつ|ため|ながら|たい|たく|だけ|など|とか|そう|どう|ので|のに|たり|てる|あと|また|そして|ついでに|なるべく|できるだけ|ひと|みな|みんな|わたし|ぼく|あなた|[はがをにでとのもなくていへやかるただしれさみんねよっぽきりうせけ])+$/
const REQUEST = /(?:(?:に|を|が)?(?:作って|つくって|作りたい|つくりたい|してほしい|して欲しい|してください|してみたい|したい|お願いします|おねがいします|お願い|ほしい|欲しい|入れたい|使いたい|入れて|使って|にして|いいな|いい|良い|よい)(?:です|な|ね)?)+$/
const HEAD_NOUN = /(?:(?:みたいな|のような|ような|っぽい|的な|という|な|の)?(?:曲|楽曲|歌|音楽|ソング|ナンバー|感じ|雰囲気|イメージ|テイスト|サウンド|もの|やつ|作品|bgm))+$/
const ENGLISH_FUNC = /\b(a|an|the|and|or|but|with|of|for|in|on|to|at|by|from|about|that|this|is|are|be|it|i|want|like|song|music|track|make|please|some|very|really|feel|feeling|sound|sounding|style|vibe|vibes|my|me|tempo)\b/g

/** 前後の助詞や「〜な曲」を外して、言葉の芯だけにする */
function trim(piece: string, afterUsed: boolean): string {
  let s = piece.trim()
  // 使った言葉のすぐ後ろに残った、送りがなや助詞
  if (afterUsed) {
    s = s.replace(/^(?:しい|しく|しめ|しさ|って|った|から|まで|より|けど|だけど|ような|みたいな|っぽい|的な|感のある|感じの|感じ|[いなくすにでがをはのともてさ]|る|した|する|して|れる|ある|感)+(?=[一-龠々ァ-ヶa-z0-9「『]|$)/, '')
    if (/^[ぁ-ん]/.test(s)) s = s.replace(/^(?:しい|ける|[いなくにでがをはのともてる])(?=[ぁ-ん]{3,})/, '')
  }
  s = s.replace(/\s+/g, ' ')
  for (let before = ''; before !== s;) {
    before = s
    s = s.replace(REQUEST, '').replace(HEAD_NOUN, '').replace(/(?:では|には|とは|にも|から|まで|けど|だけど|ので|[はがをにでとのもへや])$/, '').trim()
  }
  return s
}

/** 場所の言葉だけが残ったもの（「イントロは、ドラムなし」のイントロ）。中身は、もう使っている */
const ONLY_PLACE = /^(イントロ|前奏|[a-d]メロ|(最後の)?サビ|間奏|アウトロ|最後|最初|途中|[12]番|前半|後半)$/

/** 文の頭から始まる、ひらがなだけの言葉。送りがなの切れはしではないので、「うるさくない」のような形容も拾う */
const HIRAGANA_HEAD = /^(?:なんでも|どんな|おまかせ|とにかく|なにか|どこか|いつも|いつか|やっぱり|ただし?|それ|これ|あれ|そんな|こんな|あんな|できれば|できるだけ|なるべく|ください|おねがい|します|です|ます|ほしい|したい|みたいな|ような|という|こと|もの|とき|いい|よい|する|した|して|ある|いる|なる|ない|まるで|きっと|ちょっと|もっと|すごく|とても|かなり|ずっと|だけ|から|まで|けど|でも|しか|[はがをにでとのもへやねよかなだ])+$/

function hasMeaning(piece: string, head = false): boolean {
  if (ONLY_PLACE.test(piece)) return false
  const bits = piece.match(/[一-龠々ァ-ヶー0-9]+[ぁ-ん]*|[a-z][a-z0-9'&.-]*|[ぁ-ん]+/g) ?? []
  return bits.some((b, i) => {
    if (head && i === 0 && /^[ぁ-んー]{4,}$/.test(b) && piece.startsWith(b)) return !HIRAGANA_HEAD.test(b)
    if (/^[ぁ-んー]+$/.test(b)) return b.length >= 3 && !HIRAGANA_FUNC.test(b)
    if (/^[0-9]+[ぁ-ん]*$/.test(b) || /^[ァ-ヶー]$/.test(b)) return false
    return !EMPTY_WORDS.test(b)
  })
}

export function leftoversOf(source: string, read: TextRead, flow: Flow, names: string[]): Unused[] {
  const text = normalize(source)
  // 流れとして読んだ所には、もう印が付いている
  let rest = flow.rest || text
  const cover = (from: number, to: number) => { rest = rest.slice(0, from) + MARK.repeat(to - from) + rest.slice(to) }
  const wipe = (re: RegExp) => {
    for (const m of rest.matchAll(new RegExp(re.source, 'g'))) if (m[0]) cover(m.index, m.index + m[0].length)
  }
  for (const h of scanJapanese(rest)) {
    const end = h.index + h.word.length
    cover(h.index, end + (h.negated ? negationLength(text, end) : 0))
  }
  for (const [re] of ERAS) wipe(re)
  for (const [re] of TEMPO_JA) wipe(re)
  for (const f of FEELS) wipe(f.re)
  wipe(EITHER_VOICE)
  wipe(NUMBERS)
  wipe(/転調|(最初|始め|頭)から(最後|終わり)まで|全体(的)?に|全体を通して/)
  wipe(TEMPO_EN)
  if (read.voice) {
    const q = VOICE_QUALITIES.find((x) => x.id === read.voice!.quality)
    for (const w of q?.ja ?? []) wipe(new RegExp(escapeRe(normalize(w))))
    wipe(VOICE_WORDS)
  }
  for (const scene of read.scenes) {
    const re = SCENES.find((s) => s.label === scene.label)!.re
    for (const m of text.matchAll(new RegExp(re.source, 'gi'))) {
      const end = m.index + m[0].length
      // 「夜行バス」の「夜」だけを使ったことにすると、「行バス」が残ってしまう
      if (/[一-龠々]/.test(m[0]) && ([end, m.index - 1].some((i) => /[一-龠々]/.test(text[i] ?? '') && rest[i] !== MARK))) continue
      if (/^[ァ-ヶー]+$/.test(m[0]) && (/[ァ-ヶー]/.test(text[end] ?? '') || /[ァ-ヶー]/.test(text[m.index - 1] ?? ''))) continue
      cover(m.index, end)
    }
  }
  // 英語は、語ごとに空白へ置き替わるので、印に直す
  for (const re of [GENRE_EN, MOOD_EN, OTHER_MOOD_EN, INSTRUMENT_EN, VOICE_EN]) rest = takeWords(rest, re).rest
  rest = rest.replace(ENGLISH_FUNC, (w) => ' '.repeat(w.length))

  const words: string[] = []
  const likes = [...names]
  const original = source.length === text.length ? source : text
  for (const m of rest.matchAll(/[^\uE000、,。.!?;:\n「」『』()"“”…・]+/g)) {
    const raw = m[0]
    if (!raw.trim()) continue
    // 「○○みたいな」「○○風の」。○○が名前なら、音の希望としては使えない
    const like = /^(.*?)(さん|先生|ちゃん|くん)?(?:の曲|の歌)?(っぽ[いくさ]|みたい|風(?=の|な|に|で|$)|のような|のように)/.exec(raw)
    if (like && names.length > 0 && like[1].trim() === '') continue
    const name = trim(like ? like[1] : '', true)
    if (name.length >= 2 && !NOT_A_NAME.test(name) && !/[ぁ-ん]{2,}[^ぁ-ん]|[をがにで]/.test(name) && hasMeaning(name)) {
      const at = text.indexOf(name, m.index)
      likes.push(original.slice(at, at + name.length))
      continue
    }
    const after = m.index > 0 && rest[m.index - 1] === MARK
    // 「（ミュージカル）みたいに語りから歌になる」。使った言葉のたとえだけを外し、続きは見る
    const piece = trim(after ? raw.trim().replace(LIKE_SUFFIX, '').replace(/^[なに]/, '') : raw, after)
    if (!hasMeaning(piece, !after)) continue
    const at = text.indexOf(piece, m.index)
    words.push(at >= 0 ? original.slice(at, at + piece.length) : piece)
  }
  const out: Unused[] = []
  if (likes.length > 0) {
    out.push({
      kind: 'name', items: [...new Set(likes)],
      reason: '作品や歌手の名前なら、スタイル欄には使わないほうが安全です（作るのに失敗することがあります）。入れていないので、その曲の声・楽器・速さを、言葉で書き足してください。',
    })
  }
  if (words.length > 0) {
    out.push({
      kind: 'word', items: [...new Set(words)],
      reason: '音の希望としては読み取れず、スタイル欄に入れていません。物語や場面の話なら、歌詞に書くと伝わります。音の話なら、「激しい」「ゆっくり」「ピアノ」のような言葉に言い換えてください。',
    })
  }
  return out
}
