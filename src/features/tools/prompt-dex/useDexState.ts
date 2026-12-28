import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import {
  createDexState, hasDexParams, lastView, readUrl, rememberView, writeUrl, type DexState,
} from './lib/urlState'

/** 打ち終わってから URL に書くまでの時間（ミリ秒） */
const WRITE_DELAY = 250

const own = (state: DexState) => writeUrl(state).toString()

/**
 * 検索の条件を、画面と URL の両方で持つ。
 *
 * 入力欄は画面の側の値だけで動かす。1文字ごとに URL を書き換えると、日本語の変換が途中で切れることがあるため、
 * URL へは少し待ってから、履歴を増やさずに書く。戻る・リンクで URL の側が変わったときは、画面を合わせる。
 */
export function useDexState() {
  const [params, setParams] = useSearchParams()
  const [state, setState] = useState<DexState>(() => {
    if (hasDexParams(params)) return readUrl(params)
    // 曲から来たときは、前の条件を引きずらない
    return params.has('song') ? createDexState() : readUrl(new URLSearchParams(lastView()))
  })
  /** 画面の側で最後に決めた条件。URL がこれと違えば、外から変わったと分かる */
  const latest = useRef(own(state))
  /** 前に見た URL。変わったときだけ画面を合わせる（控えから戻した直後の、空の URL には合わせない） */
  const seen = useRef(params.toString())

  useEffect(() => {
    if (params.toString() === seen.current) return
    seen.current = params.toString()
    const next = readUrl(params)
    if (own(next) === latest.current) return
    latest.current = own(next)
    setState(next)
  }, [params])

  useEffect(() => {
    latest.current = own(state)
    // 書く前に別の画面へ移っても、戻ったときに同じ条件になるように、控えはすぐ取る
    rememberView(own(state))
    const timer = setTimeout(() => {
      setParams((prev) => {
        const next = writeUrl(state, prev)
        return next.toString() === prev.toString() ? prev : next
      }, { replace: true })
    }, WRITE_DELAY)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setParams は URL が変わるたびに作り直されるので、入れると書き続けてしまう
  }, [state])

  const update = useCallback((patch: Partial<DexState>) => setState((prev) => ({ ...prev, ...patch })), [])

  return { state, update, songId: params.get('song') }
}
