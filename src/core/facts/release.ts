/**
 * 配信・公開のルール（AIで作った曲を外に出すときに確かめること）。
 *
 * ■ なぜ1か所に集めるか
 * 2026年の後半だけで YouTube・Tidal・TuneCore Japan・Spotify のルールが変わった。
 * ここだけ直せば画面に行き渡るようにし、どの項目にも確認日と公式の出どころを付ける。
 *
 * ■ 書き方の約束
 * - 公式の文章で確かめたことだけを言い切る。書かれていないことは「書かれていません」「未確認」と書く。
 *   （v6.1 が TuneCore Japan の承認に入るか、自分の歌詞を歌わせた曲の区分、など）
 * - 「出せます」「通ります」とは書かない。最後に決めるのは、それぞれのサービス。
 * - 中身を直したら、その項目の asOf も直す。90日たつと画面が自分から注意を出す。
 */
import { SUNO_DOWNLOADS } from './suno'

/** 公開先。画面の札の並び順でもある */
export const DESTINATIONS = [
  { id: 'youtube', label: 'YouTube' },
  { id: 'shorts', label: 'YouTubeショート' },
  { id: 'tunecore-jp', label: 'TuneCore Japan' },
  { id: 'distrokid', label: 'DistroKid' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'apple-music', label: 'Apple Music' },
  { id: 'tidal', label: 'Tidal' },
  { id: 'tiktok-instagram', label: 'TikTok・Instagram' },
] as const
export type DestinationId = (typeof DESTINATIONS)[number]['id']

/** 曲を作った Suno の版 */
export const SONG_VERSIONS = [
  { id: 'v6.1', label: 'v6.1／v6.1-wild' },
  { id: 'v6', label: 'v6／v6-wild' },
  { id: 'v6-mini', label: 'v6-mini' },
  { id: 'old', label: 'v6 より前（v5.5 など）' },
  { id: 'unknown', label: 'わからない' },
] as const
export type SongVersion = (typeof SONG_VERSIONS)[number]['id']

/** 自分の手で作った部分 */
export const OWN_PARTS = [
  { id: 'vocal', label: '自分の歌を録って重ねた' },
  { id: 'play', label: '自分の演奏を録って重ねた' },
  { id: 'lyrics', label: '歌詞を自分で書いた' },
  { id: 'none', label: 'どれもしていない' },
] as const
export type OwnPart = (typeof OWN_PARTS)[number]['id']

/** 自分の手が入っている度合い。ルールの分かれ目は「録音に自分の音があるか」 */
export type OwnKind = 'audio' | 'lyrics' | 'none' | 'unknown'

export function ownKind(parts: readonly string[]): OwnKind {
  if (parts.includes('vocal') || parts.includes('play')) return 'audio'
  if (parts.includes('lyrics')) return 'lyrics'
  return parts.includes('none') ? 'none' : 'unknown'
}

/**
 * stop … このままだと出せない・消されることがある
 * must … 出す前に必ずやること
 * care … 人によって大事になること
 * know … 知っておけばよいこと
 */
export type RuleSeverity = 'stop' | 'must' | 'care' | 'know'

export interface ReleaseRule {
  id: string
  service: 'youtube' | 'tunecore-jp' | 'distrokid' | 'spotify' | 'apple-music' | 'tidal' | 'sns' | 'suno'
  /** 続きの一覧に出す、やることの見出し */
  title: string
  text: string
  action: string
  severity: RuleSeverity
  /** 当てはまる人だけに出すための条件。書いていない条件は問わない */
  when?: { version?: (SongVersion | '')[]; own?: OwnKind[]; free?: boolean }
  asOf: string
  sourceUrl: string
  /** 出どころが2つに分かれているときの、もう1つ */
  moreUrl?: string
}

export const SERVICE_LABEL: Record<ReleaseRule['service'], string> = {
  youtube: 'YouTube',
  'tunecore-jp': 'TuneCore Japan',
  distrokid: 'DistroKid',
  spotify: 'Spotify',
  'apple-music': 'Apple Music',
  tidal: 'Tidal',
  sns: 'TikTok・Instagram',
  suno: 'Suno の利用条件',
}

const ASOF = '2026-12-28'
const YT_DISCLOSE = 'https://support.google.com/youtube/answer/14328491'
const YT_CLASS = 'https://support.google.com/youtube/answer/17124251'
const TCJ_TOOLS = 'https://support.tunecore.co.jp/hc/ja/articles/45273817681945'
const TCJ_REVIEW = 'https://support.tunecore.co.jp/hc/ja/articles/63703120745625'
const TIDAL = 'https://support.tidal.com/hc/en-us/articles/48031883413521-AI-Policy'

export const RELEASE_RULES: ReleaseRule[] = [
  // ---------- Suno の利用条件（公開先に関係なく、いつも見る） ----------
  {
    id: 'suno-free', service: 'suno', severity: 'stop', when: { free: true },
    title: '有料プランで落とした音源かを確かめる',
    text: '無料プランで落とした曲は、商用（収益化や配信での販売）には使えません。',
    action: '収益化や配信をするなら、有料プランの枠の中でダウンロードした音源を使ってください。',
    asOf: ASOF, sourceUrl: 'https://help.suno.com/en/articles/13926209',
  },
  {
    id: 'suno-quota', service: 'suno', severity: 'must', when: { free: false },
    title: 'Suno から正しくダウンロードした音源を使う',
    text: `商用に使えるのは、有料プランの月の枠（Pro ${SUNO_DOWNLOADS.pro}曲・Premier ${SUNO_DOWNLOADS.premier}曲・Platinum ${SUNO_DOWNLOADS.platinum}曲）の中で、認められた方法で落とした曲だけです。Studio からの書き出しは、この枠に数えられません。`,
    action: '画面の録音などではなく、Suno のダウンロード（または Studio の書き出し）で落とした音源を使ってください。',
    asOf: ASOF, sourceUrl: 'https://suno.com/terms',
  },
  {
    id: 'suno-remix', service: 'suno', severity: 'care',
    title: '元の曲が自分のものかを確かめる',
    text: 'ほかの人の曲を Remix（カバーや延長）した曲は、どのプランでも商用に使えません。',
    action: 'Cover や Extend を使ったなら、元の曲が自分の曲だったかを思い出してください。',
    asOf: ASOF, sourceUrl: 'https://help.suno.com/en/articles/5663873',
  },

  // ---------- YouTube ----------
  {
    id: 'youtube-disclose', service: 'youtube', severity: 'must',
    title: 'YouTube で「AIを使った」と開示する',
    text: '動画の主役になっている音楽をAIで作ったときは、開示が必要です。開示しただけで、広がり方や収益の資格が変わることはない、と書かれています。',
    action: 'アップロードのとき、YouTube Studio の「AI use（AIの使用）」で「はい」を選んでください。',
    asOf: ASOF, sourceUrl: YT_DISCLOSE,
  },
  {
    id: 'youtube-revenue', service: 'youtube', severity: 'care', when: { own: ['none', 'lyrics', 'unknown'] },
    title: '収益の入り方が変わりはじめたことを知っておく',
    text: 'まるごとAIで作られた曲を、YouTube Premium と YouTube Music の会員からの分配から外す変更が、順番に始まっています（2026年12月4日発表）。広告つきの再生の収益は残る、と DistroKid が説明しています。投稿が禁止されたわけではありません。',
    action: '収益をあてにしているなら、広告の分だけで考えておくと安全です。',
    asOf: ASOF, sourceUrl: 'https://blog.youtube/news-and-events/youtube-ai-music-artist-protections/',
    moreUrl: 'https://support.distrokid.com/hc/en-us/articles/58356210394643-Why-did-my-YouTube-royalties-change-for-AI-generated-music',
  },
  {
    id: 'youtube-class-none', service: 'youtube', severity: 'care', when: { own: ['none'] },
    title: '申告の区分を「まるごとAI」で考える',
    text: 'プロンプトを入れて落としただけの曲は、「まるごとAI（Fully Gen AI）」の例として挙げられています。',
    action: '配信代行の申告欄で区分を聞かれたら、「一部だけAI」を選ばないようにしてください。',
    asOf: ASOF, sourceUrl: YT_CLASS,
  },
  {
    id: 'youtube-class-lyrics', service: 'youtube', severity: 'care', when: { own: ['lyrics'] },
    title: '「一部だけAI」と決めつけない',
    text: '自分で書いた歌詞を Suno に歌わせた曲が、「まるごとAI」と「一部だけAI」のどちらになるかは、公式の例に出ていません。',
    action: '区分を聞かれたら、公式の説明を読んでから選んでください。迷うときは、配信代行に聞くのが確実です。',
    asOf: ASOF, sourceUrl: YT_CLASS,
  },
  {
    id: 'youtube-class-audio', service: 'youtube', severity: 'know', when: { own: ['audio'] },
    title: '自分で録った素材を残しておく',
    text: 'AIの伴奏に自分の歌や演奏を重ねた曲は、「一部だけAI（Partly Gen AI）」の例として挙げられています。',
    action: '自分で録った歌や演奏の元のファイルを、消さずに残しておいてください。',
    asOf: ASOF, sourceUrl: YT_CLASS,
  },
  {
    id: 'youtube-label', service: 'youtube', severity: 'know',
    title: 'YouTube Music の表示',
    text: 'YouTube Music では、主に生成AIで作られた曲の再生画面に、そのことが表示されます（2026年10月14日から）。',
    action: '概要欄にも、AIをどこに使ったかを自分の言葉で書いておくと、見た人に伝わります。',
    asOf: ASOF, sourceUrl: 'https://blog.youtube/news-and-events/youtube-music-ai-labels/',
  },

  // ---------- TuneCore Japan ----------
  {
    id: 'tunecore-jp-old', service: 'tunecore-jp', severity: 'stop', when: { version: ['old'] },
    title: 'TuneCore Japan に出すなら、v6 以降で作り直す',
    text: '承認されているのは「Suno V6（旧バージョンは対象外）」です。v6 より前に作った音源は、新しい版で延長やリマスターをしても、通らないことがあると書かれています。',
    action: 'この曲を出したいなら、延長やリマスターではなく、v6 以降で最初から作り直してください。',
    asOf: ASOF, sourceUrl: TCJ_TOOLS,
  },
  {
    id: 'tunecore-jp-unlisted', service: 'tunecore-jp', severity: 'care', when: { version: ['v6.1', 'v6-mini'] },
    title: '使った版が承認に入るかを確かめる',
    text: '承認ツールの書き方は「Suno V6（旧バージョンは対象外）」だけで、v6.1 や v6-mini が入るかどうかは書かれていません（未確認）。',
    action: '出す前に、いまのヘルプを読むか、TuneCore Japan に問い合わせてください。',
    asOf: ASOF, sourceUrl: TCJ_TOOLS,
  },
  {
    id: 'tunecore-jp-v6', service: 'tunecore-jp', severity: 'care', when: { version: ['v6'] },
    title: '元の曲の版も確かめる',
    text: '承認ツールの一覧に「Suno V6（旧バージョンは対象外）」があります。ただし、一覧にある版で作っても、審査に通ると約束されたわけではありません。',
    action: '延長や Cover をした曲なら、元の曲も v6 で作ったものかを、Suno の曲の画面で確かめてください。',
    asOf: ASOF, sourceUrl: TCJ_TOOLS,
  },
  {
    id: 'tunecore-jp-version', service: 'tunecore-jp', severity: 'care', when: { version: ['unknown', ''] },
    title: 'どの版で作った曲かを確かめる',
    text: '承認されているツールは「Google Flow Music (Lyria)」と「Suno V6（旧バージョンは対象外）」です。',
    action: 'Suno の曲の画面で、作った版を確かめてください。延長や Cover をした曲は、元の曲の版も見ます。',
    asOf: ASOF, sourceUrl: TCJ_TOOLS,
  },
  {
    id: 'tunecore-jp-declare', service: 'tunecore-jp', severity: 'must',
    title: 'AIを使った場所を4つに分けて書き出す',
    text: '登録のときに、AIを使ったことの申告が必須です。項目は、ジャケット画像・音源・作詞・作曲に分かれています。',
    action: '4つのそれぞれについて「AIを使った／使っていない」を先に書き出しておくと、登録で迷いません。',
    asOf: ASOF, sourceUrl: TCJ_REVIEW,
  },
  {
    id: 'tunecore-jp-proof', service: 'tunecore-jp', severity: 'must',
    title: '作った証拠を保存しておく',
    text: '出した曲はすべて外部のしくみで調べられます。配信できるかどうかを、前もって教えてもらうことはできません。',
    action: 'サービス名・版・作った日が分かる画面と、有料プランの領収書を、曲ごとに保存しておいてください。',
    asOf: ASOF, sourceUrl: TCJ_REVIEW,
  },
  {
    id: 'tunecore-jp-format', service: 'tunecore-jp', severity: 'know',
    title: '音源の形式',
    text: '勧められている音源は、WAV・16／24／32bit・44.1〜192kHz・ステレオ・10分以内です。',
    action: 'MP3 しか手元に無いときは、WAV で落とし直してください（Suno の WAV は Pro 以上・Web だけ）。',
    asOf: ASOF, sourceUrl: 'https://support.tunecore.co.jp/hc/ja/articles/4413996303641',
  },

  // ---------- DistroKid ----------
  {
    id: 'distrokid-credits', service: 'distrokid', severity: 'must',
    title: 'DistroKid の「AI Credits」を埋める',
    text: 'AIで作った曲も受け付けています。条件は、権利をすべて自分が持つこと、だれかになりすまさないこと、大量生成のスパムにしないこと、権利を侵害しないことの4つです。',
    action: '登録画面の「AI Credits」で、AIを使ったところを申告してください。申告しなくても、検出のしくみで表示が付くことがあります。',
    asOf: ASOF, sourceUrl: 'https://support.distrokid.com/hc/en-us/articles/50784235803411-What-Are-AI-Credits',
  },

  // ---------- Tidal ----------
  {
    id: 'tidal-full', service: 'tidal', severity: 'stop', when: { own: ['none'] },
    title: '配信先から Tidal を外す',
    text: 'まるごとAIで作られた録音は受け付けず、すでにある曲も削除されます（2026年12月9日から）。',
    action: '配信代行の画面で、Tidal の選択を外してください。残したいなら、自分の歌や演奏を録って重ねる必要があります。',
    asOf: ASOF, sourceUrl: TIDAL,
  },
  {
    id: 'tidal-maybe', service: 'tidal', severity: 'stop', when: { own: ['lyrics', 'unknown'] },
    title: 'Tidal を外すかどうかを決める',
    text: 'まるごとAIで作られた録音は受け付けず、すでにある曲も削除されます（2026年12月9日から）。歌詞だけを自分で書いた曲がどう見られるかは、確かめられていません。',
    action: '歌も伴奏も Suno が作った音源なら、受け付けられないものと考えて、Tidal を外しておくのが安全です。',
    asOf: ASOF, sourceUrl: TIDAL,
  },
  {
    id: 'tidal-audio', service: 'tidal', severity: 'care', when: { own: ['audio'] },
    title: '最後の音源をどこから書き出したかを確かめる',
    text: '自分の歌を使っていても、伴奏を生成ツールに作らせ、最後の音源をそのツールから書き出した曲は、「まるごとAI」と判定されることがあると書かれています。',
    action: '最後に音をまとめたのが Suno の中か、自分の編集ソフトかを確かめてから、公式の線引きを読んでください。',
    asOf: ASOF, sourceUrl: TIDAL,
  },

  // ---------- Spotify ----------
  {
    id: 'spotify-persona', service: 'spotify', severity: 'care',
    title: 'アーティスト名の見せ方を決める',
    text: 'AIで作ったアーティスト像（実在の人を表していない名義）には「AI Persona」の表示が付き、編集部やおすすめの再生リストには、既定では出なくなります。見られるのは曲の作り方ではなく、名義のほうです。いまも順次広がっているところです。',
    action: 'だれが作っている名義なのかを、プロフィールに書いておいてください。架空のAIアーティストとして出すなら、自己申告の案内も読んでください。',
    asOf: ASOF, sourceUrl: 'https://support.spotify.com/us/artists/article/ai-personas/',
  },
  {
    id: 'spotify-loudness', service: 'spotify', severity: 'know',
    title: '音の大きさの目安',
    text: 'Spotify の目安は、全体の大きさが -14 LUFS、いちばん大きい瞬間が -1 dBTP 以下です。-14 LUFS より大きいまま出すなら、-2 dBTP 以下が勧められています（LUFS は聴こえる大きさ、dBTP は音の山の高さの単位）。',
    action: 'Suno の音源は、これより大きいことがあります。出す前に、マスタリング（最後の音の仕上げ）で確かめてください。',
    asOf: ASOF, sourceUrl: 'https://support.spotify.com/us/artists/article/loudness-normalization/',
  },

  // ---------- Apple Music ----------
  {
    id: 'apple-tags', service: 'apple-music', severity: 'must',
    title: 'Apple Music 向けのAIの申告を確かめる',
    text: 'AIが主な部分を作った作品には、配信代行が「AIを使った」という印を付けることが必須になりました（2026年8月に通知、報道による）。聴く人に「Made With AI」と表示されはじめたかは、未確認です。',
    action: '配信代行の画面で、AIの申告欄が空のままになっていないかを確かめてください。',
    asOf: ASOF,
    sourceUrl: 'https://www.musicbusinessworldwide.com/apple-music-to-slap-ai-labels-on-suno-music-but-pushes-the-onus-onto-record-companies/',
  },

  // ---------- TikTok・Instagram ----------
  {
    id: 'sns-unknown', service: 'sns', severity: 'care',
    title: 'TikTok・Instagram のルールを公式で確かめる',
    text: 'この2つで、AIで作った音楽をどう表示すればよいかは、このツールではまだ確かめられていません（未確認）。',
    action: '投稿の前に、アプリのヘルプで「AI」と検索して、表示の決まりを読んでください。',
    asOf: ASOF, sourceUrl: 'https://support.tiktok.com/',
  },
]

const SERVICES_OF: Record<DestinationId, ReleaseRule['service'][]> = {
  youtube: ['youtube'],
  shorts: ['youtube'],
  'tunecore-jp': ['tunecore-jp'],
  distrokid: ['distrokid'],
  spotify: ['spotify'],
  'apple-music': ['apple-music'],
  tidal: ['tidal'],
  'tiktok-instagram': ['sns'],
}

const SEVERITY_ORDER: Record<RuleSeverity, number> = { stop: 0, must: 1, care: 2, know: 3 }

export interface ReleaseSituation {
  destinations: readonly string[]
  version: string
  ownParts: readonly string[]
  /** 無料プランで落としたか。分からなければ null（分からないときは、枠の話のほうを出す） */
  free: boolean | null
}

/** その人に当てはまるルールだけを、急ぐ順に */
export function rulesFor(situation: ReleaseSituation): ReleaseRule[] {
  const services = new Set<ReleaseRule['service']>(['suno'])
  for (const d of situation.destinations) {
    for (const s of SERVICES_OF[d as DestinationId] ?? []) services.add(s)
  }
  const own = ownKind(situation.ownParts)
  const known = SONG_VERSIONS.some((v) => v.id === situation.version)
  const version = known ? (situation.version as SongVersion) : ''
  return RELEASE_RULES
    .filter((r) => services.has(r.service))
    .filter((r) => !r.when?.version || r.when.version.includes(version))
    .filter((r) => !r.when?.own || r.when.own.includes(own))
    .filter((r) => r.when?.free === undefined || r.when.free === (situation.free ?? false))
    .map((r, i) => ({ r, i }))
    .sort((a, b) => SEVERITY_ORDER[a.r.severity] - SEVERITY_ORDER[b.r.severity] || a.i - b.i)
    .map(({ r }) => r)
}

/** 並んでいる項目のうち、いちばん古い確認日（画面には、これを代表として出す） */
export function oldestCheckedAt(rules: readonly { asOf: string }[]): string {
  return rules.reduce((min, r) => (min === '' || r.asOf < min ? r.asOf : min), '')
}
