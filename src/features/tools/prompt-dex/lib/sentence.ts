import { fits, mapText, sliceOf, type Mapped } from './boundary'
import { KANA_PARTS, KANJI_KEEPS, nearGenresOf } from './synonyms'
import { fold, isLatin } from './text'

/**
 * 「疾走感のあるロック」「女性より男性がいい」のような、文の形の入力を読む。
 *
 * 規則で読むので、読めない言葉は必ずある。黙って捨てると「その言葉でも探した」と受け取られるので、
 * 使わなかったもの・外したものは、理由ごとに分けて画面に出す（search.ts の asideText）。
 */

export type AsideKind =
  /** 「〜ではない」と書いてあるので、当たる見本を外した */
  | 'excluded'
  /** 全部に合う見本が無いので、条件から外した */
  | 'dropped'
  /** 音楽の言葉だと分かるが、見本が無い */
  | 'nosample'
  /** 曲の途中で変わる話 */
  | 'flow'
  /** 声の指定ではなく、歌に出てくる人・聴く人の話 */
  | 'person'
  /** 作品や歌手の名前らしい */
  | 'name'
  /** 比べる相手・程度の話 */
  | 'mild'
  /** 声は決めない */
  | 'anyvoice'
  /** 読めなかった */
  | 'unused'

export interface Aside {
  kind: AsideKind
  word: string
  /** 見本を選んだあとで替えられるもの（声・速さ） */
  swappable?: boolean
}

export interface PickedWord {
  /** 探す言葉（squash した形） */
  word: string
  /** 画面に出す、書いてあったままの形 */
  shown: string
}

export interface SentenceRead {
  words: PickedWord[]
  excluded: PickedWord[]
  asides: Aside[]
}

/** 探すときに知っている言葉。form は文の中での形（切なく）、word は探す言葉（切ない） */
export interface Vocabulary { form: string; word: string }

/** 「切ない」から「切なく・切なさ・切なかった」なども読めるようにする */
export function withForms(words: string[]): Vocabulary[] {
  const out = words.map((w) => ({ form: w, word: w }))
  const known = new Set(words)
  for (const w of words) {
    // 「ローファイ」「きれい」の「い」は、形が変わらない
    if (!w.endsWith('イ') || w.length < 2 || w.endsWith('ファイ') || w === 'キレイ' || isLatin(w)) continue
    for (const end of ['ク', 'サ', 'カッタ', 'ケレ', 'ソウ', 'スギ', 'メ', 'ゲ']) {
      const form = w.slice(0, -1) + end
      if (!known.has(form)) out.push({ form, word: w })
    }
  }
  return out.sort((a, b) => b.form.length - a.form.length)
}

// ---------- 文の形 ----------

const EITHER = /男女(?:の|ボーカル)?(?:どちら|どっち|いずれ)でも(?:いい|良い|よい|可|ok)?|男女(?:は|を)?問わ(?:ず|ない)|[女男]性?(?:でも|か|と)[女男]性?(?:でも)(?:いい|良い|よい)?|(?:性別|声)(?:は|を)?(?:問わ(?:ず|ない)|(?:なん|何|どちら|どっち)でも(?:いい|良い|よい)?|おまかせ|お任せ)/g

/** 打ち消し。「静かなくらし」「ピアノがないと寂しい」を打ち消しと読まないよう、続きも見る */
const NOT = new RegExp(
  '^(?:ボーカル|の声|声|の音|感|系|っぽさ)?(?:な|い|の)?(?:感じ|曲|歌|の)?(?:は|が|を|も|に|で|く|し|とか)?(?:一切|いっさい|全く|まったく|全然|ぜんぜん|なるべく|できるだけ)?(?:'
  + '(?:では|じゃあ?|で)な(?:い|く)|な(?:い(?!と)|くて|く$|さそう)|なし(?!っ)|無し|無い|抜き|レス|以外|いらない|要らない|いりません|入れない|入れず|使わない|使わず|入って(?:い)?ない|(?:入ら|鳴ら|鳴らさ|弾か|叩か|出てこ|出て来|(?:入れ|使い|聴き|聞き)たく|(?:入れ|使って|入って)(?:て)?ほしく)(?:ない(?!と)|ず)|(?:は|が)?(?:苦手|嫌い|嫌だ|嫌$|避けたい|避けて|やめて|ng))',
)
const COMPARED = /^(?:の声|ボーカル|の曲|の歌|な曲)?より(?:も)?(?!の)/
/** 「ドラムは控えめ」「激しすぎない」。少しならよいとも読めるので、ほしいとも要らないとも決めない */
const SOFT = /^(?:は|が|を)?(?:控えめ|控え目|少なめ|少な目|弱め|ひかえめ)|^(?:に|く|が)?(?:なり|し)?(?:すぎ|過ぎ)(?:ない|ず|なく)/

/**
 * 「ピアノもギターも使わない」「ドラムとベースは入れない」。打ち消しは、並べた言葉の全部にかかる。
 * 「ピアノとギターなし」は「ピアノと、ギターなし」とも読めるので、「と」は後ろに助詞があるときだけにする。
 */
function sharesNot(link: string, not: string): boolean {
  if (link === 'も') return not.startsWith('も')
  return link === 'や' || link === 'とか' || (link === 'と' && /^[はがをも]/.test(not))
}

/** 人を指す言葉。声の話か、歌に出てくる人の話かを、続きで見分ける */
const PERSON = new Set(['女性', '女ノ人', '女ノ子', '女子', '女', '男性', '男ノ人', '男ノ子', '男子', '男'])
const VOICE_WORD = /声|ボーカル|ヴォーカル|ボイス|歌手|シンガー|ボーカリスト|歌声/
const AS_VOICE = new RegExp(
  `^(?:(?:の|っぽい)[^、。]{0,7}(?:${VOICE_WORD.source})|(?:${VOICE_WORD.source})|(?:たち)?(?:が|に|で)(?:歌|唄|うた)|が(?:いい|良い|よい|合)|(?:で|に(?:して)?)?(?:$|お願い))`,
)
/** 「女性の曲」。言葉の頭にあるときだけ声の話とみなす（「ふられた女の子の歌」は、歌に出てくる人） */
const OWN_SONG = /^の(?:曲|歌|ソング)$/
const AS_LISTENER = /^(?:に(?:も)?(?:贈|送|向け|捧|あげ|聴|聞|届|人気|ぴったり)|(?:へ|宛|向け|用|目線|視点|と(?:一緒|歌))|の(?:ため|気持|心|片|恋|物語|話))/

/** 曲の途中の場所。ここから先は、曲全体の話ではない */
const PLACE = /(?:最初|始め|はじめ|初め|出だし|歌い出し|冒頭|イントロ|前奏|前半|[abcd]メロ|間奏|落ちサビ|大サビ|ラスサビ|途中|最後|ラスト|終盤|終わり|後半|アウトロ|[12一二]番)(?!て|から最後|から[^、。]{1,6}まで|の(?!サビ|ほう|方|所|ところ|部分)|下車|[ァ-ヶー])|(?:だんだん|段々|徐々に|次第に|どんどん|少しずつ)/g

/** 「Aメロは静か、サビで爆発する」のように、ほかの場所と並んでいるときは、サビも途中の話になる */
const SABI = /サビ(?=で|は|から|だけ|に)/g
export const talksOfPlace = (keyword: string) => keyword.normalize('NFKC').toLowerCase().search(PLACE) >= 0

const TEMPO = /(?:bpm|テンポ(?:は)?)(\d{2,3})(?:くらい|ぐらい|前後|ほど|程度)?|(\d{2,3})bpm(?:くらい|ぐらい|前後|ほど|程度)?/g

/** 名前のあとに続く言い方 */
const LIKE = /^(?:さん|先生|ちゃん|くん)?(?:の曲|の歌)?(?:みたい|のよう(?:な|に)|っぽ[いくさ]|風(?=の|な|に|で|$)|に似)/
const QUOTED = /[「『“]([^「」『』“”]{1,60})[」』”](みたいな|みたいに|みたい|のような|のように|っぽい|風の|風な|風|系の|の曲|の歌|の主題歌|に似た)?/g

const STOP = new RegExp(
  '^(?:曲|楽曲|音楽|歌声|サビ|願|雰囲気|感|感じ|系|風|曲調|曲風|動画|作品|最高|素敵|自分|私|僕|俺|君|気分|気持|気持ち|時|時間|日|頃|場面|的|用|中|人|何|方|物|事|音|歌|声|全体|今|今日|毎日|一番|少|多|大好|好|必要|希望|お願|無|有|作|欲|流|聴|聞|使|合|贈|送|向|探|思|歌詞|イントロ|全部|題|主題|主人公|テーマ|印象|本当|絶対|普通|一緒|最近|誰|効|良|悪|似|見|入|出|来|行|始|終|付|持|言|書|弾|叫|鳴|響|乗|載|前|後|上|下|先|心'
  + '|シーン|イメージ|テイスト|ソング|サウンド|ナンバー|ミュージック|プロンプト|スタイル|ジャンル|タイプ|ボーカル|メロディ|メロディー|リズム|テンポ|バージョン|アレンジ|オススメ|suno|youtube|ai|mv|bgm|bpm|song|music|style|with|and|the|for|a|of|in|to)$', 'i',
)
/** ひらがなだけで書かれた、中身の薄い言い回し */
const HIRAGANA_STOP = /^(?:みたい|よう|っぽ|という|って|ほし|した|して|する|でき|くださ|おねがい|とても|すごく|すごい|もっと|ちょっと|すこし|なんか|なんとなく|かなり|ずっと|やっぱり|いつも|いつか|まるで|きっと|これ|それ|あれ|どれ|この|その|あの|どの|こんな|そんな|あんな|どんな|たく|たい|なる|なり|なっ|なれ|かか|ある|あり|あっ|いる|いい|よい|です|ます|まし|まで|から|けど|だけ|でも|しか|ので|のに|とき|こと|もの|やつ|うた|きょく|おすすめ|しみ|れる|られ|なく|ない|しい|しく|かん|さん|ちゃん|くん|たち|なら|ながら|ため|ところ|おまかせ|なんでも|きれい|かけた|かける|できれば|あんまり|あまり|そんなに|かも|ひとつ)/

/** 引用符でくくった名前を先に外す。「君の名は。」の「。」で文が切れてしまうため */
export function takeNames(keyword: string, isKnown: (text: string) => boolean): { rest: string; asides: Aside[] } {
  const asides: Aside[] = []
  const rest = keyword.replace(QUOTED, (all, name: string, like: string | undefined) => {
    if (!like && isKnown(name)) return all
    if (like && isKnown(name) && !/[。、！？!?]/.test(name) && name.length <= 4) return all
    asides.push({ kind: 'name', word: name.trim() })
    return ' '
  })
  return { rest, asides }
}

/** 文の中の「サビしい夜」は、曲のサビではなく「さびしい」。「サビしか」はサビ */
export const fixSabishii = (text: string) => text.normalize('NFKC').replace(/サビし(?=い|く|さ|げ|かった)/g, 'さびし')

type Mark = 'used' | null

export function readSentence(token: string, vocabulary: Vocabulary[], withPlace = talksOfPlace(token)): SentenceRead {
  const m = mapText(token)
  const size = m.text.length
  const marks: Mark[] = Array<Mark>(size).fill(null)
  const out: SentenceRead = { words: [], excluded: [], asides: [] }
  const use = (from: number, to: number) => { for (let i = from; i < to; i++) marks[i] = 'used' }
  const isUsed = (i: number) => marks[i] === 'used'
  /** 見本の無い分野。中の言葉（デスメタルのメタル）は、続けて読む */
  const named: { from: number; to: number }[] = []

  for (const hit of m.plain.matchAll(EITHER)) {
    use(hit.index, hit.index + hit[0].length)
    out.asides.push({ kind: 'anyvoice', word: sliceOf(m, hit.index, hit.index + hit[0].length) })
  }
  for (const hit of m.plain.matchAll(TEMPO)) {
    use(hit.index, hit.index + hit[0].length)
    const about = /(?:くらい|ぐらい|前後|ほど|程度)$/.test(hit[0])
    out.words.push({ word: `${hit[1] ?? hit[2]}${about ? '前後' : 'BPM'}`, shown: sliceOf(m, hit.index, hit.index + hit[0].length) })
  }
  const flows = flowRanges(m, withPlace)
  /** ほしい言葉として読んだ所。あとの打ち消しが、並べた前の言葉にもかかることがある */
  const wanted: { from: number; to: number; picked: PickedWord }[] = []

  for (let at = 0; at < size;) {
    if (isUsed(at)) { at += 1; continue }
    const near = nearWordAt(m, at)
    const hit = vocabulary.find(({ form }) => m.text.startsWith(form, at) && fits(m, at, at + form.length)
      && (!isLatin(form) || (!/[a-z0-9]/.test(m.gap[at] ? '' : m.text[at - 1] ?? '') && !/[a-z0-9]/.test(m.gap[at + form.length] ? '' : m.text[at + form.length] ?? ''))))
    if (near && near > (hit?.form.length ?? 0) && !named.some((n) => at < n.to)) {
      out.asides.push({ kind: 'nosample', word: sliceOf(m, at, at + near) })
      named.push({ from: at, to: at + near })
    }
    if (!hit) { at += 1; continue }
    const end = at + hit.form.length
    // 「祖母」の「母」、「港町」の「港」を拾ったときは、つながった言葉の全体を使ったことにする
    const [from, to] = compoundAt(m, at, end)
    use(from, to)
    const [had, hadNot] = [out.words.length, out.excluded.length]
    judge(m, from, to, hit.word, out, use, flows)
    if (out.words.length > had) wanted.push({ from, to, picked: out.words[out.words.length - 1] })
    if (out.excluded.length > hadNot) {
      const not = m.plain.slice(to)
      let start = from
      for (let last = wanted.pop(); last && sharesNot(m.plain.slice(last.to, start), not); last = wanted.pop()) {
        const { picked } = last
        out.words = out.words.filter((w) => w !== picked)
        out.excluded.push(picked)
        use(last.to, start)
        start = last.from
      }
    }
    at = to
  }

  for (const n of named) use(n.from, n.to)
  for (const f of flows) {
    out.asides.push({ kind: 'flow', word: sliceOf(m, f.from, f.to) })
    use(f.from, f.to)
  }
  out.asides.push(...leftovers(m, isUsed))
  const seen = new Set<string>()
  out.words = out.words.filter((w) => !seen.has(w.word) && seen.add(w.word))
  return out
}

/** 見つけた1語を、ほしい・要らない・声ではない、のどれかに分ける */
function judge(
  m: Mapped, at: number, end: number, word: string, out: SentenceRead,
  use: (from: number, to: number) => void, flows: { from: number; to: number }[],
) {
  if (flows.some((f) => at >= f.from && end <= f.to)) return
  const after = m.plain.slice(end)
  const picked = { word, shown: sliceOf(m, at, end) }
  const soft = SOFT.exec(/すぎ$|過ぎ$/.test(m.plain.slice(at, end)) ? `すぎ${after}` : after)
  if (soft) {
    const to = end + soft[0].length - (/すぎ$|過ぎ$/.test(m.plain.slice(at, end)) ? 2 : 0)
    use(end, to)
    out.asides.push({ kind: 'mild', word: sliceOf(m, at, to) })
    return
  }
  const not = NOT.exec(after)
  if (not) {
    use(end, end + not[0].length)
    out.excluded.push(picked)
    return
  }
  const person = PERSON.has(word)
  const compared = COMPARED.exec(after)
  if (compared) {
    use(end, end + compared[0].length)
    if (person || VOICE_WORD.test(fold(word)) || /ボーカル|声/.test(m.plain.slice(at, end))) out.excluded.push(picked)
    else out.asides.push({ kind: 'mild', word: sliceOf(m, at, end + compared[0].length) })
    return
  }
  // 「女の子の片思い」「男の子に向けた」は、声の指定ではない。勝手に声を決めない
  const listener = person ? AS_LISTENER.exec(after) : null
  // 「裏声がきれいな男性の歌」のように、前で声の話をしていれば、歌う人のこと
  const singer = OWN_SONG.test(after) && (at === 0 || VOICE_WORD.test(m.plain.slice(0, at)))
  if (person && (listener || !(AS_VOICE.test(after) || singer))) {
    // 「女の子の片思い」の「片思い」は、続けて読む
    if (listener && !listener[0].startsWith('の')) use(end, end + listener[0].length)
    out.asides.push({ kind: 'person', word: picked.shown })
    return
  }
  out.words.push(picked)
}

/** 1文字の漢字を拾ったときの、つながった言葉の範囲（港町・雨音） */
function compoundAt(m: Mapped, at: number, end: number): [number, number] {
  if (end - at === 1) {
    for (const word of KANJI_KEEPS[m.text[at]] ?? []) {
      const i = word.indexOf(m.text[at])
      if (at >= i && m.text.startsWith(word, at - i)) return [at - i, at - i + word.length]
    }
  }
  return [at, end]
}

/**
 * 曲の途中の話をしている範囲。
 * 「最後のサビで爆発するロック」「イントロが印象的な夏の歌」のように、最後に来る言葉は曲全体の話なので、範囲に入れない。
 */
function flowRanges(m: Mapped, withPlace: boolean): { from: number; to: number }[] {
  const starts = [...m.plain.matchAll(PLACE), ...(withPlace ? m.plain.matchAll(SABI) : [])].map((x) => x.index)
    // 「最後のサビで」は、ひと続きの場所
    .filter((at) => !/(?:の|落ち|大|ラス)$/.test(m.plain.slice(0, at)))
    .sort((a, b) => a - b)
  return starts.map((from, i) => {
    let to = starts[i + 1] ?? m.plain.length
    if (i === starts.length - 1) {
      const head = /^(.*?[ぁ-ん一-龠](?:る|た|い|な(?!る|り|っ)|く(?!な|す|て)|う))((?!ない|な$)[^はがをにで、]*[一-龠ァ-ヺa-z][^はがをにで、]*)$/.exec(m.plain.slice(from, to))
      if (head) to = from + head[1].length
      else to = from + m.plain.slice(from, to).replace(/(?:よう)?な?(?:感じの)?(?:曲|歌)$/, '').length
    }
    return { from, to }
  }).filter((f) => f.to > f.from)
}

/** その場所から始まる、見本の無い分野の名前の長さ。無ければ 0 */
function nearWordAt(m: Mapped, at: number): number {
  for (let n = Math.min(10, m.text.length - at); n >= 2; n--) {
    if (nearGenresOf(m.text.slice(at, at + n)).length > 0 && fits(m, at, at + n) && !isLatin(m.text.slice(at, at + n))) return n
  }
  return 0
}

const HIRAGANA_TAIL = /(?:な|の|に|が|を|は|で|する|した|と|っぽい|みたいな|かん)$/
/** 「〜の曲」「〜系」のように、言葉の後ろに付くだけのもの */
const SUFFIX = /(?:.(?:曲|歌|用|系|風|感|的)|曲調|音楽)$/

/** どこにも使わなかった言葉。書いてあったままの形で、出てきた順に返す */
function leftovers(m: Mapped, isUsed: (i: number) => boolean): Aside[] {
  const found: { from: number; to: number; kana?: boolean }[] = []
  // 「バス停」「ドラム缶」はカタカナと漢字をまとめて1つ、「立ち直る」のような組の動詞も1つとして見せる
  for (const hit of m.plain.matchAll(/[一-龠][きしちみりび]方|[一-龠][きしちみりびぎえけせれべげめ][一-龠]が?(?:[るすくうむぶつぐ]|らない|[らりれろさしせてきけげめべえわ][るたてすく]|い(?![いなま]))|[一-龠々ァ-ヺーa-z0-9&]+/g)) {
    const at = hit.index
    const end = at + hit[0].length
    let from = at
    let to = end
    while (from < to && isUsed(from)) from++
    while (to > from && isUsed(to - 1)) to--
    // 「バスドラム」の「バス」のように、残りが言葉の部品だけなら、使ったことにする
    if (from === to || (to - from < hit[0].length && KANA_PARTS.has(m.text.slice(from, to)))) continue
    if (/[ぁ-ん]/.test(hit[0])) {
      if (!STOP.test(hit[0][0])) found.push({ from: at, to: end })
      continue
    }
    // 半分だけ使った言葉は、残りだけを見せても何のことか分からないので、全体を見せる
    if (STOP.test(m.plain.slice(from, to))) continue
    const glued = (i: number) => m.script[i] === m.script[i - 1] && !m.gap[i]
    if (!SUFFIX.test(m.plain.slice(from, to))) {
      if (from > at && glued(from)) from = at
      if (to < end && glued(to)) to = end
    }
    let core = m.plain.slice(from, to)
    while (core.length > 2 && SUFFIX.test(core)) core = core.replace(/(?:曲調|音楽|.)$/, '')
    const next = m.plain[to] ?? ''
    if (core.length > 1 && to === from + core.length && !m.gap[to]) {
      // 「一人聴く」の「聴」は外し、「夜勤明け」「目立つ」は送りがなまで見せる
      if (STOP.test(core.slice(-1)) && /[くいうるけきっ]/.test(next)) core = core.slice(0, -1)
      else if (/[一-龠]$/.test(core) && /^[けりみえつびめ](?!たい)/.test(m.plain.slice(to))) core += next
    }
    if (!core || STOP.test(core) || /^\d+$/.test(core) || /^[ァ-ヺーa-z&]$/.test(core)) continue
    const whole = to === from + core.length
    to = from + core.length
    if (core.length === 1) {
      if (!m.gap[from] && isUsed(from - 1)) continue
      // 「走る」「眩しい」のような動きや様子は、送りがなまで見せる。「泣いてる」「走りながら」「眠くならない」は、そこまでで1つ
      const okuri = whole ? /^[ぁ-ん]?[いっんしえけせてめれべげき]?[てで]い?[るた](?![ぁ-ん]?[いう])|^[ぁ-ん]?[いきしちみりぎび]ながら|^[ぁ-ん]?く(?:なら)?ない|^[ぁ-ん]?くなる|^りしきる/.exec(m.plain.slice(to))?.[0] ?? /^(?!から|まで|より|っぽ|みたい|な(?:感|曲))(?:[ぁ-ん]{0,2}?[るうくすつむぶぐいた]|(?![のをにはがでと])[ぁ-ん]{1,3}?(?=[のをにはがでとて]|$))/.exec(m.plain.slice(to))?.[0] ?? '' : ''
      to += okuri.length
    }
    // 「お姫様」「ご飯」の頭の字も、いっしょに見せる
    if (from > 0 && /[おご]/.test(m.plain[from - 1]) && !isUsed(from - 1) && m.script[from] === 'kanji' && !m.gap[from]
      && (m.gap[from - 1] || m.script[from - 2] !== 'hira' || /[のとをにはがで]/.test(m.plain[from - 2]))) from -= 1
    found.push({ from, to })
  }
  // ひらがなだけの言葉。送りがなの続きではなく、語の頭から始まるものだけ（「毎日の」のあとの「ほのぼの」）
  const shown = (at: number) => found.some((f) => at >= f.from && at < f.to)
  const open = (at: number) => m.script[at] === 'hira' && !isUsed(at) && !shown(at)
  for (let i = 0; i < m.plain.length; i++) {
    if (!open(i) || (i > 0 && open(i - 1) && !m.gap[i])) continue
    let to = i + 1
    while (to < m.plain.length && open(to) && !m.gap[to]) to++
    let from = i
    if (!m.gap[from]) {
      if (!/[のをにはがでとも]/.test(m.plain[from])) continue
      from += 1
    }
    let core = m.plain.slice(from, to)
    while (!/^(..)\1$/.test(core) && HIRAGANA_TAIL.test(core)) core = core.replace(HIRAGANA_TAIL, '')
    if (core.length >= 3 && !HIRAGANA_STOP.test(core)) found.push({ from, to: from + core.length, kana: true })
  }
  return found.sort((a, b) => a.from - b.from).map(({ from, to, kana }) => ({
    // 「ロボットみたいな声」は、名前ではなく声のたとえ
    kind: !kana && LIKE.test(m.plain.slice(to)) && !/^(?:みたいな|のような|っぽい)(?:歌)?声/.test(m.plain.slice(to)) ? 'name' : 'unused', word: sliceOf(m, from, to),
  }))
}
