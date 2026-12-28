import { describe, expect, it } from 'vitest'

import { RELEASE_RULES } from '@/core/facts/release'
import { SUNO_FEATURES } from '@/core/facts/sunoFeatures'
import { analyze } from '../analyze'
import { TROUBLES } from '../fixRoutes'
import { readPrompt, readText } from '../read'
import { cleanInput, createEmptySaved, lastUndo } from '../saved'
import { findArtist } from '../sheet'
import { createEmptyInput, type ProducerInput } from '../types'

/** 公開前の見直しで見つかった不具合。同じことが二度と起きないように、見つかった入力のまま残す */

const make = (patch: Partial<ProducerInput>) => analyze({ ...createEmptyInput(), stage: 'make', ...patch })
const fix = (patch: Partial<ProducerInput>) => analyze({ ...createEmptyInput(), stage: 'fix', ...patch })
const step = (r: ReturnType<typeof analyze>, id: string) => r.steps.find((s) => s.id === id)

const PROSE = 'A warm city pop groove with clean guitar and Rhodes, sung by a soft female vocal. The chorus opens up with bright brass, around 104 BPM, nostalgic and hopeful.'

describe('曲の一部の話を、曲全体から外す音にしない', () => {
  it('文章の中の no drums / without piano は Exclude に入れず、そう伝える', () => {
    const { sheet } = make({ sunoPrompt: 'A smoky lo-fi jazz tune built around a dusty Rhodes and brushed drums. The verse starts with no drums, just Rhodes and voice. Bridge drops to only bass and voice without piano, then the full band returns.' })
    expect(sheet!.exclude).not.toMatch(/drums|piano|bass/)
    expect(sheet!.excludeNote).toContain('「no drums」')
    expect(sheet!.excludeNote).not.toContain('移しました')
  })

  it('without warning のような言い回しを、音と取り違えない', () => {
    const { sheet } = make({ sunoPrompt: 'A bright J-pop song. The intro has no bass. Drums enter without warning at the chorus. No long intro.' })
    expect(sheet!.exclude).not.toMatch(/bass|warning|intro/)
    expect(sheet!.excludeNote).not.toContain('warning')
  })

  it('感想の文は Exclude の材料にしない。外したいと書いたときだけ、スタイル欄からも外す', () => {
    const sunoPrompt = 'J-pop, hopeful, female vocals, 100 BPM, piano, drums'
    const sad = fix({ note: 'ドラムがない所が寂しい', sunoPrompt }).sheet!
    expect(sad.exclude).not.toContain('drums')
    expect(sad.style).toContain('drums')
    const away = fix({ note: 'ドラムをなしにしたい', sunoPrompt }).sheet!
    expect(away.exclude).toContain('drums')
    expect(away.style).not.toContain('drums')
    expect(away.styleNotes.join()).toContain('「drums」を外しました')
  })

  it('日本語でも、場所の決まった「なし」は曲全体に広げない', () => {
    for (const aim of ['イントロはドラムなしで始まるロック', 'イントロは、ドラムなし。ロックで']) {
      const { sheet } = make({ aim })
      expect(sheet!.exclude, aim).not.toContain('drums')
      expect(sheet!.excludeNote, aim).toContain('曲の一部だけの話')
    }
    expect(make({ aim: 'カフェで流すボサノバ。ドラムなし' }).sheet!.exclude).toContain('drums')
  })

  it('スタイル欄に残る音を、Exclude に入れて打ち消し合わせない', () => {
    const inputs = [
      'J-pop, deep bass, no bass, piano', 'soft pop without drums, piano', 'rock, punchy drums, no drums in the intro',
      'J-pop, piano, no drums', 'rock, clean guitar, no distorted guitar',
    ]
    for (const sunoPrompt of inputs) {
      const { style, exclude } = make({ sunoPrompt }).sheet!
      for (const t of exclude.split(', ').filter(Boolean)) {
        expect(style.toLowerCase().split(/, /), `${sunoPrompt} / ${t}`).not.toContain(t.toLowerCase())
      }
    }
    expect(make({ sunoPrompt: 'J-pop, piano, no drums' }).sheet!.exclude).toContain('drums')
    expect(make({ sunoPrompt: 'rock, clean guitar, no distorted guitar' }).sheet!.exclude).toContain('distorted guitar')
    // どちらとも決められないものは、消さずに残す
    expect(make({ sunoPrompt: 'J-pop, deep bass, no bass, piano' }).sheet!.style).toMatch(/deep bass.*no bass|no bass.*deep bass/)
    expect(make({ sunoPrompt: 'soft pop without drums, piano' }).sheet!.style).toContain('soft pop without drums')
  })
})

describe('反対の指定を、同居させない', () => {
  it('文章のプロンプトで声と BPM を選び直すと、文章の側が変わる', () => {
    const r = make({ sunoPrompt: PROSE, singer: 'male', quality: 'husky', bpm: '90' })
    expect(r.sheet!.style).not.toMatch(/female|104/)
    expect(r.sheet!.style).toMatch(/\bmale vocal/)
    expect(r.sheet!.style).toContain('around 90 BPM')
    expect(r.sheet!.styleNotes.join()).toContain('「female」を「male」に')
    expect(r.sheet!.styleNotes.join()).toContain('raspy husky')
    expect(step(r, 'style-mismatch')!.how.join()).toContain('「104 BPM」を「90 BPM」に')
  })

  it('安全に書き替えられないときは、足さずに、直す言葉を挙げる', () => {
    const her = 'A slow ballad with grand piano. She sings alone, a fragile female vocal, and her voice fades out. Around 70 BPM, then 140 BPM.'
    const r = make({ sunoPrompt: her, singer: 'male', bpm: '90' })
    expect(r.sheet!.style).toBe(her)
    expect(r.sheet!.styleNotes.join()).toContain('まだ直していません')
    expect(r.sheet!.styleNotes.join()).toContain('「70 BPM」「140 BPM」')
    expect(step(r, 'style-mismatch')!.how.join()).not.toContain('合わせてあります')
  })

  it('カンマ区切りでは、元の言葉を見せて入れ替える', () => {
    const { style, styleNotes } = make({ sunoPrompt: 'J-pop, soft female vocals, 104 BPM', singer: 'male', bpm: '90' }).sheet!
    expect(style).toMatch(/\bmale vocals/)
    expect(style).not.toMatch(/female|104/)
    expect(styleNotes.join()).toContain('soft female vocals')
  })

  it('性別だけ、または声の感じだけを選んでも、もとの声の言葉と食い違わない', () => {
    expect(make({ sunoPrompt: 'J-pop, rhythmic rap flow vocals', singer: 'female' }).sheet!.style).toMatch(/rap flow.*female|female.*rap flow/)
    const husky = make({ sunoPrompt: 'J-pop, female vocals', singer: 'female', quality: 'husky' })
    expect(husky.sheet!.style).toContain('raspy husky female vocals')
    expect(step(husky, 'style-mismatch')).toBeUndefined()
  })
})

describe('かっこのある英語を、壊さない', () => {
  const src = 'J-pop, female vocal (soft, airy, close-mic), electric guitar (clean, funky), 120 BPM, nostalgic'
  it('かっこの中では分けない', () => {
    const { style } = make({ sunoPrompt: src }).sheet!
    expect(style).toBe('J-pop, nostalgic, female vocal (soft, airy, close-mic), 120 BPM, electric guitar (clean, funky)')
  })

  it('かっこの数が合わないときは、並べ替えずに、書かれたまま出す', () => {
    const broken = 'J-pop, female vocal (soft, airy, 120 BPM, nostalgic, piano'
    const { style, styleNotes } = make({ sunoPrompt: broken }).sheet!
    expect(style).toBe(broken)
    expect(styleNotes.join()).toContain('かっこの数が合っていない')
  })

  it('日本語のプロンプトの、かっこで添えた声の感じも読む', () => {
    expect(readPrompt('ポップ、女性ボーカル（透明感のある、優しい）').tokens.map((t) => t.text)).toContain('clear expressive female vocals')
  })
})

describe('打ち消しを、逆に読まない', () => {
  it('「ではなく」「じゃなくて」「使わない」', () => {
    const r = make({ aim: '女性ボーカルではなく男性ボーカルで、バラードじゃなくてロックがいい' })
    expect(r.sheet!.style).toMatch(/^rock/)
    expect(r.sheet!.style).toMatch(/\bmale vocals/)
    expect(r.sheet!.style).not.toMatch(/female|ballad/)
    const no = make({ aim: '明るいポップス。男性ボーカルは使わない' })
    expect(no.sheet!.style).not.toMatch(/vocals/)
    expect(no.choices.find((c) => c.field === 'singer')!.options.map((o) => o.value).join()).not.toMatch(/(^|,)(male|duet):/)
  })

  it('いろいろな打ち消し方', () => {
    expect(readText('ハスキーじゃない女性の声').voice).toMatchObject({ singer: 'female', quality: null })
    expect(readText('バラードより激しいロック').genres.map((g) => g.tag)).toEqual(['rock'])
    expect(readText('バラードより激しいロック').unwanted).toEqual([])
    expect(readText('切ない感じではなく、明るい曲').moods.map((m) => m.id)).toEqual(['uplifting'])
    expect(readText('暗い曲は避けたい。明るい曲がいい').moods.map((m) => m.id)).toEqual(['uplifting'])
    expect(readText('ピアノは使わずギターで').instruments).toEqual(['guitar'])
  })

  it('「無いと困る」「だけではない」を、打ち消しと読まない', () => {
    expect(readText('ピアノがないと寂しい').unwanted).toEqual([])
    expect(readText('ロックじゃないと嫌').genres.map((g) => g.tag)).toEqual(['rock'])
    expect(readText('切ないだけでなく明るい').moods.map((m) => m.id)).toEqual(['melancholic', 'uplifting'])
  })
})

describe('書いたことを、黙って捨てない', () => {
  it('気になることの一部だけ読めたとき、残りを手順に出す', () => {
    const r = fix({ note: '声がこもる。あと子どもっぽく聞こえる。ドラムが前に出すぎ' })
    expect(r.steps.map((s) => s.id).slice(0, 3)).toEqual(['trouble-muffled', 'trouble-balance', 'note-unmatched'])
    expect(step(r, 'note-unmatched')!.title).toContain('子どもっぽく聞こえる')
  })

  it('日本語のプロンプトの、英語にできなかった所と、人の名前らしい所を知らせる', () => {
    const r = make({ sunoPrompt: '太鼓と笛が鳴り響くお祭りロック、米津玄師風の男性ボーカル、サビは大合唱、BPM150' })
    // 笛とお祭りは英語にできるようになり、「サビは大合唱」は見出しの指示に回るようになった
    expect(r.sheet!.untranslated).toEqual([])
    expect(r.sheet!.style).toContain('festive')
    expect(r.sheet!.cues.map((c) => c.line)).toEqual(['[Chorus | big singalong vocals]'])
    expect(step(r, 'suno-artist-name')!.title).toContain('米津玄師風')
    expect(r.sheet!.style).toContain('male vocals')
    // 読めない言葉は、今までどおり知らせる
    expect(make({ sunoPrompt: 'ロック、提灯、男性ボーカル' }).sheet!.untranslated).toEqual(['提灯'])
  })

  it('「和風」「80年代風」を、人の名前と読まない', () => {
    for (const p of ['和風ロック、女性ボーカル', '80年代風のポップス', '昭和風のバラード', 'アニメ風のロック']) {
      expect(readPrompt(p).likes, p).toEqual([])
    }
    expect(readPrompt('80年代風のポップス').tokens.map((t) => t.text)).toContain('80s retro style')
    expect(readPrompt('Adoみたいなロック').likes).toEqual(['Ado風'])
  })

  it('「くわしく伝える」に書いたジャンルを優先し、食い違いを知らせる', () => {
    const r = make({ genre: 'ジャズ', sunoPrompt: 'J-rock, energetic, male vocals, 150 BPM, electric guitar' })
    expect(r.reading.find((x) => x.label === 'ジャンル')!.value).toBe('ジャズ')
    expect(r.sheet!.style).toMatch(/^jazz/)
    expect(r.sheet!.style).not.toContain('J-rock')
    expect(step(r, 'style-mismatch')!.why).toContain('J-ROCK')
    const prose = make({ genre: 'ジャズ', sunoPrompt: PROSE })
    expect(prose.sheet!.style).toBe(PROSE)
    expect(prose.sheet!.styleNotes.join()).toContain('「city pop」を、「jazz」に')
  })

  it('欄が大きなくくりのときは、プロンプトの細かいジャンルを消さない', () => {
    for (const [genre, tag] of [['ポップ', 'city pop'], ['ロック', 'punk rock'], ['ポップ', 'J-pop'], ['シティポップ', 'city pop']]) {
      const r = make({ genre, sunoPrompt: `${tag}, nostalgic, female vocals, 104 BPM, piano` })
      expect(r.sheet!.style, `${genre}/${tag}`).toMatch(new RegExp(`^${tag}`))
      expect(step(r, 'style-mismatch')).toBeUndefined()
    }
  })

  it('欄に書いた雰囲気も優先する', () => {
    const r = make({ mood: '激しい', sunoPrompt: 'J-pop, chill, female vocals, 100 BPM, piano' })
    expect(r.sheet!.style).toContain('energetic')
    expect(r.sheet!.style).not.toContain('chill')
    expect(step(r, 'style-mismatch')!.why).toContain('雰囲気')
    expect(make({ mood: '激しい', sunoPrompt: 'J-pop, hopeful, female vocals, 100 BPM' }).sheet!.style).toContain('energetic')
  })
})

describe('「雰囲気が違う」を直すとき', () => {
  it('近い言葉でも、狙いの言葉に入れ替える', () => {
    const angry = fix({ troubles: ['vibe'], aim: 'もっと激しくしたい', sunoPrompt: 'J-pop, hopeful, female vocals, 100 BPM, piano' }).sheet!
    expect(angry.style).toBe('J-pop, energetic, female vocals, 100 BPM, piano')
    const sad = fix({ troubles: ['vibe'], aim: '切なくしたい', sunoPrompt: 'J-pop, nostalgic, female vocals, 100 BPM, piano' }).sheet!
    expect(sad.style).toContain('melancholic')
    expect(sad.style).not.toContain('nostalgic')
  })

  it('文章のときは、どの言葉を替えるかを挙げる', () => {
    const r = fix({ troubles: ['vibe'], aim: 'もっと激しくしたい', sunoPrompt: PROSE })
    for (const text of [r.sheet!.styleNotes.join(), step(r, 'trouble-vibe')!.notes!.join()]) {
      expect(text).toContain('「nostalgic」「hopeful」を、「energetic」に')
    }
    expect(r.sheet!.styleNotes.join()).not.toContain('そのままです')
  })
})

describe('歌なしの曲', () => {
  it('歌詞欄を用意していないのに「歌詞欄に用意しました」と言わない', () => {
    const all = TROUBLES.map((t) => t.id)
    for (const stage of ['make', 'fix'] as const) {
      const r = analyze({ ...createEmptyInput(), stage, aim: 'ゲームのボス戦の曲。インスト', troubles: all })
      expect(r.sheet?.lyrics ?? '').toBe('')
      expect(r.sheet?.cues ?? []).toEqual([])
      const text = JSON.stringify(r.steps.map((s) => [s.how, s.fallback]))
      expect(text, stage).not.toMatch(/「歌詞欄」|\[Pre-Chorus|\[Bridge/)
    }
  })

  it('困りごとだけで始めた人にも、「歌詞欄」と言うなら指示を出す', () => {
    const r = fix({ troubles: ['weak-chorus'] })
    expect(JSON.stringify(r.steps[0])).toContain('「歌詞欄」')
    expect(r.sheet!.cues.length).toBeGreaterThan(0)
    // 曲のことが分からないのに、貼ると元が消えるスタイル欄は出さない
    expect(r.sheet!.style).toBe('')
  })
})

describe('「下に用意しました」と言うときは、本当に用意してある', () => {
  const prompts = ['', 'J-pop, hopeful, female vocals, 100 BPM', PROSE, `${'long words '.repeat(100)}, J-pop, chill`]
  it.each(['make', 'fix', 'release'] as const)('%s', (stage) => {
    for (const sunoPrompt of prompts) {
      for (const aim of ['切ない曲', 'インストの曲', '']) {
        const r = analyze({ ...createEmptyInput(), stage, aim, sunoPrompt, destinations: ['youtube'], troubles: TROUBLES.map((t) => t.id) })
        for (const s of r.steps) {
          const text = [...s.how, ...(s.fallback?.how ?? [])].join('')
          if (/下の「歌詞欄」/.test(text)) expect(r.sheet!.cues.length + r.sheet!.lyrics.length, `${stage} ${s.id}`).toBeGreaterThan(0)
          if (/下の「スタイル欄」(に|では|は|には)/.test(text) && s.target === 'style') expect(r.sheet!.style, `${stage} ${s.id}`).not.toBe('')
        }
      }
    }
  })
})

describe('Suno の機能の事実', () => {
  it('料金表のとおりのプランになっている', () => {
    expect(SUNO_FEATURES.extend.plans).toBe('all')
    expect(SUNO_FEATURES.cover.plans).toBe('all')
    expect(SUNO_FEATURES.personas.plans).toBe('paid')
    const free = fix({ plan: 'free', troubles: ['voice-changes', 'vibe'] })
    expect(step(free, 'trouble-voice-changes')!.how.join()).not.toContain('Personas')
    expect(step(free, 'trouble-vibe')!.notes!.join()).not.toContain('プランによって')
  })

  it('機能を使う手順には、公式の説明と確認日が付く', () => {
    const r = fix({ troubles: TROUBLES.map((t) => t.id) })
    for (const t of TROUBLES) {
      const s = step(r, `trouble-${t.id}`)!
      if (!s.how.join('').match(new RegExp(Object.values(SUNO_FEATURES).map((f) => f.name.replace('.', '\\.')).join('|')))) continue
      expect(s.sources!.length, t.id).toBeGreaterThan(0)
      expect(s.asOf, t.id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it('出どころで確かめられない数字を書かない', () => {
    expect(JSON.stringify(TROUBLES)).not.toMatch(/\d+ms|Flex/)
  })
})

describe('公開のルールの言い方', () => {
  const rule = (id: string) => RELEASE_RULES.find((r) => r.id === id)!
  it('進んでいる途中の変更を、終わったことのように書かない', () => {
    expect(rule('youtube-revenue').text).toContain('始まっています')
    expect(rule('youtube-revenue').text).not.toContain('入らなくなりました')
    expect(rule('youtube-revenue').moreUrl).toContain('distrokid.com')
  })
  it('大きい音源のときの目安も書く', () => {
    expect(rule('spotify-loudness').text).toContain('-2 dBTP')
  })
})

describe('歌手の名前', () => {
  it('文章に名前が残っていることを、スタイル欄の横で知らせる', () => {
    const { sheet } = make({ sunoPrompt: 'A bright anime rock song in the style of Taylor Swift. Fast drums and a powerful female vocal around 170 BPM, energetic.' })
    expect(sheet!.styleNotes.join()).toContain('「in the style of Taylor Swift」が残っています')
  })
  it('ジャンルや国の言葉を、人の名前と読まない', () => {
    for (const t of ['in the style of Japanese city pop', 'inspired by Celtic folk', 'sounds like J-pop']) expect(findArtist(t), t).toBe('')
  })
  it('名前だけを外し、同じかたまりの言葉は残す', () => {
    expect(make({ sunoPrompt: 'anime rock in the style of Taylor Swift, 170 BPM' }).sheet!.style).toContain('anime rock')
  })
})

describe('置き換える前の文に戻す', () => {
  const form = cleanInput({ sunoPrompt: 'あと' })
  it('画面を離れても戻せる。本人が書き直したあとは、上書きしない', () => {
    const undo = [{ field: 'sunoPrompt' as const, value: 'もと', applied: 'あと' }]
    expect(lastUndo(JSON.parse(JSON.stringify(undo)), form)?.value).toBe('もと')
    expect(lastUndo(undo, { ...form, sunoPrompt: '自分で直した' })).toBeNull()
  })
  it('古い下書きや壊れた値でも、落ちない', () => {
    for (const bad of [undefined, null, 'x', [null, 3, { field: 'title', value: '', applied: 'あと' }]]) expect(lastUndo(bad, form)).toBeNull()
    expect(createEmptySaved().undo).toEqual([])
  })
})
