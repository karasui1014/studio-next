import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, RefreshCw, Shuffle, Undo2, X } from 'lucide-react'

import { recordActivity } from '@/core/storage/activity'
import type { Song } from '@/core/storage/songs'
import { useDraft } from '@/core/storage/draft'
import { retrySaves, useSaveState } from '@/core/storage/saveState'
import { cn } from '@/core/ui/cn'
import { ToolHeader, useReveal } from '../ui'
import { buildConsult } from './lib/consult'
import { castOf, copyShot, dropShot, fitToSong, sectionDrift, setShotSeconds, setShotText, splitShot, swapShot } from './lib/edit'
import { UNREADABLE, editPlan, expandConcept, generateResult, refreshDetail, rerollShot } from './lib/generate'
import { removeNames } from './lib/names'
import { motifLabel } from './lib/motifPick'
import { createRun, discardRun, listOpenable, openLatestOf, openRun as openSaved, RUNS_KEY, saveRun, unsavedRunKey, type MvRun, type MvRunSummary } from './lib/runs'
import { changeWords, readWords, type OwnWords } from './lib/ownWords'
import { adoptShots } from './lib/reply'
import type { StoryFix } from './lib/story/fix'
import { typingOf, withTyping, type Typing } from './lib/typing'
import { validateInput, type MvConcept, type MvEvidence, type MvIdeaInput, type MvPlanDetail, type MvShot } from './lib/types'
import { ConceptCards } from './parts/ConceptCards'
import { ConsultCard } from './parts/ConsultCard'
import { createDraft, fixAfter, hasWriting, isStaleInput, toDraft, toInput, withSong, type MvDraft } from './parts/draft'
import { InputPanel } from './parts/InputPanel'
import { MotifTags } from './parts/MotifTags'
import { PlanView } from './parts/PlanView'
import { RunList } from './parts/RunList'
import { StoryFixForm } from './parts/StoryFixForm'
import { StoryNote } from './parts/StoryNote'
import type { ShotActions } from './parts/ShotRow'
import { buttonClass, Notice } from './parts/common'

/** ロジックの側が受け取る「曲の記録」。いまは入力欄だけで足りているので、空で渡す */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '',
  historyCount: 0,
}

const MAX_UNDO = 30
const label = (s: Pick<MvShot, 'no'>) => `S${String(s.no).padStart(2, '0')}`
const sameList = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((v, i) => v === b[i])

/** 前に入れた英語を、この企画にも使う。企画のほうに入っている英語があれば、そちらのまま変えない */
function withWords(run: MvRun, words: OwnWords): MvRun {
  const { detail } = run.result
  if (!detail || Object.keys(words).length === 0) return run
  return { ...run, result: { ...run.result, detail: refreshDetail(detail, { words: { ...words, ...detail.words } }) } }
}

/**
 * MVアイデア。
 * 曲の説明と歌詞 → 拾ったものと3案 → 選んだ案のショット表 → 動画AIに渡すプロンプト、の順に進む。
 *
 * 画面の状態は2つに分けて持つ。
 *  - draft … いま入力欄に書いてあること
 *  - run   … 出した案と、その案を出したときの入力
 * 展開・手直し・書き出しは run だけを使う。案を出したあとに入力を変えても、古い案と混ざらない。
 */
export function MvIdeaPage() {
  const { value: draft, setValue: setDraft, restored, clear, } = useDraft<MvDraft>('mv-idea', createDraft)
  const [words, setWords] = useState<OwnWords>(() => readWords())
  const load = (id: string | null): MvRun | null => { const r = openSaved(id); return r && withWords(r, words) }
  const [run, setRun] = useState<MvRun | null>(() => load(draft.runId))
  const [fixOpen, setFixOpen] = useState(() => draft.fixing !== null && draft.fixing.runId === draft.runId)
  const [runs, setRuns] = useState<MvRunSummary[]>(() => listOpenable())
  const [errors, setErrors] = useState<string[]>([])
  const saving = useSaveState()
  /** いま開いている企画を、まだ端末に残せていないか。別の画面から戻ってきても、残せるまで言い続ける */
  const saveFailed = run !== null && saving.unsaved.includes(unsavedRunKey(run.id))
  /** 別のタブで直されていたので、いまの分を別の企画にしたか */
  const [copied, setCopied] = useState(false)
  /** 画面の下に「保存できませんでした」の帯が開いているか */
  const noticeBelow = saving.notice !== null
  const [notice, setNoticeText] = useState('')
  /** 説明が変わって外した「話の直し」。その知らせが出ている間だけ、押せば戻せる */
  const [dropped, setDropped] = useState<StoryFix | null>(null)
  const setNotice = (text: string, back: StoryFix | null = null) => { setNoticeText(text); setDropped(back) }
  const [undo, setUndo] = useState<{ detail: MvPlanDetail; edited: boolean }[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [openShots, setOpenShots] = useState<ReadonlySet<string>>(new Set())
  const [openSections, setOpenSections] = useState<ReadonlySet<string>>(() => new Set(run?.result.detail ? [run.result.detail.timeline[0]?.label ?? ''] : []))
  const [follow, setFollow] = useState<string | null>(null)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const { ref: conceptsRef, reveal: revealConcepts } = useReveal<HTMLHeadingElement>()
  const { ref: planRef, reveal: revealPlan } = useReveal<HTMLHeadingElement>()

  const detail = run?.result.detail ?? null
  const stale = run !== null && isStaleInput(draft, run.input)

  useEffect(() => {
    // 保存できていないときは、読む前に消えないよう出したままにする
    if (toast === null || saveFailed) return
    const timer = setTimeout(() => setToast(null), 9000)
    return () => clearTimeout(timer)
  }, [toast, saveFailed])

  // 入れかえたカットが画面の外へ行ってしまわないよう、付いていく
  useEffect(() => {
    if (!follow) return
    document.getElementById(`shot-${follow}`)?.scrollIntoView({ block: 'nearest' })
    setFollow(null)
  }, [follow, detail])

  // 残せていなかった企画が入ったとき・別のタブで企画が増えたり直されたりしたときに、一覧を新しくする
  useEffect(() => { setRuns(listOpenable()) }, [saveFailed])
  useEffect(() => {
    const refresh = (e: StorageEvent) => { if (e.key === RUNS_KEY || e.key === null) setRuns(listOpenable()) }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  const set = <K extends keyof MvDraft>(key: K, value: MvDraft[K]) => {
    if (key === 'videoModelId') { changeModel(String(value)); return }
    if (errors.length > 0) setErrors([])
    setDraft((prev) => ({ ...prev, [key]: value }))
  }

  /**
   * 画面と端末の両方に反映する。
   * 別のタブで先に直されていたら、そちらを上書きしないで、いまの分を別の企画として残す。
   * 残せなかったときは、saveRun が預かって知らせる。
   */
  const keep = (stamped: MvRun): { run: MvRun; saved: boolean } => {
    const kept = saveRun(stamped)
    setRun(kept.run)
    if (kept.copied) setCopied(true)
    setRuns(listOpenable())
    // 書きかけも、いま画面に出ている企画のほうへ連れていく
    if (kept.copied) setDraft((prev) => ({ ...prev, runId: kept.run.id, typing: withTyping(prev.typing, kept.run.id, typingOf(prev.typing, stamped.id)) }))
    return kept
  }
  const commit = (next: MvRun): MvRun => keep({ ...withWords(next, words), updatedAt: new Date().toISOString() }).run

  /** ショット表の欄などに書きかけた内容 */
  const typing = typingOf(draft.typing, run?.id)
  const setTyping = (change: Partial<Typing>) => { if (run) setDraft((prev) => ({ ...prev, typing: withTyping(prev.typing, run.id, change) })) }

  const resetEditing = (d: MvPlanDetail | null = null) => {
    setUndo([])
    setToast(null)
    setOpenShots(new Set())
    setOpenSections(new Set(d ? [d.timeline[0]?.label ?? ''] : []))
  }

  /**
   * 作る途中でこわれても、ボタンが「押しても何も起きない」ようには見せない。
   * 前に出した案と入力はそのまま残し、直せる言葉で知らせる。
   */
  const safely = <T,>(make: () => T): T | null => {
    try { return make() } catch (e) {
      console.error('MVアイデア: 企画を組めませんでした', e)
      return null
    }
  }

  /** 出した3案を、画面と端末に入れる。出せたら true */
  const put = (input: MvIdeaInput, result: MvRun['result'], songId: string | null, reuse: MvRun | null) => {
    const used = result.input ?? input
    setCopied(false)
    const next = commit(reuse ? { ...reuse, input: used, result, edited: false, turns: {} } : createRun(used, result, songId))
    resetEditing(result.detail ?? null)
    setFixOpen(false)
    setDraft((prev) => ({ ...prev, runId: next.id, seed: used.seed, motifOff: used.motifOff ?? [], motifOn: used.motifOn ?? [], storyFix: used.storyFix ?? {}, fixing: null }))
  }

  /** 3案を出す。ショット表まで作った企画は残し、3案だけのものは入れかえる。出せたら true */
  const show = (input: MvIdeaInput, songId: string | null): boolean => {
    const result = safely(() => generateResult(input, CONTEXT))
    if (!result) return false
    put(input, result, songId, run !== null && !run.result.detail && run.songId === songId ? run : null)
    setNotice(run?.result.detail ? 'さっきのショット表は、「前に作った企画」に残してあります。' : '')
    return true
  }

  /** 「読み取った話」を直す。開いていた案は、直した話で作り直して、開いたままにする */
  const fixStory = (fix: StoryFix | undefined) => {
    if (!run) return
    const input = { ...run.input, videoModelId: draft.videoModelId, storyFix: fix }
    const result = safely(() => generateResult(input, CONTEXT))
    if (!result) { setNotice(`${UNREADABLE}。直す前の3案は、そのまま残しています。`); return }
    const was = run.result.concepts.find((c) => c.id === run.result.selectedConceptId)
    const concept = detail && was ? result.concepts.find((c) => c.deviceId === was.deviceId) ?? result.concepts[run.result.concepts.indexOf(was)] : undefined
    const nextDetail = concept && safely(() => expandConcept(result.input ?? input, CONTEXT, concept))
    // 手で直したショット表は上書きしない。直していなければ、作り直したものと入れかえる
    const keep = run.edited && detail !== null
    put(input, nextDetail ? { ...result, selectedConceptId: concept.id, detail: nextDetail } : result, run.songId, keep ? null : run)
    setNotice(`${fix ? '直した話' : '元の読み取り'}で、${nextDetail ? '3案と、開いていたショット表' : '3案'}を作り直しました。${keep ? '手で直していたショット表は、「前に作った企画」に残してあります。' : ''}`)
    revealConcepts()
  }

  /** 自分で入れた英語を足す・消す。画面に出す知らせを返す */
  const saveWords = (add: OwnWords, remove: string[]): string => {
    const names = new Set<string>()
    const safe = Object.fromEntries(Object.entries(add).map(([ja, en]) => {
      const done = removeNames(en)
      done.names.forEach((n) => names.add(n))
      return [ja, done.text]
    }))
    const { words: next, saved } = changeWords(safe, remove)
    setWords(next)
    if (run && detail) {
      const mine = Object.fromEntries(Object.entries(detail.words ?? {}).filter(([ja]) => !remove.includes(ja)))
      const stamped = { ...run, updatedAt: new Date().toISOString(), result: { ...run.result, detail: refreshDetail(detail, { words: { ...next, ...mine, ...safe } }) } }
      // 企画も残せなかったときは、その知らせが画面に出る。同じことを2回は言わない
      const kept = keep(stamped)
      if (!saved && kept.saved) return '全部のカットに入れました。ただし、次の曲のために残すことはできませんでした。'
    }
    if (names.size > 0) return `「${[...names].join('」「')}」は、人や作品の名前なので外しました。`
    return Object.keys(add).length > 0 ? '全部のカットに入れました。' : '消しました。'
  }

  const start = () => {
    const found = validateInput(draft)
    setErrors(found)
    if (found.length > 0) return
    const input = toInput({ ...draft, seed: 0 })
    const gone = run && input.storyFix ? input.storyFix : null
    if (run) input.storyFix = fixAfter(run.input, input)
    // 何も変わっていなければ答えも同じ。作りかけのショット表を閉じずに、結果まで動かすだけにする
    const same = run !== null && !stale && run.input.seed === 0
      && sameList(run.input.motifOff, input.motifOff) && sameList(run.input.motifOn, input.motifOn)
    if (!same) {
      if (!show(input, draft.songId)) { setErrors([`${UNREADABLE}。書いたものは、そのまま残っています。`]); return }
      // 前に足した札は、入力を書きかえても効いたままになる。気づかないと、関係のない場所の案に見える
      const kept = (input.motifOn ?? []).map(motifLabel)
      const lost = gone !== null && JSON.stringify(gone) !== JSON.stringify(input.storyFix)
      const told = [
        lost ? '入力が変わったので、前に直した話は外して、読み直しました。' : '',
        kept.length > 0 ? `前に足した「${kept.join('」「')}」も使っています。いらなければ、札の×で外してください。` : '',
      ].filter(Boolean)
      if (told.length > 0) setNotice(told.join(''), lost ? gone : null)
    }
    recordActivity({ id: 'mv-idea', kind: 'tool', label: 'MVアイデア', to: '/tools/mv-idea', url: null })
    revealConcepts()
  }

  /** 札や「別の3案」は、案を出したときの入力に対して効かせる */
  const again = (change: Partial<MvIdeaInput>) => {
    if (!run) return
    if (!show({ ...run.input, videoModelId: draft.videoModelId, ...change }, run.songId)) setNotice(`${UNREADABLE}。いまの3案は、そのまま残しています。`)
  }
  const motifOff = run?.input.motifOff ?? []
  const motifOn = run?.input.motifOn ?? []
  const removeMotif = (f: MvEvidence) => again(motifOn.includes(f.id)
    ? { motifOn: motifOn.filter((id) => id !== f.id) }
    : { motifOff: [...motifOff, f.id] })

  const open = (concept: MvConcept) => {
    if (!run) return
    if (!(detail && run.result.selectedConceptId === concept.id)) {
      const input = { ...run.input, videoModelId: draft.videoModelId }
      const nextDetail = safely(() => expandConcept(input, CONTEXT, concept))
      if (!nextDetail) { setNotice('この案のショット表は作れませんでした。別の案を選ぶか、曲の説明の書き方を変えてください。'); return }
      const result = { ...run.result, input, selectedConceptId: concept.id, detail: nextDetail }
      // 手で直したショット表を、別の案で上書きしない
      const keep = run.edited && detail !== null
      const next = commit(keep ? createRun(input, result, run.songId) : { ...run, input, result, edited: false, turns: {} })
      setNotice(keep ? '直していたショット表は、「前に作った企画」に残してあります。' : '')
      setDraft((prev) => ({ ...prev, runId: next.id }))
      resetEditing(nextDetail)
    }
    revealPlan()
  }

  const conceptOf = (r: MvRun) => r.result.concepts.find((c) => c.id === r.result.selectedConceptId) ?? r.result.concepts[0]

  /** ショット表を直す。直す前を覚えておき、すぐ戻せるようにする */
  const edit = (change: { shots?: MvShot[]; detail?: MvPlanDetail; consistency?: MvPlanDetail['consistency'] }, message: string, turns = run?.turns) => {
    if (!run || !detail) return
    const next = editPlan(run.input, conceptOf(run), change.detail ?? detail, { shots: change.shots, consistency: change.consistency })
    setUndo((prev) => [...prev, { detail, edited: run.edited }].slice(-MAX_UNDO))
    commit({ ...run, edited: true, turns: turns ?? {}, result: { ...run.result, detail: next } })
    setToast(message)
  }

  const goBack = () => {
    const last = undo[undo.length - 1]
    if (!run || !last) return
    // 動画AIは「直した」うちに入れていないので、戻したあとも、いま選んでいるもので組む
    const back = editPlan(run.input, conceptOf(run), last.detail, { modelId: draft.videoModelId })
    setUndo((prev) => prev.slice(0, -1))
    commit({ ...run, edited: last.edited, result: { ...run.result, detail: back } })
    setToast(undo.length > 1 ? 'ひとつ前に戻しました' : 'はじめの形に戻しました')
  }

  function changeModel(id: string) {
    setDraft((prev) => ({ ...prev, videoModelId: id }))
    if (!run) return
    const input = { ...run.input, videoModelId: id }
    commit({
      ...run, input,
      result: { ...run.result, input, ...(detail ? { detail: editPlan(input, conceptOf(run), detail, { modelId: id }) } : {}) },
    })
  }

  const actions: ShotActions = {
    seconds: (id, sec) => {
      const s = detail?.shots.find((x) => x.id === id)
      if (detail && s) edit({ shots: setShotSeconds(detail.shots, id, sec) }, `${label(s)}を${sec}秒にしました`)
    },
    move: (id, direction) => {
      if (!detail) return
      const shots = swapShot(detail.shots, id, direction)
      const moved = shots.find((x) => x.id === id)
      edit({ shots }, `${direction === 'up' ? '前' : '次'}のカットと入れかえました${moved ? `（いまは${label(moved)}）` : ''}`)
      if (moved?.block) setOpenSections((prev) => new Set([...prev, moved.block!]))
      setFollow(id)
    },
    copy: (id) => {
      const s = detail?.shots.find((x) => x.id === id)
      if (detail && s) edit({ shots: copyShot(detail.shots, id) }, `${label(s)}のうしろに、同じカットを足しました`)
    },
    remove: (id) => {
      const s = detail?.shots.find((x) => x.id === id)
      if (detail && s) edit({ shots: dropShot(detail.shots, id) }, `${label(s)}を消しました`)
    },
    reroll: (id) => {
      const s = detail?.shots.find((x) => x.id === id)
      if (!run || !detail || !s) return
      const turn = (run.turns[id] ?? 0) + 1
      edit({ detail: rerollShot(run.input, detail, conceptOf(run), id, turn) }, `${label(s)}を別の場面にしました`, { ...run.turns, [id]: turn })
    },
    split: (ids, maxSec) => {
      if (!detail) return
      const names = detail.shots.filter((s) => ids.includes(s.id)).map(label)
      edit({ shots: ids.reduce((shots, id) => splitShot(shots, id, maxSec), detail.shots) }, `${names.join('・')}を、${maxSec}秒までのカットに分けました`)
    },
    adopt: (rows) => {
      if (!detail) return
      const { shots, names } = adoptShots(detail.shots, rows, castOf(detail))
      edit({ shots }, `AIの返事で、${rows.length}カットを直しました${names.length > 0 ? `（「${names.join('」「')}」は、人や作品の名前なので外しました）` : ''}`)
    },
    text: (id, text, cast) => {
      const s = detail?.shots.find((x) => x.id === id)
      if (!detail || !s) return
      // 手で書いた文からも、作家名や作品名を外す（歌詞は利用者の作品なので変えない）
      const names = new Set<string>()
      const safe = Object.fromEntries(Object.entries(text).map(([k, v]) => {
        if (typeof v !== 'string' || k === 'lyricText') return [k, v]
        const done = removeNames(v)
        done.names.forEach((n) => names.add(n))
        return [k, done.text]
      }))
      edit({ shots: setShotText(detail.shots, id, safe, castOf(detail), cast) }, `${label(s)}の文を直しました${names.size > 0 ? `（「${[...names].join('」「')}」は、人や作品の名前なので外しました）` : ''}`)
    },
  }

  const loadSong = (song: Song) => {
    setErrors([])
    setNotice('')
    if (song.id === draft.songId) { setDraft((prev) => withSong(prev, song)); return }
    // 前にこの曲で作った企画があれば、その続きから始める
    const latest = openLatestOf(song.id)
    const before = latest && withWords(latest, words)
    setFixOpen(false)
    setDraft((prev) => ({ ...withSong(before ? toDraft(before.input, song.id, before.id) : prev, song), typing: prev.typing }))
    setRun(before)
    setCopied(false)
    resetEditing(before?.result.detail ?? null)
    if (before) setNotice('前にこの曲で作った企画の、続きから開きました。')
  }

  const openRun = (id: string) => {
    const next = load(id)
    if (!next) { setNotice('この企画は開けませんでした。'); return }
    const unsaved = hasWriting(draft) && (run === null || stale)
    if (unsaved && !window.confirm('いま入力欄に書いている内容と置き換わります。開きますか？')) return
    setErrors([])
    setNotice('')
    setFixOpen(false)
    setRun(next)
    setCopied(false)
    setDraft((prev) => ({ ...toDraft(next.input, next.songId, next.id), typing: prev.typing }))
    resetEditing(next.result.detail ?? null)
    if (next.result.detail) revealPlan()
    else revealConcepts()
  }

  const removeRun = (r: MvRunSummary) => {
    if (!window.confirm(`「${r.conceptTitle}」を消します。元に戻せません。よろしいですか？`)) return
    discardRun(r.id)
    setDraft((prev) => ({ ...prev, typing: withTyping(prev.typing, r.id, { shots: {}, look: {}, words: {} }) }))
    // 空きができたので、保存できていなかった企画と書きかけを、もう一度残す
    retrySaves()
    setRuns(listOpenable())
    if (run?.id === r.id) {
      setRun(null)
      setDraft((prev) => ({ ...prev, runId: null }))
      resetEditing()
    }
  }

  const startOver = () => {
    if (!window.confirm('入力欄を空にして、最初から書きます。作った企画は「前に作った企画」に残ります。よろしいですか？')) return
    const { typing: half } = draft
    clear()
    // 作った企画は残るので、そのショット表に書きかけた内容も残す
    if (Object.keys(half).length > 0) setDraft((prev) => ({ ...prev, typing: half }))
    setFixOpen(false)
    setCopied(false)
    setRun(null)
    setErrors([])
    setNotice('')
    resetEditing()
  }

  const writeMore = () => {
    descriptionRef.current?.scrollIntoView({ block: 'center' })
    descriptionRef.current?.focus({ preventScroll: true })
  }

  const toggle = (prev: ReadonlySet<string>, key: string): ReadonlySet<string> => {
    const next = new Set(prev)
    if (!next.delete(key)) next.add(key)
    return next
  }

  /** 書き出しのところまで動かす。保存できていないときに、いちばん早く残せる方法 */
  const goToExport = () => {
    const el = document.getElementById('mv-export')
    el?.scrollIntoView({ block: 'start' })
    el?.focus({ preventScroll: true })
  }

  const barOpen = detail !== null && toast !== null
  const drifted = detail !== null && sectionDrift(detail.timeline, detail.shots).length > 0
  const fit = () => { if (detail) edit({ shots: fitToSong(detail.timeline, detail.shots) }, '秒数をならして、曲に合わせました') }
  const found = run?.result.found ?? []
  const offShown = motifOff.filter((id) => !found.some((f) => f.id === id))

  return (
    <div className="animate-fade-in pb-6">
      <ToolHeader
        title="MVアイデア"
        description="曲の説明と歌詞から、その曲だけのMVの案を3つ出し、動画AIにそのまま渡せるショット表まで作ります。"
      />

      <div className="mt-4"><RunList runs={runs} currentId={run?.id ?? null} onOpen={openRun} onDelete={removeRun} /></div>

      <div className="mt-4 grid items-start gap-5 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <InputPanel
          draft={draft} set={set} errors={errors} restored={restored} stale={stale} noticeBelow={noticeBelow} descriptionRef={descriptionRef}
          onSong={loadSong} onRun={start} onClear={startOver}
        />

        <div className="min-w-0 space-y-6">
          {saveFailed && (
            <Notice tone="warn">
              <p><strong>この企画は、まだ保存できていません。</strong>{detail ? 'ショット表の下の「ファイルに残す」で書き出すか、' : ''}「前に作った企画」のいらないものを消すと、保存できるようになります。</p>
            </Notice>
          )}
          {copied && (
            <Notice tone="warn">
              <p><strong>別のタブで、この企画が先に直されていました。</strong>そちらの直しは「前に作った企画」に残してあります。いま画面に出ているほうは、別の企画として残しました。いらないほうは、「前に作った企画」から消せます。</p>
            </Notice>
          )}
          {notice && (
            <Notice>
              <p>{notice}</p>
              {dropped && <button type="button" className={cn(buttonClass, 'mt-2 bg-card')} onClick={() => fixStory(dropped)}><Undo2 className="h-3.5 w-3.5" />直した話を、また使う</button>}
            </Notice>
          )}

          {!run ? (
            <div className="rounded-xl border border-dashed border-border px-5 py-12 text-center">
              <p className="text-sm font-semibold">企画案はここに出ます</p>
              <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
                「曲の説明」か「歌詞」と、曲の長さだけで始められます。だれが・どこで・何をする曲かを書くほど、その曲だけの案になります。
              </p>
            </div>
          ) : (
            <>
              <section aria-label="企画案" className="space-y-3.5">
                <h2 ref={conceptsRef} tabIndex={-1} className="scroll-mt-20 text-[15px] font-bold outline-none">
                  {run.input.title.trim() ? `「${run.input.title.trim()}」の企画案` : '企画案'}
                </h2>

                {stale && (
                  <Notice tone="warn">
                    <p><strong>入力が変わりました。</strong>下の案は、変える前の内容で作ったものです。</p>
                    <button type="button" className={cn(buttonClass, 'mt-2 bg-card')} onClick={start}><RefreshCw className="h-3.5 w-3.5" />もう一度出す</button>
                  </Notice>
                )}

                <StoryNote story={run.result.story} unused={run.result.unused} onWriteMore={writeMore} open={fixOpen} onOpen={setFixOpen} fixed={run.input.storyFix !== undefined}>
                  <StoryFixForm
                    input={run.input} draft={draft.fixing?.runId === run.id ? draft.fixing : null}
                    onDraft={(next) => setDraft((prev) => ({ ...prev, fixing: next && { ...next, runId: run.id } }))}
                    onApply={fixStory} onClose={() => setFixOpen(false)}
                  />
                </StoryNote>

                <MotifTags
                  found={found} missing={[...(run.result.missing ?? []), ...(run.result.story?.assumed ?? [])]} guesses={run.result.guesses ?? []} off={offShown}
                  onRemove={removeMotif}
                  onRestore={(id) => again({ motifOff: motifOff.filter((x) => x !== id) })}
                  onAdd={(id) => again({ motifOn: [...motifOn.filter((x) => x !== id), id], motifOff: motifOff.filter((x) => x !== id) })}
                  onWriteMore={writeMore}
                />

                {run.result.conversionNotes.length > 0 && (
                  <Notice>
                    <p className="font-bold">作家名や作品名を、特徴の言葉に置き換えました</p>
                    <ul className="mt-1 text-muted-foreground">{run.result.conversionNotes.map((n) => <li key={n}>・{n}</li>)}</ul>
                  </Notice>
                )}

                <ConceptCards concepts={run.result.concepts} selectedId={detail ? run.result.selectedConceptId ?? null : null} onOpen={open} />

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={buttonClass} onClick={() => { again({ seed: run.input.seed + 1 }); revealConcepts() }}>
                    <Shuffle className="h-3.5 w-3.5" />別の3案を見る
                  </button>
                  {run.input.seed > 0 && (
                    <button type="button" className={buttonClass} onClick={() => { again({ seed: run.input.seed - 1 }); revealConcepts() }}>前の3案に戻る</button>
                  )}
                </div>

                <ConsultCard
                  text={buildConsult(run.input, run.result, detail, (detail ? detail.modelId : run.input.videoModelId) ?? '')}
                  hasLyrics={Boolean(run.input.lyrics.trim() || run.input.timedLyrics?.trim())} chosen={Boolean(detail)}
                />
              </section>
            </>
          )}
        </div>
      </div>

      {/* ショット表は長いので、入力欄の横ではなく下に、幅いっぱいで出す */}
      {run && detail && (
        <div className="mt-8"><PlanView
          run={run} detail={detail} headingRef={planRef} modelId={draft.videoModelId} actions={actions}
          openShots={openShots} openSections={openSections}
          onToggleShot={(id) => setOpenShots((prev) => toggle(prev, id))}
          onToggleSection={(name) => setOpenSections((prev) => toggle(prev, name))}
          onOpenAll={(all) => setOpenSections(new Set(all ? detail.timeline.map((b) => b.label) : []))}
          onModel={changeModel}
          onConsistency={(consistency) => edit({ consistency }, '全部のカットに反映しました')}
          onFit={fit} words={words} onWords={saveWords} typing={typing} onTyping={setTyping}
        /></div>
      )}

      {barOpen && (
        <div role={saveFailed ? 'alert' : 'status'} className={cn('fixed inset-x-3 z-30 mx-auto flex max-w-xl flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-card px-3.5 py-2 shadow-lg',
          // 画面全体の知らせが下に出ている間は、重なって「元に戻す」が押せなくならないよう、上へよける
          noticeBelow ? 'top-[72px]' : 'bottom-20 lg:bottom-6', saveFailed && 'border-amber-500')}>
          <p className="min-w-0 flex-1 basis-40 text-[12.5px] font-semibold leading-relaxed">
            {toast}
            {saveFailed && (
              <span className="block text-amber-700 dark:text-amber-400">まだ保存できていません</span>
            )}
            {drifted && <span className="block font-normal text-muted-foreground">うしろのカットが、曲からずれています</span>}
          </p>
          {saveFailed && <button type="button" className={buttonClass} onClick={goToExport}>ファイルに残す</button>}
          {drifted && <button type="button" className={buttonClass} onClick={fit}>曲に合わせる</button>}
          {undo.length > 0 && <button type="button" className={buttonClass} onClick={goBack}><Undo2 className="h-3.5 w-3.5" />元に戻す</button>}
          <button type="button" aria-label="お知らせを閉じる" className="grid h-11 w-9 place-items-center text-muted-foreground" onClick={() => setToast(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <Link to="/tools" className="mt-6 inline-flex min-h-[44px] items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
        <ArrowLeft className="h-3.5 w-3.5" />
        制作ツールへ戻る
      </Link>
    </div>
  )
}
