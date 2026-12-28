import { describe, expect, it, vi } from 'vitest'

import rawHome from '../../../public/content/home.json'
import { buildSearchDocs } from '@/app/searchDocs'
import { INTENT_IDS, intentsOf } from '@/app/searchIntents'
import { parseHome } from '@/core/content/load'
import type { NewsItem } from '@/core/content/types'
import { clueWords, lookUp, matchesQuery } from '@/core/search/search'
import { createSong, SONG_STATUS } from '@/core/storage/songs'
import { TROUBLES } from '@/features/tools/ai-producer/lib/fixRoutes'

vi.stubGlobal('window', { location: { href: 'https://example.com/' } })

const news = (id: string, titleJa: string): NewsItem => ({
  id, title: id, titleJa, url: `https://example.com/${id}`, summary: '', summaryJa: '',
  published: '2026-12-27T00:00:00Z', source: 'テスト新聞', via: null, category: 'global', lang: 'en', coverage: 1, score: 0,
})
const docs = buildSearchDocs({
  songs: [
    { ...createSong('古い調べ'), id: 'baroque', lyrics: 'バロックの調べ ブロック塀 スラップ' },
    { ...createSong('叫べ'), id: 'rock', lyrics: 'ロックとラップで叫べ\n灯りが消えた夜' },
    { ...createSong('港の灯台'), id: 'light', lyrics: '坂の上に ひとつだけ残った灯台' },
  ],
  ownPrompts: [],
  home: parseHome(rawHome as unknown as Record<string, unknown>),
  news: [
    news('n1', 'AI Music Studio が公開'), news('n2', 'Udio の訴訟が和解'),
    news('n3', '著作権の新しい目標'), news('n4', '結婚式の映像をAIで'), news('n5', 'データベースの話'),
  ],
})
const look = (q: string, music = false) => lookUp(docs, q, intentsOf(q), { music })
const ids = (q: string, group: string, music = false) =>
  look(q, music).results.find((r) => r.group === group)?.hits.map((h) => h.doc.id) ?? []

/** 頼みごと → いちばん上に出てほしい行き先 */
const WANTS: Record<string, string[]> = {
  'screen:/data': [
    '曲が消えた', '消えた曲を戻したい', '歌詞が全部なくなった', '間違えて消した', '機種変更', 'スマホを変えたい', 'iPhone買い替えた',
    'データを移したい', 'パソコンに移す', 'アイフォンからパソコンに曲を移したい', 'Androidに引き継ぎたい', 'Chromeで開いたら曲がない', '保存できない', '控えを取りたいのでバックアップ',
  ],
  'screen:/plans': [
    '解約したい', '退会', '料金はいくら', 'キーを入れる', 'キーがわからない', 'キーが使えない', 'ライセンスキー', '会員をやめたい', 'プレミアムに入りたい', 'マイページ', 'Discord',
  ],
  'external:mastering': ['音量を上げたい', '音圧', '音が小さい', '音がこもる', '低音が弱い', 'マスタリングしたい'],
  'external:guitar-chord-tab': ['コード譜', 'ギターのコードを知りたい', '耳コピ'],
  'external:subtitle': ['字幕を付けたい', '歌詞動画を作りたい', 'カラオケみたいに歌詞を出したい', 'リリックビデオ'],
  'external:review': ['曲を評価してほしい', '曲の点数を付けて'],
  'tool:lyrics-review': ['歌詞をチェックしたい', '歌詞の文字数', '2番の文字数が合わない', '歌詞の韻を見たい', '漢字を読み間違える', '字余り'],
  'tool:mv-idea': ['MVを作りたい', '曲に合う映像を作りたい', '曲のPVを考えて', 'ミュージックビデオのアイデアがほしい', 'ショート動画を作りたい'],
  'tool:ai-producer': [
    'サビが地味', '声がロボットみたい', '次は何をすればいい？', '曲をYouTubeに出したい', '曲のキーを変えたい', 'キーを下げたい', 'テンポが速すぎる', '最後のサビで転調したい', 'なんか曲が安っぽい',
  ],
  'guide:ai-handoff': ['ChatGPTと連携したい', 'Claudeと一緒に使いたい', 'ほかのAIと一緒に使う', '他のAIに相談したい', 'AI連携', 'ジェミニに渡したい', '外部のAIとつなげる'],
  'external:style-prompt': ['Sunoのプロンプトの作り方', 'スタイル欄に何を書けばいい', 'プロンプト 書き方'],
  'screen:/prompts': ['お気に入り', '★'],
  'screen:/songs': ['前に作った曲はどこ', '曲を消したい', '新しい曲を書きたい'],
  'screen:/secretary': ['秘書の名前を変えたい', '口調', 'アシスタントの名前'],
  'screen:/tools-guide': ['無料で使えるツール', '動画AI 無料', '一番安い動画AI', 'ナレーションAIのおすすめ'],
  'screen:/news': ['Sunoの新しいバージョン', '最新の情報'],
  'screen:/picks': ['カラスイさんのおすすめ記事', 'メルマガ'],
  'screen:/': ['続きを書きたい', '最近開いたもの', '履歴'],
  'tip:theme': ['ダークモード', '暗くしたい', '画面がまぶしい', '夜に見やすくしたい', '暗い画面にしたい'],
  'tip:zoom': ['文字を大きくしたい', '字が小さくて読めない', '画面を拡大したい'],
}

/** あとから見つけた言い方。先頭でなくてよいが、行き先に入っていてほしいもの */
const ALSO: [string, string][] = [
  ['曲を作りたい', 'tool:ai-producer'], ['曲を作りたい', 'external:style-prompt'], ['音をよくしたい', 'external:mastering'], ['点数', 'external:review'],
  ['曲を添削してほしい', 'screen:/plans'], ['カラスイさんに相談したい', 'screen:/plans'], ['問い合わせ', 'screen:/plans'], ['サポートに連絡したい', 'screen:/plans'],
  ['歌詞を書いて', 'tool:lyrics-review'], ['歌が下手に聞こえる', 'tool:ai-producer'], ['ショート動画', 'tool:mv-idea'],
  ['TikTokに出したい', 'tool:ai-producer'], ['曲を配信したい', 'tool:ai-producer'], ['Spotifyに載せたい', 'tool:ai-producer'],
  ['著作権が心配', 'tool:ai-producer'], ['YouTubeに出す前の確認', 'tool:ai-producer'], ['今日やること', 'screen:/'],
  ['マスターって何ができる？', 'screen:/plans'], ['ツールが開かない', 'screen:/plans'], ['バグ', 'screen:/plans'], ['使い方がわからない', 'screen:/tools'],
  ['サビの歌詞が弱い', 'tool:lyrics-review'], ['ボカロっぽい声にしたい', 'tool:ai-producer'], ['声をもっと低く', 'tool:ai-producer'], ['曲の構成', 'tool:ai-producer'],
  ['子守唄を作って', 'external:style-prompt'], ['BGMを作りたい', 'external:style-prompt'], ['楽譜がほしい', 'external:guitar-chord-tab'],
  ['キャラを固定したい', 'tool:mv-idea'], ['絵コンテを印刷したい', 'external:storyboard-external'], ['商用利用していい？', 'screen:/tools-guide'], ['サムネを作りたい', 'screen:/tools-guide'], ['スノの使い方', 'screen:/tools-guide'],
]

describe('やりたいこと・困りごとで探す', () => {
  it.each(Object.entries(WANTS).flatMap(([id, list]) => list.map((q) => [q, id])))('「%s」→ %s', (q, id) => {
    expect(ids(q, 'screen')[0]).toBe(id)
  })

  it.each(ALSO)('「%s」の行き先に、%s がある', (q, id) => {
    expect(ids(q, 'screen')).toContain(id)
  })

  // 音の大きさと読み違いは、先に専用のツールへ送る（前からの決めごと）
  const OTHER_FIRST: Record<string, string> = { misread: 'tool:lyrics-review', muffled: 'external:mastering', quiet: 'external:mastering' }
  it.each(TROUBLES.map((t) => [t.label, OTHER_FIRST[t.id] ?? 'tool:ai-producer']))('AIプロデューサーの札の言葉「%s」→ %s', (q, id) => {
    expect(ids(q, 'screen')[0]).toBe(id)
  })

  it.each([
    'なんか思ってたのと違う', '2曲とも似たような曲になっちゃう', 'サビが盛り上がらない', '同じ歌詞を2回歌われた', '声はいいのに伴奏がうるさい', 'ピアノソロが長すぎる',
    'ギターソロを入れたい', 'サビだけもっと盛り上げたい', '2番の歌詞だけ変えたい', '曲が途中で終わる', '曲が短すぎる', 'プロンプトどおりにならない', 'イメージと違う曲になる',
  ])('ふだんの言い方「%s」でも、AIプロデューサーが先頭に出る', (q) => {
    expect(ids(q, 'screen')[0]).toBe('tool:ai-producer')
  })

  it('名詞で終わる曲の頼み方や歌詞は、困りごととして読まない', () => {
    for (const q of [
      'イントロが長い曲', 'サビが盛り上がるアニソン', '同じメロディをくり返す曲', 'ノイズが入ったローファイ', '発音のいい英語の歌', '静かに終わる曲',
      '途中で終わる夢', '急に終わった恋', '君の歌が聞こえない夜', '夢が途中で終わる', '最後のキスを忘れない', '全部同じ空', '同じ空の下で', '君の声が聞こえない',
    ]) expect(intentsOf(q), q).toEqual([])
  })

  it('同じ行き先を、2回出さない', () => {
    const got = ids('曲が安っぽいしサビが地味で単調', 'screen')
    expect(got).toEqual([...new Set(got)])
  })

  it('動きの言葉だけで、関係のない画面を出さない', () => {
    for (const q of ['予定を管理したい', '文字を大きくしたい', 'TikTokに出したい']) expect(ids(q, 'screen'), q).not.toContain('screen:/data')
    expect(ids('文字を大きくしたい', 'screen')).not.toContain('tool:lyrics-review')
  })

  it('行き先は、全部ほんとうにある', () => {
    for (const id of INTENT_IDS) expect(docs.some((d) => d.id === id), id).toBe(true)
  })

  it('歌詞の一節や曲の頼み方を、困りごととして読まない', () => {
    for (const q of [
      '消えないで', '声が聞こえる', '灯りが消えた夜', '灯火よ 消えないで', '君に会いたい', '夜が明けるまで', '戻れない道', 'もう一度歌いたい', '黒い海', '明るい曲',
      '結婚式で流す感動的な曲', '雨の日のカフェで流れるボサノバ', '運動会で流れそうな元気な曲', '子ども向けの楽しい歌', '和風ロック', 'バロック', 'ハンドクラップ',
      '「君の名は。」みたいな疾走感のあるバンド曲', 'ホラーっぽい不気味な曲', '眠れる曲', '作業用BGM', 'ブルーの空', 'データベース', '夜行バス', '', '。。。', '🎵',
    ]) expect(intentsOf(q), q).toEqual([])
  })

  it('普通の検索では、画面の色の案内を出さない', () => {
    expect(ids('色', 'screen')).not.toContain('tip:theme')
  })
})

describe('公開前の最後の確かめで足した言い方', () => {
  it('札の言葉でなくても、同じ困りごとならAIプロデューサーへ', () => {
    for (const q of ['毎回おなじような曲になる', '声が男になる', '女の声になってしまう', 'なんか地味', 'ぶつっと終わる', 'ブツ切りになる']) expect(ids(q, 'screen')[0], q).toBe('tool:ai-producer')
    // 曲の頼み方は、困りごとではない
    for (const q of ['大人の男になる歌', '地味な女の子の歌']) expect(ids(q, 'screen'), q).not.toContain('tool:ai-producer')
  })

  it('「切ない」を「切」と切って見せない', () => {
    expect(clueWords('切ない恋の歌')).toEqual(['切ない', '恋'])
    expect(clueWords('切なくて明るい')).toContain('切ない')
    expect(clueWords('夜の海')).toEqual(['夜', '海'])
  })
})

describe('進み具合で曲を探す', () => {
  const list = buildSearchDocs({
    songs: SONG_STATUS.map((s) => ({ ...createSong(`${s.id}の題`), id: s.id, status: s.id, lyrics: s.id === 'idea' ? '読みかけの手紙' : '' })),
    ownPrompts: [], home: null, news: [],
  })
  const found = (q: string) => lookUp(list, q, intentsOf(q)).results.find((r) => r.group === 'song')?.hits.map((h) => h.doc.id) ?? []

  it('「公開済みの曲」「作りかけの曲」で、その曲が出る', () => {
    for (const q of ['公開済み', '公開済みの曲', '公開した曲', '公開済みの曲を']) expect(found(q), q).toEqual(['published'])
    for (const q of ['作りかけの曲', '制作中', '制作中の曲', '未公開の曲', '作りかけの曲だけ']) expect(found(q), q).toEqual(['idea', 'lyrics', 'suno', 'mv'])
    expect(found('構想の曲')).toEqual(['idea'])
  })

  it('一部だけ同じ言葉では、進み具合の曲を出さない', () => {
    expect(found('公開')).toEqual([])
    expect(found('歌詞')).toEqual([])
  })
})

describe('言葉の切れ目を見て探す', () => {
  it('「Udio」で、Studio をふくむものを出さない。ChatGPT の GPT は見つかる', () => {
    expect(ids('Udio', 'screen')).toEqual([])
    expect(ids('Udio', 'guide')).toEqual(['guide:udio'])
    expect(ids('Udio', 'news')).toEqual(['news:n2'])
    expect(ids('GPT', 'guide')[0]).toBe('guide:chatgpt')
    expect(matchesQuery(['AI Music Studio が公開'], 'Udio')).toBe(false)
  })

  it('長いカタカナ語の途中に当たったものは、後ろに並べる', () => {
    expect(ids('ロック', 'song')).toEqual(['rock', 'baroque'])
    expect(ids('ラップ', 'song')).toEqual(['rock', 'baroque'])
    expect(ids('バロック', 'song')).toEqual(['baroque'])
  })
})

describe('文で探したとき', () => {
  it('手がかりの言葉で探しなおし、そのことを返す', () => {
    const r = look('灯台の曲はどこかで聞ける？')
    expect(r.clues).toEqual(['灯台'])
    expect(r.results[0].hits[0].doc.id).toBe('song:light'.replace('song:', ''))
    expect(look('著作権が気になる')).toMatchObject({ clues: ['著作権'], unused: [] })
  })

  it('使わなかった言葉は、黙って捨てずに返す', () => {
    expect(look('雨の日のカフェで流れるボサノバ')).toMatchObject({ clues: ['雨'], unused: ['カフェ', 'ボサノバ'] })
  })

  it('書いたとおりに見つかったら、言葉を分けない', () => {
    expect(look('灯りが消えた')).toMatchObject({ clues: null, unused: [] })
  })

  it('曲の頼み方に、ニュースを混ぜない', () => {
    expect(ids('結婚式で流す曲', 'news')).toEqual(['news:n4'])
    expect(look('結婚式で流す曲', true).results).toEqual([])
  })

  it('したいことを書いた文に、言葉が同じだけのニュースを並べない。知りたいことには、ニュースも出す', () => {
    for (const q of ['目標を管理したい', '訴訟を記録したいです', '目標を整理したい。']) expect(ids(q, 'news'), q).toEqual([])
    expect(ids('訴訟を確認したい', 'news')).toEqual(['news:n2'])
    expect(ids('訴訟について知りたい', 'news')).toEqual(['news:n2'])
  })

  it('動きの言葉や助詞だけでは、探しなおさない', () => {
    for (const q of ['問い合わせ', '聞こえるかな', '下げてほしい', 'これって何ですか']) expect(clueWords(q).filter((w) => w.length < 2), q).toEqual([])
    expect(look('聞こえるかな').results).toEqual([])
    expect(clueWords('夜の海を走る歌')).toEqual(['夜', '海'])
    expect(clueWords('8ビットのゲーム音楽')).toEqual(['8ビット', 'ゲーム'])
  })

  it('1文字の漢字を、ニュースの「目標」などに当てない', () => {
    expect(look('目が疲れる').results.map((r) => r.group)).not.toContain('news')
  })
})
