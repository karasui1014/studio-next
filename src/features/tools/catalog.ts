import type { Role } from '@/core/entitlement/role'

/**
 * 制作ツールと外部ツールの一覧。
 * ツール一覧の画面（ToolsPage）と検索の両方が使うので、画面から分けて置いている。
 */

export interface ToolEntry {
  id: string
  emoji: string
  name: string
  desc: string
  to: string | null
  /** まだ移植していないもの */
  phase?: string
}

/** 制作ツールの一覧。すべて Premium 以上。V1からの移植が進むたびに to を埋めていく。 */
export const TOOLS: ToolEntry[] = [
  {
    id: 'lyrics-review', emoji: '✍️', name: '歌詞レビュー',
    desc: '拍数・1番と2番のずれ・韻・読み違いを、行ごとに確かめる', to: '/tools/lyrics-review',
  },
  {
    id: 'mv-idea', emoji: '🎬', name: 'MVアイデア',
    desc: '曲の説明と歌詞から、MVの企画・ショット表・動画AI用のプロンプトを作る', to: '/tools/mv-idea',
  },
  {
    id: 'ai-producer', emoji: '🎛', name: 'AIプロデューサー',
    desc: 'いまの段階と困りごとから、次にやることの順番と、公開前の確認を出す', to: '/tools/ai-producer',
  },
  {
    id: 'prompt-dex', emoji: '📚', name: 'プロンプト工房',
    desc: 'いまの Suno 向けの見本から探し、自分のプロンプトも貯める', to: '/prompts',
  },
]

/**
 * Studioの外にある独立ツールへの入口。
 *
 * ■ これらのURLをコードに書いてよい理由
 * Discordの招待URLとは違い、ここに載せる8つはいずれも
 * 「元からログイン不要で誰でも開けるサイト」であり、限定性を持たない。
 * うち7つは V1（AI Music Studio）の公開ソースに以前から平文で書かれていたもの。
 * Seedance2.5プロンプト工房はV1に無い新規ツールだが、同じ理由（ログイン不要・
 * 誰でも開ける静的サイト）で公開コードに書いてよいと判断した（2026-08-12決定）。
 * ここでの「鍵」は本物のアクセス制御ではなく、導線の出し分けにすぎない
 * ——それはDiscordのときと同じ整理で、隠す価値のあるものを隠していない。
 *
 * ■ 権限
 *   スタイルプロンプト工房                                     : 無料（2026-08-10決定）
 *     （他所（このサイト自身）で既に無料公開済みのツールのため、Studio側でも無料開放にした）
 *   絵コンテツール・ギターコードTAB・マスタリング自動生成ツール : Premium以上（2026-08-10決定）
 *   字幕自動生成／楽曲批評ツール                                : Masterのみ（2026-08-10決定）
 *   Seedance Batch Studio／シーダンス2.5 プロンプト工房         : Creator以上（2026-08-18変更）
 *     （新設のStudio Creatorの目玉として、Masterのみ限定からCreator以上に引き下げた。
 *       Masterの差別化はDiscordコミュニティに一本化する）
 *
 * 名称・URLのうち7つは V1 の `src/lib/constants.ts`（EXTERNAL_TOOLS）と同じ。
 * 説明文は、実物の動きに合わせて 2026-12-28 に書き直した（V1とは違う）。
 * 道具の中身を変えたら、ここの説明も合わせること。
 */
export interface ExternalTool {
  id: string
  emoji: string
  name: string
  desc: string
  /** 使う前に知らせておくこと（入力の送り先など）。鍵つきでも見せる */
  note?: string
  url: string
  requires: Role
}

export const EXTERNAL_TOOLS: ExternalTool[] = [
  {
    id: 'storyboard-external', emoji: '🎬', name: '絵コンテツール',
    desc: '曲と歌詞から、絵コンテと動画用のプロンプトを作る',
    url: 'https://karasui1014.github.io/lofi-detective-website/storyboard.html',
    requires: 'premium',
  },
  {
    id: 'mastering', emoji: '🎚', name: 'マスタリング自動生成ツール',
    desc: '曲を入れて出す場所を選ぶだけで音を整え、元の曲と聴き比べてWAVで保存する',
    url: 'https://karasui1014.github.io/lofi-detective-website/mastering/',
    requires: 'premium',
  },
  {
    id: 'guitar-chord-tab', emoji: '🎸', name: 'ギターコードTAB',
    desc: '分離したギターの音源から、歌詞と押さえ方の図がついたコード譜の下書きを作る',
    url: 'https://karasui1014.github.io/guitar-chord-tab/',
    requires: 'premium',
  },
  {
    id: 'subtitle', emoji: '💬', name: '字幕自動生成ツール',
    desc: '曲と歌詞から、歌うタイミングに合った歌詞テロップの動画を作る',
    url: 'https://karasui1014.github.io/lofi-detective-website/lyric/',
    requires: 'master',
  },
  {
    id: 'style-prompt', emoji: '🎵', name: 'スタイルプロンプト工房',
    desc: 'ほしい曲を文で書くか選ぶだけで、Suno のスタイルプロンプトを組み立てる',
    url: 'https://karasui1014.github.io/lofi-detective-website/style-prompt-koubou/',
    requires: 'free',
  },
  {
    id: 'review', emoji: '📝', name: '楽曲批評ツール',
    desc: '曲と歌詞を解析して、3つの視点の批評と改善案を出す',
    url: 'https://karasui1014.github.io/gakkyoku-hihyou/',
    requires: 'master',
  },
  {
    id: 'seedance', emoji: '🎞', name: 'Seedance Batch Studio',
    desc: 'Seedance に渡す画像素材をまとめて作り、順番に並べる',
    note: '別サイトのサーバーで処理します。入力した言葉と画像は、そのサイトに送られます',
    url: 'https://seedance-batch-studio.karasui.chatgpt.site/',
    requires: 'creator',
  },
  {
    id: 'seedance-prompt-koubou', emoji: '🎥', name: 'シーダンス2.5 プロンプト工房',
    desc: '起きることを1行ずつ書いて、Seedance 用のプロンプトを組み立てる。手持ちの文も点検する',
    url: 'https://karasui1014.github.io/lofi-detective-website/seedance-prompt-koubou/',
    requires: 'creator',
  },
]
