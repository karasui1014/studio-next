import { SUNO_LIMITS, SUNO_MODELS } from '@/core/facts/suno'
import { closeMood, conflicts, formatMinutes, saysMood, type Brief } from './brief'
import { CHORUS_LIFT, type Trouble } from './fixRoutes'
import { applyCues, cueLines, suggestHeadings, tagOf, type Cue } from './lyrics'
import { formatBpm, genreDefaults, JAPANESE, readText, spiceTag, voiceTag, type StyleToken, type TokenKind } from './read'
import type { Sheet } from './types'
import type { Unused } from './unused'
import { INSTRUMENTS } from './vocab'

/**
 * Suno の画面に入れるものを、入れる欄ごとに作る。
 *
 * ■ 約束
 * - 書いてもらった英語は、並べ替えと、足りないものを足すことだけをする。
 *   例外は、本人が欄で選び直したもの・消したいと書いたものだけ。そのときは、変えた所を必ず言葉で見せる。
 * - 文章で書かれたプロンプトは、性別の1語と BPM の数字だけを書き替える。ほかの食い違いは、直す言葉を挙げて本人に任せる。
 *   前に足すだけだと、male と female のような反対の指定が同居してしまうため。
 * - 決められないもの（声・テンポなど）は足さない。候補から選んでもらう。
 * - 上限（スタイル欄は約1,000字）を超えてまで足さない。
 */

/** Suno はスタイル欄の前のほうをよく見るので、曲の芯になるものから並べる */
const ORDER: TokenKind[] = ['genre', 'mood', 'voice', 'tempo', 'instrument', 'other']

/** 実在の人の名前を入れる書き方。スタイル欄では、作るのに失敗することがある */
const ARTIST = /(?:in the style of|sounds? like|similar to|inspired by|reminiscent of)\s+(?:[A-Z]\.\s?)*[A-Z][\w'’&-]*(?:\s+[A-Z][\w'’&-]*)*/
/** 大文字で始まっても、人の名前ではないもの */
const NOT_ARTIST = /\s(Japan|Japanese|America|American|Britain|British|Korean?|Korea|Latin|Celtic|Irish|French|Italian|African|Showa|Shibuya|Tokyo|Studio|Christmas|I|A|The [a-z])\b/

export function findArtist(text: string): string {
  const hit = ARTIST.exec(text)?.[0] ?? ''
  return hit && !NOT_ARTIST.test(hit) && readText(hit).genres.length === 0 ? hit : ''
}

/** 芯をここまでに書いておきたい、という文字数 */
export const CORE_CHARS = 200

const lower = (s: string) => s.toLowerCase()

const COMMON_WORDS = new Set(['mix', 'sound', 'sounds', 'of', 'and', 'the', 'heavy', 'slow', 'band', 'style', 'production', 'polished'])
const wordsOf = (s: string) =>
  lower(s).split(/[^a-z0-9&'-]+/).filter((w) => w.length > 1 && !COMMON_WORDS.has(w)).map((w) => w.replace(/s$/, ''))

const quoteAll = (items: string[]) => items.map((t) => `「${t}」`).join('')

/**
 * スタイル欄に、外したいものと同じ音が書かれているか。
 * 「drums」と「punchy drums」は同じ。「distorted guitar」と「clean guitar」は別の音。
 */
function sameSound(unwanted: string, text: string): boolean {
  const a = wordsOf(unwanted)
  const b = wordsOf(text)
  if (a.length === 0 || b.length === 0) return false
  return a.every((w) => b.includes(w)) || b.every((w) => a.includes(w))
}

/** スタイル欄と打ち消し合うので、Exclude に入れられないもの */
function stillInStyle(unwanted: string, brief: Brief, tokens: readonly StyleToken[]): boolean {
  if (brief.prompt.form === 'prose') return wordsOf(unwanted).every((w) => wordsOf(brief.prompt.source).includes(w))
  return tokens.some((t) => sameSound(unwanted, t.text))
}

function buildExclude(brief: Brief, style: string, tokens: readonly StyleToken[], troubles: Trouble[]): { text: string; note: string } {
  const like = genreDefaults(brief.genre ?? undefined)
  // こちらで足した言葉とも見くらべる。同じ音を「入れる」と「入れない」の両方に書くと、反対の指示になる
  const parts = style.split(', ').map(wordsOf)
  const inStyle = (t: string) => { const w = wordsOf(t); return w.length > 0 && parts.some((p) => w.every((x) => p.includes(x))) }
  const kept = brief.unwanted.filter((t) => stillInStyle(t, brief, tokens) || inStyle(t))
  const mine = brief.unwanted.filter((t) => !kept.includes(t))
  const used = new Set(wordsOf(style))
  const clash = (t: string) => wordsOf(t).some((w) => used.has(w))
  const fromTrouble = troubles.flatMap((t) => t.exclude ?? []).filter((t) => !clash(t))
  const habit = (like?.excl.split(',').map((t) => t.trim()) ?? [])
    .filter((t) => !clash(t))
    .filter((t) => brief.instrumental || !/vocal/.test(t))
  // 「サビで爆発」と書いたのに、大きなドラムを外してしまうと、打ち消し合う
  const loud = /explosive|intense|soaring|full band/.test(`${style} ${brief.flow.cues.map((c) => c.add).join(' ')}`)
  const usual = habit.filter((t) => !(loud && /heavy drums|loud drums|distort|rock guitar/.test(t)))
  const list = [...new Set([...mine, ...(brief.instrumental ? ['vocals'] : []), ...fromTrouble, ...usual])]
  const notes = [
    mine.length > 0 ? `「入れたくない」と書かれていた${quoteAll(mine)}を入れました。` : '',
    kept.length > 0 ? `${quoteAll(kept)}は、スタイル欄にも書かれているので、ここには入れていません。外したいなら、先にスタイル欄から消してください。` : '',
    mine.includes('rap') ? 'rap は、ここに書いて効くかどうかが、公式の説明に見当たりません（未確認）。まだラップになるときは、スタイル欄に sung melodic vocals（メロディのある歌）も足してください。' : '',
    brief.unwantedInPlace.length > 0
      ? `${quoteAll(brief.unwantedInPlace)}は、曲の一部だけの話のようなので、ここには入れていません。この欄は、曲全体に効くためです。`
      : '',
    usual.length > 0 && like ? `「${brief.genre!.label}」でよく外す音${mine.length > 0 || fromTrouble.length > 0 ? 'も' : 'を'}入れています。要らないものは消してください。` : '',
  ]
  return { text: list.join(', ').slice(0, SUNO_LIMITS.exclude), note: notes.filter(Boolean).join('') }
}

/** 曲の途中から始まる場所 */
const LATER = new Set(['second', 'chorus', 'chorus1', 'chorus2', 'final', 'late', 'bridge', 'end'])

/** 楽器の英語の、最後の名詞（slap bass → bass）。同じ楽器を2回並べないために見る */
const nounOf = (tag: string) => lower(tag).split(' ').pop()!.replace(/s$/, '')
/** 「ベース」「ギター」のように、大きなくくりで書かれたときの英語 */
const PLAIN_TAGS = new Set(INSTRUMENTS.filter((i) => i.ja.some((w) => /^(ピアノ|ギター|ベース|ドラム|シンセ)$/.test(w))).map((i) => i.tag))

const LOUD_GENRES = ['jrock', 'anison', 'metal', 'punk', 'edm', 'vocaloid', 'idol', 'trap', 'drumnbass', 'techno', 'wafu']
const SOFT_GENRES = ['ballad', 'acoustic', 'enka', 'gospel', 'orchestral', 'rnb']
const QUIET_GENRES = ['lofi', 'bossa', 'jazz', 'ambient', 'house', 'reggae']

/**
 * 「サビが地味」のときに足す言葉を、曲の雰囲気に合わせて選ぶ。
 * 静かなバラードに「爆発するサビ」を足すと、曲が別物になる。入れない音の「大きなドラム」とも打ち消し合う。
 */
export function chorusLift(brief: Brief): string {
  const genre = brief.genre?.like ?? brief.genre?.id ?? ''
  const tag = brief.genre?.tag ?? ''
  const moods = [...brief.moods, ...brief.prompt.moods].map((m) => m.id)
  const any = (...ids: string[]) => moods.some((m) => ids.includes(m))
  const slow = brief.bpm !== null && brief.bpm.max <= 84
  if (tag === 'lullaby') return 'slightly warmer, fuller chorus'
  if (tag === "children's song") return 'brighter chorus with everyone singing along'
  if (QUIET_GENRES.includes(genre)) return 'slightly fuller chorus with one added layer'
  if (SOFT_GENRES.includes(genre) || (!LOUD_GENRES.includes(genre) && (slow || any('peaceful', 'cozy', 'chill')))) {
    return 'gentle verses swelling into a full, emotional chorus'
  }
  if (any('peaceful', 'cozy', 'chill')) return 'restrained verses opening up into a fuller chorus'
  if (LOUD_GENRES.includes(genre) || any('energetic', 'aggressive', 'triumphant', 'epic', 'euphoric')) return CHORUS_LIFT
  return 'restrained verses opening up into a bigger, brighter chorus'
}

function buildCues(brief: Brief, troubles: Trouble[]): Cue[] {
  if (brief.instrumental) return []
  const longIntro = troubles.some((t) => t.id === 'long-intro')
  const cues = [
    // イントロの長さに困っている人の歌詞に、[Intro] を足さない
    ...brief.flow.cues.filter((c) => !(longIntro && c.kind === 'intro')),
    ...troubles.flatMap((t) => t.cues ?? []),
  ].filter((c) => !(brief.noKeyChange && c.add === 'Key Change'))
  const has = (add: string) => cues.some((c) => c.add.toLowerCase().includes(add.toLowerCase()))
  if (brief.instruments.includes('handclaps') && !has('handclaps')) {
    cues.push({ kind: 'chorus', where: 'all', add: 'Handclaps', why: 'サビに手拍子を入れる' })
  }
  if (brief.wantsKeyChange && !has('Key Change')) {
    cues.push({ kind: 'chorus', where: 'last', add: 'Key Change', why: '最後のサビで音の高さを上げる（転調）' })
  }
  return cues
}

function buildSettings(brief: Brief, troubles: Trouble[]): Sheet['settings'] {
  const { plan } = brief
  const wild = troubles.some((t) => t.wild)
  const out: Sheet['settings'] = []
  if (plan === 'free') {
    out.push({ label: 'モデル', value: SUNO_MODELS.free, why: '無料プランで選べるのは、この版だけです。' })
  } else {
    out.push({
      label: 'モデル',
      value: wild ? `${SUNO_MODELS.latest}（似た曲が続くなら ${SUNO_MODELS.latestWild}）` : SUNO_MODELS.latest,
      why: plan === ''
        ? `有料プランの場合です。無料プランで選べるのは ${SUNO_MODELS.free} だけです。`
        : '書いた指示への従い方を改善した、と説明されている版です。',
    })
  }
  const variety = troubles.some((t) => t.variety === 0) ? 0 : troubles.some((t) => t.variety === 3) ? 3 : 1
  out.push({
    label: 'Variety', value: String(variety),
    why: variety === 0 ? 'スタイル欄の言葉を、書いたとおりに使わせます。'
      : variety === 3 ? '似た曲が続くので、幅を広げます。気に入る曲が出たら 1 に戻します。'
        : '0〜4 の目盛りで、1 がふつうです。書いた言葉から離れるようなら 0 に下げます。',
  })
  if (brief.singer === 'female' || brief.singer === 'girl' || brief.singer === 'male' || brief.singer === 'boy') {
    const male = brief.singer === 'male' || brief.singer === 'boy'
    out.push({ label: 'Vocal Gender', value: male ? 'Male（男性）' : 'Female（女性）', why: 'スタイル欄の声の指定と合わせます。' })
  }
  if (brief.minutes !== null) {
    const over = brief.minutes > SUNO_LIMITS.songMinutes
    out.push({
      label: '長さ', value: formatMinutes(brief.minutes),
      why: over
        ? `1回で作れるのは最長${SUNO_LIMITS.songMinutes}分です。まず短く作り、Extend か Studio で足してください。`
        : `1回で最長${SUNO_LIMITS.songMinutes}分まで作れます。ぴったりの長さになるとは限りません。`,
    })
  }
  if ((brief.minutes !== null && brief.minutes > 2) || troubles.some((t) => t.id === 'voice-changes')) {
    out.push({
      label: 'Max Mode', value: '最後の仕上げで試す',
      why: '2分を超える曲や、声をそろえたい曲に向く設定です。クレジットを多く使うので、試しに作る間は切っておきます。',
    })
  }
  return out
}

/** その文字列の中に、ジャンルの話が入っているか */
export function genreIn(brief: Brief, text: string): boolean {
  const t = lower(text)
  return brief.prompt.genres.some((g) => lower(g.tag).split(/\s+/).some((w) => w.length > 2 && t.includes(w)))
}

/** 元の文から、書かれていたとおりの大文字・小文字で抜き出す */
function asWritten(source: string, word: string): string {
  const at = lower(source).indexOf(lower(word))
  return at < 0 ? word : source.slice(at, at + word.length)
}

export interface ProseEdit {
  text: string
  /** こちらで書き替えた所（元 → あと） */
  changed: [string, string][]
  /** 本人に書き替えてもらう所 */
  manual: string[]
}

const SWAP_TO_MALE: Record<string, string> = { female: 'male', woman: 'man', women: 'men', girl: 'boy', girls: 'boys' }
const SWAP_TO_FEMALE: Record<string, string> = { male: 'female', man: 'woman', men: 'women', boy: 'girl', boys: 'girls' }
const BPM_IN_TEXT = /(\d{2,3})(\s*[-–—~]\s*\d{2,3})?(\s*bpm)|(bpm\s*[:=]?\s*)(\d{2,3})(\s*[-–—~]\s*\d{2,3})?/gi

/** 欄で選び直したものに、文章の側を合わせる。言い換えずに済む所だけを書き替え、残りは言葉を挙げて任せる */
export function editProse(brief: Brief, vibe: boolean): ProseEdit {
  const { prompt } = brief
  let text = prompt.source
  const changed: [string, string][] = []
  const manual: string[] = []

  const said = prompt.voice?.singer
  if (said && brief.voice && said !== brief.singer) {
    const single = (id: string | null) => id === 'male' || id === 'boy' ? 'male' : id === 'female' || id === 'girl' ? 'female' : ''
    const [from, to] = [single(said), single(brief.singer)]
    const map = to === 'male' ? SWAP_TO_MALE : SWAP_TO_FEMALE
    const re = new RegExp(`\\b(${Object.keys(map).join('|')})\\b`, 'gi')
    const words = [...new Set(text.match(re) ?? [])]
    // she や her が残ると、文の中で性別が食い違う
    const pronoun = /\b(she|her|hers|he|his|him)\b/i.test(text)
    if (from && to && from !== to && words.length > 0 && !pronoun) {
      text = text.replace(re, (w) => {
        const next = map[lower(w)]
        return /^[A-Z]/.test(w) ? next[0].toUpperCase() + next.slice(1) : next
      })
      changed.push(...words.map((w): [string, string] => [w, map[lower(w)]]))
    } else {
      const seen = text.match(/\b(female|male|wom[ae]n|m[ae]n|girls?|boys?|duet|choir|instrumental|she|her|he|his|him|vocals?|vocalist|singer|voice)\b/gi) ?? []
      manual.push(`声は${quoteAll([...new Set(seen)].slice(0, 5))}のあたりを、「${brief.voice}」に合うように書き替えてください。`)
    }
  }
  const quality = brief.voice && said ? brief.voice.replace(voiceTag(brief.singer ?? '', null), '').trim() : ''
  if (quality && manual.length === 0) {
    manual.push(`選んだ声の感じは、文章の声の話（${/\b(vocals?|vocalist|singer|voice)\b/i.exec(text)?.[0] ?? 'vocal'}）の前に「${quality}」と書き足してください。合わない言葉があれば、消してください。`)
  }

  const { bpm } = brief
  if (bpm && prompt.bpm && (bpm.min !== prompt.bpm.min || bpm.max !== prompt.bpm.max)) {
    const hits = text.match(BPM_IN_TEXT) ?? []
    if (hits.length === 1) {
      text = text.replace(BPM_IN_TEXT, formatBpm(bpm))
      changed.push([hits[0], formatBpm(bpm)])
    } else {
      manual.push(`テンポは${quoteAll([...new Set(hits)])}を、「${formatBpm(bpm)}」にそろえてください。`)
    }
  }
  if (brief.otherGenre && brief.genre) {
    const words = [...new Set(prompt.genres.map((g) => asWritten(text, g.word ?? g.tag)))]
    manual.push(`ジャンルは${quoteAll(words)}を、「${brief.genre.tag}」に書き替えてください。`)
  }
  const wanted = moodsToSwap(brief, vibe)
  if (wanted.length > 0) {
    const old = prompt.moods.filter((m) => !brief.moods.some((x) => x.id === m.id))
    manual.push(`雰囲気は${quoteAll([...new Set(old.map((m) => asWritten(text, m.word ?? m.tag)))])}を、「${wanted.map((m) => m.tag).join(', ')}」に書き替えてください。`)
  }
  return { text, changed, manual }
}

/**
 * プロンプトの雰囲気と入れ替えるもの。入れ替えなくてよければ空。
 * 「雰囲気が違う」を直すときは、近い言葉（hopeful と energetic など）でも、同じとはみなさない。それを貼っても変わらないため。
 */
function moodsToSwap(brief: Brief, vibe: boolean): Brief['moods'] {
  const { prompt } = brief
  const old = prompt.moods.filter((p) => !brief.moods.some((m) => m.id === p.id))
  if (old.length === 0) return []
  const missing = brief.moods.filter((m) => !prompt.moods.some((p) => p.id === m.id))
  if (vibe) return missing.length > 0 ? brief.moods : []
  // 欄に書いた雰囲気と打ち消し合う言葉が書いてあるときも、欄のほうに合わせる
  return missing.some((m) => brief.fieldMoods.includes(m.id) && old.some((p) => conflicts(p.id, m.id))) ? missing : []
}

/** 文章で書いたプロンプト。並べ替えると意味が変わるので、足りない芯だけを前に置く */
function proseStyle(brief: Brief, edit: ProseEdit, extras: string[], notes: string[]): string {
  const { prompt } = brief
  const source = edit.text
  const head = lower(source.slice(0, CORE_CHARS))
  const late: string[] = []
  const settled = !brief.bpm || !prompt.bpm || edit.text.toLowerCase().includes(`${brief.bpm.min}`)
  const bpm = brief.bpm && settled ? formatBpm(brief.bpm) : ''
  if (bpm && !head.includes(String(brief.bpm!.min)) && !extras.includes(bpm)) late.push(bpm)
  // 声が後ろのほうにしか出てこないときも、だれの声かだけは前に置く
  if (prompt.voice?.singer && !/vocal|voice|singer|sung|instrumental|choir|duet|rap/.test(head)) {
    const singer = edit.changed.some(([w]) => lower(w) in SWAP_TO_MALE || lower(w) in SWAP_TO_FEMALE) ? brief.singer : prompt.voice.singer
    if (singer === brief.singer) late.unshift(voiceTag(singer ?? '', null))
  }
  const lateMood = edit.manual.some((m) => m.startsWith('雰囲気')) ? undefined
    : prompt.moods.find((m) => !head.includes(lower(m.tag)) && lower(source).includes(lower(m.tag)))
  if (lateMood && extras.length === 0) late.unshift(lateMood.tag)
  if (brief.genre && !brief.otherGenre && prompt.genres.length > 0 && !genreIn(brief, head)) late.unshift(brief.genre.tag)
  const front = [...new Set([...extras, ...late])].filter(Boolean)

  if (edit.changed.length > 0) {
    notes.push(`文章の中の${edit.changed.map(([a, b]) => `「${a}」を「${b}」に`).join('、')}書き替えました。ほかの所は変えていません。`)
  }
  notes.push(...edit.manual.map((m) => `まだ直していません：${m}`))
  if (front.length === 0) {
    if (notes.length === 0) {
      notes.push(prompt.broken
        ? 'かっこの数が合っていないので、並べ替えずに、書かれたまま出しています。かっこを直すと、順番も整えられます。'
        : '大事な指定が前のほうにそろっているので、文章はそのままです。')
    }
    return source
  }
  const next = `${front.join(', ')}. ${source}`
  if (next.length > SUNO_LIMITS.style) {
    notes.push(`前に足すと上限の ${SUNO_LIMITS.style.toLocaleString()}字を超えるので、足していません。`)
    return source
  }
  notes.push(`いちばん前に「${front.join(', ')}」を置きました。`)
  if (prompt.broken) notes.push('かっこの数が合っていないので、後ろは並べ替えずに、書かれたまま出しています。')
  return next
}

function join(tokens: StyleToken[]): string {
  return tokens.map((t) => t.text).join(', ')
}

/** 外したいと書かれた音だけを指している単語か（「drums and piano」のように、ほかの楽器も入っていれば残す） */
/** 「激しくしたくないロック」に、ロックの決まり文句の driving や high-energy を足さない */
const tooLively = (text: string, brief: Brief) => brief.unwanted.includes('energetic') && /high-energy|driving|fast|double-time|massive|explosive/.test(text)

function onlyUnwanted(token: StyleToken, unwanted: string[]): boolean {
  if (token.kind !== 'instrument') return false
  const hit = unwanted.find((u) => sameSound(u, token.text))
  if (!hit) return false
  const words = new Set(wordsOf(hit))
  return !readText(token.text.split(/[^A-Za-z0-9'-]+/).filter((w) => !words.has(lower(w).replace(/s$/, ''))).join(' ')).hasInstrument
}

/** 足す・入れ替える前の、もとの言葉の並び（カンマ区切りのとき） */
function baseTokens(brief: Brief): StyleToken[] {
  const { prompt } = brief
  const rest = prompt.tokens.filter((t) => t.kind !== 'unwanted')
  // 「no bass」と「deep bass」が両方あるときは、どちらが本心か決められないので、書かれたまま残す
  return prompt.tokens.map((t) => (
    t.kind === 'unwanted' && readText(t.text).unwanted.some((u) => rest.some((o) => sameSound(u, o.text))) ? { ...t, kind: 'other' as const } : t
  ))
}

/** 「ドラムなし」と書いた人に、軽い打楽器も足さない */
const SAME_FAMILY: Record<string, string[]> = { drum: ['percussion', 'beat', 'kick', 'snare', 'breakbeat', 'handclap', 'clap'], string: ['orchestra'], brass: ['horn', 'trumpet'] }

function buildStyle(brief: Brief, troubles: Trouble[]): { style: string; notes: string[]; tokens: StyleToken[]; skipped: Unused[] } {
  const { prompt } = brief
  const notes: string[] = []
  const skipped: Unused[] = []
  const skip = (moods: Brief['moods'], reason: string) => {
    if (moods.length > 0) skipped.push({ kind: 'over', items: moods.map((m) => m.label), reason })
  }
  const add: StyleToken[] = []
  const push = (kind: TokenKind, text: string, note: string) => {
    add.push({ kind, text })
    notes.push(note)
  }
  // 単語の区切りで比べる。「female vocals」の中の「male vocals」を、もう書いてあると取り違えないため
  const has = (text: string) => ` ${wordsOf(prompt.source).join(' ')} `.includes(` ${wordsOf(text).join(' ')} `)
    || prompt.tokens.some((t) => lower(t.text) === lower(text))

  const vibe = troubles.some((t) => t.id === 'vibe')
  const prose = prompt.form === 'prose'
  let tokens = baseTokens(brief)

  if (prompt.genres.length === 0 && brief.genre) {
    push('genre', brief.genre.tag, `ジャンル「${brief.genre.label}」を足しました。`)
    if (brief.genre2) push('genre', spiceTag(brief.genre2), `「${brief.genre2.label}」は、味付けとして添えました。`)
  } else if (brief.otherGenre && brief.genre && !prose) {
    const old = tokens.filter((t) => t.kind === 'genre')
    tokens = tokens.filter((t) => t.kind !== 'genre')
    push('genre', brief.genre.tag, `ジャンルは、欄に書かれた「${brief.genre.label}」に合わせました（${quoteAll(old.map((t) => t.text))}と入れ替え）。`)
  }

  const swapped = moodsToSwap(brief, vibe)
  if (swapped.length > 0) {
    if (!prose) {
      const old = tokens.filter((t) => t.kind === 'mood')
      tokens = tokens.filter((t) => t.kind !== 'mood')
      for (const m of swapped) add.push({ kind: 'mood', text: m.tag })
      notes.push(`雰囲気の言葉を、${vibe ? '狙い' : '欄に書かれたもの'}の「${swapped.map((m) => m.label).join('・')}」に入れ替えました${old.length > 0 ? `（元は ${old.map((t) => t.text).join('、')}）` : ''}。`)
      const mixed = tokens.filter((t) => readText(t.text).moods.some((m) => !brief.moods.some((x) => x.id === m.id)))
      if (mixed.length > 0) notes.push(`${quoteAll(mixed.map((t) => t.text))}にも、元の雰囲気の言葉が残っています。合わなければ書き替えてください。`)
    }
  } else {
    const missingMoods = brief.moods.filter((m) => (brief.fieldMoods.includes(m.id) || vibe
      ? !saysMood(prompt, m)
      : !saysMood(prompt, m) && !prompt.moods.some((p) => closeMood(p.id, m.id) || conflicts(p.id, m.id))))
    const asked = missingMoods.some((m) => brief.fieldMoods.includes(m.id))
    // 足さなかったものは、必ず理由と一緒に見せる。黙っていると、狙いが入ったと思って貼ってしまう
    const others = brief.moods.filter((m) => !saysMood(prompt, m) && !missingMoods.includes(m))
    const written = quoteAll([...new Set(prompt.moods.map((m) => asWritten(prompt.source, m.word ?? m.tag)))])
    const howTo = '入れたいときは、「くわしく伝える」の「雰囲気」に書いてください。'
    skip(others.filter((m) => prompt.moods.some((p) => conflicts(p.id, m.id))),
      `Sunoプロンプトの${written}と打ち消し合いやすいので、スタイル欄に足していません。こちらにしたいときは、${written}を消すか、「くわしく伝える」の「雰囲気」に書いてください。`)
    skip(others.filter((m) => !prompt.moods.some((p) => conflicts(p.id, m.id))),
      `Sunoプロンプトの${written}と近い言葉なので、スタイル欄に足していません。${howTo}`)
    // すでに3つ以上あるなら足さない。減らすほうが先
    if (missingMoods.length > 0 && (asked || prompt.moods.length < 3)) {
      // すでに雰囲気が書いてあるなら、足すのは1つだけ（多いほど、1つずつの効きが薄まる）
      const take = missingMoods.slice(0, prompt.hasMood ? 1 : 2)
      for (const m of take) add.push({ kind: 'mood', text: m.tag })
      notes.push(`書いてもらった内容から、雰囲気「${take.map((m) => m.label).join('・')}」を足しました。`)
      skip(missingMoods.slice(take.length), `雰囲気の言葉がもうあるので、足すのは「${take.map((m) => m.label).join('・')}」の1つだけにしています。多いほど、1つずつの効きが薄まりやすいためです。`)
    } else if (missingMoods.length > 0) {
      skip(missingMoods, `Sunoプロンプトに、雰囲気の言葉がもう${prompt.moods.length}つあるので、足していません。${written}のどれかと入れ替えてください。`)
    } else if (vibe && brief.moods.length > 0 && missingMoods.length === 0) {
      notes.push('狙いの雰囲気の言葉は、もう書かれています。それでも違うなら、楽器かテンポを1つだけ替えて試してください。')
    }
  }

  const artist = findArtist(prompt.source)
  if (artist && prose) {
    notes.push(`「${artist}」が残っています。このままだと、作るのに失敗することがあります。音の特徴に書き替えてから貼ってください。`)
  } else if (artist) {
    // 名前の部分だけを外す。同じかたまりに書かれた、ほかの言葉は残す
    tokens = tokens
      .map((t) => (findArtist(t.text) ? { ...t, text: t.text.replace(findArtist(t.text), '').trim() } : t))
      .filter((t) => t.text)
    notes.push('歌手やバンドの名前の部分は、外してあります。代わりの言葉を足してください。')
  }

  if (brief.voice && !has(brief.voice)) {
    if (!prompt.voice) push('voice', brief.voice, `声の指定（${brief.singerLabel}）を足しました。`)
    else if (!prompt.voice.singer) push('voice', brief.voice, `だれの声か（${brief.singerLabel}）を足しました。`)
    else if (!prose) {
      const old = tokens.filter((t) => t.kind === 'voice')
      tokens = tokens.filter((t) => t.kind !== 'voice')
      push('voice', brief.voice, `声は、選んだほうに入れ替えました（元は ${old.map((t) => t.text).join('、')}）。`)
    }
  }
  if (brief.bpm) {
    const text = formatBpm(brief.bpm)
    const same = prompt.bpm && prompt.bpm.min === brief.bpm.min && prompt.bpm.max === brief.bpm.max
    if (!prompt.bpm) push('tempo', text, `テンポ ${text} を足しました。`)
    else if (!same && !prose) {
      tokens = tokens.filter((t) => t.kind !== 'tempo')
      push('tempo', text, `テンポは、BPM の欄に書かれた ${text} に合わせました（元は ${formatBpm(prompt.bpm)}）。`)
    }
  }
  if (!prose) {
    const cut = tokens.filter((t) => onlyUnwanted(t, brief.unwanted.filter((u) => !prompt.unwanted.includes(u))))
    if (cut.length > 0) {
      tokens = tokens.filter((t) => !cut.includes(t))
      notes.push(`「入れたくない」と書かれていたので、${quoteAll(cut.map((t) => t.text))}を外しました。`)
    }
  }
  if (!brief.bpm && brief.tempo && !add.some((a) => a.text === brief.tempo!.tag)) push('tempo', brief.tempo.tag, `速さの希望（${brief.tempo.label}）を足しました。`)
  const home = genreDefaults(brief.genre ?? undefined)?.inst ?? []
  // 「ギターロック」の「ギター」だけでは、どんなギターか分からない。そのジャンルの定番のギターにする
  const named = brief.instruments.map((i) => (PLAIN_TAGS.has(i) && !/piano/.test(i) ? home.find((h) => nounOf(h) === nounOf(i)) ?? i : i))
  const asked = named.filter((i) => !has(i) && !(i === 'handclaps' && has('claps')))
  // 「スラップベース」と「ベース」の両方が書かれていたら、細かいほうだけにする
  const wanted = asked.filter((i) => !(PLAIN_TAGS.has(i) && asked.some((o) => o !== i && nounOf(o) === nounOf(i))))
  for (const i of wanted) add.push({ kind: 'instrument', text: i })
  if (wanted.length > 0) notes.push(`書いてもらった楽器（${wanted.join(', ')}）を足しました。`)
  const like = genreDefaults(brief.genre ?? undefined)
  if (brief.onlyInstrument) {
    if (!prompt.hasInstrument && wanted.length > 0) notes.push(`「${brief.onlyInstrument}」と書かれていたので、ほかの楽器は足していません。`)
  } else if (!prompt.hasInstrument && wanted.length < 2 && like) {
    const plain = brief.unwanted.flatMap((u) => u.split(/\s+/).map((w) => w.replace(/s$/, '')))
    const off = new Set(plain.flatMap((w) => [w, ...(SAME_FAMILY[w] ?? [])]))
    const side = genreDefaults(brief.genre2 ?? undefined)
    // 2つのジャンルを合わせるときは、主役の楽器を1つずつ出し合う
    const pool = side && side !== like && prompt.genres.length === 0 ? [like.inst[0], side.inst.find((i) => nounOf(i) !== nounOf(like.inst[0])) ?? side.inst[0]] : like.inst
    // 「2番からストリングスが入る」の楽器を、はじめから鳴らさない
    const later = brief.flow.parts.filter((p) => LATER.has(p.place)).flatMap((p) => p.items.filter((i) => i.kind === 'sound').map((i) => i.add))
    const usual = pool.filter((i) => !later.some((l) => nounOf(l) === nounOf(i)))
      .filter((i) => !i.split(/\s+/).some((w) => off.has(w.replace(/s$/, ''))))
      .filter((i) => !tooLively(i, brief))
      .filter((i) => brief.instrumental || !/vocal/.test(i))
      .filter((i) => !(/vinyl/.test(i) && troubles.some((t) => t.id === 'noise')))
      // 書かれた楽器と同じ仲間（スラップベースとベース）は、重ねて足さない
      .filter((i) => !wanted.some((w) => nounOf(w) === nounOf(i) || sameSound(w, i)))
      .slice(0, 2)
    for (const i of usual) add.push({ kind: 'instrument', text: i })
    if (usual.length > 0) notes.push(`「${brief.genre!.label}」でよく使う楽器を足しました。合わなければ消してください。`)
  }
  if (brief.era && !lower(prompt.source).includes(brief.era.tag.slice(0, 3))) {
    push('other', brief.era.tag, `年代「${brief.era.label}」を足しました。`)
  }
  for (const f of brief.feels) if (!has(f.tag)) push('other', f.tag, `「${f.label}」の希望を足しました。`)
  const flow = brief.instrumental ? [...brief.flow.opening, ...brief.flow.instStyle] : brief.flow.style
  const moving = flow.filter((s) => !has(s))
  for (const s of moving) add.push({ kind: 'other', text: s })
  if (moving.length > 0) notes.push(brief.instrumental ? '曲の途中で変わる所を、場所を付けて足しました。' : '曲の途中で変わる希望を、流れとして足しました。')
  if (!brief.instrumental && brief.flow.cues.length > 0) notes.push('場所の決まった指示は、曲全体に効かないように、下の「歌詞欄」へ分けました。')
  for (const raw of new Set(troubles.flatMap((t) => t.style ?? []))) {
    const s = raw === CHORUS_LIFT ? chorusLift(brief) : raw
    // ざらついた音の言葉が書いてあるうちは、「すっきりした音」を足しても打ち消し合う
    if (s === 'clean mix' && /lo-?fi|vinyl|crackle|tape|distort|gritty|dusty/i.test(prompt.source)) continue
    if (raw === CHORUS_LIFT && brief.flow.style.some((f) => /building to/.test(f))) continue
    if (!has(s) && !add.some((a) => a.text === s)) push('other', s, `困りごとに合わせて「${s}」を足しました。`)
  }
  if (prompt.form === 'empty' && like && !tooLively(like.prod, brief) && !add.some((a) => /production|mix/.test(a.text))) {
    add.push({ kind: 'other', text: like.prod })
  }

  if (prompt.source.length > SUNO_LIMITS.style) {
    const over = prompt.source.length - SUNO_LIMITS.style
    return {
      style: prompt.source, tokens: prompt.tokens, skipped: [],
      notes: [`目安の ${SUNO_LIMITS.style.toLocaleString()}字を ${over}字 超えているので、何も変えていません。後ろから削ってください。`],
    }
  }
  if (prompt.form === 'prose') {
    const own = notes.splice(0)
    const extras = add.map((a) => a.text)
    const style = proseStyle(brief, editProse(brief, vibe), extras, notes)
    // 足せなかったときに「足しました」と書かない
    const added = extras.length === 0 || style.startsWith(extras[0])
    return { style, tokens, skipped, notes: added ? [...own, ...notes] : [...own.filter((n) => !/足しました。/.test(n)), ...notes] }
  }

  const sortTokens = (list: StyleToken[]) => ORDER.flatMap((k) => list.filter((t) => t.kind === k))
  const kept = tokens.filter((t) => t.kind !== 'unwanted')
  const chosen = [...add]
  let style = join(sortTokens([...kept, ...chosen]))
  // 入りきらないときは、足したものを後ろから外す。もとの言葉は削らない
  while (style.length > SUNO_LIMITS.style && chosen.length > 0) {
    chosen.pop()
    style = join(sortTokens([...kept, ...chosen]))
  }
  if (chosen.length < add.length) notes.push('上限に入りきらない分は、足していません。')
  if (prompt.japanese) notes.unshift('日本語で書かれた指定を、英語に置き替えました。')
  if (kept.length > 1 && join(sortTokens(kept)) !== join(kept)) {
    notes.push('ジャンル → 雰囲気 → 声 → テンポ → 楽器の順に並べ替えました。前のほうが効きやすいためです。')
  }
  if (prompt.form !== 'empty' && notes.length === 0) {
    notes.push(skipped.length > 0 ? '何も変えていません。狙いの雰囲気のうち、足さなかったものは「使っていない所」に理由を書きました。' : '足りないものは無かったので、何も変えていません。')
  }
  return { style, notes, tokens, skipped }
}

export function buildSheet(brief: Brief, troubles: Trouble[]): Sheet {
  const { style, notes, tokens, skipped } = buildStyle(brief, troubles)
  const cues = buildCues(brief, troubles)
  const exclude = buildExclude(brief, style, tokens.filter((t) => t.kind !== 'unwanted'), troubles)

  let lyrics = ''
  let lyricsNote = ''
  if (brief.lyrics.lines.length > 0 && !brief.instrumental) {
    const headed = brief.lyrics.hasHeadings ? null : suggestHeadings(brief.lyrics.source)
    const base = headed ?? brief.lyrics.source
    const applied = applyCues(base, cues)
    if (headed || applied.used.length > 0) {
      lyrics = applied.text
      lyricsNote = [
        headed ? '見出しは、空行とくり返しから推定して付けました。サビの場所が違うときは、書き替えてください。' : '見出しに指示を書き足しました。',
        '歌う行は、一字も変えていません。',
        applied.unplaced.length > 0 ? `合う場所が歌詞に無くて、入れていない指示もあります：${cueLines(applied.unplaced).join('、')}` : '',
      ].join('')
    }
  }
  const lines = cueLines(cues)
  return {
    style, styleNotes: notes,
    untranslated: [...brief.prompt.untranslated, ...(brief.unknownGenre ? [brief.unknownGenre] : [])],
    cues: lines.map((line) => ({
      line, why: [...new Set(cues.filter((c) => line.startsWith(`[${tagOf(c)} |`)).map((c) => c.why))].join('／'),
    })),
    lyrics, lyricsNote,
    exclude: exclude.text, excludeNote: exclude.note,
    settings: buildSettings(brief, troubles),
    skipped,
  }
}

/** スタイル欄に日本語が残っていないか（テスト用にも使う） */
export const isEnglish = (style: string) => !JAPANESE.test(style)
