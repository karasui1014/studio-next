import { useState, type ReactNode } from 'react'
import { Check, Download } from 'lucide-react'

import { SUNO_CHECKED_AT, SUNO_SEQUENCE, SUNO_SOURCES } from '@/core/facts/suno'
import { SaveToSong } from '../../songLink'
import { CheckedAt, CopyButton } from '../../ui'
import { downloadTextFile, formatJst, makeGenerationsText, resultToJson, resultToMarkdown, sanitizeFilename, shotsToCsv } from '../lib/export'
import { makeChatBrief, makeImagePromptsText, makeSongNote, makeSunoSequenceBrief } from '../lib/handoff'
import type { MvRun } from '../lib/runs'
import type { MvPlanDetail } from '../lib/types'
import { buttonClass } from './common'
import type { Lang } from './ShotRow'

function Item({ id, title, children, note }: { id?: string; title: string; note: ReactNode; children: ReactNode }) {
  return (
    <div id={id} tabIndex={id ? -1 : undefined} className="scroll-mt-20 space-y-2 border-t border-border py-3.5 outline-none first:border-t-0 first:pt-0 last:pb-0">
      <p className="text-[13px] font-bold">{title}</p>
      <p className="text-[12px] leading-relaxed text-muted-foreground">{note}</p>
      <div className="flex flex-wrap items-start gap-2">{children}</div>
    </div>
  )
}

export function ExportPanel({ run, detail, lang }: { run: MvRun; detail: MvPlanDetail; lang: Lang }) {
  const [saved, setSaved] = useState('')
  const { input } = run
  const base = sanitizeFilename([input.title.trim(), detail.conceptTitle].filter(Boolean).join('_'))
  const meta = () => ({
    songTitle: input.title, createdAt: formatJst(run.createdAt), exportedAt: formatJst(new Date()), providerName: 'AI音楽部 Studio（端末の中で作成）',
  })
  const save = (name: string, body: string, mime: string) => {
    downloadTextFile(name, body, mime)
    setSaved(name)
  }
  const generations = detail.generations ?? []

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <Item title={generations.length > 0 ? '動画AIに渡す' : '画像AIに渡す'}
        note={generations.length > 0 ? `${generations.length}回ぶんのプロンプトを、渡す画像の番号つきで並べます。1回ぶんずつ貼ってください。` : `${detail.shots.length}枚ぶんの絵のプロンプトを並べます。`}>
        <CopyButton label="全部のプロンプトをコピー" text={generations.length > 0 ? makeGenerationsText(detail, lang) : makeImagePromptsText(detail.shots, lang)} />
      </Item>
      <Item title="このショット表を、AIチャットで直す" note="ChatGPT・Claude・Gemini などに貼ると、曲に合わないカットを一緒に直せます。入力した曲の説明と歌詞も入ります。">
        <CopyButton label="AIチャットに渡す文をコピー" text={makeChatBrief(input, detail)} />
      </Item>
      <Item title="Suno の Visuals で組む"
        note={<>
          Suno につないだAIチャット（Suno MCP）に貼ると、Sequence（カットを並べてMVを組む機能）で下書きを作れます。
          画像と動画は Visual credits を使うので、作る前に必ず金額を聞く文にしてあります。
          {detail.shots.length > SUNO_SEQUENCE.shots && `カットが${SUNO_SEQUENCE.shots}を超えるので、2つ以上に分けています。`}
          <br /><CheckedAt date={SUNO_CHECKED_AT} sourceUrl={SUNO_SOURCES.visuals} />
        </>}>
        <CopyButton label="Suno に渡す指示文をコピー" text={makeSunoSequenceBrief(input, detail)} />
      </Item>
      <Item id="mv-export" title="ファイルに残す" note="CSV は表計算、Markdown は企画書として読む用、JSON は全部の中身を残す用です。">
        <button type="button" className={buttonClass} onClick={() => save(`${base}_ショット表.csv`, shotsToCsv(detail.shots), 'text/csv')}><Download className="h-3.5 w-3.5" />CSV</button>
        <button type="button" className={buttonClass} onClick={() => save(`${base}_企画書.md`, resultToMarkdown(input, run.result, meta()), 'text/markdown')}><Download className="h-3.5 w-3.5" />Markdown</button>
        <button type="button" className={buttonClass} onClick={() => save(`${base}.json`, resultToJson(input, run.result, meta()), 'application/json')}><Download className="h-3.5 w-3.5" />JSON</button>
        <p aria-live="polite" className="w-full text-[12px] text-emerald-700 dark:text-emerald-400">
          {saved && <span className="inline-flex items-center gap-1 break-all"><Check className="h-3.5 w-3.5 shrink-0" />「{saved}」を書き出しました</span>}
        </p>
      </Item>
      <div className="border-t border-border pt-3.5 empty:hidden">
        <SaveToSong songId={run.songId} field="mvPrompt" value={makeSongNote(detail)} label="曲の「MVプロンプト・計画」に保存する" />
      </div>
    </div>
  )
}
