import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { installBrowser } from '@/core/storage/__tests__/memoryBrowser'

import { SECRETARY_KEYS } from '../types'

/** 画面（タブ）を1つ開く。保存領域は共有したまま、画面が持つ値だけ別にする */
async function openTab() {
  vi.resetModules()
  const { useSecretaryStore } = await import('../store')
  await useSecretaryStore.getState().hydrate()
  return useSecretaryStore
}

let browser: ReturnType<typeof installBrowser>
beforeEach(() => { browser = installBrowser() })
afterEach(() => vi.unstubAllGlobals())

/** ブラウザは、ほかのタブで保存されると storage を知らせてくる */
const changed = (key: string | null) => browser.target.dispatchEvent(Object.assign(new Event('storage'), { key }))

it('2つの画面で別々の項目を変えても、どちらも残る', async () => {
  const a = await openTab()
  const b = await openTab()
  a.getState().updateSettings({ name: 'ミドリ' })
  b.getState().updateSettings({ speakingStyle: 'cool' })
  expect(browser.get(SECRETARY_KEYS.settings)).toMatchObject({ name: 'ミドリ', speakingStyle: 'cool' })
  expect(b.getState().settings.name).toBe('ミドリ')
})

it('ほかの画面で変えたら、この画面の表示も変わる', async () => {
  const a = await openTab()
  const b = await openTab()
  a.getState().updateSettings({ name: 'ミドリ' })
  a.getState().markMilestoneCelebrated(10)
  changed(SECRETARY_KEYS.settings)
  changed(SECRETARY_KEYS.milestones)
  expect(b.getState().settings.name).toBe('ミドリ')
  expect(b.getState().celebratedMilestones).toEqual([10])
})

it('お祝いの記録も、ほかの画面の分を消さない', async () => {
  const a = await openTab()
  const b = await openTab()
  a.getState().markMilestoneCelebrated(10)
  b.getState().markMilestoneCelebrated(30)
  expect(browser.get(SECRETARY_KEYS.milestones)).toEqual([10, 30])
})

it('保存できなかった変更は、画面に残り、次に保存できたときに一緒に入る', async () => {
  const a = await openTab()
  a.getState().updateSettings({ name: 'まえ' })
  browser.control.full = true
  a.getState().updateSettings({ name: 'ミドリ' })
  a.getState().updateSettings({ catchphrase: 'いこう' })
  expect(a.getState().settings).toMatchObject({ name: 'ミドリ', catchphrase: 'いこう' })
  browser.control.full = false
  a.getState().updateSettings({ firstPerson: 'ぼく' })
  expect(browser.get(SECRETARY_KEYS.settings)).toMatchObject({ name: 'ミドリ', catchphrase: 'いこう', firstPerson: 'ぼく' })
})
