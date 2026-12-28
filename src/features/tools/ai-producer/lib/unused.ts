import type { Flow } from './flow'
import { ERAS, isEmptyWord, LIKE_SUFFIX, NOT_A_NAME, type TextRead } from './read'
import { GENRE_EN, INSTRUMENT_EN, MOOD_EN, affirmed, MILDLY, negationLength, normalize, OTHER_MOOD_EN, scanJapanese, scanLatin, takeWords, VOICE_EN } from './scan'
import { readTempo, TEMPO_EN } from './tempo'
import { FEELS, SCENES } from './vocab'
import { EITHER_VOICE, voiceSpans } from './voice'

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
const NUMBERS = /\d{2,3}\s*([-~〜]\s*\d{2,3})?\s*bpm|bpm\s*[:=]?\s*\d{2,3}|テンポ\s*(は|を)?\s*\d{2,3}|\d{1,2}(\.\d)?\s*分\s*半?(くらい|ぐらい|ほど|程度|前後|以内)?|\d{2,3}\s*秒(くらい|ぐらい|ほど|程度|以内)?/
/** それだけでは音の希望にも物語にもならない、ひらがなの言い回し */
const HIRAGANA_FUNC = /^(?:ちょうど|みたい|よう|っぽ[いくさ]?|という|って|ほし[いく]|したい|りたい|れたい|えたい|ください|くださ|おねがい|します|しました|です|ます|まし|ました|ません|あ[るり]|あって|な[いくし]|なくて|い[るい]|なる|なり|なって|なった|した|して|する|しま|できれば|でき[るた]|でし|れる|られ|けれど|けど|だけど|でも|から|まで|くらい|ぐらい|ほど|とても|すごく|すごい|もっと|ちょっと|すこし|なんか|なんとなく|かなり|ずっと|いい|よい|よく|よさ|これ|それ|あの|この|その|こと|とき|ところ|もの|やつ|ため|ながら|たい|たく|だけ|など|とか|そう|どう|ので|のに|たり|てる|あと|また|そして|ついでに|まじり|なるべく|できるだけ|ひと|みな|みんな|わたし|ぼく|あなた|[はがをにでとのもなくていへやかるただしれさみんねよっぽきりうせけ])+$/
const REQUEST = /(?:(?:に|を|が)?(?:作って|つくって|作りたい|つくりたい|してほしい|して欲しい|してください|してみたい|したい|お願いします|おねがいします|お願い|ほしい|欲しい|入れたい|使いたい|入れて|使って|にして|いいな|いい|良い|よい)(?:です|な|ね)?)+$/
const HEAD_NOUN = /(?:(?:みたいな|のような|ような|っぽい|的な|という|な|の)?(?:曲|楽曲|歌|音楽|ソング|ナンバー|感じ|雰囲気|イメージ|テイスト|サウンド|もの|やつ|作品|bgm))+$/
/** 「Aメロ」の A は、英語の a ではない。取ると「メロは男」という切れた言葉になる */
const ENGLISH_FUNC = /\b(a|an|the|and|or|but|with|of|for|in|on|to|at|by|from|about|that|this|is|are|be|it|i|want|like|song|music|track|make|please|some|very|really|feel|feeling|sound|sounding|style|vibe|vibes|my|me|tempo)\b(?!メロ)/g

/** 「流したい」の「したい」は、「流す」の一部。取ると「流」だけが残って、書いた覚えのない言葉になる */
const dropRequest = (all: string, at: number, whole: string) =>
  (all.startsWith('し') && /(^|[^一-龠々])[一-龠々]$/.test(whole.slice(0, at)) ? all : '')

/** 「ちょっと」「ずっと」の「と」は、助詞ではない。取ると「ちょっ」という切れた言葉になる */
const dropParticle = (all: string, at: number, whole: string) => ((all === 'と' && /[っッ]$/.test(whole.slice(0, at))) || (all === 'や' && whole.slice(0, at).endsWith('い')) ? all : '')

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
    s = s.replace(REQUEST, dropRequest).replace(HEAD_NOUN, '').replace(/(?:なのに|なので|だから|ですが|では|には|とは|にも|から|まで|けど|だけど|ので|[はがをにでとのもへや])$/, dropParticle).trim()
  }
  return s
}

/** 場所の言葉だけが残ったもの（「イントロは、ドラムなし」のイントロ）。中身は、もう使っている */
const ONLY_PLACE = /^(イントロ|前奏|[a-d]メロ|(最後の)?サビ|間奏|アウトロ|最後|最初|途中|[12]番|前半|後半)$/

/** 文の頭から始まる、ひらがなだけの言葉。送りがなの切れはしではないので、「うるさくない」のような形容も拾う */
const HIRAGANA_HEAD = /^(?:なんでも|どんな|おまかせ|とにかく|なにか|どこか|いつも|いつか|やっぱり|ただし?|それ|これ|あれ|そんな|こんな|あんな|できれば|できるだけ|なるべく|ください|おねがい|します|です|ます|ほしい|したい|みたいな|ような|という|こと|もの|とき|いい|よい|する|した|して|ある|いる|なる|ない|まるで|きっと|ちょっと|もっと|すごく|とても|かなり|ずっと|だけ|から|まで|けど|でも|しか|[はがをにでとのもへやねよかなだ])+$/

function hasMeaning(piece: string, read: TextRead, head = false): boolean {
  if (ONLY_PLACE.test(piece)) return false
  const bits = piece.match(/[一-龠々ァ-ヶー0-9]+[ぁ-ん]*|[a-z][a-z0-9'&.-]*|[ぁ-ん]+/g) ?? []
  return bits.some((b, i) => {
    if (head && i === 0 && /^[ぁ-んー]{4,}$/.test(b) && piece.startsWith(b)) return !HIRAGANA_HEAD.test(b)
    if (/^[ぁ-んー]+$/.test(b)) return b.length >= 3 && !HIRAGANA_FUNC.test(b)
    if (/^[0-9]+[ぁ-ん]*$/.test(b) || /^[ァ-ヶー]$/.test(b)) return false
    return !isEmptyWord(b, read)
  })
}

/**
 * 「恋人」の「恋」だけを使ったときに、「人を待つ」と切らない。漢字の続きは、つなげて見せる。
 * ただし「昔好きだった」の「昔」と「好き」は、別の言葉。送りがなのある言葉は、そこで切れているとみなす。
 */
function wholeWord(text: string, from: number, to: number, used: [number, number][]): [number, number] {
  const apart = (i: number) => used.some(([a, b]) => i >= a && i < b && /[ぁ-ん]/.test(text.slice(a, b)))
  const kanji = (i: number) => /[一-龠々]/.test(text[i] ?? '') && !apart(i)
  let [a, b] = [from, to]
  while (kanji(a) && kanji(a - 1)) a -= 1
  while (kanji(b - 1) && kanji(b)) b += 1
  // 「声で歌う」「男性」だけでは、何のことか分からない。だれの声か・どのパートかまで見せる
  const whose = /(?:子ども|子供|こども|キッズ|赤ちゃん|おじいさん|おばあさん)(?:たち)?の$/.exec(text.slice(0, a))
  if (whose && /^(声|歌声|合唱)/.test(text.slice(a))) a -= whose[0].length
  const part = /(?:コーラス|ハモリ|ラップ)(?:は|が)$/.exec(text.slice(0, a))
  if (part && /^(男|女)/.test(text.slice(a))) a -= part[0].length
  if (/^(男|女)/.test(text.slice(a))) b += /^の?(?:コーラス|ハモリ)/.exec(text.slice(b))?.[0].length ?? 0
  return [a, b]
}

export function leftoversOf(source: string, read: TextRead, flow: Flow, names: string[], bpm = '', voices: [number, number][] = []): Unused[] {
  const text = normalize(source)
  // 流れとして読んだ所には、もう印が付いている
  let rest = flow.rest || text
  const cover = (from: number, to: number) => { rest = rest.slice(0, from) + MARK.repeat(to - from) + rest.slice(to) }
  const wipe = (re: RegExp) => {
    for (const m of rest.matchAll(new RegExp(re.source, 'g'))) if (m[0]) cover(m.index, m.index + m[0].length)
  }
  // 続く言葉まで見て決めるものは、印を付ける前に場所を調べる
  const spans = [...voiceSpans(rest, read.voice), ...voices]
  const pace = readTempo(rest)
  const usedWords: [number, number][] = []
  const mild: string[] = []
  const slack: string[] = []
  const original = source.length === text.length ? source : text
  const feels = FEELS.flatMap((f) => [...rest.matchAll(new RegExp(f.re.source, 'g'))].map((m) => [m.index, m.index + m[0].length]))
  for (const h of [...scanJapanese(rest), ...scanLatin(rest).filter((x) => x.negated)]) {
    const end = 'end' in h ? h.end : h.index + h.word.length
    // 「あんまり暗くしたくない」は、「あんまり」まで1つの言葉として見せる
    const soft = h.excess ? MILDLY.exec(text.slice(Math.max(0, h.index - 8), h.index))?.[0].length ?? 0 : 0
    if (h.excess && !feels.some(([a, b]) => h.index < b && end > a)) mild.push(original.slice(h.index - soft, end + negationLength(text, end)))
    cover(h.index - soft, end + (h.negated ? negationLength(text, end) : 0))
    usedWords.push([h.index, end])
  }
  // 「高すぎない声」。高い・低いは中身の薄い言葉として飛ばすので、ここで拾わないと黙って消える
  for (const m of rest.matchAll(/(?:高|低|大き|小さ|長|短|強|弱|若|太|細)(?:す|過)ぎ(?:ない|ず)/g)) {
    mild.push(original.slice(m.index, m.index + m[0].length))
    cover(m.index, m.index + m[0].length)
  }
  for (const [re] of ERAS) wipe(re)
  for (const [from, to] of [...pace.used, ...spans]) cover(from, to)
  for (const n of pace.not) {
    // 「速すぎない、ゆっくりした曲」は、ゆっくりのほうで叶えている
    const met = !bpm && pace.tempo?.tag === (n.way === 'fast' ? 'slow tempo' : 'fast tempo')
    if (!met) slack.push(original.slice(n.from, n.to))
    cover(n.from, n.to)
  }
  if (read.noRap) wipe(/ラップ(?:は|を|も|が)?(?:なし|無し|抜き|以外|禁止|(?:い|要)らない|入れない|使わない|しない|では?ない|じゃない|なくて?)?/)
  for (const f of FEELS) wipe(f.re)
  wipe(EITHER_VOICE)
  wipe(NUMBERS)
  if (flow.keyChange || affirmed(text, /転調/)) wipe(/転調/)
  wipe(/(最初|始め|頭)から(最後|終わり)まで|全体(的)?に|全体を通して/)
  wipe(TEMPO_EN)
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
  // 「演歌とEDMを混ぜた」の EDM のように、英語を使ったあとの空きは区切り。前後の「と」「を混ぜた」を、1つの言葉としてつなげない
  rest = rest.replace(/ {2,}/g, (w) => MARK.repeat(w.length))

  const words: string[] = []
  const likes = [...names]
  for (const m of rest.matchAll(/[^\uE000、,。.!?;:\n「」『』()"“”…・]+/g)) {
    const raw = m[0]
    if (!raw.trim()) continue
    // 「○○みたいな」「○○風の」。○○が名前なら、音の希望としては使えない
    const like = /^(.*?)(さん|先生|ちゃん|くん)?(?:の曲|の歌)?(っぽ[いくさ]|みたい|風(?=の|な|に|で|$)|のような|のように)/.exec(raw)
    if (like && names.length > 0 && like[1].trim() === '') continue
    const name = trim(like ? like[1] : '', true)
    if (name.length >= 2 && !NOT_A_NAME.test(name) && !/^(男|女)/.test(name) && !/[ぁ-ん]{2,}[^ぁ-ん]|[をがにで]/.test(name) && hasMeaning(name, read)) {
      const at = text.indexOf(name, m.index)
      likes.push(original.slice(at, at + name.length))
      continue
    }
    const after = m.index > 0 && rest[m.index - 1] === MARK
    // 「（ミュージカル）みたいに語りから歌になる」。使った言葉のたとえだけを外し、続きは見る
    const piece = trim(after ? raw.trim().replace(LIKE_SUFFIX, '').replace(/^[なに]/, '') : raw, after)
    if (!hasMeaning(piece, read, !after)) continue
    const at = text.indexOf(piece, m.index)
    words.push(at >= 0 ? original.slice(...wholeWord(text, at, at + piece.length, usedWords)) : piece)
  }
  const out: Unused[] = []
  if (likes.length > 0) {
    out.push({
      kind: 'name', items: [...new Set(likes)],
      reason: '作品や歌手の名前なら、スタイル欄には使わないほうが安全です（作るのに失敗することがあります）。入れていないので、その曲の声・楽器・速さを、言葉で書き足してください。',
    })
  }
  if (slack.length > 0) {
    out.push({
      kind: 'word', items: [...new Set(slack)],
      reason: bpm ? `速さは、数字（${bpm}）のほうを使いました。合わなければ、数字を変えてください。`
        : '「速くない」「遅くない」だけでは、どのくらいの速さかを決められないので、スタイル欄に入れていません。「ゆっくり」のような言葉か、BPM の数字で書いてください。',
    })
  }
  if (mild.length > 0) {
    out.push({
      kind: 'word', items: [...new Set(mild)],
      reason: '「〜すぎない」「あまり〜ない」は、少しならよいという意味にも読めるので、スタイル欄にも、入れない音にも入れていません。ほしい雰囲気のほうを、「落ち着いた」「控えめに切ない」のように書いてください。',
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
