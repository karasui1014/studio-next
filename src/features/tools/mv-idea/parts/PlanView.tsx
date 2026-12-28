import { useMemo, useState, type RefObject } from 'react'

import { VIDEO_CHECKED_AT, VIDEO_MODELS } from '@/core/facts/video'
import { cn } from '@/core/ui/cn'
import { AiHandoff } from '../../AiHandoff'
import { CheckedAt, CopyButton, Field } from '../../ui'
import { lengthGap, sectionDrift } from '../lib/edit'
import { untranslatedIn } from '../lib/english'
import { makeChatBrief } from '../lib/handoff'
import type { OwnWords } from '../lib/ownWords'
import { readShotsReply } from '../lib/reply'
import type { MvRun } from '../lib/runs'
import { withShotTyping, type Typing } from '../lib/typing'
import { formatSec, type MvConsistency, type MvPlanDetail } from '../lib/types'
import { Bullets, buttonClass, fieldClass, Fold, Notice, PromptText } from './common'
import { ConsistencyPanel } from './ConsistencyPanel'
import { EnglishWords } from './EnglishWords'
import { ExportPanel } from './ExportPanel'
import { ModelTable } from './ModelTable'
import type { Lang, ShotActions } from './ShotRow'
import { ShotTable } from './ShotTable'

const ROLE: Record<string, string> = { character: '人物', place: '場所', prop: '小道具' }

/** 選んだ案の、ショット表とその先 */
export function PlanView({
  run, detail, headingRef, modelId, actions, openShots, openSections, onToggleShot, onToggleSection, onOpenAll, onModel, onConsistency, onFit, words, onWords, typing, onTyping,
}: {
  run: MvRun
  detail: MvPlanDetail
  headingRef: RefObject<HTMLHeadingElement | null>
  modelId: string
  actions: ShotActions
  openShots: ReadonlySet<string>
  openSections: ReadonlySet<string>
  onToggleShot: (id: string) => void
  onToggleSection: (label: string) => void
  onOpenAll: (open: boolean) => void
  onModel: (id: string) => void
  onConsistency: (c: MvConsistency) => void
  onFit: () => void
  /** この端末に残してある、自分で入れた英語 */
  words: OwnWords
  onWords: (add: OwnWords, remove: string[]) => string
  /** 欄に書きかけて、まだ反映していない内容 */
  typing: Typing
  onTyping: (change: Partial<Typing>) => void
}) {
  const [lang, setLang] = useState<Lang>('en')
  const generations = detail.generations ?? []
  const references = detail.references ?? []
  const still = detail.approach === 'still-anime'
  const drift = useMemo(() => sectionDrift(detail.timeline, detail.shots), [detail])
  const gap = lengthGap(detail.timeline, detail.shots)
  const leftover = useMemo(() => untranslatedIn(detail), [detail])
  const total = Math.round(detail.shots[detail.shots.length - 1]?.endSec ?? 0)
  const allOpen = detail.timeline.every((b) => openSections.has(b.label))
  const singing = generations.filter((g) => g.singing).length
  const stats: [string, string][] = [
    [`${detail.shots.length}カット`, detail.orientation === 'vertical' ? '縦型 9:16' : '横型 16:9'],
    still ? [`絵 ${detail.shots.length}枚`, '動画AIは使いません'] : [`${generations.length}回の生成`, singing > 0 ? `うち歌うカット ${singing}回` : '1回に数カットをまとめます'],
    [`合計 ${formatSec(total)}`, gap === 0 ? '曲の長さと同じ' : `曲より${Math.abs(gap)}秒${gap > 0 ? '長い' : '短い'}`],
  ]

  return (
    <section aria-label="ショット表" className="space-y-3.5">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-20 text-[17px] font-bold leading-snug outline-none">{detail.conceptTitle}</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{detail.world}</p>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        {stats.map(([value, note]) => (
          <div key={note} className="rounded-xl border border-border bg-card px-2.5 py-3 text-center">
            <dt className="text-[14px] font-extrabold tabular-nums sm:text-[17px]">{value}</dt>
            <dd className={cn('mt-0.5 text-[10.5px] leading-snug text-muted-foreground sm:text-[11.5px]', note.startsWith('曲より') && 'font-semibold text-amber-700 dark:text-amber-400')}>{note}</dd>
          </div>
        ))}
      </dl>

      {(gap !== 0 || drift.length > 0) && (
        <Notice tone="warn">
          <p>
            {drift.length > 0
              ? `「${drift[0].label}」の頭が、曲では${formatSec(drift[0].songSec)}、カットでは${formatSec(drift[0].cutSec)}になっています${drift.length > 1 ? `（ほかに${drift.length - 1}か所）` : ''}。`
              : `カットの合計が、曲より${Math.abs(gap)}秒${gap > 0 ? '長く' : '短く'}なっています。`}
          </p>
          <button type="button" className={cn(buttonClass, 'mt-2 bg-card')} onClick={onFit}>秒数をならして、曲に合わせ直す</button>
        </Notice>
      )}

      {detail.notes && detail.notes.length > 0 && (
        <div className="rounded-xl bg-muted/60 px-4 py-3"><Bullets items={detail.notes} /></div>
      )}

      {!still && (
        <div className="grid items-start gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
          <Field label="使う動画AI" hint="変えると、まとめ方を組み直します">
            <select name="planModel" className={fieldClass} value={modelId} onChange={(e) => onModel(e.target.value)}>
              <option value="">まだ決めていない（1回15秒まで）</option>
              {VIDEO_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}（{m.minSec}〜{m.maxSec}秒）</option>)}
            </select>
            <CheckedAt date={VIDEO_CHECKED_AT} />
          </Field>
          <div>
            <p className="text-[12.5px] font-semibold">コピーするプロンプトの言葉</p>
            <div role="group" aria-label="プロンプトの言葉" className="mt-1 grid grid-cols-2 gap-1.5">
              {([['en', '英語'], ['ja', '日本語']] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={lang === id} onClick={() => setLang(id)}
                  className={cn('min-h-[44px] rounded-lg border text-[12.5px] font-semibold', lang === id ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground')}>
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">日本語版は、中身を確かめるときにも使えます。</p>
          </div>
        </div>
      )}
      {!still && <ModelTable selectedId={modelId} onPick={onModel} />}

      {/* 日本語版をコピーする人には、関係のない知らせ */}
      {lang === 'en' && <EnglishWords left={leftover} used={detail.words ?? {}} all={words} onSave={onWords} typed={typing.words} onTyped={(t) => onTyping({ words: t })} />}

      {references.length > 0 && (
        <Fold title={`先に作る参照画像（${references.length}枚）`} note={references.map((r) => r.name).join('・')}>
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            人物と場所の絵を先に作り、動画AIに毎回渡すと、カットごとに別人になりにくくなります。できた絵は、手の指を拡大して数えてください。
          </p>
          <ul className="mt-3 space-y-3">
            {references.map((r) => (
              <li key={r.id} className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-[13px] font-bold">{r.name}<span className="ml-1.5 text-[11px] font-normal text-muted-foreground">{ROLE[r.role]}</span></p>
                <PromptText>{lang === 'ja' ? r.promptJa : r.prompt}</PromptText>
                <CopyButton text={lang === 'ja' ? r.promptJa : r.prompt} label="画像のプロンプトをコピー" />
              </li>
            ))}
          </ul>
        </Fold>
      )}

      <ConsistencyPanel value={detail.consistency} hasPeople={detail.consistency.characters !== '人物なし'} onApply={onConsistency} typed={typing.look} onTyped={(look) => onTyping({ look })} />

      <div>
        <div className="mb-2 flex min-h-[44px] flex-wrap items-center gap-2">
          <h3 className="text-[14px] font-bold">ショット表</h3>
          <button type="button" className={cn(buttonClass, 'ml-auto')} onClick={() => onOpenAll(!allOpen)}>{allOpen ? '全部たたむ' : '全部ひらく'}</button>
        </div>
        <ShotTable detail={detail} lang={lang} actions={actions} openShots={openShots} openSections={openSections} onToggleShot={onToggleShot} onToggleSection={onToggleSection}
          typing={typing.shots} onTyped={(id, t) => onTyping({ shots: withShotTyping(typing, id, t) })} />
      </div>

      <AiHandoff
        title="ほかのAIと、このショット表を直す"
        about="曲に合わないカットや、ありふれたカットを、AIと話しながら直せます。曲の説明と、いまのショット表をまとめて渡します。"
        text={makeChatBrief(run.input, detail)}
        caution={run.input.lyrics.trim() || run.input.timedLyrics?.trim() ? 'この文には、曲の説明と歌詞の全文が入っています。' : 'この文には、曲の説明が入っています。'}
        reply={{
          about: '直したカットだけが入れ替わり、動画AIに渡す英語の文も、その内容で作り直します。',
          read: (reply) => {
            const rows = readShotsReply(reply, detail.shots)
            if (rows.length === 0) return []
            const noEnglish = rows.filter((r) => !r.en).length
            return [{
              label: `直した${rows.length}カット`,
              preview: rows.map((r) => [`S${String(r.no).padStart(2, '0')}　${r.scene}`, r.en, [r.composition, r.cameraMove].filter(Boolean).join('・')].filter(Boolean).join('\n')).join('\n\n'),
              note: noEnglish > 0 ? `${noEnglish}カットに英語が付いていません。英語にできない言葉が残ったら、取り込んだあと、ショット表の近くの「英語を入れる」から足せます。` : undefined,
              button: 'このカットを取り込む',
              apply: () => { actions.adopt(rows); return `${rows.length}カットを入れ替えました。画面の下の「元に戻す」で戻せます。` },
            }]
          },
        }}
      />

      <div>
        <h3 className="mb-2 text-[14px] font-bold">渡す・残す</h3>
        <ExportPanel run={run} detail={detail} lang={lang} />
      </div>

      <div className="space-y-2.5">
        <h3 className="text-[14px] font-bold">作るときの助けに</h3>
        <Fold title="作る順番"><ol className="space-y-1.5 text-[12.5px] leading-relaxed text-muted-foreground">{detail.checklist.map((t, i) => <li key={t} className="flex gap-2"><span className="w-4 shrink-0 text-right tabular-nums">{i + 1}</span><span>{t}</span></li>)}</ol></Fold>
        <Fold title="用意するもの"><Bullets items={detail.requiredAssets} /></Fold>
        <Fold title="編集のコツ"><Bullets items={detail.editNotes} /></Fold>
        <Fold title="サムネイルの案"><Bullets items={detail.thumbnailIdeas} /></Fold>
        <Fold title="ショートにするとき"><Bullets items={detail.shortsIdeas} /></Fold>
      </div>
    </section>
  )
}
