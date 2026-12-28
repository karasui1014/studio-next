/**
 * 配信コンテンツの型。
 *
 * public/content/ 以下のJSONは GitHub Actions が毎日書き換える。
 * アプリのビルドとは切り離されているので、ここは「外から来るデータ」として
 * 常に疑って扱う（core/content/load.ts で検証してから画面に渡す）。
 */

export type NewsCategory = 'jp' | 'global' | 'official' | 'youtube'

export interface NewsItem {
  id: string
  title: string
  /** 海外記事の日本語訳。無ければ原文のまま表示する */
  titleJa: string | null
  url: string
  summary: string
  summaryJa: string | null
  published: string | null
  source: string
  /** Googleニュース経由などの経由元 */
  via: string | null
  category: NewsCategory
  lang: 'ja' | 'en'
  /** 同じ話題を報じた媒体の数。多いほど注目度が高い */
  coverage: number
  /** 注目度スコア（初心者の関心を基準に採点） */
  score: number
}

export interface NewsSourceStatus {
  id: string
  name: string
  category: string
  ok: boolean
  matched: number
  error: string | null
}

export interface NewsContent {
  generatedAt: string | null
  items: NewsItem[]
  /** 注目ランキングに出す記事のID（上位から順に） */
  ranking: string[]
  sources: NewsSourceStatus[]
  xLinks: { name: string; url: string }[]
}

/** 記事の見出し（日本語訳があればそちら） */
export function headline(item: NewsItem): string {
  return item.titleJa || item.title
}

/** 記事の本文要約（日本語訳があればそちら） */
export function digest(item: NewsItem): string {
  return item.titleJa ? item.summaryJa || '' : item.summary
}

/** 記事の中で、言葉を探す所。検索の窓とニュースの画面で、同じ所を見る（件数を合わせるため） */
export function newsFields(item: NewsItem): { label?: string; text: string }[] {
  return [
    { text: digest(item) },
    { label: '原文', text: item.titleJa ? item.title : '' },
    { text: item.source },
  ]
}

// ---------------------------------------------------------------
// トップページの手書きコンテンツ（public/content/home.json）
// ---------------------------------------------------------------

/** Substackから取り込んだ記事。Studioには全文を載せず、入口として見せる。 */
export interface SubstackPick {
  id: string
  title: string
  url: string
  excerpt: string
  image: string
  published: string | null
  /**
   * この記事に制作メモが「ある」かどうかだけ。本文はここに入らない。
   *
   * 本文は Premium 限定なので、公開JSONに載せると誰でも読めてしまう。
   * 画面はこのフラグでロックの有無を決め、本文が要るときだけAPIに取りに行く
   * （src/core/entitlement/api.ts の usePremiumNote）。
   */
  hasNote: boolean
}

export interface PicksContent {
  generatedAt: string | null
  items: SubstackPick[]
}

/** 図鑑の1件 */
export interface ToolPick {
  id: string
  name: string
  emoji: string
  /** サービスのロゴ画像URL（任意）。読み込めない場合はemojiにフォールバックする */
  logo?: string
  /** 公式サイトに載っている紹介動画ファイルの直接URL（任意） */
  video?: string
  description: string
  url: string
  /** 図鑑での分類 */
  category: string
  /** いまの版。確かめていなければ書かない */
  version?: string
  /** 無料でできること */
  free?: string
  /** 使う前に知っておきたいこと */
  caution?: string
  /** いまは勧めにくいもの（ダウンロードできない、など）。ホームには出さない */
  warn: boolean
  /** 確かめた日（YYYY-MM-DD）。無ければ画面に「未確認」と出す */
  checkedAt?: string
  /** どこで確かめたか */
  sourceUrl?: string
}

/** 今日のおすすめプロンプト */
export interface PromptPick {
  id: string
  title: string
  /** どんな曲になるか（日本語） */
  note: string
  /** スタイル欄に貼る文 */
  text: string
  /** 歌詞欄に足す、角かっこの指示 */
  cue: string
  /** Exclude 欄に入れる、外したい音 */
  exclude: string
}

export interface SubstackConfig {
  enabled: boolean
  url: string
  title: string
  description: string
  /** 登録のハードルを下げる一言 */
  note: string
  buttonLabel: string
}

/** 今日試すこと。1日に1つだけ出す */
export interface DailyTip {
  id: string
  /** 日付を指定した固定の一言（YYYY-MM-DD）。空なら日替わりの「たね」として扱う */
  date: string
  label: string
  title: string
  message: string
  /** 「無料でできます」「有料」など。分からないものは「未確認」と書く */
  plan: string
  actionLabel: string
  to: string | null
  url: string | null
  checkedAt?: string
  sourceUrl?: string
}

export interface HomeContent {
  daily: DailyTip[]
  toolsGuide: ToolPick[]
  prompts: PromptPick[]
  substack: SubstackConfig | null
}
