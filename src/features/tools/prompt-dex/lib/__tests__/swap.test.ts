import { describe, expect, it } from 'vitest'

import { SUNO_LIMITS } from '@/core/facts/suno'
import { fitTips } from '../advice'
import { BUILTIN_PROMPTS } from '../data'
import { applySwap, describeSwap, setGender, swapSources, swapTargets, swapVoices, type Swap } from '../swap'
import { bpmToBand, type PromptEntry } from '../types'
import { createEntryForm, entryFromForm, fillFromPrompt } from '../userEntries'

const get = (id: string) => BUILTIN_PROMPTS.find((e) => e.id === id)!
const styles = (e: PromptEntry) => `${e.prompt}\n${e.styleLong ?? ''}`

/** 文として壊れている所を並べる。何千通りも調べるので、expect は最後に1回だけ呼ぶ（1つずつ呼ぶと時間切れになることがある） */
function problems(e: PromptEntry): string[] {
  const found: string[] = []
  const texts = [e.prompt, e.styleLong, e.exclude, e.lyricTemplate].filter((t): t is string => t !== undefined)
  const wrong: [string, RegExp][] = [
    ['空・つなぎの崩れ', /^\s*$|undefined|null|, ,|,,| {2}|\( |^,|,$/],
    ['a と an', /\ba (?:electric|acoustic|organ|upbeat|energetic|intimate|instrumental)\b|\ban (?:grand|slow|fast|mid|guitar|piano|brass|strings?|synth|flute|solo)\b/i],
    ['動詞の形', /(?<!\band (?:an? )?(?:\w+ )?)\b(?:electric guitar|acoustic guitar|grand piano|saxophone|solo violin|brass section) (?:rise|enter|answer|play|tiptoe|crash|open|carry)\b/i],
    ['strings と動詞', /\bstrings (?:rises|enters|answers|plays|fades|carries|slows|returns)\b|\ban? strings\b/i],
    ['目印の消し忘れ', /[\uE000-\uE00F]/],
    ['同じ言葉が続く', /\b([a-z]{4,}) \1\b/i],
  ]
  for (const text of texts) for (const [name, re] of wrong) if (re.test(text)) found.push(`${name}：${text}`)
  for (const text of [e.prompt, e.styleLong ?? '']) if (text.length > SUNO_LIMITS.style) found.push(`長すぎる：${text.length}字`)
  for (const line of (e.lyricTemplate ?? '').split('\n')) if (line && !/^\[[^[\]]+\]$/.test(line)) found.push(`骨組み：${line}`)
  return found
}

describe('BPM の差し替え', () => {
  it('数字と、速さの言葉が一緒に変わる', () => {
    const { entry, changes } = applySwap(get('bp-jpop-bright'), { bpm: 72 })
    expect(entry.prompt).toContain('slow 72 BPM')
    expect(entry.prompt).not.toContain('128')
    expect(entry.styleLong).toMatch(/^A slow, uplifting/)
    expect(entry).toMatchObject({ bpm: 'slow', bpmNumber: 72 })
    expect(changes).toEqual(['72 BPM'])
  })

  it('大きく変えたら、残った速さの言葉を知らせる', () => {
    expect(applySwap(get('bp-vocaloid-rock'), { bpm: 70 }).notes.join()).toContain('double-time')
    expect(applySwap(get('bp-anison-op'), { bpm: 60 }).notes.join()).toContain('energetic')
    expect(applySwap(get('bp-jpop-bright'), { bpm: 90 }).notes.join()).toMatch(/driving.*energetic|energetic.*driving/)
    expect(applySwap(get('bp-enka'), { bpm: 150 }).notes.join()).toContain('ballad')
    // もう言い換えた言葉は、残っているとは言わない
    const piano = applySwap(get('bp-jpop-ballad'), { bpm: 150 })
    if (!/\bslow\b/i.test(`${styles(piano.entry)}${piano.entry.lyricTemplate}`)) expect(piano.notes.join()).not.toMatch(/（slow|、slow/)
  })

  it('同じ数字・範囲の外は、何も変えない', () => {
    const e = get('bp-citypop')
    for (const bpm of [110, 5, 999, 0]) expect(applySwap(e, { bpm }).entry).toBe(e)
  })
})

describe('声の差し替え', () => {
  it('タグ版・文章版・Vocal Gender がそろって変わる', () => {
    const { entry } = applySwap(get('bp-jpop-bright'), { voice: 'male' })
    expect(entry.prompt).toContain('clear male vocal')
    expect(styles(entry)).not.toMatch(/\bfemale\b/)
    expect(entry.settings?.vocalGender).toBe('male')
    expect(entry.vocal).toBe('male')
  })

  it('どの見本でも、逆の性別の言葉がどこにも残らない', () => {
    const left: string[] = []
    for (const e of BUILTIN_PROMPTS) for (const voice of ['female', 'male'] as const) {
      if (!swapVoices(e).includes(voice)) continue
      const { entry } = applySwap(e, { voice })
      const wrong = voice === 'male' ? /\b(?:female|soprano|wom[ae]n|girls?|she|her)\b/i : /\b(?:male|tenor|m[ae]n|boys?|he|his)\b/i
      for (const text of [entry.prompt, entry.styleLong, entry.lyricTemplate]) if (text && wrong.test(text)) left.push(`${e.id} ${voice}：${text}`)
    }
    expect(left).toEqual([])
    expect(applySwap(get('bp-fusion-symphonic-metal'), { voice: 'male' }).entry.lyricTemplate).toContain('soaring tenor')
  })

  it('自分で書いた文の、大文字や「男女で」も入れ替わる', () => {
    expect(setGender('Female vocals, rock', 'male')).toBe('Male vocals, rock')
    expect(setGender('rock, male and female duet vocals', 'female')).toBe('rock, female vocals')
    expect(setGender('jazz, tenor sax, male vocal', 'female')).toBe('jazz, tenor sax, female vocal')
  })

  it('男女で歌う形にできる', () => {
    const { entry } = applySwap(get('bp-jpop-ballad'), { voice: 'duet' })
    expect(entry.prompt).toContain('duet')
    expect(entry.lyricTemplate).toContain('[Verse 1: female vocal, piano only]')
    expect(entry.settings?.vocalGender).toBeUndefined()
  })

  it('歌なしにすると、骨組みからも歌の指示が消える', () => {
    const { entry } = applySwap(get('bp-jpop-ballad'), { voice: 'instrumental' })
    expect(entry.prompt).toContain('instrumental')
    expect(`${entry.prompt}${entry.lyricTemplate}`).not.toMatch(/vocal|voice/)
    expect(entry.exclude).toMatch(/vocals/)
    expect(entry.settings?.instrumental).toBe(true)
  })

  it('歌なしの見本に声を足せて、Exclude から vocals が消える', () => {
    const { entry } = applySwap(get('bp-lofi-study'), { voice: 'female' })
    expect(entry.prompt).toContain('female vocal')
    expect(styles(entry)).not.toMatch(/instrumental/i)
    expect(entry.exclude ?? '').not.toMatch(/vocals/)
  })

  it('ジャンルの singer-songwriter は、歌なしにしても消えない', () => {
    expect(applySwap(get('bp-trend-singer-songwriter'), { voice: 'instrumental' }).entry.prompt).toMatch(/^acoustic ballad/)
  })
})

describe('楽器の入れ替え', () => {
  it('飾りの言葉ごと入れ替わり、骨組みもそろう', () => {
    const { entry } = applySwap(get('bp-jpop-bright'), { instrument: { from: 'guitar', to: 'piano' } })
    expect(entry.prompt).toContain('grand piano and punchy drums')
    expect(styles(entry)).not.toMatch(/guitar/)
  })

  it('英語の動詞と a / an も、替えた楽器に合わせる', () => {
    const swap = (id: string, from: string, to: string) => {
      const { entry } = applySwap(get(id), { instrument: { from, to } })
      return `${entry.prompt}\n${entry.styleLong}\n${entry.lyricTemplate}`
    }
    expect(swap('bp-showa-kayo', 'strings', 'guitar')).toContain('[Pre-Chorus: electric guitar rises')
    expect(swap('bp-halloween-swing', 'strings', 'guitar')).toContain('Electric guitar tiptoes over')
    expect(swap('bp-fusion-symphonic-metal', 'guitar', 'piano')).toContain('then grand piano crashes in')
    // 単数 → 複数
    expect(swap('bp-fusion-jazz-bossa', 'piano', 'strings')).toContain('upright bass, strings answer in')
    expect(swap('bp-hikigatari-bright', 'guitar', 'strings')).toContain('Strings carry everything')
    // 並んだ主語は複数なので、そのまま
    expect(swap('bp-enka', 'trumpet', 'guitar')).toContain('and an electric guitar answer the')
    expect(swap('bp-ondo-matsuri', 'shamisen', 'piano')).toContain('shinobue flute and grand piano play')
  })

  it('入れ替えずに足すこともできる', () => {
    const { entry, changes } = applySwap(get('bp-fusion-phonk'), { instrument: { from: null, to: 'violin' } })
    expect(entry.prompt).toContain('violin')
    expect(changes).toHaveLength(1)
  })
})

describe('自分で書いたもの', () => {
  const own = (prompt: string) => fillFromPrompt(entryFromForm({ ...createEntryForm(), title: '自分の', prompt }))
  const bpm = (prompt: string, n = 90) => applySwap(own(prompt), { bpm: n }).entry.prompt

  it('BPM の書き方が違っても、数字が二重にならない', () => {
    expect(bpm('rock, 170bpm, raw vocals')).toBe('rock, 90 BPM, raw vocals')
    expect(bpm('rock, BPM 170')).toBe('rock, BPM 90')
    expect(bpm('BPM：170、切ない曲')).toBe('BPM：90、切ない曲')
    expect(bpm('切ないピアノ、70BPM')).toBe('切ないピアノ、90 BPM')
    expect(bpm('piano')).toBe('piano, 90 BPM')
  })

  it('文で書いたものには、文の形で足す', () => {
    const text = 'A dreamy synth pop song with airy vocals.'
    expect(bpm(text)).toBe(`${text} Around 90 BPM.`)
    expect(swapVoices(own(text))).toEqual(['female', 'male'])
    expect(applySwap(own(text), { voice: 'male' }).entry.prompt).toBe('A dreamy synth pop song with airy male vocals.')
    // synth pop はジャンルの名前。シンセという楽器とは数えない
    expect(swapSources(own(text))).toEqual([])
    expect(applySwap(own(text), { instrument: { from: null, to: 'violin' } }).entry.prompt).toBe(`${text} Solo violin carries the main melody.`)
  })

  it('日本語で書いたものは、声と楽器を替えられない（食い違う言葉を足さないため）', () => {
    const e = own('切ないピアノバラード、女性ボーカル')
    expect([...swapVoices(e), ...swapSources(e), ...swapTargets(e)]).toEqual([])
    expect(applySwap(e, { voice: 'male' }).entry).toBe(e)
  })
})

describe('全部の見本で壊れない', () => {
  it('どの見本を、どう替えても、文が崩れず・もとの見本は変わらない', () => {
    const before = JSON.stringify(BUILTIN_PROMPTS)
    const found: string[] = []
    for (const e of BUILTIN_PROMPTS) {
      const swaps: Swap[] = [60, 95, 120, 170].map((bpm) => ({ bpm }))
      for (const voice of swapVoices(e)) swaps.push({ voice }, { voice, bpm: 100 })
      for (const to of swapTargets(e)) {
        swaps.push({ instrument: { from: null, to: to.key } })
        for (const from of swapSources(e)) swaps.push({ instrument: { from: from.key, to: to.key } })
      }
      for (const swap of swaps) {
        const { entry, changes } = applySwap(e, swap)
        const bad = problems(entry)
        if (changes.length === 0 ? entry !== e : entry.prompt === e.prompt) bad.push('変えた・変えないが、知らせと合わない')
        if (swap.bpm && swap.bpm !== e.bpmNumber) {
          if (entry.bpm !== bpmToBand(swap.bpm)) bad.push('速さの区分が違う')
          const numbers = [...styles(entry).matchAll(/(\d+) BPM/g)].map((m) => Number(m[1]))
          if (numbers.length === 0 || numbers.some((n) => n !== swap.bpm)) bad.push(`BPM が残っている：${numbers.join()}`)
        }
        found.push(...bad.map((x) => `${e.id} ${JSON.stringify(swap)} ${x}`))
      }
    }
    expect(found).toEqual([])
    expect(JSON.stringify(BUILTIN_PROMPTS)).toBe(before)
  })

  it('保存するときの題名で、何を変えたか分かる', () => {
    const e = get('bp-jpop-bright')
    const { title } = describeSwap(e, applySwap(e, { bpm: 140, voice: 'male' }))
    expect(title).toContain(e.title)
    expect(title).toContain('140 BPM')
  })
})

describe('合わなくなった助言', () => {
  const tips = (e: PromptEntry) => [...e.successPoints, ...e.failurePoints, ...e.adjustments]
  const after = (id: string, swap: Swap) => tips(applySwap(get(id), swap).entry).join('\n')

  it('声を替えたら、性別の助言が残らない', () => {
    const left = BUILTIN_PROMPTS.flatMap((e) => swapVoices(e).flatMap((voice) =>
      tips(applySwap(e, { voice }).entry).filter((t) => /男性の声|女性の声|男性グループ|Vocal Gender/.test(t)).map((t) => `${e.id} ${voice}：${t}`)))
    expect(left).toEqual([])
  })

  it('歌なしにしたら、歌の助言が残らない', () => {
    expect(after('bp-trend-boombap', { voice: 'instrumental' })).not.toMatch(/Instrumental|ラップ|歌/)
    const left = BUILTIN_PROMPTS.filter((e) => swapVoices(e).includes('instrumental'))
      .flatMap((e) => tips(applySwap(e, { voice: 'instrumental' }).entry).filter((t) => /歌詞|歌う|ラップ|Instrumental/.test(t)).map((t) => `${e.id}：${t}`))
    expect(left).toEqual([])
  })

  it('もう無い楽器・もう過ぎた速さの助言が残らない', () => {
    expect(after('bp-fusion-country-pop', { instrument: { from: 'banjo', to: 'piano' } })).not.toMatch(/バンジョー|banjo/)
    expect(after('bp-chill-rnb', { bpm: 120 })).not.toContain('104 BPM に上げ')
    expect(after('bp-fusion-symphonic-metal', { voice: 'male' })).not.toContain('soprano')
    // 「90年代」の 90 は速さではない
    expect(after('bp-trend-boombap', { bpm: 100 })).toContain('90年代')
  })

  it('当てはまる助言は残る', () => {
    expect(after('bp-jpop-bright', { voice: 'male' })).toContain('1番のAメロからにぎやかだと')
    for (const e of BUILTIN_PROMPTS) expect(fitTips(e, e), e.id).toMatchObject({ successPoints: e.successPoints, failurePoints: e.failurePoints, adjustments: e.adjustments })
  })
})
