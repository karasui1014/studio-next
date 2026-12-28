import { describe, expect, it, vi } from 'vitest'
import { VIDEO_MODELS } from '@/core/facts/video'

import { makeGenerationsText, resultToMarkdown, shotsToCsv } from '../export'
import { extractSong } from '../extract'
import { expandConcept, generateConcepts, generateResult, readSong, refreshDetail, rerollShot } from '../generate'
import { MOTIFS } from '../motifs'
import {
  createEmptyInput, parseDurationSec, validateConcepts, validatePlanDetail,
  type MvConcept, type MvIdeaInput, type MvPlanDetail, type MvPlanMode,
} from '../types'
import { SONGS } from './songs'

// 何百通りもの企画を続けて作る試験。計算は2秒ほどだが、機械が混んでいると5秒を超えて止まるので、待つ時間だけ長くする
vi.setConfig({ testTimeout: 30_000 })

const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}

const base = (o: Partial<MvIdeaInput> = {}): MvIdeaInput => ({
  ...createEmptyInput(), title: '無題', description: '港町の灯台で、孫が祖母を思い出す曲', genre: 'バラード',
  mood: '切ない', durationText: '3:30', media: 'YouTube', mode: 'ai-video', ...o,
})
const plan = (input: MvIdeaInput, i = 0): MvPlanDetail =>
  expandConcept(input, CONTEXT, generateConcepts(input, CONTEXT).concepts[i])
const conceptText = (c: MvConcept) =>
  [c.conceptTitle, c.oneLiner, c.world, c.opening3s, c.chorusHighlight, c.ending].join('\n')
const isHuman = (d: MvPlanDetail, i: number) => ['human', 'animal'].includes(d.shots[i].subject ?? '')
const MODES: MvPlanMode[] = ['youtube', 'shorts', 'story', 'ai-video', 'still-image', 'lyric-video', 'low-budget']

/** id はそのつど作るので、比べる前に外す */
function withoutIds<T>(value: T): unknown {
  return JSON.parse(JSON.stringify(value, (key, v) => (key === 'id' || key === 'selectedConceptId' ? undefined : v)))
}

describe('曲が違えば、企画も違う', () => {
  it('12曲の3案は、曲名と感情を伏せても、全部ちがう', () => {
    const seen = new Map<string, string>()
    for (const song of SONGS) {
      const { concepts } = generateConcepts(song, CONTEXT)
      expect(validateConcepts(concepts)).toEqual([])
      // 同じ曲の3案は、方向性がそれぞれちがう
      expect(new Set(concepts.map((c) => c.deviceId)).size).toBe(3)
      for (const c of concepts) {
        const masked = conceptText(c).replaceAll(song.title, '◯').replace(/[ぁ-んァ-ヶ一-龯]+さの(理由|見え方)/g, '')
        for (const part of ['oneLiner', 'opening3s', 'chorusHighlight'] as const) {
          expect(c[part].length, `${song.title} ${part}`).toBeGreaterThan(12)
        }
        expect(seen.get(masked), `${song.title}「${c.conceptTitle}」`).toBeUndefined()
        seen.set(masked, song.title)
      }
    }
    expect(seen.size).toBe(36)
  })

  it('12曲とも、曲にしか無い言葉が3案の全部に入る', () => {
    const own = ['灯台', '屋上', '喫茶店', '部屋', '未来都市', '駅', 'ねこ', 'ピエロ', '首都高', '温室|花', '宇宙人', '夏祭り']
    SONGS.forEach((song, i) => {
      for (const c of generateConcepts(song, CONTEXT).concepts) {
        expect(conceptText(c), `${song.title}「${c.conceptTitle}」`).toMatch(new RegExp(own[i]))
      }
    })
  })

  it('説明だけを変えると、3案とショットが変わる', () => {
    const a = base({ description: '深夜のコンビニで、ふたりがアイスを分ける曲' })
    const b = base({ description: '砂漠を旅する少年が、ラクダと星を見る曲' })
    const ca = generateConcepts(a, CONTEXT).concepts.map(conceptText)
    const cb = generateConcepts(b, CONTEXT).concepts.map(conceptText)
    for (const text of ca) expect(cb).not.toContain(text)
    const scenes = new Set(plan(a).shots.map((s) => s.scene))
    const shared = plan(b).shots.filter((s) => scenes.has(s.scene)).length
    expect(shared / plan(b).shots.length).toBeLessThan(0.35)
  })

  it('同じ入力と同じ番号なら、id のほかは同じ。番号を変えると別の3案になる', () => {
    for (const song of SONGS.slice(0, 4)) {
      const run = (seed: number) => {
        const input = { ...song, seed }
        const result = generateResult(input, CONTEXT)
        return { result: withoutIds(result), detail: withoutIds(expandConcept(input, CONTEXT, result.concepts[0])), titles: result.concepts.map(conceptText) }
      }
      expect(run(0)).toEqual(run(0))
      const first = run(0).titles
      expect(run(1).titles.every((t) => !first.includes(t)), song.title).toBe(true)
    }
  })
})

describe('曲から拾う', () => {
  it('辞書は250語より多く、同じ言葉が2回出てこない', () => {
    expect(MOTIFS.length).toBeGreaterThanOrEqual(250)
    expect(new Set(MOTIFS.map((m) => m.id)).size).toBe(MOTIFS.length)
    const keys = MOTIFS.flatMap((m) => m.keys)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('場所・小道具・人物と、その根拠の語を返す', () => {
    const read = readSong(SONGS[0])
    const lighthouse = read.found.find((f) => f.kind === 'place')
    expect(lighthouse).toMatchObject({ label: '港町の灯台', word: '灯台', sourceLabel: '曲の説明' })
    expect(read.found.some((f) => f.kind === 'who' && f.label.includes('祖母'))).toBe(true)
  })

  it('入力した登場人物・舞台・色を、曲から拾ったものより優先する', () => {
    const input = base({ characters: '銀髪の少女', stage: '空中庭園', colorMood: 'エメラルドと金' })
    const detail = plan(input)
    expect(detail.consistency.characters).toBe('銀髪の少女')
    expect(detail.stage).toContain('空中庭園')
    expect(detail.consistency.colors).toContain('エメラルドと金')
    for (const c of generateConcepts(input, CONTEXT).concepts) expect(conceptText(c)).toContain('空中庭園')
  })

  it('拾えなかったときは、仮に組んだことを正直に返す', () => {
    const result = generateResult(base({ description: 'いい感じの曲', mood: '明るい' }), CONTEXT)
    expect(result.found).toEqual([])
    expect(result.missing?.join('')).toContain('拾えませんでした')
  })

  it('「切なくない」のような打ち消しを、切ない曲と読まない', () => {
    const ex = extractSong(base({ mood: '切なくない、楽しい' }))
    expect(ex.moods[0].ja).toContain('楽し')
  })

  it('札から外したものと、避けたい表現は、使わない', () => {
    const off = generateConcepts(base({ motifOff: ['lighthouse'] }), CONTEXT).concepts
    for (const c of off) expect(conceptText(c)).not.toContain('灯台')
    const detail = plan(base({ description: '雨の夜、傘をさして歩く男', avoid: '傘' }))
    expect(detail.shots.some((s) => s.scene.includes('傘'))).toBe(false)
  })
})

describe('どんな入力でも止まらない', () => {
  it('辞書の言葉を機械的に組み合わせた240通りで、企画とショットが壊れない', () => {
    const words = (kind: string) => MOTIFS.filter((m) => m.kind === kind).map((m) => m.keys[0])
    const [places, props, people, acts, times] = ['place', 'prop', 'who', 'act', 'time'].map(words)
    const genres = ['ロック', 'バラード', 'EDM', '童謡', '演歌', '謎のジャンル']
    const moods = ['切ない', '楽しい', '怒り', '不思議', 'むずがゆい']
    for (let i = 0; i < 240; i++) {
      const at = (list: string[], n: number) => list[(i * n + n) % list.length]
      const input = base({
        title: at(props, 7),
        description: i % 6 === 0 ? at(props, 3) : `${at(times, 5)}の${at(places, 11)}で、${at(people, 13)}が${at(props, 17)}と${at(acts, 19)}曲`,
        genre: at(genres, 1), mood: at(moods, 3), mode: MODES[i % MODES.length], seed: i % 5,
        durationText: ['0:20', '1:30', '3分半', '5:10', '9:59'][i % 5],
        bpm: i % 3 === 0 ? String(60 + i) : '', avoid: i % 4 === 0 ? `${at(props, 2)}、${at(places, 3)}` : '',
      })
      const { concepts } = generateConcepts(input, CONTEXT)
      expect(validateConcepts(concepts), input.description).toEqual([])
      const d = expandConcept(input, CONTEXT, concepts[i % 3])
      expect(validatePlanDetail(d), input.description).toEqual([])
      expect(JSON.stringify([concepts, d])).not.toMatch(/undefined|NaN|\[object/)
    }
  })
})

describe('カットの組み立て', () => {
  it('どの作り方でも、人物のカットが2本続かず、同じ構図・同じカメラも続かない', () => {
    for (const song of SONGS) {
      for (const mode of MODES) {
        const input = { ...song, mode }
        for (let i = 0; i < 3; i++) {
          const d = plan(input, i)
          const name = `${song.title} ${mode} ${d.conceptTitle}`
          expect(validatePlanDetail(d), name).toEqual([])
          for (let n = 1; n < d.shots.length; n++) {
            expect(isHuman(d, n) && isHuman(d, n - 1), `${name} S${n + 1} 人物`).toBe(false)
            expect(d.shots[n].composition === d.shots[n - 1].composition, `${name} S${n + 1} 構図`).toBe(false)
            expect(d.shots[n].cameraMove === d.shots[n - 1].cameraMove, `${name} S${n + 1} カメラ`).toBe(false)
          }
        }
      }
    }
  })

  it('サビのカットは短く、静かな所は長い', () => {
    const d = plan(base({ bpm: '72' }))
    const average = (re: RegExp) => {
      const list = d.shots.filter((s) => re.test(s.block ?? ''))
      return list.reduce((sum, s) => sum + s.endSec - s.startSec, 0) / list.length
    }
    expect(average(/サビ/)).toBeLessThan(average(/Aメロ/))
  })

  it('冒頭と最後は、同じ構図・同じ場所でそろえる', () => {
    for (const song of SONGS) {
      const d = plan(song)
      expect(d.shots[d.shots.length - 1].composition, song.title).toBe(d.shots[0].composition)
    }
  })

  it('壊れた日本語が出ない', () => {
    const bad = /1名|undefined|null|NaN|\[object|がが|をを|にに|のの|、、|。。|、。|。、|が、「|たた、|（）|「」/
    for (const song of SONGS) {
      for (const mode of MODES) {
        const input = { ...song, mode }
        const { concepts } = generateConcepts(input, CONTEXT)
        for (const c of concepts) {
          expect(conceptText(c), song.title).not.toMatch(bad)
          const d = expandConcept(input, CONTEXT, c)
          for (const s of d.shots) {
            expect(s.scene, song.title).not.toMatch(bad)
            // 1つの文に「〜が、」の主語が2つ並ばない
            expect((s.scene.match(/が、/g) ?? []).length, s.scene).toBeLessThanOrEqual(1)
          }
        }
      }
    }
  })
})

describe('動画AIにわたす形', () => {
  const models = ['', ...VIDEO_MODELS.map((m) => m.id)]

  it('どのモデルでも、時刻は整数・すき間なし・モデルの長さの範囲', () => {
    for (const videoModelId of models) {
      const input = base({ videoModelId })
      const d = plan(input)
      const model = VIDEO_MODELS.find((m) => m.id === videoModelId)
      const gens = d.generations ?? []
      expect(gens.length).toBeGreaterThan(0)
      for (const g of gens) {
        expect(Number.isInteger(g.lengthSec)).toBe(true)
        expect(g.lengthSec, `${videoModelId} 生成${g.no}`).toBeLessThanOrEqual(model?.maxSec ?? 15)
        expect(g.lengthSec).toBeGreaterThanOrEqual(model?.minSec ?? 1)
        const marks = [...g.prompt.matchAll(/^(\d+)–(\d+)s:/gm)].map((m) => [Number(m[1]), Number(m[2])])
        expect(marks).toHaveLength(g.shotNos.length)
        expect(marks[0][0]).toBe(0)
        marks.forEach(([from, to], i) => {
          expect(to).toBeGreaterThan(from)
          if (i > 0) expect(from).toBe(marks[i - 1][1])
        })
        expect(marks[marks.length - 1][1]).toBe(g.lengthSec)
      }
      // どのカットも、ちょうど1回だけ使う
      expect(gens.flatMap((g) => g.shotNos).sort((a, b) => a - b)).toEqual(d.shots.map((s) => s.no))
      for (let i = 1; i < d.shots.length; i++) expect(d.shots[i].startSec).toBe(d.shots[i - 1].endSec)
    }
  })

  it('動画用は動きだけにして、画像の見た目を言い直さない', () => {
    for (const s of plan(SONGS[0]).shots) {
      expect(s.videoPrompt).toMatch(/^Motion: .+Camera: .+Ending: /)
      expect(s.videoPrompt).not.toMatch(/Style:|Color:|Light:|Setting:/)
      expect(s.imagePrompt).not.toMatch(/Camera:|dolly|handheld/)
      expect(s.imagePromptJa).toBeTruthy()
      expect(s.videoPromptJa).toBeTruthy()
    }
  })

  it('英語のプロンプトに残る日本語は、引用した呼び名だけ', () => {
    for (const song of SONGS) {
      for (const s of plan(song).shots) {
        expect(s.imagePrompt.replace(/“[^”]*”/g, ''), song.title).not.toMatch(/[ぁ-んァ-ヶ一-龯]/)
      }
    }
  })

  it('歌うカットは、曲の音声を渡すまとまりとして分ける', () => {
    const d = plan(SONGS[1])
    const sing = (d.generations ?? []).filter((g) => g.singing)
    expect(sing.length).toBeGreaterThan(0)
    expect(makeGenerationsText(d)).toContain('この区間を切り出して')
  })

  it('抽象型には、人物の一貫性の言葉が入らない', () => {
    const input = { ...SONGS[9] }
    const abstract = generateConcepts(input, CONTEXT).concepts.find((c) => c.approach === 'abstract')
    expect(abstract).toBeDefined()
    if (!abstract) return
    const d = expandConcept(input, CONTEXT, abstract)
    for (const s of d.shots) expect(`${s.imagePrompt} ${s.videoPrompt}`).not.toMatch(/consistent character|Character:/i)
  })

  it('舞台に書いた固有名詞が、どのプロンプトにも残らない', () => {
    const d = plan(base({ stage: '新海誠風の屋上', characters: 'YOASOBI風の少女' }))
    const all = JSON.stringify(d)
    expect(all).not.toContain('新海')
    expect(all).not.toContain('YOASOBI')
    expect(d.stage).toContain('屋上')
  })
})

describe('長さと歌詞', () => {
  it.each([
    ['3:30', 210], ['3：30', 210], ['3分半', 210], ['3分30秒', 210], ['3m30s', 210], ['約3分', 180], ['210秒', 210], ['210', 210],
  ])('「%s」を %d 秒と読む', (text, sec) => {
    expect(parseDurationSec(text)).toBe(sec)
  })

  const LYRICS = [
    '[Verse 1]', '港の風が窓をたたく', '古い手紙をひらいた', '[Chorus]', '灯火よ消えないで', '帰る場所を照らして',
    '[Verse 2]', '白い傘がひとつゆれる', '[Chorus]', '灯火よ消えないで', '帰る場所を照らして',
  ].join('\n')

  it('歌詞の印から構成を作り、サビの歌詞をサビのカットに入れる', () => {
    const d = plan(base({ mode: 'lyric-video', lyrics: LYRICS }))
    const blocks = d.shots.filter((s) => s.lyricText?.includes('灯火よ')).map((s) => s.block)
    expect(blocks.length).toBeGreaterThanOrEqual(2)
    for (const b of blocks) expect(b).toContain('サビ')
    expect(d.timeline.filter((b) => b.label.includes('サビ'))).toHaveLength(2)
  })

  it.each([
    ['LRC', '[00:12.00]港の風が窓をたたく\n[00:40.00]灯火よ消えないで\n[00:47.00]帰る場所を照らして'],
    ['SRT', '1\n00:00:12,000 --> 00:00:18,000\n港の風が窓をたたく\n\n2\n00:00:40,000 --> 00:00:46,000\n灯火よ消えないで\n\n3\n00:00:47,000 --> 00:00:52,000\n帰る場所を照らして'],
  ])('%s の時刻に合わせて歌詞を割り付ける', (_, timedLyrics) => {
    const d = plan(base({ timedLyrics, durationText: '1:20' }))
    const at = d.shots.find((s) => s.lyricText?.includes('灯火よ'))
    expect(at).toBeDefined()
    if (!at) return
    expect(at.startSec).toBeLessThanOrEqual(40)
    expect(at.endSec).toBeGreaterThan(40)
  })
})

describe('直したあとの作り直し', () => {
  it('場面を日本語で書き直すと、古い英語が残らない', () => {
    const d = plan(SONGS[0])
    const shots = d.shots.map((s, i) => (i === 0 ? { ...s, scene: '青い灯台の前に、白い犬がいる' } : s))
    const next = refreshDetail(d, { shots })
    expect(next.shots[0].imagePrompt).toContain('青い灯台の前に、白い犬がいる')
    expect(next.shots[0].imagePrompt).not.toBe(d.shots[0].imagePrompt)
    expect(next.generations?.[0].promptJa).toContain('青い灯台の前に、白い犬がいる')
  })

  it('モデルを変えると、まとめ方だけが変わる', () => {
    const d = plan(SONGS[0])
    const long = refreshDetail(d, { modelId: 'kling-4.5-preview' })
    expect((long.generations ?? []).length).toBeLessThan((d.generations ?? []).length)
    expect(long.shots.map((s) => s.scene)).toEqual(d.shots.map((s) => s.scene))
  })

  it('1カットだけ別の案にしても、となりと構図・カメラが重ならない', () => {
    const { concepts } = generateConcepts(SONGS[0], CONTEXT)
    const d = expandConcept(SONGS[0], CONTEXT, concepts[0])
    for (const n of [3, 8, 14]) {
      const next = rerollShot(SONGS[0], d, concepts[0], d.shots[n].id, 1)
      expect(next.shots[n].scene).not.toBe(d.shots[n].scene)
      expect(next.shots[n].startSec).toBe(d.shots[n].startSec)
      expect(next.shots[n].composition).not.toBe(next.shots[n - 1].composition)
      expect(next.shots[n].composition).not.toBe(next.shots[n + 1].composition)
      expect(isHuman(next, n) && (isHuman(next, n - 1) || isHuman(next, n + 1))).toBe(false)
    }
  })
})

describe('書き出し', () => {
  it('空の項目を書かず、まとめて作る指示と日本語版を入れる', () => {
    const result = generateResult(SONGS[0], CONTEXT)
    const detail = expandConcept(SONGS[0], CONTEXT, result.concepts[0])
    const md = resultToMarkdown(SONGS[0], { ...result, detail }, { songTitle: '灯火', createdAt: '2026-12-28', providerName: '端末内' })
    expect(md).not.toMatch(/^- [^:]+: *$/m)
    expect(md).toContain('まとめて作る')
    expect(md).toContain('日本語: ')
    expect(md).toContain('@Image 1')
  })

  it('CSVは前の17列の順番を変えず、右に足す', () => {
    const header = shotsToCsv(plan(SONGS[0]).shots).slice(1).split('\r\n')[0].split(',')
    expect(header.slice(0, 5)).toEqual(['ショット番号', '区間', '開始時間', '終了時間', '秒数'])
    expect(header[16]).toBe('編集メモ')
    expect(header[17]).toBe('レンズ')
  })
})
