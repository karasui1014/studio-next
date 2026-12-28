import type { Song } from '@/core/storage/songs'
import { createEmptyInput, MAX_INPUT_LENGTHS, sanitizeInput, type MvIdeaInput } from '../lib/types'

/** 入力欄の中身。useDraft に入れるので、すべての項目に初めの値を持たせる */
export interface MvDraft extends MvIdeaInput {
  videoModelId: string
  motifOff: string[]
  motifOn: string[]
  timedLyrics: string
  shortsSec: number
  /** 曲一覧から読み込んだ曲 */
  songId: string | null
  /** いま開いている企画。戻ってきたときに続きを出すため */
  runId: string | null
}

export function createDraft(): MvDraft {
  return {
    ...createEmptyInput(),
    videoModelId: '', motifOff: [], motifOn: [], timedLyrics: '', shortsSec: 60, songId: null, runId: null,
  }
}

/** 保存した入力を、入力欄の形に戻す */
export function toDraft(input: MvIdeaInput, songId: string | null, runId: string | null): MvDraft {
  const base = createDraft()
  return {
    ...base, ...input,
    videoModelId: input.videoModelId ?? base.videoModelId,
    motifOff: input.motifOff ?? [], motifOn: input.motifOn ?? [],
    timedLyrics: input.timedLyrics ?? '', shortsSec: input.shortsSec ?? base.shortsSec,
    songId, runId,
  }
}

/** 入力欄から、企画に使う入力だけを取り出す */
export function toInput(draft: MvDraft): MvIdeaInput {
  const { songId: _s, runId: _r, ...input } = draft
  return sanitizeInput(input)
}

// 札・別の3案・動画AIは、結果の側で変えるもの。変えても「入力が変わった」とは数えない
const NOT_TYPED = new Set<keyof MvIdeaInput>(['seed', 'motifOff', 'motifOn', 'videoModelId'])

/** 案を出したあとに、入力欄が変わっているか */
export function isStaleInput(draft: MvDraft, used: MvIdeaInput): boolean {
  const now = toInput(draft)
  const keys = (Object.keys(now) as (keyof MvIdeaInput)[]).filter((k) => !NOT_TYPED.has(k))
  return keys.some((k) => {
    // ショートの長さは、ショートを選んでいるときだけ結果に効く
    if (k === 'shortsSec' && now.mode !== 'shorts') return false
    const before = used[k] ?? (k === 'shortsSec' ? 60 : '')
    return String(now[k] ?? '').trim() !== String(before).trim()
  })
}

/** 利用者が書いたものがあるか（読み込みで消えると困るもの） */
export function hasWriting(d: MvDraft): boolean {
  return [d.title, d.description, d.lyrics, d.timedLyrics, d.genre, d.mood, d.characters, d.stage].some((v) => v.trim() !== '')
}

const cut = (v: string | undefined, key: 'title' | 'genre' | 'mood' | 'lyrics') => String(v ?? '').slice(0, MAX_INPUT_LENGTHS[key])

export function isSameSong(d: MvDraft, song: Song): boolean {
  return d.title === cut(song.title, 'title') && d.genre === cut(song.genre, 'genre')
    && d.mood === cut(song.mood, 'mood') && d.lyrics === cut(song.lyrics, 'lyrics')
}

/** 曲を入力欄に入れる。同じ曲を読み直したときは、このツールで足した条件を残す */
export function withSong(d: MvDraft, song: Song): MvDraft {
  const base = d.songId === song.id ? d : { ...createDraft(), mode: d.mode, videoModelId: d.videoModelId }
  // Suno のプロンプトに「BPM 128」と書いていれば、カットの長さに使える
  const bpm = String(song.sunoPrompt ?? '').match(/(\d{2,3})\s*bpm|bpm\s*[:：]?\s*(\d{2,3})/i)
  return {
    ...base,
    title: cut(song.title, 'title'), genre: cut(song.genre, 'genre'), mood: cut(song.mood, 'mood'), lyrics: cut(song.lyrics, 'lyrics'),
    bpm: base.bpm || (bpm ? bpm[1] ?? bpm[2] : ''),
    songId: song.id,
  }
}
