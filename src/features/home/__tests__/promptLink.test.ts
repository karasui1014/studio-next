import { expect, it } from 'vitest'

import { withPromptLink } from '../ResumeSection'

const act = (id: string, kind: 'prompt' | 'tool' = 'prompt') => ({ id, kind, label: 'x', to: '/prompts', url: null, at: 1 })
const prompts = [{ id: 'p-dawn' }]

it('おすすめプロンプトの★は、日が変わっても本文の開ける所へ行く（前の版で付けた★も）', () => {
  expect(withPromptLink(act('p-dawn'), prompts).to).toBe('/?prompt=p-dawn')
})

it('プロンプト工房で使ったものと、プロンプト以外の行き先は変えない', () => {
  expect(withPromptLink(act('pd-12'), prompts).to).toBe('/prompts')
  expect(withPromptLink(act('p-dawn', 'tool'), prompts).to).toBe('/prompts')
})
