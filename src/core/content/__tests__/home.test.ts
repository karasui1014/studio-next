import { beforeAll, describe, expect, it, vi } from 'vitest'

import { daysSince } from '@/core/facts/freshness'
import { SUNO_CHECKED_AT, SUNO_DOWNLOADS, SUNO_LIMITS, SUNO_MODELS } from '@/core/facts/suno'
import { VIDEO_CHECKED_AT, videoModel } from '@/core/facts/video'
import { parseHome } from '../load'
import type { HomeContent } from '../types'
import appSource from '../../../App.tsx?raw'
import text from '../../../../public/content/home.json?raw'

/**
 * 手書きの home.json を守るテスト。
 * 直し方は docs/情報の見直し手順.md。
 */

const raw = JSON.parse(text) as Record<string, Record<string, unknown>[]>
let home: HomeContent

/** Studio の中で開ける行き先（src/App.tsx の Route から読む） */
const routes = [...appSource.matchAll(/path="([^"*:]+)"/g)].map((m) => `/${m[1]}`)

beforeAll(() => {
  // テストは Node で動くので、URLの検証に使う window だけ用意する
  vi.stubGlobal('window', { location: { href: 'https://example.com/' } })
  home = parseHome(raw)
})

const unique = (ids: string[]) => expect(new Set(ids).size).toBe(ids.length)
const DAY = /^\d{4}-\d{2}-\d{2}$/

describe('home.json の読み込み', () => {
  it('書いた項目が、1件も捨てられずに読み込める', () => {
    expect(home.toolsGuide).toHaveLength(raw.toolsGuide.length)
    expect(home.daily).toHaveLength(raw.daily.length)
    expect(home.prompts).toHaveLength(raw.prompts.length)
    unique(home.toolsGuide.map((t) => t.id))
    unique(home.daily.map((t) => t.id))
    unique(home.prompts.map((t) => t.id))
  })

  it('長すぎて途中で切れている文がない', () => {
    home.toolsGuide.forEach((t, i) => {
      for (const k of ['name', 'version', 'description', 'free', 'caution'] as const) {
        expect(t[k] ?? '', `${t.id} の ${k}`).toBe(raw.toolsGuide[i][k] ?? '')
      }
    })
    home.daily.forEach((t, i) => {
      for (const k of ['label', 'title', 'message', 'plan', 'actionLabel'] as const) {
        expect(t[k], `${t.id} の ${k}`).toBe(raw.daily[i][k] ?? '')
      }
    })
    home.prompts.forEach((t, i) => {
      for (const k of ['title', 'note', 'text', 'cue', 'exclude'] as const) {
        expect(t[k], `${t.id} の ${k}`).toBe(raw.prompts[i][k])
      }
    })
  })

  it('リンクは https か、Studio の中に実際にある画面だけ', () => {
    for (const t of home.toolsGuide) {
      expect(t.url).toMatch(/^https:\/\//)
      if (t.sourceUrl) expect(t.sourceUrl).toMatch(/^https:\/\//)
    }
    for (const t of home.daily) {
      expect(Boolean(t.to) !== Boolean(t.url), `${t.id} の行き先は1つだけ`).toBe(true)
      expect(t.actionLabel, t.id).not.toBe('')
      if (t.to) expect(routes, t.id).toContain(t.to)
      if (t.url) expect(t.url).toMatch(/^https:\/\//)
    }
  })

  it('確認日は、正しい形で、未来の日付でない', () => {
    for (const r of [...raw.toolsGuide, ...raw.daily]) {
      if (r.checkedAt === undefined) continue
      expect(r.checkedAt, String(r.id)).toMatch(DAY)
      expect(daysSince(String(r.checkedAt)), String(r.id)).toBeGreaterThanOrEqual(0)
    }
  })

  it('壊れた値が来ても、危ないリンクや日付は捨てる', () => {
    const h = parseHome({
      daily: [{ message: 'あ', to: '//evil.example.com', url: 'javascript:alert(1)', checkedAt: '2026-02-31' }],
      toolsGuide: [{ name: 'x', url: 'javascript:alert(1)' }, { name: 'y', url: 'https://example.com/', checkedAt: 'きのう' }],
      prompts: [{ title: '本文なし', text: '' }],
    })
    expect(h.daily[0]).toMatchObject({ to: null, url: null, checkedAt: undefined })
    expect(h.toolsGuide.map((t) => [t.name, t.checkedAt])).toEqual([['y', undefined]])
    expect(h.prompts).toEqual([])
  })
})

describe('図鑑', () => {
  it('確かめたものには版・無料・注意・出典の説明があり、確かめていないものに版を書いていない', () => {
    for (const t of home.toolsGuide) {
      expect(t.caution, `${t.id} の注意`).toBeTruthy()
      if (t.checkedAt) {
        expect(t.free, `${t.id} の無料の範囲`).toBeTruthy()
        expect(t.sourceUrl, `${t.id} の出典`).toBeTruthy()
      } else {
        expect(t.version, `${t.id} は未確認なので版を書かない`).toBeUndefined()
      }
    }
  })

  it('紹介リンクが変わっていない', () => {
    const url = (id: string) => home.toolsGuide.find((t) => t.id === id)?.url
    expect(url('suno')).toBe('https://suno.com/invite/@karasuiai')
    expect(url('domoai')).toBe('https://www.domoai.app/home?via=b576a3')
    expect(url('seedance')).toBe('https://deevid.ai/image-to-video?fpr=masahiro43')
  })

  it('ダウンロードできない Udio は、注意の印つきで最後に置く', () => {
    expect(home.toolsGuide.at(-1)).toMatchObject({ id: 'udio', warn: true })
  })

  it('事実の表（src/core/facts）と食い違っていない', () => {
    const tool = (id: string) => home.toolsGuide.find((t) => t.id === id)!
    expect(tool('suno').version).toContain(SUNO_MODELS.latest)
    expect(tool('suno').free).toContain(SUNO_MODELS.free)
    expect(tool('suno').caution).toContain(`${SUNO_DOWNLOADS.pro}曲`)
    expect(home.daily.find((t) => t.id === 'd-extend')?.message).toContain(`${SUNO_LIMITS.songMinutes}分`)

    const range = (id: string) => `${videoModel(id)!.minSec}〜${videoModel(id)!.maxSec}秒`
    expect(tool('seedance').description).toContain(range('seedance-2.6'))
    expect(tool('hailuo').description).toContain(range('minimax-h3'))
    expect(tool('domoai').description).toContain(range('domoai-2.6'))
    expect(tool('kling').description).toContain(`${videoModel('kling-4.5-preview')!.maxSec}秒`)
  })

  it('確かめていないことを、言い切っていない', () => {
    // CapCut で確かめたのはサイトだけ。アプリで選べるかは分かっていない
    const capcut = home.toolsGuide.find((t) => t.id === 'capcut')!.caution!
    if (capcut.includes('Seedance 2.6')) expect(capcut).toContain('アプリは未確認')
    // Visuals の長さは選ぶモデルで変わる
    expect(home.daily.find((t) => t.id === 'd-visuals')?.message).toContain('モデルで変わります')
  })

  it('事実の表を見直したら、図鑑の確認日も新しくする', () => {
    const at = (id: string) => home.toolsGuide.find((t) => t.id === id)!.checkedAt!
    expect(at('suno') >= SUNO_CHECKED_AT, 'docs/情報の見直し手順.md の 3-5 を見てください').toBe(true)
    for (const id of ['seedance', 'kling', 'hailuo', 'domoai']) {
      expect(at(id) >= VIDEO_CHECKED_AT, `${id}：docs/情報の見直し手順.md の 3-5 を見てください`).toBe(true)
    }
  })
})

describe('今日試す・おすすめプロンプト', () => {
  it('曲・歌詞・MVがそろい、同じ種類が2日続かない', () => {
    const labels = home.daily.filter((t) => !t.date).map((t) => t.label)
    for (const l of ['今日試す・曲づくり', '今日試す・歌詞', '今日試す・MV']) expect(labels).toContain(l)
    labels.forEach((l, i) => expect(l, `${i + 1}件目`).not.toBe(labels[(i + 1) % labels.length]))
  })

  it('外のサービスの機能には、確かめた日がある', () => {
    for (const t of home.daily.filter((d) => d.url)) expect(t.checkedAt, t.id).toBeTruthy()
  })

  it('有料と分かっている機能には、有料と書いてある', () => {
    for (const id of ['d-stems', 'd-voices', 'd-studio', 'd-visuals', 'd-style-personas', 'd-brackets']) {
      expect(home.daily.find((t) => t.id === id)?.plan, id).toContain('有料')
    }
  })

  it('プロンプトは、Suno の上限に収まる英語で、角かっこの指示が閉じている', () => {
    expect(home.prompts.length).toBeGreaterThanOrEqual(8)
    for (const p of home.prompts) {
      expect(p.text.length, p.id).toBeLessThanOrEqual(SUNO_LIMITS.style)
      expect(p.text, p.id).toMatch(/^[\x20-\x7e]+$/)
      expect(p.text, `${p.id} に速さの指定`).toMatch(/\d+ BPM/)
      for (const line of p.cue.split('\n')) expect(line, p.id).toMatch(/^\[[^[\]]+\]$/)
    }
  })
})

/** 名前や数字が変わって、もう使わない言い方 */
const OLD_WORDS = [
  /Persona ボタン/, /4〜8秒/, /Kling 3/, /v3-0/, /双璧/, /最先端/, /Lyrics 改善/, /ロー ファイ/,
  /Suno v[45]/, /v[45]\.5/, /Custom ?モード/, /Lyria 3/, /Moises/, /Seedance 2\.0/, /Sora/,
]

describe('古い言い方', () => {
  it.each(OLD_WORDS.map((w) => [String(w), w] as const))('%s が残っていない', (_, word) => {
    expect(text).not.toMatch(word)
  })

  it('限定コンテンツの本文を、公開側に書いていない', () => {
    expect(raw.pickNotes).toBeUndefined()
    expect(text).not.toMatch(/discord\.gg|discord\.com\/invite/)
  })
})
