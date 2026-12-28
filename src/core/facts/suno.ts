/**
 * Suno についての事実（版・上限・プラン）。
 *
 * ■ なぜ1か所に集めるか
 * 「v5系の書式」「4〜7語」のような前提が各ツールに散らばり、Suno が変わっても直し忘れていた。
 * 事実はここだけに置き、各ツールはここから読む。
 *
 * ■ 書き方の約束
 * - 公式で確かめたことだけを書く。確かめられないことは書かないか、「未確認」と書く。
 * - 中身を直したら SUNO_CHECKED_AT も直す（画面の「確認日」はこれを出している）。
 */
export const SUNO_CHECKED_AT = '2026-12-28'

export const SUNO_MODELS = {
  /** 有料プランでいちばん新しい版（2026-12-14 公開） */
  latest: 'v6.1',
  /** 同じ日に出た、冒険した仕上がりになりやすい版 */
  latestWild: 'v6.1-wild',
  paid: ['v6.1', 'v6.1-wild', 'v6', 'v6-wild', 'v6-mini'],
  /** 無料プランで使えるのはこれだけ */
  free: 'v6-mini',
} as const

/**
 * 入力の上限。Suno の公式の接続口（MCP）の定義による。
 * サイトの入力欄が同じ数字かは確かめられていないので、画面では「目安」と書くこと。
 */
export const SUNO_LIMITS = {
  style: 1000,
  lyrics: 5000,
  exclude: 1000,
  title: 256,
  /** 1回で作れる曲の長さ（分） */
  songMinutes: 8,
} as const

/** 消費するクレジット */
export const SUNO_CREDITS = {
  /** 1回の生成（2曲できる） */
  song: 10,
  stems2: 10,
  stems12: 50,
  midi: 10,
} as const

/** 月にダウンロードできる曲数。商用に使えるのは、この枠の中で落とした曲だけ */
export const SUNO_DOWNLOADS = { pro: 20, premier: 60, platinum: 120 } as const

export const SUNO_SOURCES = {
  releaseNotes: 'https://suno.com/release-notes',
  v61: 'https://suno.com/blog/v6-1-and-v6-1-wild-crisper-vocals-more-control-and-bigger-exploration',
  pricing: 'https://suno.com/pricing',
  downloads: 'https://help.suno.com/en/articles/13926209',
  terms: 'https://suno.com/terms',
  mcp: 'https://suno.com/mcp',
  visuals: 'https://suno.com/visuals',
  studio: 'https://suno.com/blog/studio-2-1',
} as const

/**
 * Variety：スタイル欄の言葉を、Suno がどこまで書き換えてよいか（v6 の世代から）。
 * 出典：公式の接続口（MCP）の定義と https://help.suno.com/en/articles/13924481
 */
export const SUNO_VARIETY = [
  { value: 0, name: 'Off', meaning: '書いた言葉をそのまま使う' },
  { value: 1, name: 'Normal', meaning: '少しだけ言い換える' },
  { value: 2, name: 'High', meaning: 'かなり言い換える' },
  { value: 3, name: 'Extra', meaning: '大きく変える' },
  { value: 4, name: 'Max', meaning: '別物になるくらい変える' },
] as const
