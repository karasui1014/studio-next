import { SUNO_MODELS } from '@/core/facts/suno'
import { PROMPT_DEX_SCHEMA_VERSION, type PromptEntry, type PromptSettings } from '../types'

/** 2026年7月から入っている見本の収録日 */
const FIRST_RELEASE = '2026-07-22T00:00:00.000Z'
/** v6.1 向けに作り直した日。新しく足した見本の収録日でもある */
export const REVISED_AT = '2026-12-28T00:00:00.000Z'

type Draft = Omit<
  PromptEntry,
  | 'id' | 'createdAt' | 'updatedAt' | 'source' | 'schemaVersion' | 'services' | 'version'
  // 新しい見本では「あったりなかったり」にしない
  | 'styleLong' | 'exclude' | 'lyricTemplate' | 'bpmNumber'
  // 生成して聴いて確かめるまで、確認済みの印は書けないようにしておく
  | 'checkedAt' | 'checkedModel' | 'checkedNote'
> &
  Required<Pick<PromptEntry, 'styleLong' | 'exclude' | 'lyricTemplate' | 'bpmNumber'>>

/** 声の種類から決まる設定は、書き忘れないようにここで入れる */
function voiceSettings(vocal: string): PromptSettings {
  if (vocal === 'instrumental') return { instrumental: true }
  if (vocal === 'female' || vocal === 'male') return { vocalGender: vocal }
  return {}
}

function build(id: string, createdAt: string, version: string, draft: Draft): PromptEntry {
  return {
    id,
    targetModel: SUNO_MODELS.latest,
    ...draft,
    // 選び抜いた言葉を書き換えられないよう、Variety は 0 を基本にする
    settings: { variety: 0, ...voiceSettings(draft.vocal), ...draft.settings },
    services: ['Suno'],
    version,
    createdAt,
    updatedAt: REVISED_AT,
    source: 'builtin',
    schemaVersion: PROMPT_DEX_SCHEMA_VERSION,
  }
}

/** 7月からある見本(id は変えない) */
export const revised = (id: string, draft: Draft) => build(id, FIRST_RELEASE, 'v2', draft)

/** 2026年12月に足した見本 */
export const added = (id: string, draft: Draft) => build(id, REVISED_AT, 'v1', draft)

/** 歌詞の骨組み。区切りの間を1行あけて、歌詞を書き込めるようにする */
export const lyric = (...sections: string[]) => sections.join('\n\n')
