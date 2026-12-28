/**
 * できた曲を直すための Suno の機能と、使えるプラン。
 *
 * 使えるプランは、公式の料金表（https://suno.com/pricing）かヘルプに書いてあるものだけを 'all' / 'paid' / 'premier' とする。
 * どちらにも書いていないものは 'unknown'（画面では「公式の料金表とヘルプに見当たりません」と添える）。
 *
 * 2026-12-28 に確かめたこと：
 * - 料金表の「Remix songs (extend, cover, adjust speed)」は、無料をふくむ全プランで可。
 * - Adjust Speed（曲の速さを変える）は、ヘルプで Remix の機能の1つとされ、公式の案内（https://suno.com/tools/audio-trimmer）に
 *   「Remix can adjust its speed on any plan」とある。どこまで変えられるか・声の高さがどうなるかは、書かれていない。
 * - Personas は、料金表で「Pro の機能（personas and advanced editing）」と書かれている。
 * - Edit Lyrics・Remaster・Variety・Max Mode・Exclude は、料金表にもヘルプの記事にも、使えるプランの記載が無い。
 */
export const SUNO_FEATURES_CHECKED_AT = '2026-12-28'

/** all＝全プラン／paid＝Pro 以上／premier＝Premier と Platinum／unknown＝公式に記載が見つからない */
export type FeaturePlans = 'all' | 'paid' | 'premier' | 'unknown'

export interface SunoFeature {
  name: string
  /** ひとことで何をするものか */
  plain: string
  plans: FeaturePlans
  /** 機能の使い方の公式の説明（プランの出どころは、上に書いた料金表） */
  sourceUrl: string
}

export const SUNO_FEATURES = {
  editLyrics: {
    name: 'Edit Lyrics', plain: '曲をなるべく保ったまま、歌詞だけを直す機能（Web だけ）',
    plans: 'unknown', sourceUrl: 'https://help.suno.com/en/articles/15021953',
  },
  remaster: {
    name: 'Remaster', plain: '曲はそのままで、音の仕上がりだけを作り直す機能',
    plans: 'unknown', sourceUrl: 'https://help.suno.com/en/articles/8105281',
  },
  cover: {
    name: 'Cover', plain: 'メロディを元に、雰囲気や声を変えて作り直す機能',
    plans: 'all', sourceUrl: 'https://help.suno.com/en/articles/6050497',
  },
  extend: {
    name: 'Extend', plain: '選んだ位置から先を作り直して、つなげる機能',
    plans: 'all', sourceUrl: 'https://help.suno.com/en/articles/13924929',
  },
  adjustSpeed: {
    name: 'Adjust Speed', plain: 'できた曲の速さを変える機能（Remix の中にあります）',
    plans: 'all', sourceUrl: 'https://help.suno.com/en/articles/5675265',
  },
  variety: {
    name: 'Variety', plain: 'スタイル欄の言葉を Suno がどれくらい変えてよいかの目盛り（0〜4）',
    plans: 'unknown', sourceUrl: 'https://help.suno.com/en/articles/13924481',
  },
  maxMode: {
    name: 'Max Mode', plain: 'クレジットを多く使って、ていねいに作る設定',
    plans: 'unknown', sourceUrl: 'https://help.suno.com/en/articles/13924481',
  },
  exclude: {
    name: 'Exclude', plain: '入れてほしくない音を書く欄',
    plans: 'unknown', sourceUrl: 'https://help.suno.com/en/articles/3161921',
  },
  personas: {
    name: 'Style Personas', plain: '気に入った曲の雰囲気や声を、次の曲でも使う機能（Voices の中にあります）',
    plans: 'paid', sourceUrl: 'https://help.suno.com/en/articles/11362433',
  },
  stems: {
    name: 'Get Stems', plain: '曲を、歌・ドラム・ベースなどの音に分ける機能',
    plans: 'paid', sourceUrl: 'https://help.suno.com/en/articles/13925185',
  },
  vocalTune: {
    name: 'Vocal Tune', plain: 'Studio 2.1 で、録音した歌や取り込んだ歌の音程を直す機能',
    plans: 'premier', sourceUrl: 'https://suno.com/blog/studio-2-1',
  },
  studio: {
    name: 'Suno Studio', plain: '曲を並べて編集する画面',
    plans: 'premier', sourceUrl: 'https://suno.com/blog/studio-2-1',
  },
  v61: {
    name: 'v6.1', plain: '音のこもりや発音を改善したと公式が説明している版',
    plans: 'paid', sourceUrl: 'https://suno.com/blog/v6-1-and-v6-1-wild-crisper-vocals-more-control-and-bigger-exploration',
  },
  wild: {
    name: 'v6.1-wild', plain: '作るたびの違いが大きくなる版',
    plans: 'paid', sourceUrl: 'https://suno.com/blog/v6-1-and-v6-1-wild-crisper-vocals-more-control-and-bigger-exploration',
  },
} as const satisfies Record<string, SunoFeature>

export type SunoFeatureId = keyof typeof SUNO_FEATURES
