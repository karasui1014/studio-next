import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Plus, SquareArrowOutUpRight, X } from 'lucide-react'

import { SUNO_CHECKED_AT, SUNO_MODELS, SUNO_SOURCES } from '@/core/facts/suno'
import { recordActivity } from '@/core/storage/activity'
import { useDraft } from '@/core/storage/draft'
import { reportSave, useSaveState } from '@/core/storage/saveState'
import { useSongs, type Song } from '@/core/storage/songs'
import { cn } from '@/core/ui/cn'
import { CheckedAt, CopyButton, ToolHeader, useReveal } from '../ui'
import { CompareView } from './CompareView'
import { EntryEditor } from './EntryEditor'
import { FilterPanel } from './FilterPanel'
import { formFromReply } from './lib/consult'
import { LEGACY_ID_MAP } from './lib/data'
import { STORAGE_KEYS } from './lib/deps'
import { promptDexRepository as repository } from './lib/repository'
import { filterAndSort } from './lib/search'
import { applySwap, describeSwap, type Swap } from './lib/swap'
import { isEmptySwap, readSwap, recallSwap, rememberSwap } from './lib/swapMemory'
import { COMMON_TIPS } from './lib/tips'
import { createEmptyFilters, type PromptEntry, type PromptFilters } from './lib/types'
import {
  applyForm, changeForm, createEntryForm, entryFromForm, formFromEntry, formFromSample, readForm, type EntryForm,
} from './lib/userEntries'
import { ActionButton, Fold, Pill } from './parts'
import { PromptCard, type CardActions } from './PromptCard'
import { useDexState } from './useDexState'
import { ZeroResult } from './ZeroResult'

const STYLE_PROMPT_URL = 'https://karasui1014.github.io/lofi-detective-website/style-prompt-koubou/'

/** 一度に並べる数。全部出すとスマホで長くなりすぎる */
const PAGE = 12

/** 書きかけ。別の画面へ移っても残す */
interface Draft {
  form: EntryForm
  /** 開いたときの中身。変わったかどうかを見分けるために持つ */
  start: EntryForm
  /** 直している自分用の id。新しく作るときは null */
  editingId: string | null
  /** 写した元の id。気分や設定を引き継ぐために持つ */
  baseId: string | null
  /** 開いたときに差し替えていた速さ・声・楽器。楽器の札やコツを、差し替えたあとの文に合わせるために持つ */
  swap?: Swap
  /** 「声」の欄を自分で選んだか。選んだあとは、スタイルの文に合わせて勝手に変えない */
  voicePicked: boolean
  written: string
  shown: string
}

const createDraft = (): Draft => ({
  form: createEntryForm(), start: createEntryForm(), editingId: null, baseId: null, voicePicked: false, written: '', shown: '',
})

/** これから開く入力欄 */
interface Target {
  form: EntryForm
  editingId: string | null
  baseId: string | null
  swap?: Swap
}

interface Notice {
  text: string
  failed?: boolean
  undo?: () => void
}

const load = () => [...repository.getUserEntries(), ...repository.getBuiltins()]
const resolveId = (id: string | null) => (id && Object.hasOwn(LEGACY_ID_MAP, id) ? LEGACY_ID_MAP[id] : id)

/**
 * プロンプト工房。
 * いまの Suno で使える見本を探し、直し、自分のプロンプトと一緒に貯めておく場所。
 * データは端末の中（localStorage）にだけ保存し、外部へは送らない。
 */
export function PromptDexPage() {
  const { state, update, songId } = useDexState()
  const { filters, sort, view } = state
  const [entries, setEntries] = useState<PromptEntry[]>(load)
  const [unreadable, setUnreadable] = useState<string[]>(() => repository.getUnreadable())
  const [favorites, setFavorites] = useState<string[]>(() => repository.getFavorites())
  const { value: draft, setValue: setDraft } = useDraft('prompt-dex', createDraft)
  const [editorOpen, setEditorOpen] = useState(false)
  const [asking, setAsking] = useState<Target | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  /** 画面全体の「保存できませんでした」の帯が、下に出ている。重ならないよう、この画面の知らせは上に出す */
  const bandShown = useSaveState().notice !== null
  const [limit, setLimit] = useState(PAGE)
  /** 探した結果とは別に、先頭へ出す1枚（リンクで来たとき・保存した直後・近いプロンプトへ移ったとき） */
  const [pinnedId, setPinnedId] = useState(() => resolveId(state.openId))
  /** このカードまで画面を動かす */
  const [goTo, setGoTo] = useState<string | null>(() => resolveId(state.openId))
  const { ref: editorRef, reveal: revealEditor } = useReveal<HTMLHeadingElement>()

  const { songs } = useSongs()
  const song = songs.find((s) => s.id === songId) ?? null

  const form = useMemo(() => readForm(draft.form), [draft.form])
  const start = useMemo(() => readForm(draft.start), [draft.start])
  const touched = JSON.stringify(form) !== JSON.stringify(start)

  // 別のタブやデータ管理の画面で中身が変わったら、読み直す
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== STORAGE_KEYS.promptDexUser && e.key !== STORAGE_KEYS.promptDexFavorites) return
      setEntries(load())
      setUnreadable(repository.getUnreadable())
      setFavorites(repository.getFavorites())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    if (!goTo || view !== 'find') return
    const card = document.getElementById(`prompt-${goTo}`)
    card?.scrollIntoView({ block: 'start' })
    card?.focus({ preventScroll: true })
    setGoTo(null)
  }, [goTo, view])

  // うまくいった知らせは、しばらくしたら消す。失敗の知らせは、閉じるまで残す
  useEffect(() => {
    if (!notice || notice.failed) return
    const timer = setTimeout(() => setNotice(null), 8000)
    return () => clearTimeout(timer)
  }, [notice])

  const isFavorite = useCallback((id: string) => favorites.includes(id), [favorites])
  const openId = resolveId(state.openId)
  const visible = useMemo(
    () => filterAndSort(entries, filters, sort, isFavorite), [entries, filters, sort, isFavorite],
  )
  const opened = openId === null ? undefined : entries.find((e) => e.id === openId)
  // 開いている1枚は、条件に合わなくても、まだ並べていない所にあっても、必ず見えるようにする
  const pinned = opened && (openId === pinnedId || !visible.slice(0, limit).includes(opened)) ? opened : undefined
  const list = pinned ? [pinned, ...visible.filter((e) => e !== pinned)] : visible
  const genres = useMemo(() => [...new Set(repository.getBuiltins().map((e) => e.genre))], [])

  const changeFilters = (next: PromptFilters) => {
    setPinnedId(null)
    setLimit(PAGE)
    update({ filters: next, openId: null })
  }

  /** この1枚を先頭に出して開き、そこまで動く */
  const show = (id: string) => {
    setPinnedId(id)
    setGoTo(id)
    update({ openId: id, view: 'find' })
  }

  const store = (entry: PromptEntry, message: string): boolean => {
    // できなかったときは、画面全体の帯が知らせる
    if (!reportSave('prompt-dex:user', repository.putUserEntry(entry))) return false
    setEntries(load())
    setNotice({ text: message })
    return true
  }

  // ---------- 入力欄 ----------

  const openEditor = (target: Target) => {
    setAsking(null)
    setDraft((prev) => ({ ...prev, ...target, swap: target.swap ?? {}, start: target.form, voicePicked: false }))
    setEditorOpen(true)
    update({ view: 'find' })
    revealEditor()
  }

  /** 書きかけがあるときは、消してよいかを先に聞く */
  const startEditor = (target: Target) => {
    if (!touched) {
      openEditor(target)
      return
    }
    // 同じものの続きなら聞かない（差し替えを変えてから押したときは、中身が違うので聞く）。Suno から写した文のように、元が無いものは毎回べつのものとして扱う
    const from = target.editingId ?? target.baseId
    const same = JSON.stringify(target.form) === JSON.stringify(start)
    if (from !== null && from === (draft.editingId ?? draft.baseId) && same) setEditorOpen(true)
    else setAsking(target)
    update({ view: 'find' })
    revealEditor()
  }

  const startNew = () => {
    if (!touched) {
      openEditor({ form: createEntryForm(), editingId: null, baseId: null })
      return
    }
    setEditorOpen(true)
    revealEditor()
  }

  const clearEditor = () => {
    setDraft((prev) => ({ ...prev, form: createEntryForm(), start: createEntryForm(), editingId: null, baseId: null, swap: {}, voicePicked: false }))
    setEditorOpen(false)
    setAsking(null)
  }

  const saveEditor = () => {
    const swap = readSwap(draft.swap)
    const swapped = (entry: PromptEntry | undefined) => entry && applySwap(entry, swap).entry
    const current = swapped(entries.find((e) => e.id === draft.editingId && e.source !== 'builtin'))
    const base = swapped(entries.find((e) => e.id === draft.baseId))
    const entry = current ? applyForm(current, form) : entryFromForm(form, base)
    if (!store(entry, current ? '変更を保存しました。' : '自分用に保存しました。')) return
    // 差し替えた文を保存できたら、もとの1枚は差し替える前の姿に戻しておく（編集したときは、二重に差し替えないためにも）
    const from = draft.editingId ?? draft.baseId
    if (from && !isEmptySwap(swap) && !isEmptySwap(recallSwap(from))) rememberSwap(from, {})
    clearEditor()
    show(entry.id)
  }

  // ---------- カードの操作 ----------

  const actions: CardActions = {
    onOpen: (id) => { update({ openId: id }); if (id) setGoTo(id) },
    onJump: show,
    onToggleFavorite: (entry) => {
      // 別のタブで付けた★を消さないよう、保存の直前に読み直す
      const now = repository.getFavorites()
      const next = now.includes(entry.id) ? now.filter((id) => id !== entry.id) : [entry.id, ...now]
      if (reportSave('prompt-dex:favorites', repository.saveFavorites(next))) setFavorites(next)
    },
    onEdit: (entry, swap) => startEditor({ form: formFromEntry(applySwap(entry, swap).entry), editingId: entry.id, baseId: null, swap }),
    onCopyToEdit: (entry, swap) => startEditor({ form: formFromSample(entry, swap), editingId: null, baseId: entry.id, swap }),
    onAdopt: (entry, swap, reply) => startEditor({ form: formFromReply(entry, swap, reply), editingId: null, baseId: entry.id, swap: {} }),
    onDelete: (entry) => {
      if (!repository.removeUserEntry(entry.id)) {
        setNotice({ text: '削除できませんでした。もう一度お試しください。', failed: true })
        return
      }
      setEntries(load())
      update({ openId: null })
      setNotice({
        text: `「${entry.title}」を削除しました。`,
        undo: () => { if (store(entry, '元に戻しました。')) show(entry.id) },
      })
    },
    onSaveSwap: (entry, swapped) => {
      const saved = entryFromForm({ ...formFromEntry(swapped.entry), ...describeSwap(entry, swapped) }, swapped.entry)
      if (!store(saved, '自分用に保存しました。題名やメモは「編集する」で直せます。')) return
      // 保存できたら、もとの見本は差し替える前の姿に戻しておく
      rememberSwap(entry.id, {})
      show(saved.id)
    },
    onCompare: (style) => {
      setDraft((prev) => ({ ...prev, written: style }))
      update({ view: 'check' })
      window.scrollTo({ top: 0 })
    },
  }

  return (
    <div className="animate-fade-in pb-6">
      <ToolHeader
        title="プロンプト工房"
        description={`いまの Suno（${SUNO_MODELS.latest}）向けの見本を、思いついた言葉で探せます。直したものや、自分で書いたものも貯められます。`}
      />
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
        ここは見本から選ぶ場所です。言葉を選んで組み立てるなら{' '}
        <a
          href={STYLE_PROMPT_URL}
          target="_blank"
          rel="noopener noreferrer external"
          referrerPolicy="no-referrer"
          onClick={() => recordActivity({ id: 'style-prompt', kind: 'tool', label: 'スタイルプロンプト工房', to: null, url: STYLE_PROMPT_URL })}
          className="font-semibold text-primary underline underline-offset-2"
        >
          スタイルプロンプト工房（無料）
          <SquareArrowOutUpRight className="ml-0.5 inline h-3 w-3" />
        </a>
        {' '}へ。
      </p>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="やること">
        <Pill on={view === 'find'} aria-pressed={view === 'find'} onClick={() => update({ view: 'find' })}>さがす・貯める</Pill>
        <Pill on={view === 'check'} aria-pressed={view === 'check'} onClick={() => update({ view: 'check' })}>効き目を見る</Pill>
      </div>

      {view === 'check' ? (
        <div className="mt-3">
          <CompareView
            written={draft.written}
            shown={draft.shown}
            onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
            onKeep={(style) => startEditor({ form: { ...createEntryForm(), prompt: style.trim() }, editingId: null, baseId: null })}
          />
        </div>
      ) : (
        <div className="mt-3">
          {unreadable.length > 0 && <UnreadableNotice texts={unreadable} />}

          {song && (
            <SongBand song={song} entries={entries} onSearch={(keyword) => changeFilters({ ...createEmptyFilters(), keyword })} />
          )}

          <FilterPanel
            entries={entries}
            filters={filters}
            sort={sort}
            count={visible.length}
            isFavorite={isFavorite}
            onChange={(patch) => changeFilters({ ...filters, ...patch })}
            onSort={(next) => { setPinnedId(null); update({ sort: next }) }}
            onClear={() => { changeFilters(createEmptyFilters()); update({ sort: 'recommended' }) }}
          >
            {!editorOpen && (
              <ActionButton onClick={startNew}>
                <Plus className="h-4 w-4" />
                {touched ? '書きかけの続きを書く' : '自分用を足す'}
              </ActionButton>
            )}
          </FilterPanel>

          <div className="mt-2.5">
            <Fold title="Suno への貼り方と、どの見本にも使えるコツ">
              <dl className="space-y-2.5">
                {COMMON_TIPS.map((t) => (
                  <div key={t.title}>
                    <dt className="font-semibold">{t.title}</dt>
                    <dd className="text-muted-foreground">{t.body}</dd>
                  </div>
                ))}
              </dl>
              <CheckedAt date={SUNO_CHECKED_AT} sourceUrl={SUNO_SOURCES.releaseNotes} className="mt-3 block" />
            </Fold>
          </div>

          {/* 見出しは閉じていても置いておく。離れたカードから開いたときに、ここへ画面を動かすため */}
          <h2
            ref={editorRef}
            tabIndex={-1}
            className={editorOpen || asking ? 'mt-4 scroll-mt-20 text-[15px] font-bold outline-none' : 'sr-only'}
          >
            {draft.editingId ? '自分のプロンプトを直す' : '自分のプロンプトを足す'}
          </h2>
          {asking && (
            <div role="alert" className="mt-2 rounded-xl border border-border bg-card p-3.5 text-[13px] leading-relaxed">
              <p className="break-words">
                {`書きかけの「${form.title.trim() || '題名なし'}」があります。新しく開くと、この書きかけは消えます。`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <ActionButton tone="primary" onClick={() => { setAsking(null); setEditorOpen(true) }}>書きかけを続ける</ActionButton>
                <ActionButton onClick={() => openEditor(asking)}>書きかけを消して、新しく開く</ActionButton>
              </div>
            </div>
          )}
          {editorOpen && !asking && (
            <div className="mt-2 rounded-xl border border-primary/50 bg-card p-3.5">
              <EntryEditor
                key={`${draft.editingId}-${draft.baseId}-${JSON.stringify(readSwap(draft.swap))}`}
                form={form}
                editing={draft.editingId !== null}
                touched={touched}
                genres={genres}
                onChange={(patch) => setDraft((prev) => {
                  const voicePicked = prev.voicePicked || patch.vocal !== undefined
                  return { ...prev, voicePicked, form: changeForm(readForm(prev.form), patch, readForm(prev.start), voicePicked) }
                })}
                onSave={saveEditor}
                onClose={() => (touched ? setEditorOpen(false) : clearEditor())}
                onDiscard={clearEditor}
              />
            </div>
          )}

          {openId !== null && !opened && (
            <p role="status" className="mt-3 rounded-xl border border-border bg-card p-3.5 text-[13px]">
              開こうとしたプロンプトが見つかりませんでした。削除したか、別の端末で作ったものかもしれません。
            </p>
          )}

          {list.length > 0 && (
            <div className="mt-4 grid grid-flow-row-dense items-start gap-2.5 lg:grid-cols-2 2xl:grid-cols-3">
              {list.slice(0, limit).map((e) => (
                <PromptCard
                  key={`${e.source}-${e.id}`}
                  entry={e}
                  entries={entries}
                  open={openId === e.id}
                  favorite={isFavorite(e.id)}
                  songId={songId}
                  actions={actions}
                />
              ))}
            </div>
          )}
          {list.length > limit && (
            <ActionButton className="mt-3 w-full bg-card" onClick={() => setLimit(limit + PAGE * 2)}>
              {`もっと見る（あと${list.length - limit}件）`}
            </ActionButton>
          )}
          {visible.length === 0 && (
            <ZeroResult
              entries={entries}
              filters={filters}
              isFavorite={isFavorite}
              onChange={(patch) => changeFilters({ ...filters, ...patch })}
              onReplace={changeFilters}
              onAdd={startNew}
            />
          )}
        </div>
      )}

      <Link to="/tools" className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
        <ArrowLeft className="h-3.5 w-3.5" />
        制作ツールへ戻る
      </Link>

      {notice && (
        <div
          role={notice.failed ? 'alert' : 'status'}
          className={cn(
            'fixed inset-x-4 z-30 flex items-center gap-2 rounded-xl border bg-card py-2 pl-3.5 pr-1.5 text-[13px] leading-relaxed shadow-lg',
            'lg:left-auto lg:right-4 lg:max-w-md',
            bandShown ? 'top-20 lg:top-4' : 'bottom-20 lg:bottom-4',
            notice.failed ? 'border-destructive/60' : 'border-border',
          )}
        >
          <span className="min-w-0 flex-1 break-words">{notice.text}</span>
          {notice.undo && <ActionButton onClick={notice.undo}>元に戻す</ActionButton>}
          <button
            type="button"
            aria-label="知らせを閉じる"
            onClick={() => setNotice(null)}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}

/** 知らせを閉じたときの、控えの数。次に別のデータが壊れたら、また知らせる */
const SEEN_KEY = 'studio-next:prompt-dex:unreadable-seen'

function readSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0
  } catch {
    return 0
  }
}

/**
 * 自分用の保存データが壊れていて読めなかったとき。
 * 黙って「自分用（0）」と出すと、消えたように見える。消していないことと、取り出し方を伝える。
 */
function UnreadableNotice({ texts }: { texts: string[] }) {
  const [seen, setSeen] = useState(readSeen)
  const text = texts.join('\n\n')
  if (texts.length <= seen) return null

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'プロンプト工房_読めなかった自分用データ.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const close = () => {
    try {
      localStorage.setItem(SEEN_KEY, String(texts.length))
    } catch {
      /* 覚えられなければ、次に開いたときにまた出る */
    }
    setSeen(texts.length)
  }

  return (
    <div role="alert" className="mb-2.5 rounded-xl border border-destructive/60 bg-card p-3.5 text-[13px] leading-relaxed">
      <p className="font-bold">前に貯めた自分用のデータを、読めませんでした</p>
      <p className="mt-1">
        データの形が壊れているようです。消してはいません。中身は文字のまま取り出せるので、ファイルに書き出しておくと安心です。
      </p>
      <p>新しい自分用は、このまま足せます。</p>
      <div className="mt-2 flex flex-wrap items-start gap-2">
        <ActionButton tone="primary" onClick={download}>ファイルに書き出す</ActionButton>
        <CopyButton text={text} label="中身をコピー" />
        <ActionButton onClick={close}>この知らせを閉じる</ActionButton>
      </div>
    </div>
  )
}

/** 曲の画面から来たとき。曲に書いてあるジャンルや雰囲気で、すぐ探せるようにする */
function SongBand({ song, entries, onSearch }: { song: Song; entries: PromptEntry[]; onSearch: (keyword: string) => void }) {
  const words = [...new Set([`${song.genre} ${song.mood}`.trim(), song.genre.trim(), song.mood.trim()])].filter(Boolean)
  const hits = words
    .map((word) => ({
      word,
      count: filterAndSort(entries, { ...createEmptyFilters(), keyword: word }, 'recommended', () => false).length,
    }))
    .filter((h) => h.count > 0)
  const title = song.title.trim() || '無題の曲'

  return (
    <div className="mb-2.5 rounded-xl border border-border bg-muted/50 p-3.5 text-[13px] leading-relaxed">
      <p className="break-words">
        {`「${title}」に使うプロンプトを探しています。選んだら「くわしく」から曲に保存できます。`}{' '}
        <Link to={`/songs/${song.id}`} className="underline underline-offset-2">曲に戻る</Link>
      </p>
      {hits.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {hits.map((h) => (
            <Pill key={h.word} className="bg-card" onClick={() => onSearch(h.word)}>{`${h.word}で探す（${h.count}件）`}</Pill>
          ))}
        </div>
      )}
    </div>
  )
}
