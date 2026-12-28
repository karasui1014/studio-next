import type { Song } from '@/core/storage/songs'
import { STORY_FIELDS, hasFix, type StoryField, type StoryFix } from '../lib/story/fix'
import type { TypingBook } from '../lib/typing'
import { createEmptyInput, MAX_INPUT_LENGTHS, sanitizeInput, type MvIdeaInput } from '../lib/types'

/** 入力欄の中身。useDraft に入れるので、すべての項目に初めの値を持たせる */
export interface MvDraft extends MvIdeaInput {
  videoModelId: string
  motifOff: string[]
  motifOn: string[]
  timedLyrics: string
  shortsSec: number
  /** 話の読み取りを直した内容。直していなければ空の {} */
  storyFix: StoryFix
  /** 「直す」の欄に書きかけた内容。開いている企画のものだけを使う */
  fixing: { runId: string; now: Record<StoryField, string>; off: string[] } | null
  /** ショット表の欄などに書きかけた内容。企画ごとに持つ */
  typing: TypingBook
  /** 曲一覧から読み込んだ曲 */
  songId: string | null
  /** いま開いている企画。戻ってきたときに続きを出すため */
  runId: string | null
}

export function createDraft(): MvDraft {
  return {
    ...createEmptyInput(),
    videoModelId: '', motifOff: [], motifOn: [], timedLyrics: '', shortsSec: 60, storyFix: {}, fixing: null, typing: {}, songId: null, runId: null,
  }
}

/** 保存した入力を、入力欄の形に戻す */
export function toDraft(input: MvIdeaInput, songId: string | null, runId: string | null): MvDraft {
  const base = createDraft()
  return {
    ...base, ...input,
    videoModelId: input.videoModelId ?? base.videoModelId,
    motifOff: input.motifOff ?? [], motifOn: input.motifOn ?? [],
    timedLyrics: input.timedLyrics ?? '', shortsSec: input.shortsSec ?? base.shortsSec, storyFix: input.storyFix ?? {},
    songId, runId,
  }
}

/** 入力欄から、企画に使う入力だけを取り出す */
export function toInput(draft: MvDraft): MvIdeaInput {
  const { songId: _s, runId: _r, fixing: _f, typing: _t, ...input } = draft
  return sanitizeInput(input)
}

// 札・別の3案・動画AIは、結果の側で変えるもの。変えても「入力が変わった」とは数えない
const NOT_TYPED = new Set<keyof MvIdeaInput>(['seed', 'motifOff', 'motifOn', 'videoModelId', 'storyFix'])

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

/**
 * 入力を書きかえて出し直すときの、話の直し。
 * 直しは「前の説明を読んだ結果」に対するもの。説明が変わったのに残すと、書き直した所が案に出てこない。
 * 欄に書いた人や場所を変えたときも、その所の直しだけを外す。
 */
export function fixAfter(before: MvIdeaInput, next: MvIdeaInput): StoryFix | undefined {
  const fix = next.storyFix
  if (!fix) return undefined
  const moved = (k: 'title' | 'description' | 'lyrics' | 'timedLyrics' | 'characters' | 'stage') => (before[k] ?? '').trim() !== (next[k] ?? '').trim()
  if (moved('description') || moved('lyrics') || moved('timedLyrics') || moved('title')) return undefined
  const out: StoryFix = fix.off ? { off: fix.off } : {}
  for (const k of STORY_FIELDS) if (fix[k] !== undefined && !(k === 'hero' && moved('characters')) && !(k === 'place' && moved('stage'))) out[k] = fix[k]
  return hasFix(out) ? out : undefined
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
