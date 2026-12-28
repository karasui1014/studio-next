import type { PlaceId } from './flow'
import { NOT_VOCAL, INST_EN, VOICE_EN, affirmed, blank, escapeRe, negatedAfter, negationLength, normalize, takeWords, type JaHit } from './scan'
import { SINGERS, VOICE_QUALITIES, type SingerId } from './vocab'

/**
 * だれの声か・どんな声かを読む。
 *
 * 書き方は大きく2通りある。どちらも読めないと、いちばん大事な指定が黙って消えてしまう。
 * - 声の持ち主が先：「女性の優しい声で」「男の人が歌う」
 * - 声の話が先：「ボーカルは女性」「声は低めの男性」「歌うのは女の子」
 */

export interface VoiceHit {
  singer: SingerId | null
  quality: string | null
  /** 日本語で書かれていたときの、スタイル欄に入れる英語 */
  tag: string
  label: string
}

export function voiceTag(singer: string, quality: string | null): string {
  const s = SINGERS.find((x) => x.id === singer)
  if (!s) return ''
  if (s.id === 'inst') return s.tag
  const q = VOICE_QUALITIES.find((x) => x.id === quality)
  return q ? `${q.tag} ${s.tag}` : s.tag
}

const labelOf = (id: SingerId) => SINGERS.find((s) => s.id === id)!.label

const VOICE_NOUN = 'ボーカリスト|ボーカル|ヴォーカル|ボイス|歌声|歌い手|歌手|シンガー|声'
/** 声の話の始まり。「バックボーカル」「コーラス」は、主役の声ではないので入れない */
const TOPIC = `(?:メイン|リード)?(?:${VOICE_NOUN}|歌う(?:の|人|ひと)|歌(?=は[^、。\\n]{0,8}(?:女性|男性|女の子|男の子)(?:$|[、。]|で(?:$|[、。])|に(?:し|お願い)|がいい)))`
const WHO = '女の人|男の人|女の子|男の子|おんなの子|おとこの子|お姉さん|お兄さん|おじいさん|おばあさん|おじいちゃん|おばあちゃん|おじさん|おばさん|女性|男性|女子|男子|少女|少年|女|男'
/** 声の持ち主ではなく、歌いかける相手・題材・目線の話 */
const NOT_WHO = /^(に向け|へ向け|むけ|向け|にむけ|に贈|へ贈|に送|へ送|に届|へ届|へ|のため|目線|視点|の気持ち|の心|の人生|漫画|マンガ|に歌いかけ|を応援|を歌|についての|同士の恋|どうしの恋)/

const singerOf = (who: string): SingerId => {
  const girl = /^(女|おんな|少女|お姉|おば)/.test(who)
  return /の子$|^少/.test(who) ? (girl ? 'girl' : 'boy') : girl ? 'female' : 'male'
}

/** 「声の感じ」を添えてよい、声の話の続き。「で」から先は、もう声の話ではないことが多い */
const AFTER_TOPIC = new RegExp(`(?:${VOICE_NOUN}|歌い方)(?:は|が|も|を|:)([^、,。\\nで]{1,14})`, 'g')

/** 「力強い男性ボーカル」のような、声の話をしている所だけから声の感じを読む */
function readQuality(text: string): string | null {
  // 歌い方の言葉だけで声の話だと分かるもの
  const own: [RegExp, string][] = [
    [/こぶし|ビブラート/, 'vibrato'], [/ウィスパー|ささやくよう/, 'breathy'], [/ハスキー/, 'husky'],
    [/(ささや|つぶや|囁|呟)[くき](よう|歌|声|ボーカル)|ウィスパー/, 'breathy'], [/シャウト|絶叫|がなる|がなり|叫ぶ(よう|歌|声|ボーカル)/, 'shout'], [/デスボイス|デスボ|グロウル/, 'growl'], [/ファルセット|裏声/, 'falsetto'],
    [/ハイトーン/, 'high'], [/イケボ/, 'low'], [/早口|はやくち/, 'rapid'],
  ]
  const sure = own.find(([re]) => affirmed(text, re))
  if (sure) return sure[1]
  const find = (around: string) => VOICE_QUALITIES.find((q) => q.ja.some((w) => affirmed(around, new RegExp(escapeRe(normalize(w))))))?.id ?? null
  // 「女性ボーカル（透明感のある）」のように、かっこで後ろに添える書き方も読む
  for (const m of text.matchAll(/([^、,。\n;；]{0,14})(ボーカル|ヴォーカル|歌声|歌い方|声|シンガー|歌手|ボイス)(?:\(([^)]{1,30})\))?/g)) {
    const hit = find(`${m[1]}、${m[3] ?? ''}`)
    if (hit) return hit
  }
  for (const m of text.matchAll(AFTER_TOPIC)) {
    const hit = find(m[1])
    if (hit) return hit
  }
  return null
}

/** 声の話の続きに書かれた言葉か（「声は優しい女性」の「優しい」）。曲全体の雰囲気には数えない */
export function aboutVoice(text: string, from: number, to: number): boolean {
  return /^[^、,。\n]{0,8}(ボーカル|ヴォーカル|歌声|声(?!援)|歌い方|シンガー)/.test(text.slice(to))
    || new RegExp(`(?:${VOICE_NOUN}|歌い方)(?:は|が|も|を|:)[^、,。\\nで]{0,8}$`).test(text.slice(0, from))
}

/** 「男女どちらでも」。どちらかに決めつけず、聴き比べてもらう */
export const EITHER_VOICE = /男女(は|の声は)?(どちら|どっち)でも|(男性|男)(でも|か)(女性|女)(でも|か)?(いい|よい|良い|どちら|どっち)?|(女性|女)でも(男性|男)でも|(男性|女性)ボーカルか(男性|女性)ボーカル|声(は|の性別は)(どちら|どっち|何|なん)でも|性別は(問わ|どちら|どっち)/

/** 男女の両方。「男性と女性の声で」を、片方だけと読まない */
const BOTH = '(?:男女|男(?:性|の人)?(?:と|&|・)女(?:性|の人)?|女(?:性|の人)?(?:と|&|・)男(?:性|の人)?)'
const BOTH_SING = new RegExp(`${TOPIC}(?:は|が|を|も)?${BOTH}|${BOTH}(?:の)?(?:ツイン|ダブル|混声)?(?:ボーカル|声|歌声|で歌|が歌)`)

export interface TopicFirst {
  who: SingerId
  /** 「声は女性以外」 */
  negated: boolean
  topic: [number, number]
  at: [number, number]
}

/** 声の持ち主のあとに続いてよい言葉。「声が女性に届く」のような、別の話を拾わないため */
const AFTER_WHO = new RegExp(`^(?:$|[\\s、,。!?)/]|で|です|だ|の|が(?:いい|良|よ|合|希望|理想|ほし|欲し|メイン|歌)|に(?:し|お願い|歌[っわ]|変|$)|を(?:希望|お願い|使|入)|っぽ|みたい|限定|のみ|希望|一択|${VOICE_NOUN}|ソロ|1人|一人|ひとり|と(?:$|、|いう)|か(?:な|$)|も)`)

/** 「ボーカルは女性」「声は低めの男性」のように、声の話が先に来る書き方 */
export function topicFirst(text: string): TopicFirst[] {
  const out: TopicFirst[] = []
  for (const m of text.matchAll(new RegExp(`(${TOPIC})(?:は|が|を|も|に|:|=)?\\s*([^、,。\\n!?で]{0,14}?)(${WHO})`, 'g'))) {
    // 「バックボーカルは男性」は、主役の声ではない。使わずに、知らせる
    if (/(バック|コーラス|サブ)$/.test(text.slice(0, m.index))) continue
    if (m[2] && !/(?:[のないたる]|っぽい)$/.test(m[2])) continue
    const from = m.index + m[0].length - m[3].length
    const to = from + m[3].length
    const after = text.slice(to)
    // 「女性っぽい男性」。声の持ち主は、あとのほう
    const real = new RegExp(`^(?:っぽい|みたいな|のような|に近い|寄りの)(${WHO})`).exec(after)
    if (real) {
      out.push({ who: singerOf(real[1]), negated: false, topic: [m.index, m.index + m[1].length], at: [to + real[0].length - real[1].length, to + real[0].length] })
      continue
    }
    // 「女性でなくてもいい」は、どちらでもよいという話
    if (NOT_WHO.test(after) || /^(で|じゃ)なくても/.test(after)) continue
    const negated = negationLength(text, to) > 0
    if (!negated && !AFTER_WHO.test(after)) continue
    out.push({ who: singerOf(m[3]), negated, topic: [m.index, m.index + m[1].length], at: [from, to + (negated ? negationLength(text, to) : 0)] })
  }
  return out
}

/** 間に言葉が入る「女性の優しい声で」、比べて選ぶ「女性より男性がいい」から、だれの声かを読む */
function whoSings(text: string): SingerId | null {
  // 選んだほうを先に見る。「女性ボーカルではなく男性」の「男性」には、声という言葉が付いていない
  const picked = new RegExp(`(?:ボーカル|声|歌声|女性|男性|女|男)(?:では?なく|じゃなく|でなく|じゃなくて|ではなくて|よりも?|をやめて|は(?:やめて|使わず|使わないで|入れず))[、\\s]*(${WHO})(?!(?:では|じゃ)な)`).exec(text)
  if (picked && !NOT_WHO.test(text.slice(picked.index + picked[0].length))) return singerOf(picked[1])
  const first = topicFirst(text).find((t) => !t.negated)
  if (first) return first.who
  const re = new RegExp(`(${WHO})([^、,。\\n]{0,10}?)(ボーカル|ヴォーカル|歌声|声|シンガー|が歌[うっい]|に歌[わっい])`, 'g')
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].length
    // 「女性が主役の物語を男の声で」。声にいちばん近い人を採る
    if (negatedAfter(text, end) || new RegExp(WHO).test(m[2]) || NOT_WHO.test(`${m[2]}${m[3]}${text.slice(end, end + 6)}`)) { re.lastIndex = m.index + m[1].length; continue }
    return singerOf(m[1])
  }
  return null
}

/** 歌う場所・役割の名前。「サビは女性が歌う」「2番は男性」「ラップは男の人」 */
const PART_WORD = '(?:最後の|ラス|大|落ち)サビ|サビ|[1-4一二三四]番|[abcd]メロ|前半|後半|ラップ(?:部分|パート)?|歌(?:の部分|部分|パート)?|メロディ|主旋律'
const PART_PLACE: [RegExp, PlaceId, string][] = [
  [/^(?:最後の|ラス|大)サビ/, 'final', '最後のサビ'], [/^落ちサビ/, 'drop', '落ちサビ'], [/^サビ/, 'chorus', 'サビ'],
  [/^[1一]番/, 'first', '1番'], [/^[2二]番/, 'second', '2番'], [/^aメロ/, 'verse', 'Aメロ'], [/^bメロ/, 'pre', 'Bメロ'],
  [/^[cd]メロ/, 'bridge', 'Cメロ'], [/^前半/, 'first', '前半'], [/^後半/, 'late', '後半'],
]

export interface SharedVoices {
  voice: VoiceHit
  /** 場所ごとに歌う人。歌詞の見出しに書く指示にする */
  parts: { place: PlaceId; at: string; who: 'female' | 'male' }[]
  /** 声の話として使った範囲 */
  spans: [number, number][]
}

/**
 * 「1番は女性、2番は男性」「Aメロはラップ、サビは女性が歌う。男性の低い声」。場所ごとに歌う人がちがう曲。
 * 先に見つけた1人だけを採ると、もう1人が黙って消えてしまう。女性と男性の両方が出てきたときだけ、2人の声とみなす。
 * コーラスやハモリは、主役の声ではないので数えない。
 */
export function sharedVoices(text: string): SharedVoices | null {
  if (NO_VOICE.test(text) || EITHER_VOICE.test(text)) return null
  const said: { who: 'female' | 'male'; from: number; to: number; part: string }[] = []
  const add = (who: string, from: number, to: number, part: string) => {
    const after = text.slice(to)
    if (/^の?(?:コーラス|ハモリ|合いの手|語り|セリフ)/.test(after) || NOT_WHO.test(after) || negatedAfter(text, to)) return
    // 「女性よりも男性がいい」の、くらべる相手
    if (new RegExp(`(?:より(?:も)?|では?なく|じゃなく)て?[、\\s]*$`).test(text.slice(0, from)) && said.length > 0) said.pop()
    const singer = singerOf(who)
    said.push({ who: singer === 'girl' ? 'female' : singer === 'boy' ? 'male' : singer === 'female' ? 'female' : 'male', from, to, part })
  }
  for (const m of text.matchAll(new RegExp(`(${PART_WORD})の?(?:ボーカル|声|歌)?(?:だけ)?(?:は|が|を|:)\\s*(?:[^、,。\\n]{0,6}?[なのい])?(${WHO})(?:[2-9二三四五]人)?(?=$|[\\s、。,.!?)]|(?:の声|の人の声|ボーカル|の歌声)?(?:で|が(?:歌|担当|いい)|に(?:歌|し)|の声|ボーカル|の(?:ラップ|歌)|ラップ))`, 'g'))) {
    add(m[2], m.index, m.index + m[0].length, m[1])
  }
  for (const m of text.matchAll(new RegExp(`(${WHO})(?:の[^、,。\\n]{0,8}?)?(?:ボーカル|ヴォーカル|歌声|声(?!援)|シンガー|ラップ|ラッパー|が歌[うっい]|が担当)`, 'g'))) {
    const [from, to] = [m.index, m.index + m[0].length]
    if (new RegExp(WHO).test(m[0].slice(m[1].length)) || said.some((s) => from < s.to && to > s.from)) continue
    add(m[1], from, to, /ラップ|ラッパー/.test(m[0]) ? 'ラップ' : '')
  }
  const whos = new Set(said.map((s) => s.who))
  // 場所や役割の話が1つも無いもの（「男性と女性の声で」など）は、これまでの読み方に任せる
  if (whos.size < 2 || !said.some((s) => s.part)) return null
  const quality = readQuality(text)
  const other = (who: 'female' | 'male') => (who === 'female' ? 'male' : 'female')
  const rapBy = said.find((s) => s.part.startsWith('ラップ'))?.who
    // 「Aメロはラップ、サビは女性」。サビを歌う人ではないほうが、ラップの人
    ?? (affirmed(text, /ラップ/) ? (said.filter((s) => /サビ|歌|メロディ|主旋律/.test(s.part)).map((s) => other(s.who))[0] ?? null) : null)
  const name = (who: string) => (who === 'female' ? '女性' : '男性')
  const q = VOICE_QUALITIES.find((x) => x.id === quality && x.id !== 'rap')
  // 「男性の低い声」の低さは、男性のほうだけに付ける
  const low = q ? said.find((s) => q.ja.some((w) => text.slice(s.from, s.to).includes(normalize(w)))) : undefined
  const tagFor = (who: 'female' | 'male', role: string) => `${low?.who === who && q ? `${q.tag} ` : ''}${who} ${role}`
  const voice: VoiceHit = rapBy
    ? { singer: 'duet', quality: 'rap', tag: `${tagFor(rapBy, 'rap verses')}, ${tagFor(other(rapBy), 'sung vocals')}`, label: `${name(rapBy)}のラップ＋${name(other(rapBy))}の歌` }
    : low && q ? { singer: 'duet', quality, tag: `duet, ${tagFor('male', 'vocals')} and ${tagFor('female', 'vocals')}`, label: labelOf('duet') }
      : { singer: 'duet', quality, tag: voiceTag('duet', quality), label: labelOf('duet') }
  const parts = said.flatMap((s) => {
    const hit = PART_PLACE.find(([re]) => re.test(s.part))
    return hit ? [{ place: hit[1], at: hit[2], who: s.who }] : []
  })
  return { voice, parts, spans: said.map((s) => [s.from, s.to]) }
}

/** 「男の声は好きじゃない」。名前の表に無い言い方で断られた声 */
export function refusedVoices(text: string): SingerId[] {
  const out: SingerId[] = []
  for (const m of text.matchAll(new RegExp(`(${WHO})(?:の)?(?:ボーカル|ヴォーカル|歌声|声(?!援)|シンガー|歌手)`, 'g'))) {
    if (negationLength(text, m.index + m[0].length) > 0) out.push(singerOf(m[1]))
  }
  return out
}

/** 「ボーカルは入れないで」。「イントロにボーカルは入れない」のような一部の話は、頭に場所が付くので拾わない */
const NO_VOICE = /(^|[、。,\n]\s*)(ボーカル|ヴォーカル|歌声|歌|声)(?:は|も|を)?(?:入れない|入れず|(?:い|要)らない|使わない|不要|無くて(?:も)?いい|なくて(?:も)?いい)(?:で(?:ほしい|ください)?)?/

export function readVoice(text: string, jaHits: JaHit[]): VoiceHit | null {
  if (NO_VOICE.test(text)) return { singer: 'inst', quality: null, tag: voiceTag('inst', null), label: labelOf('inst') }
  const en = text.replace(NOT_VOCAL, blank)
  const singers = jaHits.filter((h) => h.kind === 'singer')
  const quality = readQuality(text)
  // 「男性デュエット」を、男女のデュエットと取り違えない
  const pair = affirmed(text, /(男|女)性?(同士|どうし|二人|2人)?の?デュエット/)
  if (pair && !/男女/.test(text)) {
    const singer: SingerId = pair[1] === '女' ? 'female' : 'male'
    return { singer, quality, tag: `${singer} duet vocals`, label: singer === 'female' ? '女性どうしのデュエット' : '男性どうしのデュエット' }
  }
  // 「女性ラッパー」。歌う声ではなく、ラップの声
  const rapper = affirmed(text, /(女性|女の子?|男性|男の子?)(の)?(ラッパー|mc(?![a-z])|の?ラップ)/)
  if (rapper) {
    const singer: SingerId = rapper[1].startsWith('女') ? 'female' : 'male'
    const other = singers[0]?.value ?? whoSings(text.replace(rapper[0], ''))
    // 「男のラップと女性ボーカル」。どちらの声も要る
    if ((other === 'female' || other === 'male') && other !== singer) {
      return {
        singer: 'duet', quality: 'rap', tag: `${singer} rap verses, ${other} sung vocals`,
        label: `${singer === 'female' ? '女性' : '男性'}のラップ＋${other === 'female' ? '女性' : '男性'}の歌`,
      }
    }
    return { singer, quality: 'rap', tag: `${singer} rap vocals`, label: `${singer === 'female' ? '女性' : '男性'}のラップ` }
  }
  // 「男性と女性の声で」「男性ボーカルと女性ボーカル」。先に出てきた片方だけにしない
  const both = affirmed(text, BOTH_SING)
  if ((both && !NOT_WHO.test(text.slice(both.index + both[0].length)))
    || (singers.some((h) => h.value === 'female') && singers.some((h) => h.value === 'male'))) {
    return { singer: 'duet', quality, tag: voiceTag('duet', quality), label: labelOf('duet') }
  }
  if (singers.length > 0) {
    const singer = singers[0].value as SingerId
    return { singer, quality, tag: voiceTag(singer, quality), label: labelOf(singer) }
  }
  const who = whoSings(text)
  if (who) return { singer: who, quality, tag: voiceTag(who, quality), label: labelOf(who) }
  if (INST_EN.test(en)) return { singer: 'inst', quality: null, tag: '', label: '歌なし（インスト）' }
  const words = takeWords(en, VOICE_EN).found
  if (words.length > 0) {
    const has = (w: string) => words.includes(w)
    const singer: SingerId | null = (has('duet') && has('female') === has('male')) || (has('female') && has('male')) ? 'duet'
      : has('female') || has('soprano') || has('alto') || has('girl group') ? 'female'
        : has('male') || has('tenor') || has('baritone') || has('boy band') ? 'male'
          : has('choir') ? 'choir' : null
    return { singer, quality, tag: '', label: singer ? labelOf(singer) : '声の指定あり' }
  }
  if (affirmed(text, /ラップ/)) return { singer: null, quality: 'rap', tag: 'rhythmic rap flow', label: 'ラップ' }
  // 「ウィスパーボイスで」のように、性別は無いが声の感じはある
  const q = VOICE_QUALITIES.find((x) => x.id === quality)
  if (q) return { singer: null, quality, tag: `${q.tag} vocals`, label: `${q.label}（声の感じ）` }
  return null
}

const GENDER = `(?:${WHO}|男女)`
const NEAR_VOICE = new RegExp(`(${GENDER})(?:の|が|による)?(?=[^、。]{0,10}?(?:ラッパー|ラップ|mc|${VOICE_NOUN}|歌[うっいわ]|デュエット))`, 'g')
const PICKED = new RegExp(`(?:では?なく|じゃなく)て?[、\\s]*${GENDER}|${GENDER}より(?:も)?${GENDER}|${BOTH}`, 'g')
const NOUNS = new RegExp(`ラッパー|(?:男女|混声|ダブル|ツイン)(?=ツイン|ボーカル|の?声|で|$)|ツイン|(?:メイン|リード)?(?:${VOICE_NOUN})(?!援)|デュエット|歌うの(?=は)`, 'g')

/**
 * 声の指定として使った言葉の場所。「使わなかった所」を拾うときに、ここを外す。
 * 性別は、だれの声かが決まったときだけ「使った」とみなす。決まらなかったのに外すと、黙って捨てたことになる。
 */
export function voiceSpans(text: string, voice: VoiceHit | null): [number, number][] {
  const firsts = topicFirst(text)
  const out: [number, number][] = firsts.filter((t) => t.negated || voice?.singer).flatMap((t) => [t.topic, t.at])
  if (!voice) return out
  const add = (re: RegExp, okay: (end: number) => boolean = () => true) => {
    for (const m of text.matchAll(re)) if (okay(m.index + m[0].length)) out.push([m.index, m.index + m[0].length])
  }
  if (voice.singer) {
    for (const m of text.matchAll(NEAR_VOICE)) {
      if (!NOT_WHO.test(text.slice(m.index + m[1].length))) out.push([m.index, m.index + m[0].length])
    }
    add(PICKED)
  }
  add(NOUNS)
  if (voice.singer === 'inst') add(new RegExp(NO_VOICE.source, 'g'))
  const q = VOICE_QUALITIES.find((x) => x.id === voice.quality)
  for (const w of q?.ja ?? []) add(new RegExp(escapeRe(normalize(w)), 'g'))
  return out
}
