import { DESTINATIONS, OWN_PARTS, SONG_VERSIONS } from '@/core/facts/release'
import { mergeDraft } from '@/core/storage/draft'
import type { Song } from '@/core/storage/songs'
import type { SeenStep } from './compare'
import { troubleById } from './fixRoutes'
import { createEmptyInput, STAGES, SUNO_PLANS, type ProducerInput, type Stage } from './types'
import { SINGERS, VOICE_QUALITIES } from './vocab'

/** 「できた」「あとにする」の印。手順の id ごとに付ける */
export type Passed = Record<string, 'done' | 'later'>

/** 端末に残す、この画面のまるごと。離れて戻っても、結果の続きから始められるようにする */
export interface Saved {
  form: ProducerInput
  /** いま出している結果の元になった入力。結果そのものは残さず、毎回計算し直す */
  seen: ProducerInput | null
  /** 1つ前に見たときの指摘。「直った・残り」を出すために使う */
  before: SeenStep[] | null
  passed: Passed
  /** 「入力欄にも入れて、見直す」で置き換える前の文。画面を離れても戻せるように残す */
  undo: Undo[]
}

export interface Undo {
  field: 'sunoPrompt' | 'lyrics'
  /** 置き換える前の文 */
  value: string
  /** 置き換えたあとの文。そのあと本人が書き直していたら、戻すと書いたものが消えるので、戻すボタンを出さない */
  applied: string
}

/** いま戻せるもの（いちばん新しく置き換えたもの）。無ければ null */
export function lastUndo(list: unknown, form: ProducerInput): Undo | null {
  if (!Array.isArray(list)) return null
  const ok = (u: Partial<Undo> | null): u is Undo =>
    Boolean(u) && (u!.field === 'sunoPrompt' || u!.field === 'lyrics') && typeof u!.value === 'string' && typeof u!.applied === 'string'
  return [...list].reverse().find((u) => ok(u) && form[u.field] === u.applied && u.value !== u.applied) ?? null
}

export function createEmptySaved(): Saved {
  return { form: createEmptyInput(), seen: null, before: null, passed: {}, undo: [] }
}

const known = (id: string, list: readonly { id: string }[]) => list.some((x) => x.id === id)

/** 保存してあった入力を、いまの形に合わせる。もう無くなった札は捨てる */
export function cleanInput(raw: unknown): ProducerInput {
  const v = mergeDraft(createEmptyInput(), raw)
  const strings = (list: unknown[]) => list.filter((x): x is string => typeof x === 'string')
  return {
    ...v,
    noteAnswered: typeof v.noteAnswered === 'string' ? v.noteAnswered : '',
    songId: typeof v.songId === 'string' ? v.songId : null,
    stage: known(v.stage, STAGES) ? v.stage : '',
    plan: known(v.plan, SUNO_PLANS) ? v.plan : '',
    version: known(v.version, SONG_VERSIONS) ? v.version : '',
    singer: known(v.singer, SINGERS) ? v.singer : '',
    quality: known(v.quality, VOICE_QUALITIES) ? v.quality : '',
    troubles: strings(v.troubles).filter((id) => troubleById(id)),
    destinations: strings(v.destinations).filter((id) => known(id, DESTINATIONS)),
    ownParts: strings(v.ownParts).filter((id) => known(id, OWN_PARTS)),
  }
}

/** 曲の状態から、はじめに選んでおく段階を決める */
export function stageForSong(status: Song['status']): Stage {
  if (status === 'suno') return 'fix'
  return status === 'mv' || status === 'published' ? 'release' : 'make'
}

/** 曲を読み込んだときの入力。別の曲なら、前の曲の狙いや困りごとは持ち越さない */
export function inputFromSong(song: Song, prev: ProducerInput): ProducerInput {
  const base = prev.songId === song.id
    ? prev
    : { ...createEmptyInput(), plan: prev.plan, stage: prev.songId ? '' as const : prev.stage }
  return {
    ...base,
    songId: song.id,
    stage: base.stage || stageForSong(song.status),
    title: song.title, lyrics: song.lyrics, sunoPrompt: song.sunoPrompt,
    genre: song.genre || base.genre, mood: song.mood || base.mood,
  }
}

export function sameAsSong(song: Song, input: ProducerInput): boolean {
  return input.title === song.title && input.lyrics === song.lyrics && input.sunoPrompt === song.sunoPrompt
}

/** 読み込むと消えて困るものが書かれているか */
export function hasWriting(input: ProducerInput): boolean {
  return [
    input.title, input.aim, input.sunoPrompt, input.lyrics, input.note, input.keep, input.audience, input.genre, input.mood,
  ].some((s) => s.trim() !== '')
}

/** 何を書けばよいか分からない人のための見本。何も書いていないときにだけ入れられる */
export const EXAMPLES: Record<Stage, Partial<ProducerInput>> = {
  make: {
    aim: '終電を逃した夜の、切ないけど少し前向きな曲。女性の声で、ピアノを入れたい',
    lyrics: '終電のホームに ひとり残された\n君の香りだけが 風に溶けていく\n\nさよならは言わないで\nもう一度だけ名前を呼んで\n\n改札の向こう 手を振る影が\n季節の隙間に にじんでいった\n\nさよならは言わないで\nもう一度だけ名前を呼んで',
  },
  fix: {
    troubles: ['weak-chorus', 'misread'], keep: '1番のメロディ',
    sunoPrompt: 'J-pop, uplifting, female vocals, 128 BPM, piano',
  },
  release: { destinations: ['youtube', 'tunecore-jp', 'spotify'], version: 'v6.1', ownParts: ['lyrics'] },
}
