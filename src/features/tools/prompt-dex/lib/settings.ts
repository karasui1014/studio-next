import { SUNO_MODELS, SUNO_VARIETY } from '@/core/facts/suno'
import type { PromptEntry } from './types'

export interface SettingLine {
  /** Suno の画面にある名前 */
  label: string
  /** 選ぶ値 */
  value: string
  /** やさしい日本語の説明 */
  meaning: string
}

/** 見本の設定の目安を、画面にそのまま並べられる形にする。指定が無い項目は出さない */
export function settingsLines(entry: PromptEntry): SettingLine[] {
  const s = entry.settings
  const lines: SettingLine[] = []
  if (entry.targetModel) {
    lines.push({
      label: 'モデル',
      value: entry.targetModel,
      meaning:
        entry.targetModel === SUNO_MODELS.latestWild
          ? `冒険した仕上がりになりやすい版。無料プランは ${SUNO_MODELS.free}`
          : `無料プランは ${SUNO_MODELS.free}`,
    })
  }
  if (!s) return lines
  const variety = SUNO_VARIETY.find((v) => v.value === s.variety)
  if (variety) {
    lines.push({ label: 'Variety', value: `${variety.value}（${variety.name}）`, meaning: variety.meaning })
  }
  if (s.weirdness !== undefined) {
    lines.push({ label: 'Weirdness', value: `${s.weirdness}%`, meaning: '高いほど、冒険した仕上がりになりやすい' })
  }
  if (s.styleInfluence !== undefined) {
    lines.push({ label: 'Style Influence', value: `${s.styleInfluence}%`, meaning: '高いほど、スタイル欄の言葉に寄せる' })
  }
  if (s.vocalGender) {
    lines.push(
      s.vocalGender === 'female'
        ? { label: 'Vocal Gender', value: 'Female', meaning: '女性の声' }
        : { label: 'Vocal Gender', value: 'Male', meaning: '男性の声' },
    )
  }
  if (s.instrumental !== undefined) {
    lines.push(
      s.instrumental
        ? { label: 'Instrumental', value: 'オン', meaning: '歌なしで作る' }
        : { label: 'Instrumental', value: 'オフ', meaning: '声の部分を残す' },
    )
  }
  return lines
}

/** 自分のプロンプトのメモなどに貼るための、設定の1行まとめ */
export function settingsText(entry: PromptEntry): string {
  return settingsLines(entry).map((l) => `${l.label}: ${l.value}`).join(' / ')
}
