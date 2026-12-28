import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, Info, ShieldCheck, Upload } from 'lucide-react'

import { idbFiles } from '@/core/secretary/avatar'
import { useSecretaryStore } from '@/core/secretary/store'
import { AVATAR_IDB_KEY } from '@/core/secretary/types'
import {
  applyBackup, collectBackup, countStored, describeImport, findConflicts, hasConflicts, markExported,
  parseBackup, readLastExport, SAFE_CHOICES, type Conflicts, type ImportChoices, type ParsedBackup,
} from '@/core/storage/backup'
import { ownerOfDraft } from '@/core/storage/draft'
import { localDay } from '@/core/entitlement/trial'
import { cn } from '@/core/ui/cn'

import { BrokenSongs } from '../songs/BrokenSongs'
import { exportAgo } from './exportAgo'

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return await (await fetch(dataUrl)).blob()
}

/** 秘書の画像。使えない環境では「無し」として続ける */
async function readAvatar(): Promise<string | null> {
  try {
    const blob = await idbFiles.get(AVATAR_IDB_KEY)
    return blob ? await blobToDataUrl(blob) : null
  } catch {
    return null
  }
}

/** 書きかけの持ち主の名前。知らないツールは「ツール」とだけ言う */
const DRAFT_LABEL: Record<string, string> = {
  'lyrics-review': '歌詞レビュー',
  'mv-idea': 'MVアイデア',
  'ai-producer': 'AIプロデューサー',
  'prompt-dex': 'プロンプト工房',
}
function draftLabel(id: string): string {
  const { toolId, other } = ownerOfDraft(id)
  return `${DRAFT_LABEL[toolId] ?? 'ツール'}${other ? '（別のタブの分）' : ''}`
}

/** note は、うまくいったが読んでおいてほしいことがあるとき */
interface Message { kind: 'ok' | 'note' | 'error'; text: string }

/**
 * データ管理。
 *
 * ■ 第三原則: いつでも持ち出せる
 * 書き出しは**無料のまま**維持する。データを人質にする設計にはしない。
 * 「すべて書き出す」と言う以上、この端末で作ったものは全部出して、全部戻す
 * （中身の決まりは core/storage/backup.ts）。
 */
export function DataPage() {
  const rehydrateSecretary = useSecretaryStore((s) => s.rehydrate)
  const [message, setMessage] = useState<Message | null>(null)
  const [asking, setAsking] = useState<{ parsed: ParsedBackup; conflicts: Conflicts; avatar: string | null } | null>(null)
  const [lastExport, setLastExport] = useState(readLastExport)
  const [stored, setStored] = useState(countStored)
  const fileRef = useRef<HTMLInputElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  // スマホでは、結果や質問が画面の下に出て気づけないことがある。出たら見える所まで動かす
  useEffect(() => {
    if (message || asking) resultRef.current?.scrollIntoView({ block: 'nearest' })
  }, [message, asking])

  const exportAll = async () => {
    setAsking(null)
    try {
      const payload = collectBackup(await readAvatar())
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const name = `studio-backup-${localDay()}.json`
      const a = document.createElement('a')
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      // すぐに捨てると、保存が始まる前に中身が消えるブラウザがある
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      markExported()
      setLastExport(readLastExport())
      setMessage({
        kind: 'ok',
        text: `「${name}」を書き出しました。\n端末の「ダウンロード」か「ファイル」に入っているか、ご確認ください。見つからないときは、LINE や YouTube の中ではなく、Safari か Chrome で Studio を開いてもう一度お試しください。`,
      })
    } catch {
      setMessage({ kind: 'error', text: '書き出せませんでした。もう一度お試しください。' })
    }
  }

  const runImport = async (parsed: ParsedBackup, choices: ImportChoices, avatar: string | null) => {
    setAsking(null)
    const result = applyBackup(parsed, choices, avatar)
    if (result.avatar) {
      try {
        await idbFiles.set(AVATAR_IDB_KEY, await dataUrlToBlob(result.avatar))
      } catch {
        result.failed.push('AI秘書の画像')
      }
    }
    await rehydrateSecretary()
    setStored(countStored())
    setMessage({
      // 入れていないものがあるのに緑の印だけを見て、控えを消してしまわないように
      kind: result.failed.length > 0 ? 'error' : result.skipped.length > 0 || result.empty ? 'note' : 'ok',
      text: describeImport(result),
    })
  }

  const importFile = async (file: File) => {
    setMessage(null)
    setAsking(null)
    try {
      const parsed = parseBackup(await file.text())
      const avatar = await readAvatar()
      const conflicts = findConflicts(parsed, avatar)
      // 同じものが両方にあって中身が違うときだけ聞く。ふつうの引っ越しでは聞かずに戻す
      if (hasConflicts(conflicts)) setAsking({ parsed, conflicts, avatar })
      else await runImport(parsed, SAFE_CHOICES, avatar)
    } catch (e) {
      setMessage({ kind: 'error', text: `読み込めませんでした。${(e as Error).message}。いまのデータは変わっていません。` })
    }
  }

  const cardClass =
    'flex min-h-[44px] items-start gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40'

  return (
    <div className="animate-fade-in max-w-3xl">
      <h1 className="text-xl font-bold">データ管理</h1>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        作ったものは、この端末のブラウザの中だけに保存されています。
        ここで1つのファイルに書き出しておけば、機種変更や、まちがって消えたときに戻せます。無料でずっと使えます。
      </p>

      <BrokenSongs />

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
        <button type="button" onClick={() => void exportAll()} className={cardClass}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15">
            <Download className="h-[18px] w-[18px] text-primary" />
          </span>
          <span>
            <span className="block text-[14px] font-bold">すべて書き出す</span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">
              曲も、自分用プロンプトも、書きかけも、ひとつのファイルにまとめます
            </span>
            <span className="mt-1.5 block text-[11.5px] font-semibold">
              {lastExport ? `前回の書き出し：${exportAgo(lastExport)}` : 'まだ一度も書き出していません'}
            </span>
          </span>
        </button>

        <button type="button" onClick={() => fileRef.current?.click()} className={cardClass}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted">
            <Upload className="h-[18px] w-[18px]" />
          </span>
          <span>
            <span className="block text-[14px] font-bold">読み込む</span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">
              書き出したファイルから戻します。いまあるものに足す形です。中身が食い違うものがあれば、先にお聞きします
            </span>
          </span>
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        aria-label="書き出したファイルを選ぶ"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importFile(f)
          e.target.value = ''
        }}
      />

      <div ref={resultRef} className="scroll-mb-24 scroll-mt-20">
        {asking && (
          <ConflictForm
            conflicts={asking.conflicts}
            onRun={(choices) => void runImport(asking.parsed, choices, asking.avatar)}
            onCancel={() => {
              setAsking(null)
              setMessage({ kind: 'ok', text: '読み込みをやめました。いまのデータは変わっていません。' })
            }}
          />
        )}

        {message && (
          <div
            role={message.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'mt-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-[13px] leading-relaxed',
              message.kind === 'error' ? 'bg-destructive/10' : 'bg-muted',
            )}
          >
            {message.kind === 'error'
              ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              : message.kind === 'note'
                ? <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />}
            <p className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{message.text}</p>
          </div>
        )}
      </div>

      <section className="mt-6 rounded-xl border border-border bg-card p-4">
        <h2 className="text-[13.5px] font-bold">いま端末に入っているもの</h2>
        <dl className="mt-2.5 grid gap-x-8 gap-y-1.5 text-[12.5px] sm:grid-cols-2">
          {stored.map((s) => (
            <div key={s.label} className="flex items-baseline gap-3">
              <dt className="flex-1 text-muted-foreground">{s.label}</dt>
              <dd className={cn('tabular-nums', s.count > 0 ? 'font-semibold' : 'text-muted-foreground')}>
                {s.count > 0 ? `${s.count}${s.unit}` : 'なし'}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
          この全部と、AI秘書の設定・画像が書き出しに入ります。
        </p>
      </section>

      <section className="mt-3 rounded-xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 text-[13.5px] font-bold">
          <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          知っておいてほしいこと
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-muted-foreground">
          <li>
            ブラウザの「履歴とサイトデータを消す」をすると、ここのデータも一緒に消えます。
            長く開かないでいると、ブラウザが自動で消すこともあります。月に1回くらいの書き出しをおすすめします。
          </li>
          <li>
            ライセンスキーとプランの情報は、安全のためファイルに入れていません。
            機種変更をしたら、「プラン」画面でキーをもう一度入力してください。
          </li>
          <li>別サイトで開く外部ツールの中に保存したものは、このファイルには入りません。</li>
          <li>ファイルには歌詞やメモがそのまま入っています。人に渡すときはご注意ください。</li>
        </ul>
      </section>
    </div>
  )
}

/** 同じものなのに中身が違うときの質問。初期値は、いまあるものを残す側にしておく */
function ConflictForm({
  conflicts, onRun, onCancel,
}: { conflicts: Conflicts; onRun: (c: ImportChoices) => void; onCancel: () => void }) {
  const [choices, setChoices] = useState<ImportChoices>(SAFE_CHOICES)
  const songs = conflicts.items.filter((i) => i.kind === 'song')
  const prompts = conflicts.items.filter((i) => i.kind === 'prompt')
  const names = [...songs, ...prompts].map((i) => `「${i.title}」`)
  const what = [
    songs.length > 0 && `曲が${songs.length}曲`,
    prompts.length > 0 && `自分用プロンプトが${prompts.length}件`,
  ].filter(Boolean).join('と')

  const replaceable = conflicts.secretary || conflicts.drafts.length > 0 || conflicts.lyricsReadings > 0 || conflicts.mvRuns > 0 || conflicts.mvWords > 0

  const optionClass = 'flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2.5'

  return (
    <div role="group" aria-label="読み込み方を選ぶ" className="mt-4 rounded-xl border border-primary/40 bg-card p-4">
      <p className="text-[14px] font-bold">いまの内容と違うものが見つかりました</p>
      <p className="mt-1 text-[12px] text-muted-foreground">まだ何も変えていません。どうするか選んでください。</p>

      {conflicts.items.length > 0 && (
        <fieldset className="mt-3.5">
          <legend className="text-[12.5px] font-semibold">中身の違う{what}あります</legend>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            {names.slice(0, 5).join('')}{names.length > 5 ? ` ほか${names.length - 5}件` : ''}
          </p>
          <div className="mt-2 space-y-1.5 text-[12.5px]">
            <label className={optionClass}>
              <input
                type="radio" name="items" className="mt-0.5" checked={choices.items === 'newer'}
                onChange={() => setChoices((c) => ({ ...c, items: 'newer' }))}
              />
              <span>
                <span className="block font-semibold">更新が新しいほうを残す</span>
                <span className="block text-[11.5px] text-muted-foreground">最後に書いたほうの内容になります。古いほうは、この端末には残りません</span>
              </span>
            </label>
            <label className={optionClass}>
              <input
                type="radio" name="items" className="mt-0.5" checked={choices.items === 'both'}
                onChange={() => setChoices((c) => ({ ...c, items: 'both' }))}
              />
              <span>
                <span className="block font-semibold">両方残す</span>
                <span className="block text-[11.5px] text-muted-foreground">ファイルの分を「（読み込んだ分）」という名前で足します</span>
              </span>
            </label>
          </div>
        </fieldset>
      )}

      {replaceable && (
        <fieldset className="mt-3.5 space-y-1.5 text-[12.5px]">
          <legend className="mb-1.5 text-[12.5px] font-semibold">
            ファイルの内容に置きかえるもの（選ばなければ、いまのまま）
          </legend>
          {conflicts.secretary && (
            <label className={cn(optionClass, 'items-center')}>
              <input
                type="checkbox" checked={choices.secretary}
                onChange={(e) => setChoices((c) => ({ ...c, secretary: e.target.checked }))}
              />
              AI秘書の設定と画像
            </label>
          )}
          {conflicts.drafts.length > 0 && (
            <label className={cn(optionClass, 'items-center')}>
              <input
                type="checkbox" checked={choices.drafts}
                onChange={(e) => setChoices((c) => ({ ...c, drafts: e.target.checked }))}
              />
              ツールの書きかけ（{conflicts.drafts.map((id) => draftLabel(id)).join('・')}）
            </label>
          )}
          {conflicts.lyricsReadings > 0 && (
            <label className={cn(optionClass, 'items-center')}>
              <input
                type="checkbox" checked={choices.lyricsReadings}
                onChange={(e) => setChoices((c) => ({ ...c, lyricsReadings: e.target.checked }))}
              />
              歌詞レビューで直した読み（{conflicts.lyricsReadings}件）
            </label>
          )}
          {conflicts.mvRuns > 0 && (
            <label className={cn(optionClass, 'items-center')}>
              <input
                type="checkbox" checked={choices.mvRuns}
                onChange={(e) => setChoices((c) => ({ ...c, mvRuns: e.target.checked }))}
              />
              MVの企画（{conflicts.mvRuns}件）
            </label>
          )}
          {conflicts.mvWords > 0 && (
            <label className={cn(optionClass, 'items-center')}>
              <input
                type="checkbox" checked={choices.mvWords}
                onChange={(e) => setChoices((c) => ({ ...c, mvWords: e.target.checked }))}
              />
              MVアイデアで入れた英語（{conflicts.mvWords}件）
            </label>
          )}
        </fieldset>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button" onClick={() => onRun(choices)}
          className="min-h-[44px] rounded-lg bg-primary px-5 text-[13.5px] font-bold text-primary-foreground"
        >
          この内容で読み込む
        </button>
        <button
          type="button" onClick={onCancel}
          className="min-h-[44px] rounded-lg border border-border px-4 text-[13px] font-semibold"
        >
          やめる
        </button>
      </div>
    </div>
  )
}
