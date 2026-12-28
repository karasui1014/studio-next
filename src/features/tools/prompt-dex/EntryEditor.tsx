import { useState } from 'react'

import { SUNO_LIMITS } from '@/core/facts/suno'
import { Field, inputClass } from '../ui'
import { VOCAL_OPTIONS, vocalLabel } from './lib/types'
import { readBpm, readVocal } from './lib/readStyle'
import { setGender, swapGenderWords } from './lib/swap'
import { validateForm, voiceGaps, type EntryForm } from './lib/userEntries'
import { ActionButton, Fold } from './parts'

/** 「女性の声」「男性の声」「歌なし」。札の「女性ボーカル」より、文の中で読みやすい言い方 */
const VOICE_WORDS: Record<string, string> = { female: '女性の声', male: '男性の声', instrumental: '歌なし' }

const textClass = `${inputClass} text-[16px] sm:text-[14px]`

/** 自分のプロンプトの入力欄。題名とスタイルだけで貯められる */
export function EntryEditor({
  form, editing, touched, genres, onChange, onSave, onClose, onDiscard,
}: {
  form: EntryForm
  /** 保存してあるものを直しているか */
  editing: boolean
  /** 開いたときから変わっているか */
  touched: boolean
  genres: string[]
  onChange: (patch: Partial<EntryForm>) => void
  onSave: () => void
  onClose: () => void
  onDiscard: () => void
}) {
  const [tried, setTried] = useState(false)
  // 写したときは、引き継いだ部品が見えるように最初から開いておく
  const [more] = useState(() => Boolean(form.styleLong || form.exclude || form.lyricTemplate))
  const errors = tried ? validateForm(form) : {}
  const read = [form.vocal ? '' : vocalLabel(readVocal(form.prompt)), readBpm(form.prompt) ? `${readBpm(form.prompt)} BPM` : '']
    .filter(Boolean)
  const gaps = voiceGaps(form)
  const chosen = form.vocal || readVocal(form.prompt)
  const long = form.prompt.length > SUNO_LIMITS.style || form.styleLong.length > SUNO_LIMITS.style

  const area = (key: 'prompt' | 'styleLong' | 'exclude' | 'lyricTemplate' | 'memo', rows: number, placeholder?: string) => (
    <textarea
      rows={rows}
      value={form[key]}
      placeholder={placeholder}
      onChange={(e) => onChange({ [key]: e.target.value })}
      className={`${textClass} leading-relaxed`}
    />
  )

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        if (Object.keys(validateForm(form)).length === 0) onSave()
      }}
    >
      <Field label="題名" hint="あとで見つけやすい名前">
        <input value={form.title} onChange={(e) => onChange({ title: e.target.value })} className={`${textClass} min-h-[44px]`} />
      </Field>
      {errors.title && <p role="alert" className="text-[12px] text-destructive">{errors.title}</p>}

      <Field label="スタイル" hint="Suno のスタイル欄に貼る文">
        {area('prompt', 4, '例：city pop, groovy 110 BPM, clean guitar, smooth female vocal')}
      </Field>
      {errors.prompt && <p role="alert" className="text-[12px] text-destructive">{errors.prompt}</p>}
      {read.length > 0 && (
        <p className="text-[12px] text-muted-foreground">{`スタイルから読み取りました：${read.join('・')}`}</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ジャンル" hint="なくてもかまいません">
          <input
            value={form.genre}
            list="prompt-dex-genres"
            onChange={(e) => onChange({ genre: e.target.value })}
            className={`${textClass} min-h-[44px]`}
          />
        </Field>
        <datalist id="prompt-dex-genres">{genres.map((g) => <option key={g} value={g} />)}</datalist>
        <Field label="声">
          <select value={form.vocal} onChange={(e) => onChange({ vocal: e.target.value })} className={`${inputClass} min-h-[44px]`}>
            <option value="">スタイルから読み取る</option>
            {VOCAL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
      </div>

      {gaps.prompt && (
        <div role="status" className="rounded-lg bg-muted p-3 text-[12.5px] leading-relaxed">
          <p>
            {`スタイルには「${VOICE_WORDS[gaps.prompt]}」と書いてありますが、「声」の欄は「${VOICE_WORDS[form.vocal]}」です。このままだと、Suno に入れる設定が食い違います。`}
          </p>
          <ActionButton className="mt-2 bg-card" onClick={() => onChange({ vocal: gaps.prompt })}>
            {`「声」を${VOICE_WORDS[gaps.prompt]}にする`}
          </ActionButton>
        </div>
      )}

      <Field label="メモ" hint="聴いた感想や、使った曲など">{area('memo', 2)}</Field>

      <Fold title="文章で書く版・入れたくない音・歌詞の骨組み" open={more}>
        <div className="space-y-3 pt-1">
          <Field label="文章で書く版">{area('styleLong', 4)}</Field>
          <Field label="入れたくない音" hint="Exclude 欄に貼る言葉">{area('exclude', 2)}</Field>
          <Field label="歌詞の骨組み" hint="[Verse] などの区切り">{area('lyricTemplate', 6)}</Field>
        </div>
      </Fold>

      {gaps.others.length > 0 && (
        <div role="status" className="rounded-lg bg-muted p-3 text-[12.5px] leading-relaxed">
          <p>
            {`${gaps.others.map((k) => (k === 'styleLong' ? '「文章で書く版」' : '「歌詞の骨組み」')).join('と')}には、「${VOICE_WORDS[chosen]}」と合わない言葉が残っています。使うなら、こちらも直してください。`}
          </p>
          {(chosen === 'female' || chosen === 'male') && readVocal(form.styleLong) !== 'instrumental' && (
            <ActionButton
              className="mt-2 bg-card"
              onClick={() => onChange({
                styleLong: gaps.others.includes('styleLong') ? setGender(form.styleLong, chosen) : form.styleLong,
                lyricTemplate: swapGenderWords(form.lyricTemplate, chosen),
              })}
            >
              {`まとめて${VOICE_WORDS[chosen]}に直す`}
            </ActionButton>
          )}
        </div>
      )}

      {long && (
        <p className="text-[12px] text-amber-700 dark:text-amber-400">
          {`スタイルが${SUNO_LIMITS.style.toLocaleString('ja-JP')}字を超えています。保存はできますが、Suno に貼ったとき、途中で切れていないか確かめてください。`}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="min-h-[44px] rounded-lg bg-primary px-5 text-[13px] font-semibold text-primary-foreground">
          {editing ? '変更を保存' : '自分用に保存'}
        </button>
        <ActionButton onClick={onClose}>{touched ? '閉じる（書きかけは残ります）' : '閉じる'}</ActionButton>
        {touched && <ActionButton onClick={onDiscard}>書きかけを捨てる</ActionButton>}
      </div>
      <p className="text-[11.5px] text-muted-foreground">
        この端末のブラウザの中だけに保存します。ブラウザのデータを消すと無くなるので、大事なものはほかの場所にも控えてください。
      </p>
    </form>
  )
}
