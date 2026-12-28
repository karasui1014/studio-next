import { useState, type ReactNode } from 'react'

import { cn } from '@/core/ui/cn'
import { isEnglish, MAX_ENGLISH, tidyEnglish, type OwnWords } from '../lib/ownWords'
import type { Typed } from '../lib/typing'
import { buttonClass, fieldClass, Fold, Notice, primaryClass } from './common'

type Left = { word: string; shots: number[] }

const FIRST = 6
const where = (shots: number[]) => (shots.length > 0 ? `${shots.slice(0, 4).map((n) => `S${String(n).padStart(2, '0')}`).join('・')}${shots.length > 4 ? ' ほか' : ''}` : '参照画像など')
/** 動きの言葉は「melts away」の形で書いてもらうと、英語の文がつながる */
const example = (word: string) => (/[うくぐすつぬぶむる]$/.test(word) ? '例：waves goodbye' : '例：female detective')

/**
 * 英語にできなかった言葉に、自分で英語を入れる所。
 * 1回入れると全部のカットに入り、次の曲でも同じ言葉に使う。
 */
export function EnglishWords({ left, used, all, onSave, typed: typing, onTyped }: {
  /** まだ日本語のまま残っている言葉 */
  left: Left[]
  /** この企画で使っている、自分で入れた英語 */
  used: OwnWords
  /** この端末に残してある英語の全部 */
  all: OwnWords
  /** 入れた・消した結果の知らせを返す */
  onSave: (add: OwnWords, remove: string[]) => string
  /** 書きかけて、まだ入れていない英語 */
  typed: Typed
  onTyped: (t: Typed) => void
}) {
  // いま画面に出ている言葉の書きかけだけを使う（もう無い言葉のものを、知らないうちに入れない）
  const values: Record<string, string> = Object.fromEntries(Object.entries(typing)
    .filter(([w, t]) => (used[w] !== undefined || left.some((l) => l.word === w)) && (used[w] ?? '') === t.from).map(([w, t]) => [w, t.to]))
  const waiting = (words: string[]) => words.some((w) => values[w] !== undefined)
  const [open, setOpen] = useState(() => waiting(left.map((l) => l.word)))
  const [more, setMore] = useState(() => waiting(left.slice(FIRST).map((l) => l.word)))
  const [startOpen] = useState(() => waiting(Object.keys(used)))
  const [message, setMessage] = useState('')

  const typed = Object.entries(values).map(([word, text]) => [word, tidyEnglish(text)] as const)
  const wrong = typed.filter(([, en]) => en !== '' && !isEnglish(en)).map(([w]) => w)
  const add = Object.fromEntries(typed.filter(([word, en]) => isEnglish(en) && en !== used[word]))
  const remove = typed.filter(([word, en]) => en === '' && used[word] !== undefined).map(([w]) => w)
  const ready = Object.keys(add).length + remove.length > 0 && wrong.length === 0
  const others = Object.entries(all).filter(([w]) => used[w] === undefined)

  const save = () => {
    if (!ready) return
    onTyped({})
    setMessage(onSave(add, remove))
  }
  const row = (word: string, note: string): ReactNode => (
    <li key={word}>
      <label className="block">
        <span className="break-words text-[12.5px] font-semibold">「{word}」</span>
        <span className="ml-1 text-[11px] text-muted-foreground">{note}</span>
        <input type="text" lang="en" autoCapitalize="off" autoComplete="off" spellCheck={false} maxLength={MAX_ENGLISH}
          className={cn(fieldClass, 'mt-1')} placeholder={example(word)} aria-invalid={wrong.includes(word)}
          value={values[word] ?? used[word] ?? ''} onChange={(e) => { setMessage(''); onTyped({ ...typing, [word]: { from: used[word] ?? '', to: e.target.value } }) }} />
      </label>
      {wrong.includes(word) && <p className="mt-1 text-[11.5px] font-semibold text-destructive">日本語が入っています。英語だけで書いてください。</p>}
    </li>
  )
  const button = <button type="submit" className={cn(primaryClass, 'mt-3 w-full sm:w-auto')} disabled={!ready}>この英語を、全部のカットに入れる</button>
  const status = <p role="status" className="text-[12px] font-semibold text-emerald-700 empty:hidden dark:text-emerald-400">{message}</p>
  const shown = more ? left : left.slice(0, FIRST)

  return (
    <div className="space-y-2">
      {left.length > 0 && (
        <Notice tone="warn">
          <p className="font-bold">ここは英語にできていません</p>
          {!open ? (
            <>
              <ul className="mt-1 space-y-0.5">
                {shown.map(({ word, shots }) => <li key={word} className="break-words">「{word}」<span className="text-muted-foreground">（{where(shots)}）</span></li>)}
              </ul>
              {left.length > shown.length && <button type="button" className="min-h-[44px] font-semibold underline" onClick={() => setMore(true)}>ほか{left.length - shown.length}件を見る</button>}
              <p className="mt-1.5">まちがった訳にならないよう、日本語のまま残してあります。動画AIに伝わらないことがあるので、分かるものは英語を入れてください。</p>
              <button type="button" className={cn(buttonClass, 'mt-2 bg-card')} onClick={() => setOpen(true)}>英語を入れる</button>
            </>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); save() }}>
              <p className="mt-1">分かるものだけで大丈夫です。空のままなら、今までどおり日本語で残します。</p>
              <ul className="mt-2.5 space-y-3">{shown.map(({ word, shots }) => row(word, where(shots)))}</ul>
              {left.length > shown.length && <button type="button" className="mt-1 min-h-[44px] font-semibold underline" onClick={() => setMore(true)}>ほか{left.length - shown.length}件も書く</button>}
              {button}
              <p className="mt-2 text-[11.5px] text-muted-foreground">入れた英語はこの端末に残り、次の曲でも、同じ言葉に使います。</p>
            </form>
          )}
        </Notice>
      )}
      {status}
      {(Object.keys(used).length > 0 || others.length > 0) && (
        <Fold open={startOpen} title={`自分で入れた英語（${Object.keys(used).length + others.length}件）`} note={Object.entries(used).slice(0, 3).map(([ja, en]) => `${ja} → ${en}`).join('、') || 'この企画では、まだ使っていません'}>
          {Object.keys(used).length > 0 && (
            <form onSubmit={(e) => { e.preventDefault(); save() }}>
              <p className="text-[12px] leading-relaxed text-muted-foreground">この企画で使っているものです。書きかえるか、空にすると元の日本語に戻ります。</p>
              <ul className="mt-2.5 space-y-3">{Object.keys(used).map((w) => row(w, ''))}</ul>
              {button}
            </form>
          )}
          {others.length > 0 && (
            <div className={cn(Object.keys(used).length > 0 && 'mt-4 border-t border-border pt-3')}>
              <p className="text-[12px] text-muted-foreground">ほかの曲で入れたもの</p>
              <ul className="mt-1 max-h-72 overflow-y-auto">
                {others.map(([ja, en]) => (
                  <li key={ja} className="flex items-center gap-2 text-[12.5px]">
                    <span className="min-w-0 flex-1 break-words">{ja} → {en}</span>
                    <button type="button" className={cn(buttonClass, 'shrink-0 border-transparent')} aria-label={`「${ja}」の英語を消す`} onClick={() => setMessage(onSave({}, [ja]))}>消す</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Fold>
      )}
    </div>
  )
}
