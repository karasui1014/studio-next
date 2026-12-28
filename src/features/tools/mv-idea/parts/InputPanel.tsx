import { useRef, useState, type RefObject } from 'react'
import { FileUp, RotateCcw, Sparkles } from 'lucide-react'

import { VIDEO_CHECKED_AT, VIDEO_MODELS } from '@/core/facts/video'
import { cn } from '@/core/ui/cn'
import { SongBar } from '../../songLink'
import { CheckedAt, Field } from '../../ui'
import { MAX_INPUT_LENGTHS, MV_PLAN_MODES, formatSec, parseDurationSec, type MvIdeaInput } from '../lib/types'
import { hasWriting, isSameSong, type MvDraft } from './draft'
import { buttonClass, fieldClass, primaryClass } from './common'
import type { Song } from '@/core/storage/songs'

type Setter = <K extends keyof MvDraft>(key: K, value: MvDraft[K]) => void

/** 上限を超えたぶんは使われないので、黙って切らずに知らせる */
function OverLimit({ value, max }: { value: string; max: number }) {
  if (value.length <= max) return null
  return (
    <p className="mt-1 text-[11.5px] text-amber-700 dark:text-amber-400">
      {value.length.toLocaleString()}文字あります。使われるのは、はじめの{max.toLocaleString()}文字までです。
    </p>
  )
}

const DETAIL_FIELDS: { key: 'characters' | 'stage' | 'colorMood' | 'visualStyle' | 'avoid' | 'availableAssets' | 'media'; label: string; placeholder: string }[] = [
  { key: 'characters', label: '登場人物', placeholder: '白いワンピースの女の子' },
  { key: 'stage', label: '舞台', placeholder: '海沿いの小さな駅' },
  { key: 'colorMood', label: '色の雰囲気', placeholder: '夕焼けのオレンジと紺' },
  { key: 'visualStyle', label: '画風', placeholder: '水彩の絵本ふう／実写の映画ふう' },
  { key: 'avoid', label: '避けたい表現', placeholder: '涙、暗い場面' },
  { key: 'availableAssets', label: '使える素材', placeholder: '自分で描いた主人公の絵' },
  { key: 'media', label: '公開先', placeholder: 'YouTube' },
]

export function InputPanel({
  draft, set, errors, restored, stale, saveFailed, noticeBelow, descriptionRef, onSong, onRun, onClear,
}: {
  draft: MvDraft
  set: Setter
  errors: string[]
  restored: boolean
  /** 案を出したあとに、入力が変わったか */
  stale: boolean
  /** 書いたことを、端末に残せていないか */
  saveFailed: boolean
  /** 画面の下に「保存できませんでした」の帯が出ているか */
  noticeBelow: boolean
  descriptionRef: RefObject<HTMLTextAreaElement | null>
  onSong: (song: Song) => void
  onRun: () => void
  onClear: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [fileError, setFileError] = useState('')
  const sec = parseDurationSec(draft.durationText)
  const filled = [draft.genre, draft.mood, draft.bpm, ...DETAIL_FIELDS.map((f) => draft[f.key])].filter((v) => v.trim()).length
  const model = VIDEO_MODELS.find((m) => m.id === draft.videoModelId)

  const readFile = async (file: File | undefined) => {
    if (!file) return
    setFileError('')
    // 歌詞のファイルは大きくても数十KB。音源などを選びまちがえたときに固まらないようにする
    if (file.size > 500_000) { setFileError('大きすぎて読めません。.lrc か .srt のファイルを選んでください。'); return }
    try {
      set('timedLyrics', await file.text())
    } catch {
      setFileError('ファイルを読めませんでした。中身をコピーして、上の欄に貼ってください。')
    }
  }

  const description = (
    <Field key="description" label="曲の説明" hint={draft.lyrics.trim() || draft.timedLyrics.trim() ? '歌詞があれば空でもかまいません' : '歌詞か、どちらかは必須'}>
      <textarea
        ref={descriptionRef} name="description" className={cn(fieldClass, 'resize-y leading-relaxed')} rows={4}
        value={draft.description} onChange={(e) => set('description', e.target.value)}
        placeholder="だれが・どこで・何をする曲か。例：終電を逃した会社員が、ギターを抱えて屋上で叫ぶ"
      />
      <OverLimit value={draft.description} max={MAX_INPUT_LENGTHS.description} />
      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
        場所・人・物を書くほど、その曲だけの案になります。「最後は〜」「サビで〜」と書くと、その場面に使います。
      </p>
    </Field>
  )

  const lyrics = (
    <div key="lyrics">
      <Field label="歌詞" hint="[Verse] や【サビ】の印があれば、構成もそのまま使います">
        <textarea
          name="lyrics" className={cn(fieldClass, 'resize-y text-[13px] leading-relaxed')} rows={draft.lyrics ? 7 : 4}
          value={draft.lyrics} onChange={(e) => set('lyrics', e.target.value)}
          placeholder={'[Verse]\n港の風が窓をたたく\n\n[Chorus]\n灯火よ 消えないで'}
        />
        <OverLimit value={draft.lyrics} max={MAX_INPUT_LENGTHS.lyrics} />
      </Field>
      <details className="mt-2" open={draft.timedLyrics !== '' ? true : undefined}>
        <summary className="flex min-h-[44px] cursor-pointer items-center text-[12px] font-semibold text-muted-foreground">
          時刻つきの歌詞（LRC・SRT）を持っている
        </summary>
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">
          歌いだしの時刻に合わせてカットを割ります。こちらがあるときは、上の歌詞より優先します。
        </p>
        <textarea
          name="timedLyrics" aria-label="時刻つきの歌詞" className={cn(fieldClass, 'mt-2 resize-y font-mono text-[12px]')} rows={4}
          value={draft.timedLyrics} onChange={(e) => set('timedLyrics', e.target.value)}
          placeholder={'[00:12.30]港の風が窓をたたく\n[00:17.80]あなたの声を思い出す'}
        />
        <OverLimit value={draft.timedLyrics} max={MAX_INPUT_LENGTHS.timedLyrics} />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={buttonClass} onClick={() => fileRef.current?.click()}>
            <FileUp className="h-3.5 w-3.5" />ファイルから読み込む
          </button>
          {draft.timedLyrics && (
            <button type="button" className={buttonClass} onClick={() => set('timedLyrics', '')}>空にする</button>
          )}
          <input
            ref={fileRef} type="file" accept=".lrc,.srt,.vtt,.txt,text/plain" className="hidden" aria-hidden tabIndex={-1}
            onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = '' }}
          />
        </div>
        {fileError && <p role="alert" className="mt-1 text-[11.5px] text-destructive">{fileError}</p>}
      </details>
    </div>
  )

  return (
    // 広い画面では、右の結果を下へ見ていっても左が空かないよう、入力欄を横に置いたままにする
    <section aria-label="曲の情報" className={cn(
      'rounded-xl border border-border bg-card p-4 xl:sticky xl:top-20 xl:overflow-y-auto xl:overscroll-contain',
      // 帯が出ている間は、下の「企画案を出す」が帯のうしろに隠れて押せなくならないよう、短くする
      noticeBelow ? 'xl:max-h-[calc(100vh-18rem)]' : 'xl:max-h-[calc(100vh-6.5rem)]',
    )}>
      <div className="flex min-h-[44px] items-center gap-2">
        <h2 className="text-[14px] font-bold">曲の情報</h2>
        {restored && <span className="text-[11.5px] text-muted-foreground">前回の続きです</span>}
        {hasWriting(draft) && (
          <button type="button" onClick={onClear} className="ml-auto inline-flex min-h-[44px] items-center gap-1 px-1 text-[12px] font-semibold text-muted-foreground">
            <RotateCcw className="h-3.5 w-3.5" />最初から書く
          </button>
        )}
      </div>

      {saveFailed && (
        // くわしい知らせは画面全体の帯に出る。帯を閉じたあとも分かるよう、ここには状態だけを残す
        <p className="mt-1 text-[12px] font-semibold text-amber-700 dark:text-amber-400">書いた内容は、まだ保存できていません</p>
      )}

      <div className="mt-2 space-y-4">
        <SongBar songId={draft.songId} hasContent={hasWriting(draft)} isSame={(song) => isSameSong(draft, song)} onLoad={onSong} />

        <Field label="曲名" hint="任意">
          <input name="title" className={fieldClass} value={draft.title} onChange={(e) => set('title', e.target.value)} maxLength={MAX_INPUT_LENGTHS.title} />
        </Field>

        {/* 歌詞動画は歌詞が主役なので、歌詞の欄を先に出す */}
        {draft.mode === 'lyric-video' ? [lyrics, description] : [description, lyrics]}

        <Field label="曲の長さ" hint={sec !== null && draft.durationText.trim() ? `${formatSec(sec)} として読みました` : '必須。3:30・3分半・210秒 など'}>
          <input name="durationText" className={fieldClass} value={draft.durationText} onChange={(e) => set('durationText', e.target.value)}
            placeholder="3:30" maxLength={MAX_INPUT_LENGTHS.durationText} />
        </Field>

        <Field label="作り方">
          <select name="mode" className={fieldClass} value={draft.mode} onChange={(e) => set('mode', e.target.value as MvIdeaInput['mode'])}>
            {MV_PLAN_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{MV_PLAN_MODES.find((m) => m.id === draft.mode)?.hint}</p>
        </Field>

        {draft.mode === 'shorts' && (
          <Field label="ショートの長さ" hint="YouTubeの上限は3分">
            <select name="shortsSec" className={fieldClass} value={draft.shortsSec} onChange={(e) => set('shortsSec', Number(e.target.value))}>
              {[15, 30, 45, 60, 90, 120, 180].map((s) => <option key={s} value={s}>{s}秒まで{s === 60 ? '（おすすめ）' : ''}</option>)}
            </select>
          </Field>
        )}

        <Field label="使う動画AI" hint="あとからでも変えられます">
          <select name="videoModelId" className={fieldClass} value={draft.videoModelId} onChange={(e) => set('videoModelId', e.target.value)}>
            <option value="">まだ決めていない</option>
            {VIDEO_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}（1回{m.minSec}〜{m.maxSec}秒）</option>)}
          </select>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
            {model ? model.note : 'どの動画AIでも作れるよう、1回15秒までで組みます'}
          </p>
          <CheckedAt date={VIDEO_CHECKED_AT} />
        </Field>

        <details className="rounded-lg border border-border px-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-[12.5px] font-semibold">
            くわしく伝える（任意）
            {filled > 0 && <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">{filled}つ入力ずみ</span>}
          </summary>
          <div className="space-y-3 pb-3.5 pt-1">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ジャンル">
                <input name="genre" className={fieldClass} value={draft.genre} onChange={(e) => set('genre', e.target.value)} placeholder="バラード" maxLength={MAX_INPUT_LENGTHS.genre} />
              </Field>
              <Field label="感情">
                <input name="mood" className={fieldClass} value={draft.mood} onChange={(e) => set('mood', e.target.value)} placeholder="切ない、あたたかい" maxLength={MAX_INPUT_LENGTHS.mood} />
              </Field>
            </div>
            <Field label="BPM（テンポ）" hint="入れると、カットの長さを小節に合わせます">
              <input name="bpm" inputMode="decimal" className={fieldClass} value={draft.bpm} onChange={(e) => set('bpm', e.target.value)} placeholder="128" maxLength={MAX_INPUT_LENGTHS.bpm} />
            </Field>
            {DETAIL_FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <input name={f.key} className={fieldClass} value={draft[f.key]} onChange={(e) => set(f.key, e.target.value)}
                  placeholder={f.placeholder} maxLength={MAX_INPUT_LENGTHS[f.key]} />
              </Field>
            ))}
            <Field label="画面の向き">
              <select name="orientation" className={fieldClass} value={draft.orientation} onChange={(e) => set('orientation', e.target.value as MvIdeaInput['orientation'])}>
                <option value="">作り方に合わせる</option>
                <option value="horizontal">横型（16:9）</option>
                <option value="vertical">縦型（9:16）</option>
              </select>
            </Field>
          </div>
        </details>

        {errors.length > 0 && (
          <ul role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-[12.5px] leading-relaxed text-destructive">
            {errors.map((e) => <li key={e}>・{e}</li>)}
          </ul>
        )}

        <div className="xl:sticky xl:-bottom-4 xl:-mx-4 xl:border-t xl:border-border xl:bg-card xl:px-4 xl:py-3">
          <button type="button" onClick={onRun} className={cn(primaryClass, 'w-full')}>
            <Sparkles className="h-4 w-4" />{stale ? '変えた内容で、もう一度出す' : '企画案を出す'}
          </button>
        </div>
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">
          書いた言葉から組み立てます。曲の音は聴いていません。
        </p>
      </div>
    </section>
  )
}
