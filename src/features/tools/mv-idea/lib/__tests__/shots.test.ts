import { describe, expect, it } from 'vitest'

import { castOf, castOfShot, readCast, setShotSeconds, setShotText, splitShot, tooLong } from '../edit'
import { editPlan, expandConcept, generateConcepts, generateResult } from '../generate'
import { buildKit, suits, fallbackFound } from '../songKit'
import { createEmptyInput, type MvIdeaInput } from '../types'
import { SONGS } from './songs'

/** 見直しで見つかった「カットの食い違い」。場所に合わない小物・同じ演技のくり返し・手直しの取り残し */
const CONTEXT = {
  songTitle: '', sunoPrompt: '', latestMvPrompt: '', existingMvPromptCount: 0,
  youtubeUrl: '', youtubeTitle: '', youtubeDescription: '', youtubeTags: '', historyCount: 0,
}
const song = (description: string, o: Partial<MvIdeaInput> = {}): MvIdeaInput =>
  ({ ...createEmptyInput(), description, durationText: '3:00', mode: 'ai-video', ...o })
const plans = (input: MvIdeaInput) => generateConcepts(input, CONTEXT).concepts.map((concept) => ({ concept, detail: expandConcept(input, CONTEXT, concept) }))
const DESCRIPTIONS = [
  '転勤で遠くへ行く恋人に、駅のホームで渡せなかった手紙の歌',
  '満月の夜、竹林で女侍がかつての師匠と刀を交える和風ロック',
  '川の土手で仮面の男が笑う', '残業中のOLがオフィスで母に電話する', '砂浜で少年がラジオを聴く',
]

describe('場所に合わない小物を映さない', () => {
  it('駅のホームに机、竹林に窓、のような取り合わせが無い', () => {
    for (const d of DESCRIPTIONS) {
      for (const { detail } of plans(song(d))) {
        for (const s of detail.shots) {
          if (/駅のホーム|竹林|川の土手|砂浜|海/.test(s.background)) expect(s.scene, `${d} ${s.background}`).not.toMatch(/机|テーブル|鏡台|玄関|台所|引き出し|時計の針/)
          if (s.background.includes('竹林')) expect(s.scene).not.toMatch(/ビル|信号|街の線/)
          if (/オフィス/.test(s.background)) expect(s.scene).not.toMatch(/台所|土手|水たまり/)
        }
      }
    }
  })
  it('夜の森に机の灯りや昼の光を頼まない', () => {
    for (const [d, mood] of [['森で少女が歌う', '静か'], ['満月の夜、竹林で女侍が笑う', '楽しい'], ['夜の海で少年が待つ', '懐かしい']]) {
      for (const { detail } of plans(song(d, { mood }))) {
        for (const s of detail.shots) if (/森|竹林|海/.test(s.background)) expect(s.light, `${d} ${s.background}`).not.toMatch(/机|窓|街灯|昼の光|夕方/)
      }
    }
  })
  it('辞書に無い場所は、名前の終わりで屋内か屋外かを見分ける', () => {
    const line = { ja: '机の上に、紙が一枚ある', en: 'a sheet of paper on the desk' }
    const at = (ja: string) => ({ ...fallbackFound('road'), ja, motifs: [] })
    expect(suits(line, at('美容室'))).toBe(true)
    expect(suits(line, at('スケボーパーク'))).toBe(false)
  })
  it('何のことか分からない言い方をしない', () => {
    for (const input of [song('なくした鍵を探し続ける男の歌'), ...SONGS]) {
      for (const { detail } of plans(input)) {
        for (const s of detail.shots) expect(s.scene).not.toMatch(/^.{0,12}ひとつずつ、開けては|見つけたもの|手にした物/)
      }
    }
  })
})

describe('同じ演技・同じ景色をくり返さない', () => {
  it('人物カットが多い案では、演技が5種類より多い', () => {
    for (const input of [...DESCRIPTIONS.map((d) => song(d)), ...SONGS]) {
      for (const { concept, detail } of plans(input)) {
        const acting = detail.shots.map((s) => s.acting).filter(Boolean)
        if (acting.length >= 12 && concept.deviceId !== 'hands') expect(new Set(acting).size, concept.conceptTitle).toBeGreaterThan(5)
      }
    }
  })
  it('歩くカットや後ろ姿に、表情の演技を付けない', () => {
    for (const input of [...DESCRIPTIONS.map((d) => song(d)), ...SONGS]) {
      for (const { detail } of plans(input)) {
        for (const s of detail.shots) {
          if (/(歩いていく|走る|かけ抜ける|歩きだす)$/.test(s.subjectMove)) expect(s.acting ?? '').not.toMatch(/まばたき|動かない|目もと|視線/)
          if (/後ろ姿|遠くに小さく/.test(s.composition)) expect(s.acting ?? '').not.toMatch(/まばたき|目もと|視線|くちびる/)
        }
      }
    }
  })
  it('どの曲にも合う時刻の景色が、たくさんの曲に出てこない', () => {
    const songs = new Map<string, Set<number>>()
    SONGS.forEach((input, i) => plans(input).forEach(({ detail }) => detail.shots.forEach((s) => {
      if (s.subject === 'human' || s.singing) return
      songs.set(s.subjectMove, (songs.get(s.subjectMove) ?? new Set()).add(i))
    })))
    const worst = [...songs].sort((a, b) => b[1].size - a[1].size)[0]
    expect(worst[1].size / SONGS.length, worst[0]).toBeLessThanOrEqual(0.5)
  })
})

describe('文を直したカットの、出る人', () => {
  const input = song('祖母の家を片づける孫の話。引き出しから古い手紙が見つかる')
  const { concept, detail } = plans(input).find((p) => p.detail.consistency.characters !== '人物なし')!
  const people = castOf(detail)
  const scenery = detail.shots.find((s) => s.subject === 'place' || s.subject === 'object')!
  const after = (scene: string, cast?: Parameters<typeof setShotText>[4]) => {
    const shots = setShotText(detail.shots, scenery.id, { scene, acting: scenery.acting, endState: scenery.endState }, people, cast)
    const next = editPlan(input, concept, detail, { shots })
    const shot = next.shots.find((s) => s.id === scenery.id)!
    return { shot, gen: next.generations!.find((g) => g.shotNos.includes(shot.no))! }
  }

  it('景色のカットに主役を書くと、人物の参照・演技・終わりの状態がそろう', () => {
    expect(people[0].name).toBe('孫')
    const { shot, gen } = after('孫が、引き出しから古い手紙を取り出す')
    expect(shot.subject).toBe('human')
    expect(shot.refIds).toContain('hero')
    expect(shot.acting).toBeTruthy()
    expect(shot.endState).not.toBe(scenery.endState)
    expect(gen.refs.map((r) => r.refId)).toContain('hero')
    expect(gen.prompt).toMatch(/@Image \d is the character/)
    // 自動で足した演技と終わりは、英語でも渡せる
    expect(shot.videoPrompt.replace(/“[^”]*”/g, '')).not.toMatch(/[ぁ-んァ-ヴ一-龯]/)
  })
  it('「孫の手紙」のような物の話は、人が出るカットにしない', () => {
    expect(readCast('孫の手紙が、机で光る', people)).toBeNull()
    expect(after('孫の手紙が、机で光る').shot.refIds).not.toContain('hero')
  })
  it('人が出ない文に直すと、人物の参照を外す。選び直しもできる', () => {
    const person = detail.shots.find((s) => s.refIds?.includes('hero') && !s.singing)!
    const gone = setShotText(detail.shots, person.id, { scene: 'だれもいない部屋に、光が差す' }, people).find((s) => s.id === person.id)!
    expect(castOfShot(gone)).toBe('none')
    expect(gone.acting).toBeUndefined()
    expect(after('古い手紙を取り出す', 'hero').shot.refIds).toContain('hero')
    // 参照の無い人のカットに、主役の見た目を付けない
    const other = after('郵便屋が、門の前で止まる', 'someone')
    expect(other.shot.imagePrompt).not.toContain('Character:')
  })
  it('自分で書いた演技と終わりの状態は、変えない', () => {
    const done = setShotText(detail.shots, scenery.id, { scene: '孫が、走る', acting: '歯を食いしばる', endState: '門の前で止まる' }, people).find((s) => s.id === scenery.id)!
    expect(done.acting).toBe('歯を食いしばる')
    expect(done.endState).toBe('門の前で止まる')
  })
})

describe('動画AIが1回で作れる長さ', () => {
  const input = song('駅で待つ少年', { videoModelId: 'minimax-h3' })
  const { concept, detail } = plans(input)[0]
  const id = detail.shots[2].id
  it('長すぎるカットに気づかせ、分けると収まる。合計は変わらない', () => {
    const shots = setShotSeconds(detail.shots, id, 34)
    const long = editPlan(input, concept, detail, { shots })
    expect(tooLong(long.shots, 15).map((s) => s.id)).toEqual([id])
    expect(long.generations!.flatMap((g) => g.notes).join('')).toContain('19秒足りなくなる')
    const done = splitShot(long.shots, id, 15)
    expect(done).toHaveLength(long.shots.length + 2)
    expect(tooLong(done, 15)).toEqual([])
    expect(done[done.length - 1].endSec).toBe(long.shots[long.shots.length - 1].endSec)
    expect(new Set(done.map((s) => s.id)).size).toBe(done.length)
    done.forEach((s, i) => expect(s.no).toBe(i + 1))
    expect(done[2].composition).not.toBe(done[3].composition)
  })
})

describe('名前の置きかえと、参照画像の英語', () => {
  it('ボーカロイドの名前は、狙いにも企画にも残らない', () => {
    const input = song('夜空の駅で、初音ミクが歌う')
    const result = generateResult(input, CONTEXT)
    const plan = expandConcept(input, CONTEXT, result.concepts[0])
    expect(JSON.stringify([result.concepts, plan])).not.toContain('初音ミク')
    expect(result.concepts[0].aim).toContain('歌い手が歌う')
    expect(result.conversionNotes.join('')).toContain('初音ミク')
  })
  it('名前を抜いたあとに、助詞だけが残らない', () => {
    expect(buildKit(song('雨の夜、少女が歌う')).excerpt).toBe('雨の夜、少女が歌う')
    const { concepts } = generateConcepts(song('新海誠の駅で少女が待つ'), CONTEXT)
    expect(concepts[0].aim).toContain('説明の「駅で少女が待つ」')
  })
  it('参照画像の英語に、引用でない日本語が残らない', () => {
    for (const s of [...SONGS, song('少年が、駅で先生に手紙を渡す')]) {
      for (const { detail } of plans(s)) {
        for (const r of detail.references ?? []) expect(r.prompt).not.toMatch(/主人公とはっきり/)
      }
    }
  })
})
