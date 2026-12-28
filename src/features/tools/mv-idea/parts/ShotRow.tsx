import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Copy, Mic, Minus, Pencil, Plus, RefreshCw, Scissors, Trash2 } from 'lucide-react'

import { cn } from '@/core/ui/cn'
import { CopyButton, Field } from '../../ui'
import { castOfShot, MAX_CUT_SEC, MIN_CUT_SEC, readCast, type Cast, type CastPerson, type ShotText } from '../lib/edit'
import { CAMERA_MOVES, COMPOSITIONS } from '../lib/phrases'
import type { ShotReply } from '../lib/reply'
import { differ, hasTyping, restore, type Typed } from '../lib/typing'
import { formatSec, shotSeconds, type MvShot } from '../lib/types'
import { accentText, buttonClass, fieldClass, primaryClass, PromptText } from './common'

export type Lang = 'en' | 'ja'

export interface ShotActions {
  seconds: (id: string, sec: number) => void
  move: (id: string, direction: 'up' | 'down') => void
  copy: (id: string) => void
  remove: (id: string) => void
  reroll: (id: string) => void
  text: (id: string, text: Partial<ShotText>, cast?: Cast) => void
  /** 動画AIが1回で作れる長さに収まるよう分ける */
  split: (ids: string[], maxSec: number) => void
  /** AIチャットで直してもらったカットを入れる */
  adopt: (rows: ShotReply[]) => void
}

const COMPOSITION_LIST: string[] = Object.values(COMPOSITIONS).map((c) => c.ja)
const CAMERA_LIST: string[] = Object.values(CAMERA_MOVES).map((c) => c.ja)
const withCurrent = (list: string[], now: string) => (list.includes(now) || !now ? list : [now, ...list])

/** 「文を直す」の欄の、いま企画に入っている文。cast は、自分で選び直していないとき空 */
const savedText = (shot: MvShot) => ({
  scene: shot.scene, composition: shot.composition, cameraMove: shot.cameraMove,
  acting: shot.acting ?? '', endState: shot.endState ?? '', lyricText: shot.lyricText ?? '', cast: '',
})

function TextForm({ shot, people, typed, onTyped, onSave, onClose }: {
  shot: MvShot
  people: CastPerson[]
  /** 書きかけて、まだ反映していない内容 */
  typed: Typed | undefined
  onTyped: (t: Typed) => void
  onSave: (t: Partial<ShotText>, cast?: Cast) => void
  onClose: () => void
}) {
  const saved = savedText(shot)
  const { cast: chosen, ...form } = restore(saved, typed)
  const set = (key: keyof ReturnType<typeof savedText>, value: string) => onTyped(differ(saved, { ...form, cast: chosen, [key]: value }))
  /** 自分で選んだ「出る人」。選ぶまでは、場面の文から読む */
  const cast = (chosen as Cast | '') || (form.scene !== shot.scene ? readCast(form.scene, people) : null) || castOfShot(shot)
  const others = people.filter((p) => p.id === 'other').map((p) => p.name)
  const castList: [Cast, string][] = [
    ['none', 'だれも出ない'],
    ...people.filter((p) => p.id === 'hero').map((p): [Cast, string] => [p.id, p.name]),
    // 3人以上のときは、場面の文に名前を書いた人の参照画像が付く
    ...(others.length > 0 ? [['other', others.join('か、')] as [Cast, string], ['both', `${people.find((p) => p.id === 'hero')?.name ?? '主役'}と、${others.join('か、')}`] as [Cast, string]] : []),
    ['someone', 'ほかの人（参照画像なし）'],
  ]
  return (
    <form
      className="space-y-3 rounded-lg border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault()
        // 先に書きかけを空にする。あとにすると、企画を別に分けて残したとき、分けた先に書きかけが残る
        onTyped({})
        // 場面を空にすると何を撮るか分からなくなるので、空なら元の文のままにする
        onSave({ ...form, scene: form.scene.trim() || shot.scene, acting: form.acting?.trim() || undefined, endState: form.endState?.trim() || undefined, lyricText: form.lyricText?.trim() || undefined }, people.length > 0 ? cast : undefined)
        onClose()
      }}
    >
      <Field label="場面" hint="だれが・どこで・何をするか">
        <textarea name="scene" className={cn(fieldClass, 'resize-y')} rows={2} maxLength={300} value={form.scene} onChange={(e) => set('scene', e.target.value)} />
      </Field>
      {people.length > 0 && (
        <Field label="このカットに出る人" hint="場面の文から自動で選びます。ちがうときは選び直してください">
          <select className={fieldClass} value={cast} onChange={(e) => set('cast', e.target.value)}>
            {castList.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="構図">
          <select className={fieldClass} value={form.composition} onChange={(e) => set('composition', e.target.value)}>
            {withCurrent(COMPOSITION_LIST, shot.composition).map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="カメラ">
          <select className={fieldClass} value={form.cameraMove} onChange={(e) => set('cameraMove', e.target.value)}>
            {withCurrent(CAMERA_LIST, shot.cameraMove).map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="演技（表情や間）">
          <input className={fieldClass} maxLength={200} value={form.acting} onChange={(e) => set('acting', e.target.value)} />
        </Field>
        <Field label="終わりの状態">
          <input className={fieldClass} maxLength={200} value={form.endState} onChange={(e) => set('endState', e.target.value)} />
        </Field>
      </div>
      <Field label="このカットの歌詞">
        <input className={fieldClass} maxLength={300} value={form.lyricText} onChange={(e) => set('lyricText', e.target.value)} />
      </Field>
      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
        場面を書きかえると、いっしょに渡す人物の画像・演技・終わりの状態も、文に合わせて変わります（自分で書いた演技と終わりの状態は、そのまま残します）。書きかえた文は、英語のプロンプトにも日本語のまま “ ” で入ります（まちがった英語にしないため）。
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={cn(primaryClass, 'text-[13px]')}>この内容にする</button>
        <button type="button" className={buttonClass} onClick={() => { onTyped({}); onClose() }}>やめる</button>
      </div>
    </form>
  )
}

export function ShotRow({
  shot, open, lang, first, last, only, onToggle, actions, limit, people, typed, onTyped,
}: {
  shot: MvShot
  open: boolean
  lang: Lang
  first: boolean
  last: boolean
  /** 残り1カットのときは消せない */
  only: boolean
  onToggle: () => void
  actions: ShotActions
  /** 選んだ動画AIが1回で作れる長さ。動画AIを使わない企画では null */
  limit: { sec: number; name: string } | null
  people: CastPerson[]
  /** 「文を直す」に書きかけた内容 */
  typed: Typed | undefined
  onTyped: (t: Typed) => void
}) {
  // カットを閉じても、別の画面へ移っても、書きかけは残る。戻ってきたら、欄を開いた形から始める
  const half = hasTyping(savedText(shot), typed)
  const [editing, setEditing] = useState(half)
  const sec = shotSeconds(shot)
  const image = lang === 'ja' ? shot.imagePromptJa ?? shot.imagePrompt : shot.imagePrompt
  const video = lang === 'ja' ? shot.videoPromptJa ?? shot.videoPrompt : shot.videoPrompt
  const facts: [string, string | undefined][] = [
    ['構図', shot.composition], ['カメラ', shot.cameraMove], ['演技', shot.acting], ['終わり', shot.endState],
    ['背景', shot.background], ['光', shot.light], ['レンズ', shot.lens], ['つなぎ方', shot.transition], ['歌詞', shot.lyricText], ['用意するもの', shot.assets], ['メモ', shot.editMemo],
  ]
  const peak = shot.scene.startsWith('見せ場:')

  return (
    <div id={`shot-${shot.id}`} className="scroll-mt-24 border-t border-border first:border-t-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-[52px] w-full items-start gap-2.5 px-3 py-2.5 text-left">
        <span className="mt-px w-[58px] shrink-0 text-[11.5px] leading-relaxed tabular-nums text-muted-foreground">
          <span className="block font-bold text-foreground">S{String(shot.no).padStart(2, '0')}</span>
          {formatSec(shot.startSec)}・{sec}秒
        </span>
        <span className="min-w-0 flex-1 text-[13px] leading-relaxed">
          {half && <span className="mr-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-800 dark:text-amber-300">書きかけ</span>}
          {peak && <span className={cn('mr-1.5 rounded bg-primary/15 px-1.5 py-0.5 text-[10.5px] font-bold', accentText)}>見せ場</span>}
          {shot.singing && <span className="mr-1.5 inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-bold"><Mic className="h-2.5 w-2.5" />歌う</span>}
          {shot.scene.replace(/^見せ場: ?/, '')}
        </span>
        <ChevronDown aria-hidden className={cn('mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="space-y-3 px-3 pb-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <div role="group" aria-label="秒数" className="inline-flex items-center rounded-lg border border-border">
              <button type="button" aria-label="1秒短くする" disabled={sec <= MIN_CUT_SEC} onClick={() => actions.seconds(shot.id, sec - 1)} className="grid h-11 w-11 place-items-center disabled:opacity-30"><Minus className="h-3.5 w-3.5" /></button>
              <span className="min-w-[40px] text-center text-[13px] font-bold tabular-nums">{sec}秒</span>
              <button type="button" aria-label="1秒長くする" disabled={sec >= MAX_CUT_SEC} onClick={() => actions.seconds(shot.id, sec + 1)} className="grid h-11 w-11 place-items-center disabled:opacity-30"><Plus className="h-3.5 w-3.5" /></button>
            </div>
            <button type="button" className={cn(buttonClass, 'w-11 px-0')} aria-label="前のカットと入れかえる" disabled={first} onClick={() => actions.move(shot.id, 'up')}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className={cn(buttonClass, 'w-11 px-0')} aria-label="次のカットと入れかえる" disabled={last} onClick={() => actions.move(shot.id, 'down')}><ArrowDown className="h-4 w-4" /></button>
            <button type="button" className={buttonClass} onClick={() => { setEditing(false); actions.reroll(shot.id) }}><RefreshCw className="h-3.5 w-3.5" />別の場面にする</button>
            <button type="button" className={buttonClass} aria-expanded={editing} onClick={() => setEditing((v) => !v)}><Pencil className="h-3.5 w-3.5" />文を直す</button>
            <button type="button" className={buttonClass} onClick={() => actions.copy(shot.id)}><Copy className="h-3.5 w-3.5" />複製</button>
            <button type="button" className={buttonClass} disabled={only} onClick={() => actions.remove(shot.id)}><Trash2 className="h-3.5 w-3.5" />消す</button>
          </div>

          {limit && sec > limit.sec && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[12px] leading-relaxed">
              <p className="min-w-0 flex-1 basis-52">このカットは、{limit.name || '多くの動画AI'}では1回で{limit.sec}秒までしか作れません。{Math.ceil(sec / limit.sec)}つに分けますか？</p>
              <button type="button" className={cn(buttonClass, 'bg-card')} onClick={() => actions.split([shot.id], limit.sec)}><Scissors className="h-3.5 w-3.5" />{Math.ceil(sec / limit.sec)}つに分ける</button>
            </div>
          )}

          {editing && <TextForm shot={shot} people={people} typed={typed} onTyped={onTyped} onSave={(t, cast) => actions.text(shot.id, t, cast)} onClose={() => setEditing(false)} />}

          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-relaxed">
            {facts.filter(([, v]) => v?.trim()).map(([k, v]) => (
              <div key={k} className="contents"><dt className="whitespace-nowrap text-muted-foreground">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>
            ))}
          </dl>

          {shot.cautions && shot.cautions.length > 0 && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-[12px] leading-relaxed">崩れやすい所：{shot.cautions.join('／')}</p>
          )}

          <div className="space-y-2">
            <p className="text-[12px] font-bold">このカットだけを作るとき</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={image} label="最初のコマの画像用" />
              <CopyButton text={video} label="画像から動画にする用" />
            </div>
            <details>
              <summary className="flex min-h-[44px] cursor-pointer items-center text-[12px] font-semibold text-muted-foreground">プロンプトの中身を見る</summary>
              <div className="space-y-2.5">
                <div><p className="mb-1 text-[11px] text-muted-foreground">最初のコマの画像用</p><PromptText>{image}</PromptText></div>
                <div><p className="mb-1 text-[11px] text-muted-foreground">画像から動画にする用（絵に描いてあることは書かず、動きだけ）</p><PromptText>{video}</PromptText></div>
                <div>
                  <p className="mb-1 text-[11px] text-muted-foreground">出したくないもの（ネガティブの欄がある動画AIだけで使います）</p>
                  <PromptText>{shot.negativePrompt}</PromptText>
                  <CopyButton text={shot.negativePrompt} label="これもコピーする" className="mt-1.5" />
                </div>
              </div>
            </details>
          </div>
        </div>
      )}
    </div>
  )
}
