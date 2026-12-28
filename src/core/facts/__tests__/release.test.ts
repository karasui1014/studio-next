import { describe, expect, it } from 'vitest'

import { DESTINATIONS, oldestCheckedAt, ownKind, RELEASE_RULES, rulesFor, SERVICE_LABEL } from '../release'
import { SUNO_FEATURES } from '../sunoFeatures'

const base = { destinations: [] as string[], version: '', ownParts: [] as string[], free: null as boolean | null }
const ids = (s: Partial<typeof base>) => rulesFor({ ...base, ...s }).map((r) => r.id)

describe('公開のルール', () => {
  it('すべての項目に、確認日と https の公式リンクがある', () => {
    for (const r of RELEASE_RULES) {
      expect(r.asOf, r.id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(r.sourceUrl, r.id).toMatch(/^https:\/\//)
      expect(r.title && r.text && r.action && SERVICE_LABEL[r.service], r.id).toBeTruthy()
    }
    expect(new Set(RELEASE_RULES.map((r) => r.id)).size).toBe(RELEASE_RULES.length)
  })

  it('Suno の機能の表にも、公式リンクがある', () => {
    for (const f of Object.values(SUNO_FEATURES)) expect(f.sourceUrl).toMatch(/^https:\/\//)
  })

  it('どの公開先を選んでも、その場所の項目が出る', () => {
    for (const d of DESTINATIONS) expect(ids({ destinations: [d.id] }).length, d.id).toBeGreaterThan(ids({}).length)
  })

  it('v6.1 を、TuneCore Japan で承認済みだと言わない', () => {
    const rules = rulesFor({ ...base, destinations: ['tunecore-jp'], version: 'v6.1' })
    const about = rules.find((r) => r.id === 'tunecore-jp-unlisted')
    expect(about?.text).toContain('書かれていません')
    for (const r of rules) expect(`${r.title}${r.text}${r.action}`).not.toMatch(/v6\.1[^。]*(承認されています|使えます|出せます|通ります)/)
  })

  it('v6 より前の曲は、TuneCore Japan に出せないおそれを先頭に出す', () => {
    expect(ids({ destinations: ['tunecore-jp'], version: 'old' })[0]).toBe('tunecore-jp-old')
    expect(ids({ destinations: ['tunecore-jp'], version: 'v6' })).not.toContain('tunecore-jp-old')
  })

  it('Tidal は、自分で作った部分によって出るものが変わる', () => {
    expect(ids({ destinations: ['tidal'], ownParts: ['none'] })).toContain('tidal-full')
    expect(ids({ destinations: ['tidal'], ownParts: ['lyrics'] })).toContain('tidal-maybe')
    expect(ids({ destinations: ['tidal'], ownParts: ['vocal'] })).toContain('tidal-audio')
    expect(ids({ destinations: ['youtube'], ownParts: ['none'] }).some((id) => id.startsWith('tidal'))).toBe(false)
  })

  it('無料で落とした曲には、商用に使えないことを出す', () => {
    expect(ids({ free: true })).toContain('suno-free')
    expect(ids({ free: false })).not.toContain('suno-free')
    expect(ids({ free: null })).not.toContain('suno-free')
  })

  it('自分の歌や演奏があれば audio、歌詞だけなら lyrics とみる', () => {
    expect(ownKind(['lyrics', 'vocal'])).toBe('audio')
    expect(ownKind(['lyrics'])).toBe('lyrics')
    expect(ownKind(['none'])).toBe('none')
    expect(ownKind([])).toBe('unknown')
  })

  it('いちばん古い確認日を返す', () => {
    expect(oldestCheckedAt([{ asOf: '2026-12-28' }, { asOf: '2026-10-01' }])).toBe('2026-10-01')
    expect(oldestCheckedAt([])).toBe('')
  })
})
