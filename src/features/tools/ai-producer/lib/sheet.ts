import { SUNO_LIMITS, SUNO_MODELS } from '@/core/facts/suno'
import { closeMood, conflicts, formatMinutes, type Brief } from './brief'
import type { Trouble } from './fixRoutes'
import { applyCues, cueLines, suggestHeadings, type Cue } from './lyrics'
import { formatBpm, genreDefaults, JAPANESE, type StyleToken, type TokenKind } from './read'
import type { Sheet } from './types'

/**
 * Suno の画面に入れるものを、入れる欄ごとに作る。
 *
 * ■ 約束
 * - 書いてもらった英語は、一字も変えない。並べ替えと、足りないものを足すことだけをする。
 * - 決められないもの（声・テンポなど）は足さない。候補から選んでもらう。
 * - 上限（スタイル欄は約1,000字）を超えてまで足さない。
 */

/** Suno はスタイル欄の前のほうをよく見るので、曲の芯になるものから並べる */
const ORDER: TokenKind[] = ['genre', 'mood', 'voice', 'tempo', 'instrument', 'other']

/** 実在の人の名前を入れる書き方。スタイル欄では、作るのに失敗することがある */
export const ARTIST = /in the style of\s+[A-Z][\w'.]*|sounds? like\s+[A-Z][\w'.]*/

/** 芯をここまでに書いておきたい、という文字数 */
export const CORE_CHARS = 200

const lower = (s: string) => s.toLowerCase()

const COMMON_WORDS = new Set(['mix', 'sound', 'sounds', 'of', 'and', 'the', 'heavy', 'slow', 'band', 'style', 'production', 'polished'])
const wordsOf = (s: string) =>
  lower(s).split(/[^a-z0-9&'-]+/).filter((w) => w.length > 1 && !COMMON_WORDS.has(w)).map((w) => w.replace(/s$/, ''))

function buildExclude(brief: Brief, style: string, troubles: Trouble[]): { text: string; note: string } {
  const like = genreDefaults(brief.genre ?? undefined)
  const mine = brief.unwanted
  const used = new Set(wordsOf(style))
  const clash = (t: string) => wordsOf(t).some((w) => used.has(w))
  const fromTrouble = troubles.flatMap((t) => t.exclude ?? []).filter((t) => !clash(t))
  const usual = (like?.excl.split(',').map((t) => t.trim()) ?? [])
    .filter((t) => !clash(t))
    .filter((t) => brief.instrumental || !/vocal/.test(t))
  const list = [...new Set([...mine, ...(brief.instrumental ? ['vocals'] : []), ...fromTrouble, ...usual])]
  const notes = [
    mine.length > 0 ? '「入れたくない」と書かれていたものを、こちらに移しました。' : '',
    usual.length > 0 && like ? `「${brief.genre!.label}」でよく外す音も入れています。要らないものは消してください。` : '',
  ]
  return { text: list.join(', ').slice(0, SUNO_LIMITS.exclude), note: notes.filter(Boolean).join('') }
}

function buildCues(brief: Brief, troubles: Trouble[]): Cue[] {
  if (brief.instrumental) return []
  const cues = troubles.flatMap((t) => t.cues ?? [])
  const has = (add: string) => cues.some((c) => c.add === add)
  if (brief.instruments.includes('handclaps')) {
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

/** 文章で書いたプロンプト。並べ替えると意味が変わるので、足りない芯だけを前に置く */
function proseStyle(brief: Brief, extras: string[], notes: string[]): string {
  const { source } = brief.prompt
  const head = lower(source.slice(0, CORE_CHARS))
  const late: string[] = []
  const bpm = brief.bpm ? formatBpm(brief.bpm) : ''
  if (bpm && !head.includes(String(brief.bpm!.min))) late.push(bpm)
  const lateMood = brief.prompt.moods.find((m) => !head.includes(lower(m.tag)) && lower(source).includes(lower(m.tag)))
  if (lateMood && extras.length === 0) late.unshift(lateMood.tag)
  if (brief.genre && brief.prompt.genres.length > 0 && !genreIn(brief, head)) late.unshift(brief.genre.tag)
  const front = [...new Set([...extras, ...late])]
  if (front.length === 0) {
    notes.push('大事な指定が前のほうにそろっているので、文章はそのままです。')
    return source
  }
  const next = `${front.join(', ')}. ${source}`
  if (next.length > SUNO_LIMITS.style) {
    notes.push(`足すと上限の ${SUNO_LIMITS.style.toLocaleString()}字を超えるので、そのままにしました。`)
    return source
  }
  notes.push(`いちばん前に「${front.join(', ')}」を置きました。後ろの文章は変えていません。`)
  return next
}

function join(tokens: StyleToken[]): string {
  return tokens.map((t) => t.text).join(', ')
}

function buildStyle(brief: Brief, troubles: Trouble[]): { style: string; notes: string[] } {
  const { prompt } = brief
  const notes: string[] = []
  const add: StyleToken[] = []
  const push = (kind: TokenKind, text: string, note: string) => {
    add.push({ kind, text })
    notes.push(note)
  }
  const has = (text: string) => lower(prompt.source).includes(lower(text)) || prompt.tokens.some((t) => lower(t.text) === lower(text))

  if (prompt.genres.length === 0 && brief.genre) {
    push('genre', brief.genre.tag, `ジャンル「${brief.genre.label}」を足しました。`)
  }
  const missingMoods = brief.moods.filter((m) =>
    !prompt.moods.some((p) => closeMood(p.id, m.id) || conflicts(p.id, m.id)))
  // 「雰囲気を変えたい」のに元の雰囲気を残すと、変わらない
  const swap = troubles.some((t) => t.id === 'vibe') && prompt.moods.length > 0 && missingMoods.length > 0
    && missingMoods.length === brief.moods.length
  // すでに3つ以上あるなら足さない。減らすほうが先
  if (missingMoods.length > 0 && (swap || prompt.moods.length < 3)
    && !(prompt.moods.length > 0 && missingMoods.length < brief.moods.length)) {
    // すでに雰囲気が書いてあるなら、足すのは1つだけ（多いほど、1つずつの効きが薄まる）
    const take = missingMoods.slice(0, prompt.hasMood && !swap ? 1 : 2)
    for (const m of take) add.push({ kind: 'mood', text: m.tag })
    notes.push(swap
      ? `雰囲気の言葉を、狙いの「${take.map((m) => m.label).join('・')}」に入れ替えました。`
      : `書いてもらった内容から、雰囲気「${take.map((m) => m.label).join('・')}」を足しました。`)
  }
  let tokens = prompt.tokens
  if (swap) tokens = tokens.filter((t) => t.kind !== 'mood')
  if (tokens.some((t) => ARTIST.test(t.text))) {
    tokens = tokens.filter((t) => !ARTIST.test(t.text))
    notes.push('歌手やバンドの名前の部分は、外してあります。代わりの言葉を足してください。')
  }
  if (brief.voice && !has(brief.voice)) {
    if (prompt.voice) {
      tokens = tokens.filter((t) => t.kind !== 'voice')
      notes.push('声は、選んだほうに入れ替えました。')
      add.push({ kind: 'voice', text: brief.voice })
    } else {
      push('voice', brief.voice, `声の指定（${brief.singerLabel}）を足しました。`)
    }
  }
  if (brief.bpm) {
    const text = formatBpm(brief.bpm)
    const same = prompt.bpm && prompt.bpm.min === brief.bpm.min && prompt.bpm.max === brief.bpm.max
    if (!prompt.bpm) push('tempo', text, `テンポ ${text} を足しました。`)
    else if (!same) {
      tokens = tokens.filter((t) => t.kind !== 'tempo')
      push('tempo', text, `テンポは、BPM の欄に書かれた ${text} に合わせました。`)
    }
  }
  const wanted = brief.instruments.filter((i) => !has(i) && !(i === 'handclaps' && has('claps')))
  for (const i of wanted) add.push({ kind: 'instrument', text: i })
  if (wanted.length > 0) notes.push(`書いてもらった楽器「${wanted.join(', ')}」を足しました。`)
  const like = genreDefaults(brief.genre ?? undefined)
  if (!prompt.hasInstrument && wanted.length < 2 && like) {
    const off = new Set(brief.unwanted.flatMap((u) => u.split(/\s+/).map((w) => w.replace(/s$/, ''))))
    const usual = like.inst.filter((i) => !i.split(/\s+/).some((w) => off.has(w.replace(/s$/, ''))))
      .filter((i) => brief.instrumental || !/vocal/.test(i)).slice(0, 2)
    for (const i of usual) add.push({ kind: 'instrument', text: i })
    if (usual.length > 0) notes.push(`「${brief.genre!.label}」でよく使う楽器を足しました。合わなければ消してください。`)
  }
  if (brief.era && !lower(prompt.source).includes(brief.era.tag.slice(0, 3))) {
    push('other', brief.era.tag, `年代「${brief.era.label}」を足しました。`)
  }
  if (brief.dynamics && !has(brief.dynamics)) push('other', brief.dynamics, '曲の盛り上がり方の希望を足しました。')
  // 童謡や静かな曲に「爆発するサビ」は似合わない
  const gentle = brief.genre?.like === null || (like !== undefined && !like.moods.some((m) => ['energetic', 'epic', 'uplifting', 'triumphant', 'melancholic'].includes(m)))
  for (const s of new Set(troubles.flatMap((t) => t.style ?? []))) {
    if (gentle && /explosive/.test(s)) continue
    if (!has(s) && !add.some((a) => a.text === s)) push('other', s, `困りごとに合わせて「${s}」を足しました。`)
  }
  if (prompt.form === 'empty' && like && !add.some((a) => /production|mix/.test(a.text))) {
    add.push({ kind: 'other', text: like.prod })
  }

  if (prompt.source.length > SUNO_LIMITS.style) {
    const over = prompt.source.length - SUNO_LIMITS.style
    return {
      style: prompt.source,
      notes: [`目安の ${SUNO_LIMITS.style.toLocaleString()}字を ${over}字 超えているので、何も足していません。後ろから削ってください。`],
    }
  }
  if (prompt.form === 'prose') {
    const own = notes.splice(0)
    const style = proseStyle(brief, add.map((a) => a.text), notes)
    return { style, notes: style === prompt.source ? notes : [...own, ...notes] }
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
  if (prompt.form !== 'empty' && notes.length === 0) notes.push('足りないものは無かったので、何も変えていません。')
  return { style, notes }
}

export function buildSheet(brief: Brief, troubles: Trouble[]): Sheet {
  const { style, notes } = buildStyle(brief, troubles)
  const cues = buildCues(brief, troubles)
  const exclude = buildExclude(brief, style, troubles)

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
      line, why: cues.filter((c) => line.includes(c.add)).map((c) => c.why).join('／'),
    })),
    lyrics, lyricsNote,
    exclude: exclude.text, excludeNote: exclude.note,
    settings: buildSettings(brief, troubles),
  }
}

/** スタイル欄に日本語が残っていないか（テスト用にも使う） */
export const isEnglish = (style: string) => !JAPANESE.test(style)
