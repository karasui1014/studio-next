/**
 * 動画生成AIについての事実（1回に作れる長さ・歌に口が合うか・参照の数）。
 *
 * 動画AIは数か月で主役が入れ替わる。ここだけ直せば各ツールに行き渡るようにする。
 * 公式や、運営者の手元の検証で確かめたことだけを書き、分からないことは 'unknown' にする。
 * 中身を直したら VIDEO_CHECKED_AT も直す。
 */
export const VIDEO_CHECKED_AT = '2026-12-28'

/** 手持ちの曲に口を合わせられるか */
export type Singing = 'good' | 'partial' | 'no' | 'unknown'

export const SINGING_LABEL: Record<Singing, string> = {
  good: '合う',
  partial: '条件つきで合う',
  no: '合わない',
  unknown: '未確認',
}

export interface VideoModel {
  id: string
  name: string
  /** 1回に作れる長さ（秒） */
  minSec: number
  maxSec: number
  singing: Singing
  singingNote: string
  /** 参照（顔・衣装・場所などの画像や動画）に渡せる数。分からなければ null */
  refs: number | null
  /** 使える場所（主なもの） */
  where: string
  /** 選ぶときに知っておきたいこと */
  note: string
  sourceUrl: string
}

export const VIDEO_MODELS: VideoModel[] = [
  {
    id: 'seedance-2.6',
    name: 'Seedance 2.6',
    minSec: 4, maxSec: 30,
    singing: 'partial',
    singingNote: 'Suno の Visuals で使うとき、口パクの設定を入れると合わせられます',
    refs: 50,
    where: 'Dreamina・DomoAI（Omni Reference）・Suno Visuals',
    note: '時刻（0–5s:）で区切って書くと、1回の中でカットを割れます。実在の人の顔は参照に使えません',
    sourceUrl: 'https://docs.byteplus.com/docs/en/modelark/seedance-2-6.md',
  },
  {
    id: 'seedance-2.6-flash',
    name: 'Seedance 2.6 Flash',
    minSec: 4, maxSec: 30,
    singing: 'unknown', singingNote: '',
    refs: 20,
    where: 'Dreamina・DomoAI（Omni Reference）',
    note: '2.6 より安く試せる版。書き方は 2.6 と同じです',
    sourceUrl: 'https://docs.byteplus.com/docs/en/modelark/model-release-announcement.md',
  },
  {
    id: 'kling-4.5-preview',
    name: 'Kling 4.5 Preview',
    minSec: 3, maxSec: 45,
    singing: 'no', singingNote: '曲を聞かないので、歌うカットには向きません',
    refs: null,
    where: 'Kling・DomoAI・Suno Visuals',
    note: '1回がいちばん長い。480p で試して 1080p で仕上げられます',
    sourceUrl: 'https://runway.com/changelog',
  },
  {
    id: 'happywan',
    name: 'HappyWan',
    minSec: 2, maxSec: 45,
    singing: 'partial', singingNote: '歌に合いますが、少し遅れます',
    refs: 70,
    where: 'Alibaba Cloud・Suno Visuals',
    note: 'Suno Visuals では、720p 以上は1回15秒までです',
    sourceUrl: 'https://www.alibabacloud.com/blog/603855',
  },
  {
    id: 'muse-video-2',
    name: 'Muse Video 2',
    minSec: 4, maxSec: 30,
    singing: 'good', singingNote: '歌にほぼ時間どおりに合います',
    refs: null,
    where: 'Meta・DomoAI（Omni Reference）・Suno Visuals',
    note: '歌うカットの第一候補。画質は 720p です',
    sourceUrl: 'https://about.fb.com/news/2026/12/introducing-muse-image-2-muse-video-2-new-ai-features/',
  },
  {
    id: 'minimax-h3',
    name: 'MiniMax H3（Hailuo 3.0）',
    minSec: 4, maxSec: 15,
    singing: 'unknown', singingNote: '',
    refs: null,
    where: 'MiniMax・DomoAI（Omni Reference）',
    note: 'カメラの動きは [static] [pan] のように、文の中に書いて指示できます',
    sourceUrl: 'https://www.minimax.io/blog/minimax-h3',
  },
  {
    id: 'magi-2',
    name: 'MAGI-2',
    minSec: 4, maxSec: 30,
    singing: 'no', singingNote: '渡した曲の音を作り直してしまいます（手元の検証）',
    refs: 20,
    where: 'Sand.ai・DomoAI（サイトだけ）',
    note: '1080p・音つき。長めの1カットを通しで見せたいときに',
    sourceUrl: 'https://sand.ai/blog/magi-2/',
  },
  {
    id: 'domoai-2.6',
    name: 'DomoAI 2.6',
    minSec: 4, maxSec: 15,
    singing: 'unknown', singingNote: '歌わせるなら DomoAI の Talking Avatar（最長60秒）が合います',
    refs: 12,
    where: 'DomoAI（Omni Reference の DomoAI 2.6 R2V・Image to Video）',
    note: 'まとめ用のプロンプトは、Omni Reference の「DomoAI 2.6 R2V」に参照画像といっしょに渡します。Image to Video なら、絵を1枚と「画像から動画にする用」を渡します',
    sourceUrl: 'https://www.domoai.app/',
  },
  {
    id: 'gemini-omni-1.2-flash',
    name: 'Gemini Omni 1.2 Flash',
    minSec: 3, maxSec: 15,
    singing: 'unknown', singingNote: '',
    refs: 6,
    where: 'Google Flow・Gemini API',
    note: '延長すると合計30秒まで伸ばせます',
    sourceUrl: 'https://blog.google/innovation-and-ai/technology/developers-tools/introducing-gemini-omni-1-2-flash/',
  },
]

export function videoModel(id: string): VideoModel | undefined {
  return VIDEO_MODELS.find((m) => m.id === id)
}
