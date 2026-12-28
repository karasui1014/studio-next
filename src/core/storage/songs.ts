import { useCallback, useEffect, useState } from 'react'

import { removeActivity } from './activity'
import { readBroken, readJson, writeJson } from './write'

/**
 * 曲データ。
 *
 * ■ 第一原則: ユーザーの作品はユーザーのもの
 * 端末内（localStorage）にのみ保存し、外部へは絶対に送らない。
 * いつでも JSON で持ち出せる（データ管理画面）。
 */

export type SongStatus = 'idea' | 'lyrics' | 'suno' | 'mv' | 'published'

export const SONG_STATUS: { id: SongStatus; label: string }[] = [
  { id: 'idea', label: '構想' },
  { id: 'lyrics', label: '歌詞' },
  { id: 'suno', label: '楽曲生成' },
  { id: 'mv', label: 'MV' },
  { id: 'published', label: '公開済み' },
]

export interface Song {
  id: string
  title: string
  status: SongStatus
  genre: string
  mood: string
  lyrics: string
  sunoPrompt: string
  mvPrompt: string
  memo: string
  createdAt: string
  updatedAt: string
}

export const SONGS_KEY = 'studio-next:songs:v1'
const CHANGED = 'studio:songs-changed'

export function createSong(title: string): Song {
  const now = new Date().toISOString()
  return {
    id: `song-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: title.trim() || '無題の曲',
    status: 'idea',
    genre: '', mood: '', lyrics: '', sunoPrompt: '', mvPrompt: '', memo: '',
    createdAt: now,
    updatedAt: now,
  }
}

/** 画面に出す曲名。書きかえの途中などで空になっていても、名前のないカードにしない */
export function songTitle(song: Pick<Song, 'title'>): string {
  return song.title.trim() || '無題の曲'
}

// ---------------- 形をそろえる ----------------

const TEXT_FIELDS = ['title', 'genre', 'mood', 'lyrics', 'sunoPrompt', 'mvPrompt', 'memo'] as const

function validDate(v: unknown): string | null {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null
}

/**
 * 文字の欄を読む。読めないものは null（空の欄や、欄そのものが無いときは空の文字）。
 * 手で直したファイルや、別の道具で作ったファイルでは、歌詞が「行の一覧」になっていることがある。
 * 黙って空にすると歌詞が消えたことに気づけないので、つなげられるものは改行でつなぐ。
 */
function toText(v: unknown): string | null {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number')) return v.join('\n')
  return null
}

/** 歌詞やメモなどに、文字として読めない欄があるか（読み込みのとき、利用者に知らせるため） */
export function hasUnreadableText(raw: Record<string, unknown>): boolean {
  return TEXT_FIELDS.some((f) => toText(raw[f]) === null)
}

/** 中身から決まる短い印。同じ中身なら、何度読んでも同じ値になる */
export function fingerprint(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/**
 * どこから来たデータでも、画面が落ちない「曲」の形にそろえる。
 *
 * ■ なぜ必要か
 * 旧Studioの形や、手で直したファイルには、歌詞やプロンプトの欄が無いことがある。
 * そのまま使うと `undefined.trim()` で画面全体が真っ白になり、開き直しても戻らなかった。
 * 保存ずみのデータを読むときにも通すので、すでにそうなった端末もこれで開ける。
 *
 * ■ 知らない項目は捨てない
 * 旧Studioの `sunoPrompts` などは、いまの画面では使わないが、利用者の作品の一部。
 * 移し方が決まっていない（仕様書 §12-12）ので、消さずにそのまま持っておく。
 *
 * 曲として救えないもの（中身が何もない・形が違う）だけ null を返す。
 */
export function normalizeSong(raw: unknown, now = new Date()): Song | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>

  const text = {} as Record<(typeof TEXT_FIELDS)[number], string>
  for (const f of TEXT_FIELDS) text[f] = toText(r[f]) ?? ''

  const hasContent = TEXT_FIELDS.some((f) => text[f].trim())
  let id = typeof r.id === 'number' ? String(r.id) : typeof r.id === 'string' ? r.id : ''
  if (!id) {
    if (!hasContent) return null
    // 読むたびに違うIDになると、開いた画面が見つからなくなる。中身から決める
    id = `song-recovered-${fingerprint(TEXT_FIELDS.map((f) => text[f]).join('\n'))}`
  }

  const fallback = now.toISOString()
  const createdAt = validDate(r.createdAt) ?? validDate(r.updatedAt) ?? fallback
  const updatedAt = validDate(r.updatedAt) ?? createdAt

  return {
    ...r,
    ...text,
    id,
    status: SONG_STATUS.some((s) => s.id === r.status) ? (r.status as SongStatus) : 'idea',
    createdAt,
    updatedAt,
  }
}

export function normalizeSongs(raw: unknown): Song[] {
  if (!Array.isArray(raw)) return []
  return raw.map((v) => normalizeSong(v)).filter((v): v is Song => v !== null)
}

// ---------------- 読み書き ----------------

export function readSongs(): Song[] {
  return normalizeSongs(readJson(SONGS_KEY))
}

/** 読めなかった曲のデータ（控えもふくむ）。ふつうは空 */
export function readBrokenSongs(): string[] {
  return readBroken(SONGS_KEY, [])
}

/** 知らせを閉じたときの、控えの数。次に別のデータが壊れたら、また知らせる */
const BROKEN_SEEN_KEY = 'studio-next:songs:unreadable-seen'

/** まだ知らせていない、読めなかった曲のデータがあるか */
export function hasBrokenSongsToTell(): boolean {
  return readBrokenSongs().length > (Number(readJson(BROKEN_SEEN_KEY)) || 0)
}

export function closeBrokenSongsNotice(): void {
  writeJson(BROKEN_SEEN_KEY, readBrokenSongs().length, 'record')
  window.dispatchEvent(new Event(CHANGED))
}

/**
 * 壊れた曲のデータから、読める曲だけを取り出す。
 * 保存の途中で切れた一覧は、最後の1曲のほかは無事なことが多い。1曲ずつの { } を拾って読む。
 */
export function rescueSongs(text: string): Song[] {
  const found: unknown[] = []
  const starts: number[] = []
  let inText = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (inText) {
      if (c === '\\') i += 1
      else if (c === '"') inText = false
    } else if (c === '"') inText = true
    else if (c === '{') starts.push(i)
    else if (c === '}' && starts.length > 0) {
      const from = starts.pop()!
      if (starts.length === 0) found.push(parseLoose(text.slice(from, i + 1)))
    }
  }
  // 途中で切れた最後の曲。書いてあった所までを読む
  if (starts.length > 0) found.push(parseLoose(text.slice(starts[0])))
  const seen = new Set<string>()
  return found.map((v) => normalizeSong(v))
    .filter((s): s is Song => s !== null && TEXT_FIELDS.some((f) => s[f].trim() !== '') && !seen.has(s.id) && Boolean(seen.add(s.id)))
}

/** 末尾が欠けていれば、閉じてから読む。それでも読めなければ null */
function parseLoose(text: string): unknown {
  const cut = text.replace(/\\+(?:u[0-9a-f]{0,3})?$/i, '').replace(/[,\s]+$/, '')
  for (const end of ['', '"}', '}', '":""}', ':""}', '""}']) {
    try {
      return JSON.parse((end === '' ? text : cut) + end)
    } catch {
      /* 次の閉じ方を試す */
    }
  }
  return null
}

/** 控えから、いま一覧に無い曲を戻す。戻した曲の数。保存できなければ null */
export function restoreBrokenSongs(): number | null {
  const now = readSongs()
  const ids = new Set(now.map((s) => s.id))
  const back = readBrokenSongs().flatMap(rescueSongs).filter((s) => !ids.has(s.id) && Boolean(ids.add(s.id)))
  if (back.length === 0) return 0
  return writeSongs([...now, ...back]) ? back.length : null
}

/** 残せていない書きかえを、曲ごとに覚えるときの名前（保存キーではない） */
export const unsavedSongKey = (id: string) => `${SONGS_KEY}#${id}`

/**
 * 保存できたら true。端末の空きが足りないときなどは false（知らせは write.ts が出す）。
 * editing は、書くそばからの自動保存のときだけ、その曲の id を渡す。
 */
export function writeSongs(songs: Song[], editing?: string): boolean {
  const ok = editing ? writeJson(SONGS_KEY, songs, 'input', unsavedSongKey(editing)) : writeJson(SONGS_KEY, songs)
  window.dispatchEvent(new Event(CHANGED))
  return ok
}

/** 曲を保存する。保存できたかどうかも要るときは trySaveSong を使う */
export function saveSong(song: Song): Song {
  return trySaveSong(song).song
}

export function trySaveSong(song: Song): { song: Song; ok: boolean } {
  const next = readSongs()
  const updated = { ...song, updatedAt: new Date().toISOString() }
  const i = next.findIndex((s) => s.id === song.id)
  if (i >= 0) next[i] = updated
  else next.unshift(updated)
  return { song: updated, ok: writeSongs(next) }
}

export type UpdateResult = 'saved' | 'same' | 'missing' | 'failed'

/**
 * 曲の、変えた項目だけを書きかえる。
 *
 * 曲を丸ごと上書きすると、別のタブやツールから保存した内容を古い値で消してしまう。
 * また、削除した曲を保存しなおして復活させないよう、曲が無ければ何もしない。
 * 中身が同じなら更新日時も変えない（開いただけで一覧の順番が変わるのを防ぐ）。
 */
export function updateSong(id: string, patch: Partial<Song>): UpdateResult {
  const songs = readSongs()
  const i = songs.findIndex((s) => s.id === id)
  if (i < 0) return 'missing'
  const keys = Object.keys(patch) as (keyof Song)[]
  if (keys.every((k) => songs[i][k] === patch[k])) return 'same'
  songs[i] = { ...songs[i], ...patch, id, updatedAt: new Date().toISOString() }
  return writeSongs(songs, id) ? 'saved' : 'failed'
}

export function deleteSong(id: string) {
  writeSongs(readSongs().filter((s) => s.id !== id))
  // 「最近ひらいたもの」に残すと、押した先が「見つかりませんでした」になる
  removeActivity('song', id)
}

/**
 * 日付の無い曲が保存されていたら、日付を入れて書き直す（起動時に一度だけ）。
 * 入れておかないと、読むたびに「いま更新した曲」になり、ずっと先頭に居座る。
 */
export function repairSongs(): void {
  const raw = readJson(SONGS_KEY)
  if (!Array.isArray(raw)) return
  const broken = raw.some((v) => normalizeSong(v) !== null && !validDate((v as Song).updatedAt))
  if (broken) writeSongs(normalizeSongs(raw))
}

/** 更新が新しい順 */
export function byRecent(songs: Song[]): Song[] {
  return [...songs].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

/** 曲が変わったら知らせてもらう。戻り値を呼ぶとやめる */
export function subscribeSongs(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/** 曲一覧を購読する */
export function useSongs() {
  const [songs, setSongs] = useState<Song[]>([])
  const refresh = useCallback(() => setSongs(byRecent(readSongs())), [])

  useEffect(() => {
    refresh()
    return subscribeSongs(refresh)
  }, [refresh])

  return { songs, refresh }
}

// ---------------- 次の一歩 ----------------

export type SongStep = 'lyrics' | 'prompt' | 'mv' | 'publish' | 'done'

/**
 * この曲で次にやること。ホームの「続きから」・曲一覧・秘書で同じ判断を使う。
 *
 * - 公開済みの曲には、空の欄があっても催促しない（Studioに書かずに作った曲もある）
 * - プロンプトがあって歌詞だけ無い曲は、歌なし（インスト）かもしれないので、
 *   先に MV をすすめ、歌詞は最後に確かめる
 */
export function nextStep(song: Song): SongStep {
  if (song.status === 'published') return 'done'
  const lyrics = Boolean(song.lyrics.trim())
  const prompt = Boolean(song.sunoPrompt.trim())
  const mv = Boolean(song.mvPrompt.trim())
  if (!lyrics && !prompt) return 'lyrics'
  if (!prompt) return 'prompt'
  if (!mv && song.status !== 'mv') return 'mv'
  if (!lyrics && song.status !== 'mv') return 'lyrics'
  return 'publish'
}

/** 次にやることをひとことで。ホームの「続きから」で使う。 */
export function nextStepFor(song: Song): string {
  switch (nextStep(song)) {
    case 'lyrics':
      return song.sunoPrompt.trim() ? '歌詞の欄が空です（歌なしの曲ならこのままで大丈夫です）' : '歌詞がまだありません'
    case 'prompt': return 'プロンプトがまだ未作成です'
    case 'mv': return 'MVの計画がまだです'
    case 'publish': return '仕上げて公開しましょう'
    default: return '公開済みです'
  }
}
