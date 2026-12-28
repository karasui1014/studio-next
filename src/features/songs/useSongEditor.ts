import { useCallback, useEffect, useRef, useState } from 'react'

import { recordActivity, renameActivity } from '@/core/storage/activity'
import { createSongEdits } from '@/core/storage/songEdits'
import { deleteSong, readSongs, songTitle, subscribeSongs, type Song } from '@/core/storage/songs'

/** 入力が止まってから保存するまでの時間（ミリ秒） */
const SAVE_DELAY = 600

export type SaveState = 'idle' | 'editing' | 'saved' | 'failed'

/**
 * 曲の画面の編集。書くそばから保存し、画面を離れるときにも必ず残す。
 * 何を保存するかの判断は core/storage/songEdits.ts にある。
 */
export function useSongEditor(songId: string | undefined) {
  const [song, setSong] = useState<Song | null>(null)
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<SaveState>('idle')
  const edits = useRef(createSongEdits(''))
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const save = useCallback(() => {
    clearTimeout(timer.current)
    const { title } = edits.current.pending()
    const result = edits.current.flush()
    if (result === 'saved') {
      setState('saved')
      if (title !== undefined && songId) renameActivity('song', songId, songTitle({ title }))
    } else if (result === 'failed') setState('failed')
    // 残すものがもう無ければ、「保存できていません」も消す
    else setState((s) => (s === 'editing' || s === 'failed' ? 'idle' : s))
  }, [songId])

  useEffect(() => {
    const id = songId ?? ''
    edits.current = createSongEdits(id)
    // 前に残せなかった書きかえを預かっていれば、そのことも続きから見せる
    setState(Object.keys(edits.current.pending()).length > 0 ? 'failed' : 'idle')

    // ほかのタブや、ツールの「曲に保存する」で変わったら、入力中の内容を重ねて見せる
    const load = () => {
      const found = readSongs().find((s) => s.id === id) ?? null
      setSong(found && { ...found, ...edits.current.pending() })
      setReady(true)
      return found
    }

    const found = load()
    if (found) {
      recordActivity({ id: found.id, kind: 'song', label: songTitle(found), to: `/songs/${found.id}`, url: null })
    }
    const unsubscribe = subscribeSongs(() => void load())

    // 書いた直後に離れても消えないように。スマホはアプリを切り替えただけで
    // 閉じられることがあるので、画面が隠れたときにも残す
    const onHide = () => {
      if (document.visibilityState === 'hidden') save()
    }
    // 別のタブで空きを作って戻ってきたら、残せていなかった分を入れる
    window.addEventListener('focus', save)
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      unsubscribe()
      window.removeEventListener('focus', save)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', onHide)
      save()
    }
  }, [songId, save])

  // 「保存しました」は少したったら消す
  useEffect(() => {
    if (state !== 'saved') return
    const t = setTimeout(() => setState('idle'), 1400)
    return () => clearTimeout(t)
  }, [state])

  const set = useCallback(<K extends keyof Song>(key: K, value: Song[K]) => {
    edits.current.edit({ [key]: value } as Partial<Song>)
    setSong((prev) => (prev ? { ...prev, [key]: value } : prev))
    setState('editing')
    clearTimeout(timer.current)
    timer.current = setTimeout(save, SAVE_DELAY)
  }, [save])

  const remove = useCallback(() => {
    clearTimeout(timer.current)
    // 未保存の分を捨ててから消す。順番が逆だと、離れるときの保存で復活しうる
    edits.current.discard()
    if (songId) deleteSong(songId)
  }, [songId])

  return { song, ready, state, set, remove }
}
