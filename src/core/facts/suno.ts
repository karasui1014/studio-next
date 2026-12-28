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

/**
 * 出来た曲の歌詞を直すとき（Edit Lyrics）。
 * - 2026-12-07 に独立したメニューになった。Web 版で使える（更新履歴 releaseNotes）
 * - 元の曲は残り、新しい曲が2つできる。ほかの部分も少し違って聞こえることがある（ヘルプ記事 editLyrics）
 * - 「5か所」は、公式の接続口（MCP）で曲を作る道具の説明にある数。上のヘルプ記事には書かれていない。
 *   サイトの Edit Lyrics が同じかは確かめられていないので、画面では出典を分けて「目安」と書くこと
 */
export const SUNO_EDIT_LYRICS = {
  /** 言葉を変える場所がこれより多いと、直した所の周りだけでなく、曲全体の歌い直しになる */
  maxPlaces: 5,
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
  editLyrics: 'https://help.suno.com/en/articles/15021953',
} as const

/**
 * Visuals の Sequence（MVをカットの並びで組む機能）。
 * 公式の接続口（MCP）の定義を 2026-12-28 に読み取ったもの。
 */
export const SUNO_SEQUENCE = {
  /** 1つの Sequence に並べるカットの、公式のおすすめの上限 */
  shots: 40,
  /** 1カットのメモの文字数 */
  noteChars: 1000,
  /** 1回でまとめて作れるカット数 */
  perCall: 8,
  /** 人物・場所の参照画像の枚数 */
  refImages: 3,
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
