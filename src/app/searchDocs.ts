import { headline, newsFields, type HomeContent, type NewsItem } from '@/core/content/types'
import type { SearchDoc } from '@/core/search/search'
import { SONG_STATUS, songTitle, type Song } from '@/core/storage/songs'
import { relativeTime } from '@/features/news/format'
import { EXTERNAL_TOOLS, TOOLS } from '@/features/tools/catalog'

import { NAV_GROUPS } from './navigation'

/** 画面の名前だけでは思い出せないときの言いかえ。探しそうな言葉を並べる */
const SCREEN_HINT: Record<string, { sub: string; keywords: string }> = {
  '/': { sub: 'ホーム画面へ', keywords: 'トップ top 最初' },
  '/news': { sub: 'AI音楽の新しい話題', keywords: '記事 最新 情報' },
  '/picks': { sub: 'カラスイが選んだ記事', keywords: 'おすすめ 記事 ピックス substack' },
  '/tools-guide': { sub: '実際に使ったAIツールの紹介', keywords: '図鑑 比較 おすすめ サービス 学ぶ' },
  '/songs': { sub: '作っている曲と歌詞', keywords: '作品 歌詞 メモ 曲を作る' },
  '/prompts': { sub: 'プロンプトを探す・貯める', keywords: 'スタイル suno 作曲 お気に入り' },
  '/storyboard': { sub: 'MVのカット割りを考える', keywords: '絵コンテ mv ショット 動画' },
  '/tools': { sub: '制作ツールの一覧', keywords: '道具 外部ツール' },
  '/secretary': { sub: '名前・見た目・話し方を決める', keywords: 'アシスタント 設定 話し方 レベル' },
  '/data': { sub: '書き出して控える・戻す・別の端末へ移す', keywords: '書き出し 読み込み バックアップ 保存 復元 機種変更 引っ越し 移行 エクスポート インポート 消えた' },
  '/plans': { sub: 'プランとライセンスキー', keywords: '料金 値段 キー メンバーシップ 有料 無料 マイ 加入 解約' },
}

const TOOL_KEYWORDS: Record<string, string> = {
  'lyrics-review': '添削 文字数 拍 韻 作詞',
  'mv-idea': '絵コンテ 企画 動画 ショット',
  'ai-producer': '相談 分析 方向性 アドバイス',
}

/** 「公開済みの曲」「作りかけの曲」のように、進み具合で曲を探すときの言い方 */
function statusTags(status: Song['status']): string[] {
  const label = SONG_STATUS.find((v) => v.id === status)?.label
  const state = status === 'published'
    ? ['公開済み', '公開した', '公開中の', '公開ずみの', '発表した', '出した', '完成した']
    : ['作りかけ', '作りかけの', '制作中', '制作中の', '作っている', '作ってる', '途中の', '書きかけの', '未公開の', '公開していない', 'まだ公開していない', '完成していない']
  return [label && `${label}の`, ...state].filter((v): v is string => Boolean(v))
    .flatMap((v) => (/[のたい]$|てる$/.test(v) ? [`${v}曲`] : [v, `${v}の曲`]))
}

export interface OwnPrompt { id: string; title: string; prompt: string }

/** 探せるものをまとめる。並びは、そのまま「同じ強さのときの順番」になる */
export function buildSearchDocs({
  songs, ownPrompts, home, news,
}: {
  songs: Song[]
  ownPrompts: OwnPrompt[]
  home: HomeContent | null
  news: NewsItem[]
}): SearchDoc[] {
  const songDocs: SearchDoc[] = songs.map((s) => ({
    id: s.id,
    group: 'song',
    title: songTitle(s),
    sub: [SONG_STATUS.find((v) => v.id === s.status)?.label, s.genre, s.mood].filter(Boolean).join('・'),
    fields: [
      { label: '歌詞', text: s.lyrics },
      { label: 'メモ', text: s.memo },
      { label: 'プロンプト', text: s.sunoPrompt },
      { label: 'MV', text: s.mvPrompt },
      { text: `${s.genre} ${s.mood}` },
    ],
    tags: statusTags(s.status),
    to: `/songs/${encodeURIComponent(s.id)}`,
  }))

  const screens: SearchDoc[] = NAV_GROUPS.flatMap((g) => g.items).map((n) => ({
    id: `screen:${n.to}`,
    group: 'screen',
    title: n.label,
    sub: SCREEN_HINT[n.to]?.sub ?? '',
    fields: [],
    keywords: SCREEN_HINT[n.to] && `${SCREEN_HINT[n.to].sub} ${SCREEN_HINT[n.to].keywords}`,
    to: n.to,
  }))

  // 制作ツールの画面の中にある案内。画面の名前ではないので、別に足す
  const aiGuide: SearchDoc = {
    id: 'guide:ai-handoff', group: 'screen', title: 'ほかのAIと一緒に使う', fields: [],
    sub: '歌詞やカットを、ChatGPT などに渡して、直したものを戻す',
    keywords: 'ChatGPT チャットGPT チャッピー GPT Claude クロード Gemini ジェミニ 生成AI 連携 相談',
    to: '/tools?tool=ai-handoff',
  }

  const tools: SearchDoc[] = TOOLS.filter((t) => t.to && !screens.some((s) => s.to === t.to)).map((t) => ({
    id: `tool:${t.id}`,
    group: 'screen',
    title: t.name,
    sub: t.desc,
    fields: [],
    keywords: `${t.desc} ${TOOL_KEYWORDS[t.id] ?? ''}`,
    to: t.to!,
  }))

  // 外部ツールは、使えるプランがそれぞれ違う。直接は開かず、案内のある一覧のその場所へ送る
  const external: SearchDoc[] = EXTERNAL_TOOLS.map((t) => ({
    id: `external:${t.id}`,
    group: 'screen',
    title: t.name,
    sub: t.desc,
    fields: [],
    keywords: t.desc,
    to: `/tools?tool=${encodeURIComponent(t.id)}`,
  }))

  const prompts: SearchDoc[] = [
    ...ownPrompts.map((p) => ({ id: `own:${p.id}`, title: p.title, text: p.prompt, sub: '自分用プロンプト', note: '' })),
    ...(home?.prompts ?? []).filter((p) => p.text)
      .map((p) => ({ id: `home:${p.id}`, title: p.title, text: p.text, sub: 'ホームのおすすめ', note: p.note })),
  ].map((p) => ({
    id: p.id, group: 'prompt', title: p.title, sub: p.note || p.sub, fields: [{ text: p.text }], keywords: p.note, copy: p.text,
  }))

  const guide: SearchDoc[] = (home?.toolsGuide ?? []).map((t) => ({
    id: `guide:${t.id}`,
    group: 'guide',
    title: t.name,
    sub: t.description,
    fields: [
      { text: t.description },
      { label: '版', text: t.version ?? '' },
      { label: '無料', text: t.free ?? '' },
      { label: '注意', text: t.caution ?? '' },
      { text: t.category },
    ],
    url: t.url,
  }))

  const newsDocs: SearchDoc[] = news.map((n) => ({
    id: `news:${n.id}`,
    group: 'news',
    title: headline(n),
    sub: [n.source, relativeTime(n.published)].filter(Boolean).join('・'),
    fields: newsFields(n),
    url: n.url,
  }))

  // 画面ではなく、右上のボタンでできること。場所が思い出せない人のために、行き方だけを出す
  const tips: SearchDoc[] = [{
    id: 'tip:theme', group: 'screen', title: '画面の色を変える', hidden: true, fields: [],
    sub: '右上の太陽・月・炎のボタンで、ライト・ダーク・琥珀から選べます',
  }, {
    id: 'tip:zoom', group: 'screen', title: '文字を大きくする', hidden: true, fields: [],
    sub: 'スマホは2本の指で画面を広げます。パソコンは、⌘（Windowsは Ctrl）を押しながら「＋」を押します。もとに戻すのは「0」です',
  }]

  return [...songDocs, ...screens, ...tips, aiGuide, ...tools, ...external, ...prompts, ...guide, ...newsDocs]
}
