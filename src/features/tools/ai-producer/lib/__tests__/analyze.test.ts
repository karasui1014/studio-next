import { describe, expect, it } from 'vitest'

import { DESTINATIONS } from '@/core/facts/release'
import { SUNO_LIMITS } from '@/core/facts/suno'
import { analyze } from '../analyze'
import { compareSteps, remember } from '../compare'
import { buildConsult } from '../consult'
import { canUse, detectTroubles, routeFor, TROUBLES } from '../fixRoutes'
import { cleanInput, EXAMPLES, inputFromSong, stageForSong } from '../saved'
import { isEnglish } from '../sheet'
import { createEmptyInput, STAGES, SUNO_PLANS, validateInput, type ProducerInput } from '../types'
import { GENRES, MOODS } from '../vocab'

const make = (patch: Partial<ProducerInput>) => analyze({ ...createEmptyInput(), stage: 'make', ...patch })
const fix = (patch: Partial<ProducerInput>) => analyze({ ...createEmptyInput(), stage: 'fix', ...patch })
const release = (patch: Partial<ProducerInput>) => analyze({ ...createEmptyInput(), stage: 'release', ...patch })
const ids = (r: { steps: { id: string }[] }) => r.steps.map((s) => s.id)

const LYRICS = `[Verse 1]
終電のホームに ひとり残された
君の香りだけが 風に溶けていく

[Chorus]
さよならは言わないで
もう一度だけ名前を呼んで
さよならは言わないで`

const LONG = 'Start as an intimate late-night city pop ballad: a warm Rhodes electric piano and a clean guitar set the scene while a soft breathy female vocal sings close to the mic. '
  + 'In the pre-chorus the bass slides in and the drums build with tight hi-hats. The chorus opens wide with bright brass stabs, nostalgic but hopeful, around 104 BPM. '
  + 'After the second chorus, drop everything except the Rhodes and voice for eight bars, then return for a final chorus. '.repeat(5)

describe('作る前', () => {
  it('曲が違えば、出てくるものも違う', () => {
    const kids = fix({ aim: '子どもと歌える、動物が出てくる明るい童謡。サビで手拍子したい', note: 'サビが地味で盛り上がらない', keep: '手拍子' })
    const drive = fix({ aim: '海辺のドライブで流す、夏の終わりのシティポップ。男性ボーカルで', note: '声がこもって聞こえる', keep: 'ベースライン' })
    expect(kids.steps[0].id).toBe('trouble-weak-chorus')
    expect(drive.steps[0].id).toBe('trouble-muffled')
    expect(kids.sheet!.style).not.toBe(drive.sheet!.style)
    expect(kids.sheet!.style).toContain('handclaps')
    expect(drive.sheet!.style).toContain('male vocals')
  })

  it('同じ入力なら、同じ答えになる', () => {
    const input = { aim: '切ない夜の曲', lyrics: LYRICS, sunoPrompt: 'city pop, 104 BPM' }
    expect(make(input)).toEqual(make(input))
  })

  it('穴の開いた曲名や「無題」を出さない。角かっこの指示も曲名にしない', () => {
    for (const lyrics of ['', LYRICS, '[Intro: soft piano]\n[Guitar Solo]\n[Final Chorus]\n走り出せ 明日へ\n[Guitar Solo]\n[Drop]']) {
      const text = JSON.stringify(make({ aim: '元気な曲', lyrics }))
      expect(text).not.toContain('「」')
      expect(text).not.toContain('無題')
      for (const t of make({ lyrics }).titleIdeas) expect(t).not.toMatch(/[[\]]|Solo|Chorus/)
    }
  })

  it('曲名があるときと、歌詞が無いときは、曲名の案を出さない', () => {
    expect(make({ lyrics: LYRICS }).titleIdeas).toContain('終電のホーム')
    expect(make({ lyrics: LYRICS, title: '終電' }).titleIdeas).toEqual([])
    expect(make({ aim: '切ない曲' }).titleIdeas).toEqual([])
  })

  it('[Chorus] から始まる歌詞に「サビ始まりにする」と言わない', () => {
    const lyrics = '[Chorus]\nきみが好き きみが好き\n\n[Verse]\n放課後の教室で'
    expect(ids(make({ lyrics, destinations: ['shorts'] }))).not.toContain('structure-hook-first')
    expect(ids(make({ lyrics: LYRICS, destinations: ['shorts'] }))).toContain('structure-hook-first')
    expect(ids(make({ lyrics: LYRICS, destinations: ['youtube'] }))).not.toContain('structure-hook-first')
  })

  it('声が無いことに気づき、勝手に決めず候補を出す', () => {
    const r = make({ sunoPrompt: 'dark trap, 808, 140 BPM' })
    expect(ids(r)).toContain('suno-missing-vocal')
    expect(r.sheet!.style).not.toMatch(/vocal/)
    const chosen = make({ sunoPrompt: 'dark trap, 808, 140 BPM', singer: 'female', quality: 'rap' })
    expect(ids(chosen)).not.toContain('suno-missing-vocal')
    expect(chosen.sheet!.style).toContain('female vocals')
  })

  it('工房のジャンルとムードを書いた人に「指定が無い」と言わない', () => {
    for (const g of GENRES) expect(ids(make({ sunoPrompt: `${g.tag}, female vocals` })), g.tag).not.toContain('suno-missing-genre')
    for (const m of MOODS) expect(ids(make({ sunoPrompt: `J-pop, ${m.tag}` })), m.tag).not.toContain('suno-missing-mood')
  })

  it('日本語のプロンプトにも、「指定はある」と返す', () => {
    const r = make({ sunoPrompt: '疾走感のあるロック、力強い男性ボーカル、エレキギター、BPM180' })
    expect(ids(r).filter((id) => id.startsWith('suno-missing'))).toEqual([])
    expect(ids(r)).toContain('suno-japanese')
    expect(isEnglish(r.sheet!.style)).toBe(true)
  })

  it('いつも、最後に次の一歩がある', () => {
    const r = make({ aim: '切ないバラード', sunoPrompt: 'ballad, melancholic, female vocals, 72 BPM, piano', lyrics: LYRICS })
    expect(r.steps.at(-1)!.id).toBe('next-generate')
    for (const s of STAGES) expect(analyze({ ...createEmptyInput(), stage: s.id, aim: '夜の曲' }).steps.length).toBeGreaterThan(0)
  })

  it('狙いと食い違うプロンプトを知らせる', () => {
    expect(ids(make({ aim: '切ない曲', sunoPrompt: 'EDM, aggressive, 128 BPM, female vocals, synth' }))).toContain('aim-not-in-prompt')
    expect(ids(make({ aim: '切ない曲', sunoPrompt: 'ballad, nostalgic, 70 BPM, female vocals, piano' }))).not.toContain('aim-not-in-prompt')
  })
})

describe('書いたことが、結果に効く', () => {
  const base = { aim: '夜の曲', sunoPrompt: 'city pop, 104 BPM', lyrics: LYRICS }
  const text = (patch: Partial<ProducerInput>) => JSON.stringify(make({ ...base, ...patch }))
  const cases: Partial<ProducerInput>[] = [
    { aim: '朝の明るい曲' }, { audience: '受験生' }, { keep: '最初の一行' }, { duration: '10分' }, { note: 'サビが地味' },
    { troubles: ['samey'] }, { destinations: ['tidal'] }, { plan: 'free' }, { mood: '切ない' }, { bpm: '180' },
    { singer: 'male' }, { title: '夜の駅' }, { genre: 'ジャズ', sunoPrompt: 'slow' },
  ]
  it.each(cases)('%o', (patch) => {
    expect(text(patch)).not.toBe(text({}))
  })

  it('残したい所があれば、作り直さない手を先に出す', () => {
    const t = TROUBLES.find((x) => x.attempts[0].remake && x.attempts.some((a) => !a.remake))
    if (t) expect(routeFor(t, '', true).first.remake).toBeFalsy()
    expect(fix({ troubles: ['vibe'], keep: '1番のメロディ' }).steps[0].notes!.join()).toContain('1番のメロディ')
  })

  it('雰囲気を変えたい人には、元の雰囲気の言葉を残さない', () => {
    const r = fix({ troubles: ['vibe'], aim: '爽やかに', sunoPrompt: 'ballad, piano, melancholic, female vocal' })
    expect(r.sheet!.style).toContain('uplifting')
    expect(r.sheet!.style).not.toContain('melancholic')
  })
})

describe('Suno に入れるもの', () => {
  const prompts = ['', 'dark trap, 808, 140 BPM', 'J-pop, piano, 120bpm', '切ないバラード、BPM72', LONG, 'x, '.repeat(400), 'pop, '.repeat(195)]
  it.each(prompts)('上限を超えて足さず、BPM を二重にしない（%#）', (sunoPrompt) => {
    for (const bpm of ['', '110bpm', '120〜128']) {
      const { sheet } = make({ aim: '切ない曲。ピアノと手拍子', sunoPrompt, bpm, singer: 'female', quality: 'clear' })
      if (!sheet) continue
      if (sunoPrompt.trim().length <= SUNO_LIMITS.style) expect(sheet.style.length).toBeLessThanOrEqual(SUNO_LIMITS.style)
      else expect(sheet.style).toBe(sunoPrompt.trim())
      expect(sheet.style).not.toMatch(/BPM\s*BPM|bpm BPM/i)
      expect(sheet.exclude.length).toBeLessThanOrEqual(SUNO_LIMITS.exclude)
    }
  })

  it('上限の手前まで書いてあるときは、入りきらない分を足さず、もとの言葉は残す', () => {
    const words = Array.from({ length: 80 }, (_, i) => `texture ${i + 10}`)
    const sunoPrompt = words.join(', ').slice(0, 985)
    const { sheet } = make({ aim: '切ないバラード。ピアノと手拍子', sunoPrompt, bpm: '72', singer: 'female', quality: 'clear' })
    expect(sheet!.style.length).toBeLessThanOrEqual(SUNO_LIMITS.style)
    for (const w of sunoPrompt.split(', ')) expect(sheet!.style).toContain(w)
    expect(sheet!.styleNotes.join()).toContain('入りきらない')
  })

  it('書いてもらった英語を、一つも消したり書き換えたりしない', () => {
    const words = ['Lo-Fi Hip Hop', 'dusty 90s MPC groove', '80 BPM', 'mellow piano', 'no vocals']
    const { sheet } = make({ sunoPrompt: words.join(', ') })
    for (const w of words) expect(sheet!.style).toContain(w)
  })

  it('文章で書いたプロンプトは、前に足すだけで中身を変えない', () => {
    const { sheet } = make({ aim: '切ないけど明るい曲', sunoPrompt: LONG.slice(0, 800) })
    expect(sheet!.style.endsWith(LONG.slice(0, 800).trim())).toBe(true)
  })

  it('入れたくない音は Exclude に入り、スタイル欄には入らない', () => {
    const { sheet } = make({ aim: 'カフェで流すボサノバ。ドラムなし。歌はなし' })
    expect(sheet!.exclude).toContain('drums')
    expect(sheet!.style).not.toContain('drums')
  })

  it('修正版を入れて見直すと、足した分の指摘は消える', () => {
    const first = make({ aim: '切ない曲', sunoPrompt: 'J-pop', singer: 'female', bpm: '90' })
    const second = make({ aim: '切ない曲', sunoPrompt: first.sheet!.style, singer: 'female', bpm: '90' })
    expect(ids(second)).toEqual(['next-generate'])
    expect(second.sheet!.style).toBe(first.sheet!.style)
  })

  it('アーティスト名は、直したスタイル欄に残さない', () => {
    const r = make({ sunoPrompt: 'in the style of Someone, fast tempo, female vocal' })
    expect(ids(r)).toContain('suno-artist-name')
    expect(r.sheet!.style).not.toContain('Someone')
  })
})

describe('困りごとの直し方', () => {
  it('どのプランでも、必ず1つは使える手がある', () => {
    for (const t of TROUBLES) {
      for (const p of [...SUNO_PLANS.map((x) => x.id), '' as const]) {
        const r = routeFor(t, p)
        expect(r.first, `${t.id}/${p}`).toBeTruthy()
        expect(canUse(p, r.first.feature)).toBe(true)
      }
    }
  })

  it('札の名前をそのまま書いても、同じ困りごとと読む', () => {
    for (const t of TROUBLES) expect(detectTroubles(t.label), t.label).toContain(t.id)
  })

  it('「直ります」と約束しない', () => {
    expect(JSON.stringify(TROUBLES)).not.toMatch(/必ず直|直ります|解決します/)
  })

  it('無料プランに、有料だけの手を出さない', () => {
    const text = JSON.stringify(fix({ plan: 'free', troubles: TROUBLES.map((t) => t.id), sunoPrompt: 'pop' }).steps.map((s) => [s.title, s.how, s.fallback]))
    expect(text).not.toMatch(/Get Stems|Vocal Tune|v6\.1-wild に替え/)
  })

  it('曲全体が変わる直しを、細かい直しより先に出す', () => {
    const r = ids(fix({ troubles: ['pitch', 'misread', 'vibe'] }))
    expect(r.slice(0, 3)).toEqual(['trouble-vibe', 'trouble-misread', 'trouble-pitch'])
  })

  it('ほめている所を、困りごとと取り違えない', () => {
    expect(detectTroubles('音程は悪くない。サビは好き')).toEqual([])
    expect(detectTroubles('メロディは好きだけど、アレンジが合わない')).toEqual(['vibe'])
    expect(detectTroubles('サビは好きだけど、音がこもる')).toEqual(['muffled'])
  })

  it('読み取れないことは、分かったふりをしない', () => {
    expect(fix({ note: 'なんか垢抜けない' }).steps[0].id).toBe('note-unmatched')
  })
})

describe('公開の前', () => {
  it('公開先ごとの確認が出て、確認日がある', () => {
    const r = release({ destinations: ['youtube', 'tidal'], ownParts: ['none'] })
    expect(r.steps[0].id).toBe('release-tidal-full')
    expect(r.rulesCheckedAt).toMatch(/^\d{4}-/)
    for (const s of r.steps.filter((x) => x.severity)) expect(s.sources![0].url).toMatch(/^https:/)
  })

  it('配信サービスだけを選んだ人に、配信代行を決めるよう伝える', () => {
    expect(ids(release({ destinations: ['spotify'] }))).toContain('release-distributor')
    expect(ids(release({ destinations: ['spotify', 'distrokid'] }))).not.toContain('release-distributor')
  })

  it('どの公開先でも落ちない', () => {
    for (const d of DESTINATIONS) expect(release({ destinations: [d.id] }).steps.length).toBeGreaterThan(0)
  })
})

describe('前回との比べ方・相談文・保存', () => {
  it('直ったものと、残ったものを分ける', () => {
    const before = remember(make({ sunoPrompt: 'J-pop' }).steps)
    const after = remember(make({ sunoPrompt: 'J-pop, female vocals' }).steps)
    const p = compareSteps(before, after)
    expect(p.fixed).toContain('声')
    expect(p.left).toContain('雰囲気')
    expect(p.added).toEqual([])
  })

  it('相談文に、書いた内容がすべて入る', () => {
    const input: ProducerInput = {
      ...createEmptyInput(), stage: 'fix', title: '夜の駅', aim: '切ない曲', lyrics: LYRICS, sunoPrompt: 'city pop',
      note: '垢抜けない', keep: '出だし', audience: '会社員', troubles: ['pitch'], plan: 'pro', destinations: ['tidal'],
    }
    const text = buildConsult(input, analyze(input))
    for (const w of ['夜の駅', '切ない曲', LYRICS, 'city pop', '垢抜けない', '出だし', '会社員', '音程が気になる', 'Pro', 'Tidal']) {
      expect(text).toContain(w)
    }
    expect(text).not.toMatch(/undefined|null|・[^：\n]+：\n/)
  })

  it('困りごとか公開先だけでも始められる', () => {
    const e = createEmptyInput()
    expect(validateInput(e)).toHaveLength(1)
    expect(validateInput({ ...e, stage: 'make' })).toHaveLength(1)
    expect(validateInput({ ...e, stage: 'make', aim: '夜' })).toEqual([])
    expect(validateInput({ ...e, stage: 'fix', troubles: ['pitch'] })).toEqual([])
    expect(validateInput({ ...e, stage: 'release', destinations: ['youtube'] })).toEqual([])
    for (const s of STAGES) expect(validateInput({ ...e, ...EXAMPLES[s.id], stage: s.id })).toEqual([])
  })

  it('古い下書きに知らない札や壊れた値があっても、落ちない', () => {
    const v = cleanInput({ stage: 'zzz', troubles: ['pitch', 'gone', 3], destinations: null, plan: 'gold', aim: 12, songId: {} })
    expect(v).toEqual({ ...createEmptyInput(), troubles: ['pitch'] })
    expect(cleanInput(null)).toEqual(createEmptyInput())
  })

  it('曲を読み込むと、状態から段階が決まる。別の曲の狙いは持ち越さない', () => {
    const song = {
      id: 's1', title: '夜明け', status: 'suno' as const, genre: '', mood: '', lyrics: 'あ', sunoPrompt: 'pop',
      mvPrompt: '', memo: '', createdAt: '', updatedAt: '',
    }
    expect(stageForSong('idea')).toBe('make')
    expect(stageForSong('published')).toBe('release')
    const next = inputFromSong(song, { ...createEmptyInput(), songId: 'other', stage: 'make', aim: '前の曲の狙い', plan: 'pro' })
    expect(next).toMatchObject({ songId: 's1', stage: 'fix', aim: '', plan: 'pro', lyrics: 'あ' })
  })
})
