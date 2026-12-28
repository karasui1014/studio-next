/**
 * AIプロデューサーが使う言葉の表（ジャンル・雰囲気・声・楽器）。
 *
 * ■ 元のデータ
 * スタイルプロンプト工房の data.js（2026年8月12日の版）から、ジャンル30・雰囲気20・声・楽器を写した。
 * tag / inst / prod / excl の英語は工房の元データなので、言い換えない。
 * 工房のほうが増えたら、ここも足す。
 *
 * ■ ここで足したもの
 * ja … 日本語でどう書かれるか（「懐かし」のように、送りがなの手前まで）
 * en … 英語のプロンプトで見かける別の書き方。照合は語の境界を見る（trap を rap と読まないため）
 */

export interface Genre {
  id: string
  label: string
  /** スタイル欄に入れる英語（工房の元データ） */
  tag: string
  /** [下限, 上限, おすすめ] */
  bpm: [number, number, number]
  inst: string[]
  prod: string
  excl: string
  moods: string[]
  ja: string[]
  en: string[]
}

export const GENRES: Genre[] = [
  {
    id: 'jpop', label: 'J-POP', tag: 'J-pop', bpm: [90, 135, 120],
    inst: ['bright synth', 'clean electric guitar', 'punchy drums'], prod: 'polished radio-ready mix',
    excl: 'lo-fi, muddy mix', moods: ['uplifting', 'romantic', 'hopeful'],
    ja: ['J-POP', 'Jポップ', '邦楽ポップ', 'ポップス', 'ポップソング', 'ポップ'],
    en: ['j-pop', 'jpop', 'j pop', 'japanese pop'],
  },
  {
    id: 'citypop', label: 'シティポップ', tag: 'Japanese city pop', bpm: [95, 115, 104],
    inst: ['electric piano', 'slap bass', 'clean funk guitar'], prod: '80s analog warmth',
    excl: 'EDM drop, distorted guitar', moods: ['nostalgic', 'romantic', 'chill'],
    ja: ['シティポップ', 'シティーポップ'],
    en: ['japanese city pop', 'city pop', 'citypop', 'city-pop'],
  },
  {
    id: 'lofi', label: 'Lo-fi ヒップホップ', tag: 'lo-fi hip hop', bpm: [60, 90, 75],
    inst: ['warm Rhodes piano', 'vinyl crackle', 'soft boom bap drums'], prod: 'dusty lo-fi texture',
    excl: 'loud drums, EDM synth', moods: ['chill', 'nostalgic', 'cozy'],
    ja: ['ローファイ', 'lo-fiヒップホップ'],
    en: ['lo-fi hip hop', 'lofi hip hop', 'lo-fi', 'lofi', 'lo fi', 'chillhop'],
  },
  {
    id: 'ballad', label: 'バラード', tag: 'emotional ballad', bpm: [60, 82, 68],
    inst: ['grand piano', 'lush strings', 'soft drums'], prod: 'intimate spacious mix',
    excl: 'EDM, heavy drums, autotune', moods: ['melancholic', 'bittersweet', 'romantic'],
    ja: ['バラード', 'バラッド'],
    en: ['emotional ballad', 'power ballad', 'ballad'],
  },
  {
    id: 'jrock', label: 'J-ROCK', tag: 'J-rock', bpm: [130, 180, 150],
    inst: ['driving electric guitar', 'tight drums', 'melodic bass'], prod: 'high-energy band sound',
    excl: 'EDM, hip hop beat', moods: ['energetic', 'triumphant', 'bittersweet'],
    ja: ['J-ROCK', 'Jロック', '邦ロック'],
    en: ['j-rock', 'jrock', 'japanese rock'],
  },
  {
    id: 'anison', label: 'アニソン', tag: 'anime opening theme', bpm: [128, 185, 165],
    inst: ['fast electric guitar', 'bright synth lead', 'double-time drums'], prod: 'polished high-energy mix',
    excl: 'lo-fi, slow tempo', moods: ['energetic', 'triumphant', 'hopeful'],
    ja: ['アニソン', 'アニメの主題歌', 'アニメ主題歌', 'アニメソング', 'アニメのオープニング', 'アニメのOP'],
    en: ['anime opening theme', 'anime opening', 'anime theme', 'anime song', 'anison', 'anime'],
  },
  {
    id: 'idol', label: 'アイドルポップ', tag: 'Japanese idol pop', bpm: [120, 152, 138],
    inst: ['sparkling synth', 'four-on-the-floor drums', 'bright brass hits'], prod: 'kawaii bright production',
    excl: 'dark, heavy distortion', moods: ['playful', 'euphoric', 'uplifting'],
    ja: ['アイドルポップ', 'アイドルソング', 'アイドル歌謡', 'アイドル'],
    en: ['japanese idol pop', 'idol pop', 'idol'],
  },
  {
    id: 'vocaloid', label: 'ボカロ系', tag: 'vocaloid style electropop', bpm: [128, 175, 145],
    inst: ['glitchy synth', 'fast arpeggios', 'electronic drums'], prod: 'tight digital production',
    excl: 'acoustic, organic band sound', moods: ['energetic', 'mysterious', 'playful'],
    ja: ['ボカロ', 'ボーカロイド'],
    en: ['vocaloid style electropop', 'vocaloid', 'electropop'],
  },
  {
    id: 'edm', label: 'EDM', tag: 'EDM festival anthem', bpm: [124, 132, 128],
    inst: ['supersaw synth', 'big room drums', 'deep sub bass'], prod: 'massive festival drop',
    excl: 'acoustic, jazz', moods: ['euphoric', 'energetic', 'uplifting'],
    ja: ['ダンスミュージック', 'クラブミュージック', 'フェス系'],
    en: ['edm festival anthem', 'edm', 'big room'],
  },
  {
    id: 'house', label: 'ハウス', tag: 'deep house', bpm: [120, 128, 124],
    inst: ['four-on-the-floor kick', 'warm synth chords', 'groovy bassline'], prod: 'club-ready groove',
    excl: 'rock guitar, ballad', moods: ['chill', 'sensual', 'euphoric'],
    ja: ['ハウスミュージック', 'ディープハウス', 'ハウス'],
    en: ['deep house', 'tropical house', 'house'],
  },
  {
    id: 'techno', label: 'テクノ', tag: 'melodic techno', bpm: [125, 140, 132],
    inst: ['hypnotic synth sequence', 'driving kick', 'dark pads'], prod: 'underground club mix',
    excl: 'acoustic, pop vocals', moods: ['dark', 'mysterious', 'energetic'],
    ja: ['テクノ'],
    en: ['melodic techno', 'techno'],
  },
  {
    id: 'synthwave', label: 'シンセウェイヴ', tag: 'synthwave', bpm: [85, 118, 100],
    inst: ['analog synth pads', 'gated reverb drums', 'Moog bass'], prod: 'retro-futuristic 80s production',
    excl: 'acoustic, organic drums', moods: ['nostalgic', 'dreamy', 'mysterious'],
    ja: ['シンセウェイヴ', 'シンセウェーブ', 'シンセウェイブ', 'レトロウェーブ'],
    en: ['synthwave', 'retrowave', 'vaporwave'],
  },
  {
    id: 'hiphop', label: 'ヒップホップ', tag: 'hip hop', bpm: [85, 100, 92],
    inst: ['punchy drums', 'heavy 808 bass', 'minimal melody'], prod: 'loop-based groove',
    excl: 'rock band, EDM drop', moods: ['chill', 'dark', 'playful'],
    ja: ['ヒップホップ'],
    en: ['hip hop', 'hip-hop', 'hiphop', 'boom bap'],
  },
  {
    id: 'trap', label: 'トラップ', tag: 'trap', bpm: [130, 160, 140],
    inst: ['rolling hi-hats', 'booming 808', 'dark synth'], prod: 'modern trap production',
    excl: 'acoustic, jazz', moods: ['dark', 'aggressive', 'sensual'],
    ja: ['トラップ'],
    en: ['trap'],
  },
  {
    id: 'rnb', label: 'R&B', tag: 'smooth R&B', bpm: [65, 95, 80],
    inst: ['silky electric piano', 'finger-snap beat', 'warm bass'], prod: 'silky modern mix',
    excl: 'distorted guitar, EDM drop', moods: ['sensual', 'romantic', 'chill'],
    ja: ['アールアンドビー', 'ネオソウル'],
    en: ['smooth r&b', 'r&b', 'rnb', 'neo soul', 'neo-soul'],
  },
  {
    id: 'funk', label: 'ファンク/ソウル', tag: 'funk soul', bpm: [95, 118, 105],
    inst: ['slap bass', 'wah-wah guitar', 'brass section'], prod: 'tight groovy band sound',
    excl: 'EDM, lo-fi', moods: ['playful', 'energetic', 'sensual'],
    ja: ['ファンク', 'ソウルミュージック', 'ソウル', 'ディスコ'],
    en: ['funk soul', 'funk', 'soul', 'disco'],
  },
  {
    id: 'jazz', label: 'ジャズ', tag: 'jazz', bpm: [60, 140, 92],
    inst: ['piano trio', 'upright bass', 'brush kit drums'], prod: 'intimate room sound',
    excl: 'EDM, distortion, autotune', moods: ['chill', 'sensual', 'nostalgic'],
    ja: ['ジャズ'],
    en: ['jazz', 'bebop'],
  },
  {
    id: 'bossa', label: 'ボサノバ', tag: 'bossa nova', bpm: [110, 132, 120],
    inst: ['nylon guitar', 'soft percussion', 'smooth bass'], prod: 'warm cafe atmosphere',
    excl: 'heavy drums, synth', moods: ['chill', 'romantic', 'cozy'],
    ja: ['ボサノバ', 'ボサノヴァ', 'ボッサ'],
    en: ['bossa nova', 'bossa'],
  },
  {
    id: 'acoustic', label: 'フォーク/アコギ', tag: 'acoustic folk', bpm: [80, 112, 95],
    inst: ['fingerstyle acoustic guitar', 'soft strings', 'light percussion'], prod: 'organic natural recording',
    excl: 'synth, electronic drums, autotune', moods: ['peaceful', 'nostalgic', 'hopeful'],
    ja: ['フォークソング', 'フォーク', 'アコースティック', 'アコギの弾き語り', 'ギター弾き語り', 'ギターの弾き語り', '弾き語り'],
    en: ['acoustic folk', 'folk', 'singer-songwriter'],
  },
  {
    id: 'orchestral', label: 'オーケストラ/劇伴', tag: 'cinematic orchestral', bpm: [60, 140, 85],
    inst: ['sweeping strings', 'french horns', 'timpani rolls'], prod: 'wide cinematic mix',
    excl: 'pop drums, synth', moods: ['epic', 'mysterious', 'triumphant'],
    ja: ['オーケストラ', '劇伴', '映画音楽', 'サウンドトラック', 'サントラ'],
    en: ['cinematic orchestral', 'orchestral', 'film score', 'soundtrack', 'cinematic'],
  },
  {
    id: 'wafu', label: '和風エピック', tag: 'epic Japanese orchestral', bpm: [70, 130, 90],
    inst: ['taiko drums', 'shakuhachi flute', 'koto'], prod: 'cinematic hybrid production',
    excl: 'EDM, western pop', moods: ['epic', 'mysterious', 'triumphant'],
    ja: ['和風エピック', '和風', '和テイスト'],
    en: ['epic japanese orchestral', 'japanese traditional', 'wagakki'],
  },
  {
    id: 'enka', label: '演歌/歌謡曲', tag: 'enka Japanese traditional ballad', bpm: [58, 80, 65],
    inst: ['kobushi vibrato melody', 'strings', 'shamisen'], prod: 'classic showa-era production',
    excl: 'EDM, rock, rap', moods: ['melancholic', 'nostalgic', 'bittersweet'],
    ja: ['演歌'],
    en: ['enka japanese traditional ballad', 'enka'],
  },
  {
    id: 'metal', label: 'メタル', tag: 'heavy metal', bpm: [140, 200, 160],
    inst: ['distorted guitar riffs', 'double bass drums', 'aggressive bass'], prod: 'wall of sound',
    excl: 'pop, acoustic, chill', moods: ['aggressive', 'dark', 'epic'],
    ja: ['ヘヴィメタル', 'ヘビーメタル', 'ヘビメタ', 'メタル'],
    en: ['heavy metal', 'metalcore', 'metal'],
  },
  {
    id: 'punk', label: 'パンクロック', tag: 'punk rock', bpm: [160, 200, 180],
    inst: ['power chords', 'fast drums', 'raw bass'], prod: 'raw garage energy',
    excl: 'polished pop, EDM', moods: ['aggressive', 'energetic', 'playful'],
    ja: ['パンクロック', 'パンク'],
    en: ['punk rock', 'pop punk', 'punk'],
  },
  {
    id: 'reggae', label: 'レゲエ', tag: 'reggae', bpm: [60, 90, 75],
    inst: ['offbeat guitar skank', 'deep bass', 'laid-back drums'], prod: 'sunny island groove',
    excl: 'EDM, metal', moods: ['chill', 'peaceful', 'playful'],
    ja: ['レゲエ'],
    en: ['reggae', 'dancehall'],
  },
  {
    id: 'gospel', label: 'ゴスペル', tag: 'gospel', bpm: [70, 110, 85],
    inst: ['hammond organ', 'choir claps', 'soulful piano'], prod: 'uplifting live church sound',
    excl: 'EDM, dark synth', moods: ['uplifting', 'hopeful', 'triumphant'],
    ja: ['ゴスペル'],
    en: ['gospel'],
  },
  {
    id: 'ambient', label: 'アンビエント', tag: 'ambient', bpm: [50, 80, 60],
    inst: ['evolving pads', 'soft piano', 'field recordings'], prod: 'spacious ethereal texture',
    excl: 'drums, percussion', moods: ['peaceful', 'dreamy', 'mysterious'],
    ja: ['アンビエント', '環境音楽'],
    en: ['ambient'],
  },
  {
    id: 'chiptune', label: 'チップチューン', tag: 'chiptune', bpm: [120, 160, 140],
    inst: ['8-bit square wave leads', 'chip arpeggios', 'retro game drums'], prod: 'retro game console sound',
    excl: 'acoustic, orchestral', moods: ['playful', 'energetic', 'nostalgic'],
    ja: ['チップチューン', 'ファミコン', 'ゲーム音楽', '8ビット', '8bit', 'レトロゲーム'],
    en: ['chiptune', '8-bit', '8bit'],
  },
  {
    id: 'kayoukyoku', label: '昭和歌謡', tag: 'showa kayoukyoku retro Japanese pop', bpm: [100, 132, 116],
    inst: ['retro brass section', 'strings', 'groovy bass'], prod: 'vintage 70s Japanese production',
    excl: 'EDM, trap', moods: ['nostalgic', 'romantic', 'playful'],
    ja: ['昭和歌謡', '歌謡曲', '歌謡ポップス'],
    en: ['showa kayoukyoku retro japanese pop', 'showa kayokyoku', 'kayoukyoku', 'kayokyoku', 'showa pop'],
  },
  {
    id: 'drumnbass', label: 'ドラムンベース', tag: 'drum and bass', bpm: [160, 180, 174],
    inst: ['fast breakbeats', 'deep rolling bass', 'atmospheric pads'], prod: 'high-energy electronic mix',
    excl: 'acoustic, slow ballad', moods: ['energetic', 'dark', 'euphoric'],
    ja: ['ドラムンベース', 'ドラムン'],
    en: ['drum and bass', 'drum & bass', 'drum\'n\'bass', 'dnb', 'd&b'],
  },
]

/**
 * 工房には無いが、よく書かれるジャンル。「指定なし」と間違えないために読み取るだけの表。
 * like は、BPM の範囲や定番の楽器を借りる相手（無ければ補わない）。
 */
export interface ExtraGenre { tag: string; label: string; like?: string; ja: string[]; en: string[] }
export const EXTRA_GENRES: ExtraGenre[] = [
  { tag: 'rock', label: 'ロック', like: 'jrock', ja: ['ロック'], en: ['rock', 'indie rock', 'math rock', 'grunge', 'emo'] },
  { tag: 'rock band sound', label: 'バンドサウンド', like: 'jrock', ja: ['バンドサウンド', 'バンド曲', 'バンドの曲', 'バンド編成', 'バンドっぽ', 'バンド系'], en: ['band sound'] },
  { tag: 'hard rock', label: 'ハードロック', like: 'jrock', ja: ['ハードロック'], en: [] },
  { tag: 'alternative rock', label: 'オルタナティブロック', like: 'jrock', ja: ['オルタナティブロック', 'オルタナロック', 'オルタナティブ', 'オルタナ'], en: [] },
  { tag: 'progressive rock', label: 'プログレ', like: 'jrock', ja: ['プログレッシブロック', 'プログレ'], en: ['prog rock'] },
  { tag: 'post-rock', label: 'ポストロック', ja: ['ポストロック'], en: ['post rock'] },
  { tag: 'shoegaze', label: 'シューゲイザー', ja: ['シューゲイザー', 'シューゲイズ'], en: [] },
  { tag: "rock 'n' roll", label: 'ロックンロール', like: 'jrock', ja: ['ロックンロール', 'ロカビリー'], en: ['rock and roll', 'rockabilly'] },
  { tag: 'melodic hardcore punk', label: 'メロコア', like: 'punk', ja: ['メロコア', '青春パンク'], en: [] },
  { tag: 'pop', label: 'ポップ', like: 'jpop', ja: [], en: ['pop', 'indie pop', 'dance-pop', 'dance pop', 'dream pop', 'new wave'] },
  { tag: 'dance-pop', label: 'ダンスポップ', like: 'edm', ja: ['ダンスポップ', 'ダンスナンバー', 'ダンスチューン', 'ダンス曲'], en: [] },
  { tag: 'synth-pop', label: 'シンセポップ', like: 'synthwave', ja: ['シンセポップ', 'テクノポップ', 'エレクトロポップ'], en: ['synthpop', 'synth pop'] },
  { tag: 'hyperpop', label: 'ハイパーポップ', ja: ['ハイパーポップ'], en: [] },
  { tag: 'pop rock', label: 'ポップロック', like: 'jrock', ja: ['ポップロック'], en: ['pop rock', 'pop-rock', 'power pop', 'pop punk'] },
  { tag: 'K-pop', label: 'K-POP', like: 'idol', ja: ['K-POP', 'Kポップ'], en: ['k-pop', 'kpop'] },
  { tag: "children's song", label: '童謡・こどもの歌', ja: ['童謡', 'こどもの歌', '子どもの歌', '子供の歌', '児童', '子ども向け', '子供向け', 'こども向け', '幼児向け', 'キッズソング'], en: ["children's song", "children's music", 'kids song', 'nursery rhyme'] },
  // 「弾き語り」はフォークと読むが、ピアノの弾き語りにアコギを足すと、別の曲になる
  { tag: 'solo piano and vocals', label: 'ピアノ弾き語り', ja: ['ピアノ弾き語り', 'ピアノの弾き語り', 'ピアノで弾き語り'], en: [] },
  { tag: 'lullaby', label: '子守唄', ja: ['子守唄', '子守歌', 'ララバイ'], en: ['lullaby'] },
  { tag: 'marching band', label: 'マーチ', ja: ['マーチ', '行進曲', 'マーチングバンド', 'ブラスバンド', '吹奏楽'], en: ['march', 'brass band'] },
  { tag: 'waltz', label: 'ワルツ', ja: ['ワルツ', '三拍子', '3拍子'], en: [] },
  { tag: 'hymn', label: '賛美歌', like: 'gospel', ja: ['賛美歌', '讃美歌', '聖歌'], en: [] },
  { tag: 'Christmas song', label: 'クリスマスソング', like: 'jpop', ja: ['クリスマスソング'], en: ['christmas'] },
  { tag: 'Japanese min\'yo folk song', label: '民謡', like: 'wafu', ja: ['民謡', '盆踊り', '音頭'], en: ['min\'yo'] },
  { tag: 'Okinawan folk', label: '沖縄民謡', ja: ['沖縄民謡', '琉球', '沖縄音楽', '沖縄っぽ'], en: ['okinawan'] },
  { tag: 'country', label: 'カントリー', like: 'acoustic', ja: ['カントリー'], en: ['country', 'bluegrass', 'americana'] },
  { tag: 'blues', label: 'ブルース', ja: ['ブルース'], en: ['blues'] },
  { tag: 'latin', label: 'ラテン', ja: ['ラテン', 'サルサ', 'レゲトン', 'サンバ'], en: ['latin', 'salsa', 'reggaeton', 'samba'] },
  { tag: 'tango', label: 'タンゴ', ja: ['タンゴ'], en: [] },
  { tag: 'flamenco', label: 'フラメンコ', ja: ['フラメンコ'], en: [] },
  { tag: 'baroque classical', label: 'バロック', ja: ['バロック'], en: ['baroque'] },
  { tag: 'classical', label: 'クラシック', like: 'orchestral', ja: ['クラシック', '交響曲', 'シンフォニー'], en: ['classical', 'chamber music'] },
  { tag: 'opera', label: 'オペラ', ja: ['オペラ'], en: ['operatic'] },
  { tag: 'musical theatre', label: 'ミュージカル', ja: ['ミュージカル'], en: ['musical theater', 'show tune'] },
  { tag: 'future bass', label: 'フューチャーベース', like: 'edm', ja: ['フューチャーベース'], en: ['future bass', 'electro', 'electronic', 'garage'] },
  { tag: 'dubstep', label: 'ダブステップ', like: 'edm', ja: ['ダブステップ'], en: [] },
  { tag: 'trance', label: 'トランス', like: 'edm', ja: ['トランス'], en: [] },
  { tag: 'eurobeat', label: 'ユーロビート', like: 'edm', ja: ['ユーロビート'], en: [] },
  { tag: 'electronica', label: 'エレクトロニカ', ja: ['エレクトロニカ', 'エレクトロ'], en: [] },
  { tag: 'hardcore', label: 'ハードコア', ja: ['ハードコア'], en: [] },
  { tag: 'drill', label: 'ドリル', like: 'trap', ja: [], en: ['uk drill', 'drill', 'phonk', 'grime'] },
  { tag: 'ska', label: 'スカ', ja: ['スカ', 'スカパンク', 'スカコア'], en: ['ska', 'ska punk'] },
  { tag: 'swing', label: 'スウィング', like: 'jazz', ja: ['スウィング', 'スイング', 'ビッグバンド'], en: ['big band', 'swing', 'ragtime'] },
  { tag: 'celtic', label: 'ケルト', ja: ['ケルト', 'ケルティック', 'アイリッシュ'], en: ['celtic', 'irish folk', 'afrobeat', 'afrobeats', 'world music', 'traditional'] },
]

export interface Mood { id: string; label: string; tag: string; ja: string[]; en: string[] }

export const MOODS: Mood[] = [
  { id: 'nostalgic', label: 'ノスタルジック', tag: 'nostalgic',
    ja: ['懐かし', 'なつかし', 'ノスタルジック', 'ノスタルジー', 'ノスタルジア', '郷愁', 'レトロ', '昭和', '思い出させ', '思い出す', '思い出', '想い出', 'あの頃'], en: ['nostalgic'] },
  { id: 'melancholic', label: '切ない・哀愁', tag: 'melancholic',
    ja: ['切な', 'せつな', '哀愁', '悲し', 'かなし', '哀し', '泣け', '泣ける', '涙', '失恋', '別れ', 'さみし', 'さびし', '寂し', '淋し', '孤独', 'しんみり', 'メランコリック', 'メランコリー'], en: ['melancholic', 'melancholy', 'sad', 'sorrowful', 'heartbreaking'] },
  { id: 'uplifting', label: '前向き', tag: 'uplifting',
    ja: ['前向き', '明る', 'あかる', '応援', '元気', '励ま', 'ポジティブ', '立ち直', '背中を押', '爽やか', 'さわやか', '晴れやか', 'ハッピー', '幸せ', 'しあわせ'], en: ['uplifting', 'cheerful', 'happy', 'feel-good'] },
  { id: 'energetic', label: 'エネルギッシュ', tag: 'energetic',
    ja: ['疾走', 'エネルギッシュ', '激し', 'アップテンポ', 'ノリノリ', 'ノリのいい', '熱い', 'かっこい', 'かっこよ', 'カッコい', 'カッコよ', '格好い', '格好よ', '盛り上が', 'テンションの上が', 'テンションが上が', 'テンション上が', '勢いのある', 'パワフル', '力強', '爆発'], en: ['energetic', 'high-energy', 'powerful', 'driving'] },
  { id: 'dreamy', label: '夢見心地', tag: 'dreamy',
    ja: ['夢見心地', '夢見る', 'ドリーミー', '幻想', '浮遊感', 'ふわふわした'], en: ['dreamy', 'ethereal'] },
  { id: 'chill', label: 'チル・リラックス', tag: 'chill',
    ja: ['チル', 'チルアウト', 'リラックス', '落ち着', '落ちつ', '作業用', 'まったり', 'ゆったり', 'くつろ'], en: ['chill', 'relaxing', 'relaxed', 'mellow', 'calm'] },
  { id: 'dark', label: 'ダーク', tag: 'dark',
    ja: ['ダーク', '暗い', '暗く', '暗め', '闇', '不気味', '怖い', '怖く', 'ホラー'], en: ['dark', 'sinister', 'ominous'] },
  { id: 'epic', label: '壮大', tag: 'epic',
    ja: ['壮大', 'スケールの大き', '荘厳', 'ドラマチック', 'ドラマティック', '映画みたい', '映画のよう'], en: ['epic'] },
  { id: 'romantic', label: 'ロマンチック', tag: 'romantic',
    ja: ['ロマンチック', 'ロマンティック', 'ロマンチスト', '両思い', '片思い', '両想い', '片想い', '恋', 'ラブ', '好きな人', '大好きな人', '好き', '愛', 'ドキドキ'], en: ['romantic', 'heartfelt'] },
  { id: 'mysterious', label: 'ミステリアス', tag: 'mysterious',
    ja: ['ミステリアス', 'ミステリー', 'ミステリ', '神秘', '不思議', '謎め'], en: ['mysterious'] },
  { id: 'hopeful', label: '希望に満ちた', tag: 'hopeful',
    ja: ['希望', '夜明け', '旅立ち', '一歩踏み出', '新しい一歩', 'はじまり', '始まり', '感謝'], en: ['hopeful', 'inspiring'] },
  { id: 'triumphant', label: '高揚・勝利感', tag: 'triumphant',
    ja: ['高揚', '勝利', '勇気', 'ヒーロー', '勝ち取'], en: ['triumphant'] },
  { id: 'bittersweet', label: 'ほろ苦い', tag: 'bittersweet',
    ja: ['ほろ苦', '甘酸っぱ', '青春', '夏の終わり'], en: ['bittersweet'] },
  { id: 'playful', label: '遊び心', tag: 'playful',
    ja: ['遊び心', '楽し', 'たのし', '可愛', 'かわい', 'カワイイ', 'カワイ', '愛らし', '愛くるし', 'コミカル', 'わくわく', 'ワクワク', '笑い', '笑え', '笑っちゃ', '童謡'], en: ['playful', 'fun'] },
  { id: 'sensual', label: 'セクシー', tag: 'sensual',
    ja: ['セクシー', '色っぽ', '大人っぽ', '大人の雰囲気', '艶'], en: ['sensual', 'sexy'] },
  { id: 'aggressive', label: '攻撃的', tag: 'aggressive',
    ja: ['攻撃的', '怒り', '荒々し', '反抗'], en: ['aggressive', 'angry'] },
  { id: 'peaceful', label: '穏やか', tag: 'peaceful',
    ja: ['穏やか', 'おだやか', '静か', '癒し', '癒や', '癒さ', '安らぎ', '安らか', '眠れ', '子守唄', 'やさしい', '優しい', 'やさしく', '優しく', 'のんびり', 'のどか'], en: ['peaceful', 'serene', 'soothing'] },
  { id: 'euphoric', label: '多幸感', tag: 'euphoric',
    ja: ['多幸感', '爽快', 'お祭り騒ぎ', 'パーティー', 'パーティ'], en: ['euphoric'] },
  { id: 'cozy', label: 'あたたかい', tag: 'warm and cozy',
    ja: ['あたたか', 'あったか', 'あったけ', '温か', '暖か', '温っか', '暖っか', 'ほっこり', 'ぬくもり', 'ほっとする', 'ほっとでき'], en: ['warm and cozy', 'cozy'] },
  { id: 'haunting', label: '幽玄・妖しい', tag: 'haunting',
    ja: ['幽玄', '妖し', '妖艶', '怪し'], en: ['haunting', 'eerie'] },
]

/**
 * 工房の20種には無いが、ふだんの言葉でよく書かれる雰囲気。
 * 読めないまま黙って捨てないために足した。near は、打ち消し合うかを見るときに借りる相手。
 */
export interface ExtraMood { id: string; label: string; tag: string; near?: string; ja: string[] }
export const EXTRA_MOODS: ExtraMood[] = [
  { id: 'x-emotional', label: '感情がこもった', tag: 'emotional',
    ja: ['感動', 'エモい', 'エモく', 'エモさ', 'エモめ', 'エモーショナル', '心に染み', '心にしみ', '胸に響', '心に響', '胸を打', '心を打', 'ぐっとくる', 'グッとくる', '嬉し涙', 'うれし涙', 'うるっと'] },
  { id: 'x-sweet', label: '甘い', tag: 'sweet', near: 'romantic', ja: ['甘い', '甘く', '甘め', 'スウィート', 'スイートな'] },
  { id: 'x-elegant', label: '優雅', tag: 'elegant', ja: ['優雅', '上品', '気品', 'エレガント', '華麗'] },
  { id: 'x-stylish', label: 'おしゃれ', tag: 'sleek', ja: ['おしゃれ', 'オシャレ', 'お洒落', 'スタイリッシュ', '都会的', '洗練', 'アーバン'] },
  { id: 'x-heavy', label: '重厚', tag: 'heavy', near: 'dark', ja: ['重厚', '重い', '重たい', '重く', '重め', 'ヘヴィ', 'ヘビー'] },
  { id: 'x-tense', label: '緊張感', tag: 'tense', near: 'dark', ja: ['緊張感', '緊迫', 'スリリング', '不穏', '焦燥'] },
  { id: 'x-festive', label: 'にぎやか', tag: 'festive', near: 'euphoric', ja: ['お祭り', '祭り', 'にぎやか', '賑やか', '華やか'] },
  { id: 'x-mellow', label: 'しっとり', tag: 'mellow', near: 'chill', ja: ['しっとり', 'メロウ'] },
  { id: 'x-light', label: '軽快', tag: 'upbeat', near: 'uplifting', ja: ['軽快', '軽やか', 'うきうき', 'ウキウキ', 'ルンルン'] },
  { id: 'x-passionate', label: '情熱的', tag: 'passionate', ja: ['情熱', '熱血'] },
  { id: 'x-sparkling', label: 'きらきらした', tag: 'sparkling', near: 'uplifting', ja: ['きらきら', 'キラキラ', 'きらめ', '煌め', 'まばゆ'] },
  { id: 'x-airy', label: '澄んだ', tag: 'airy', near: 'peaceful', ja: ['透明感', '透き通', '澄んだ', '清らか'] },
  { id: 'x-mature', label: '渋い', tag: 'mature', ja: ['渋い', '渋め', '渋く'] },
  { id: 'x-quirky', label: '風変わり', tag: 'quirky', ja: ['シュール', '奇妙', 'へんてこ', 'ヘンテコ', '変な曲', '変な歌', '変わった曲', '変わった歌'] },
  { id: 'x-futuristic', label: '近未来的', tag: 'futuristic', ja: ['近未来', '未来的', '未来っぽ', 'サイバー', 'sf'] },
  { id: 'x-fantasy', label: 'ファンタジー', tag: 'fantasy', ja: ['ファンタジー', '異世界', '魔法', '中世'] },
  { id: 'x-exotic', label: '異国風', tag: 'exotic', ja: ['異国', 'エキゾチック', '民族的'] },
  { id: 'x-sacred', label: '神聖', tag: 'sacred', ja: ['神聖', '神々し', '厳か'] },
  { id: 'x-raw', label: '荒削り', tag: 'raw and gritty', near: 'aggressive', ja: ['泥臭', '荒削り', '無骨'] },
  { id: 'x-simple', label: 'シンプル', tag: 'minimal', ja: ['シンプル', '素朴', '飾らない'] },
  { id: 'x-groovy', label: 'グルーヴ感', tag: 'groovy', ja: ['グルーヴ', 'グルーブ', 'グルーヴィー', '踊れる', '踊りたく', 'ノリの良い', 'ノリが良い', 'ノリがいい'] },
  { id: 'x-anthemic', label: 'みんなで歌える', tag: 'anthemic', near: 'uplifting', ja: ['みんなで歌える', '一緒に歌える', 'いっしょに歌える', 'シンガロング', 'アンセム'] },
  { id: 'x-jazzy', label: 'ジャジー', tag: 'jazzy', ja: ['ジャジー'] },
  { id: 'x-funky', label: 'ファンキー', tag: 'funky', ja: ['ファンキー'] },
  { id: 'x-cool', label: 'クール', tag: 'cool', ja: ['クール'] },
]

/** 雰囲気を表していると分かるが、上の20種のどれとも言い切れない英語。「指定なし」と間違えないために使う */
export const OTHER_MOOD_WORDS = [
  'emotional', 'atmospheric', 'moody', 'groovy', 'intimate', 'warm', 'bright', 'cool', 'tender', 'gentle',
  'tense', 'intense', 'majestic', 'heroic', 'whimsical', 'quirky', 'introspective', 'lonely', 'longing',
  'passionate', 'soulful', 'funky', 'festive', 'anthemic', 'spacious', 'hypnotic', 'upbeat', 'lively',
  'elegant', 'sleek', 'heavy', 'sparkling', 'airy', 'mature', 'futuristic', 'fantasy', 'exotic', 'sacred', 'gritty', 'raw', 'minimal', 'jazzy', 'sweet',
]

/** 打ち消し合いやすい雰囲気の組（工房の元データ） */
export const MOOD_CONFLICTS: [string, string][] = [
  ['aggressive', 'peaceful'],
  ['aggressive', 'chill'],
  ['aggressive', 'cozy'],
  ['energetic', 'chill'],
  ['energetic', 'peaceful'],
  ['dark', 'uplifting'],
  ['dark', 'euphoric'],
  ['melancholic', 'euphoric'],
  ['melancholic', 'playful'],
  ['haunting', 'playful'],
  ['haunting', 'cozy'],
]

/** 声（工房の元データ）。labelは画面用 */
export const SINGERS = [
  { id: 'female', label: '女性ボーカル', tag: 'female vocals', ja: ['女性ボーカル', '女性ヴォーカル', '女性の声', '女性の歌声', '女性歌手', '女声', '女の人の声', '女性が歌', '女ボーカル', '女性シンガー'] },
  { id: 'male', label: '男性ボーカル', tag: 'male vocals', ja: ['男性ボーカル', '男性ヴォーカル', '男性の声', '男性の歌声', '男性歌手', '男声', '男の人の声', '男性が歌', '男ボーカル', '男性シンガー'] },
  { id: 'duet', label: '男女デュエット', tag: 'male and female duet vocals', ja: ['男女デュエット', 'デュエット', '掛け合い', '男女ツインボーカル', 'ツインボーカル', '男女ボーカル'] },
  { id: 'girl', label: '少女の高い声', tag: 'youthful high-pitched female vocals', ja: ['少女の声', '女の子の声', '少女ボーカル'] },
  { id: 'boy', label: '少年の中性的な声', tag: 'youthful androgynous male vocals', ja: ['少年の声', '男の子の声', '少年ボーカル'] },
  { id: 'choir', label: 'コーラス隊', tag: 'layered choir vocals', ja: ['合唱', 'コーラス隊', '聖歌隊', 'クワイア'] },
  { id: 'inst', label: '歌なし（インスト）', tag: 'instrumental, no vocals', ja: ['インスト', '歌なし', '歌はなし', '歌無し', '歌詞なし', 'ボーカルなし', 'ボーカル無し', 'ボーカルレス', '声なし', '歌は入れない'] },
] as const
export type SingerId = (typeof SINGERS)[number]['id']

/** 声の感じ（工房の元データ）。声の話をしている所でだけ読む（「優しい曲」を「優しい声」と読まないため） */
export const VOICE_QUALITIES = [
  { id: 'clear', label: 'クリア・透明感', tag: 'clear expressive', ja: ['透明感', '透き通', 'クリア', '澄ん'] },
  { id: 'breathy', label: 'ウィスパー・息多め', tag: 'breathy intimate', ja: ['ウィスパー', 'ささや', '囁', '息多め', '吐息', 'つぶや', '呟'] },
  { id: 'powerful', label: 'パワフル', tag: 'powerful soaring', ja: ['パワフル', '力強', '伸びやか', '迫力'] },
  { id: 'sweet', label: '甘い・キュート', tag: 'sweet cute', ja: ['甘い', 'キュート', '可愛', 'かわい'] },
  { id: 'husky', label: 'ハスキー', tag: 'raspy husky', ja: ['ハスキー', 'かすれ', 'しゃがれ'] },
  { id: 'rapid', label: '早口', tag: 'rapid-fire', ja: ['早口', 'はやくち'] },
  { id: 'soulful', label: 'ソウルフル', tag: 'soulful emotional', ja: ['ソウルフル', '感情的', 'エモーショナル'] },
  { id: 'gentle', label: 'やさしい', tag: 'gentle warm', ja: ['やさし', '優し', 'やわらか', '柔らか', '温か', 'あたたか', 'あったか'] },
  { id: 'rap', label: 'ラップ', tag: 'rhythmic rap flow', ja: ['ラップ'] },
  { id: 'vibrato', label: 'こぶし・ビブラート', tag: 'deep vibrato kobushi', ja: ['こぶし', 'ビブラート'] },
  // ここから下は工房に無いもの。書かれることが多いのに、読めないまま消えていたので足した
  { id: 'shout', label: '叫ぶ・シャウト', tag: 'raw shouted', ja: ['シャウト', '叫ぶ', '叫び', '絶叫', 'がなる', 'がなり'] },
  { id: 'growl', label: 'デスボイス', tag: 'harsh growled', ja: ['デスボイス', 'デスボ', 'グロウル', 'スクリーム'] },
  { id: 'falsetto', label: '裏声・ファルセット', tag: 'airy falsetto', ja: ['ファルセット', '裏声'] },
  { id: 'low', label: '低め・渋い', tag: 'deep low-register', ja: ['低い', '低め', '低音', '渋い', 'イケボ'] },
  { id: 'high', label: '高め・ハイトーン', tag: 'soaring high-register', ja: ['高い', '高め', '高音', 'ハイトーン'] },
  { id: 'mature', label: '大人っぽい', tag: 'mature smooth', ja: ['大人っぽ', '大人の', '艶'] },
  { id: 'languid', label: '気だるい', tag: 'languid laid-back', ja: ['気だる', 'けだる', 'アンニュイ', '脱力'] },
]

/** 楽器の日本語 → 英語。上の段は工房の元データ、下の段は「ピアノ」のように大きなくくりで書かれたとき用 */
export const INSTRUMENTS: { ja: string[]; tag: string }[] = [
  { ja: ['グランドピアノ', 'ピアノ'], tag: 'grand piano' },
  { ja: ['エレピ', 'エレクトリックピアノ', 'ローズピアノ'], tag: 'warm Rhodes electric piano' },
  { ja: ['オルガン'], tag: 'hammond organ' },
  { ja: ['シンセパッド'], tag: 'lush analog synth pads' },
  { ja: ['シンセリード'], tag: 'bright synth lead' },
  { ja: ['アルペジオ', 'アルペジエーター'], tag: 'shimmering arpeggios' },
  { ja: ['アコギ', 'アコースティックギター'], tag: 'fingerstyle acoustic guitar' },
  { ja: ['クリーンギター'], tag: 'clean electric guitar' },
  { ja: ['クラシックギター', 'ガットギター', 'ナイロンギター'], tag: 'nylon guitar' },
  { ja: ['歪みギター', '歪んだギター', 'ギターの歪み', 'ディストーションギター', 'ディストーション', '歪み'], tag: 'driving distorted guitar' },
  { ja: ['カッティングギター', 'カッティング'], tag: 'funky wah-wah guitar' },
  { ja: ['スラップベース', 'スラップ'], tag: 'slap bass' },
  { ja: ['重低音'], tag: 'deep sub bass' },
  { ja: ['ウッドベース', 'コントラバス'], tag: 'upright bass' },
  { ja: ['808ベース'], tag: 'booming 808 bass' },
  { ja: ['シンセベース'], tag: 'synth bass' },
  { ja: ['エレキベース'], tag: 'electric bass' },
  { ja: ['パンチのあるドラム'], tag: 'punchy drums' },
  { ja: ['ブラシドラム'], tag: 'brush kit drums' },
  { ja: ['ドラムマシン'], tag: 'TR-808 drum machine' },
  { ja: ['四つ打ち', '4つ打ち'], tag: 'four-on-the-floor kick' },
  { ja: ['ブレイクビーツ'], tag: 'fast breakbeats' },
  { ja: ['和太鼓', '太鼓'], tag: 'taiko drums' },
  { ja: ['ハンドクラップ', '手拍子', 'クラップ'], tag: 'handclaps' },
  { ja: ['ストリングス', '弦楽'], tag: 'lush strings' },
  { ja: ['バイオリン', 'ヴァイオリン'], tag: 'expressive violin' },
  { ja: ['チェロ'], tag: 'deep cello' },
  { ja: ['ブラスセクション', 'ブラス', 'ホーンセクション'], tag: 'punchy brass section' },
  { ja: ['サックス'], tag: 'smoky saxophone' },
  { ja: ['トランペット'], tag: 'muted trumpet' },
  { ja: ['ラッパ'], tag: 'bright trumpet' },
  { ja: ['フルート'], tag: 'airy flute' },
  { ja: ['琴', '箏'], tag: 'koto' },
  { ja: ['三味線'], tag: 'shamisen' },
  { ja: ['尺八'], tag: 'shakuhachi flute' },
  { ja: ['レコードノイズ', 'レコードのノイズ', 'レコードの音'], tag: 'vinyl crackle' },
  { ja: ['聖歌隊コーラス'], tag: 'ethereal choir' },
  { ja: ['グロッケン', '鉄琴'], tag: 'glockenspiel sparkle' },
  { ja: ['マリンバ', '木琴'], tag: 'marimba' },
  { ja: ['スチールドラム'], tag: 'steel drums' },
  { ja: ['8bit音源', 'ピコピコ'], tag: '8-bit chiptune bleeps' },
  { ja: ['口笛'], tag: 'whistling melody' },
  { ja: ['エレキギター', 'エレキ'], tag: 'electric guitar' },
  { ja: ['ギターソロ'], tag: 'guitar solo' },
  { ja: ['ピアノソロ'], tag: 'solo piano' },
  { ja: ['ギター'], tag: 'guitar' },
  { ja: ['ベースライン'], tag: 'groovy bassline' },
  { ja: ['ベース'], tag: 'bass' },
  { ja: ['ドラム'], tag: 'drums' },
  { ja: ['シンセサイザー', 'シンセ'], tag: 'synth' },
  { ja: ['ウクレレ'], tag: 'ukulele' },
  { ja: ['ハープ'], tag: 'harp' },
  { ja: ['オルゴール'], tag: 'music box' },
  { ja: ['ハーモニカ'], tag: 'harmonica' },
  { ja: ['アコーディオン'], tag: 'accordion' },
  { ja: ['スレイベル', 'ソリの鈴'], tag: 'sleigh bells' },
  { ja: ['鈴の音', '鈴', '風鈴'], tag: 'small bells' },
  { ja: ['鐘の音', '鐘'], tag: 'church bells' },
  { ja: ['チェンバロ', 'ハープシコード'], tag: 'harpsichord' },
  { ja: ['篠笛', '横笛', '笛'], tag: 'bamboo flute' },
  { ja: ['琵琶'], tag: 'biwa' },
  { ja: ['三線'], tag: 'sanshin' },
  { ja: ['二胡', '胡弓'], tag: 'erhu' },
  { ja: ['和楽器'], tag: 'traditional Japanese instruments' },
  { ja: ['バンジョー'], tag: 'banjo' },
  { ja: ['マンドリン'], tag: 'mandolin' },
  { ja: ['バグパイプ'], tag: 'bagpipes' },
  { ja: ['シタール'], tag: 'sitar' },
  { ja: ['カリンバ'], tag: 'kalimba' },
  { ja: ['ビブラフォン'], tag: 'vibraphone' },
  { ja: ['クラリネット'], tag: 'clarinet' },
  { ja: ['オーボエ'], tag: 'oboe' },
  { ja: ['ホルン'], tag: 'french horns' },
  { ja: ['トロンボーン'], tag: 'trombone' },
  { ja: ['木管楽器', '木管'], tag: 'woodwinds' },
  { ja: ['金管楽器', '金管', '管楽器'], tag: 'brass section' },
  { ja: ['ファンファーレ'], tag: 'brass fanfare' },
  { ja: ['リコーダー'], tag: 'recorder' },
  { ja: ['ブルースハープ'], tag: 'blues harmonica' },
  { ja: ['鍵盤ハーモニカ', 'ピアニカ'], tag: 'melodica' },
  { ja: ['パーカッション', '打楽器'], tag: 'percussion' },
  { ja: ['カホン'], tag: 'cajon' },
  { ja: ['ボンゴ', 'コンガ'], tag: 'congas and bongos' },
  { ja: ['タンバリン'], tag: 'tambourine' },
  { ja: ['カスタネット'], tag: 'castanets' },
  { ja: ['ティンパニ'], tag: 'timpani' },
  { ja: ['オーケストラヒット', 'オケヒット'], tag: 'orchestra hits' },
  { ja: ['コーラス', 'ハモリ', 'ハーモニー'], tag: 'layered backing vocals' },
  // 楽器ではない音。曲の始まりに置く人が多い
  { ja: ['雨音', '雨の音'], tag: 'rain sounds' },
  { ja: ['波の音', '波音'], tag: 'ocean wave sounds' },
  { ja: ['電車の音', '踏切の音'], tag: 'train sounds' },
  { ja: ['心臓の音', '心音', '鼓動の音'], tag: 'heartbeat sound' },
  { ja: ['時計の音', '秒針の音'], tag: 'ticking clock sound' },
  { ja: ['鳥の声', '鳥のさえずり'], tag: 'birdsong' },
  { ja: ['虫の声', '虫の音'], tag: 'cricket sounds' },
]

/** 英語のプロンプトで「楽器の指定がある」と分かる語 */
export const INSTRUMENT_WORDS = [
  'piano', 'guitar', 'drum', 'bass', 'bassline', 'synth', 'synthesizer', 'string', 'violin', 'cello', 'viola', 'sax', 'saxophone',
  'trumpet', 'trombone', 'clarinet', 'oboe', 'flute', 'organ', '808', 'pad', 'rhodes', 'ukulele', 'harmonica', 'accordion', 'banjo',
  'mandolin', 'harp', 'brass', 'horn', 'percussion', 'clap', 'handclap', 'hi-hat', 'hihat', 'kick', 'snare', 'breakbeat', 'arpeggio',
  'riff', 'power chord', 'supersaw', 'koto', 'shamisen', 'shakuhachi', 'taiko', 'timpani', 'bell', 'glockenspiel', 'marimba',
  'xylophone', 'kalimba', 'celesta', 'music box', 'square wave', 'chip', 'vinyl', 'sitar', 'whistling', 'keyboard', 'wurlitzer',
  'beat', 'kobushi vibrato melody', 'orchestra',
  'harpsichord', 'biwa', 'sanshin', 'erhu', 'japanese instrument', 'bagpipe', 'vibraphone', 'woodwind', 'fanfare', 'recorder', 'melodica',
  'cajon', 'conga', 'bongo', 'tambourine', 'castanet', 'orchestra hit', 'backing vocal', 'rain sound', 'ocean wave sound', 'train sound',
  'heartbeat', 'heartbeat sound', 'ticking clock sound', 'birdsong', 'cricket sound',
]

/**
 * 見た目は音楽の言葉だが、別の意味のもの。先に取り除いて、読み違いを防ぐ（愛犬→恋愛、「〜をベースにした」→楽器）。
 * カタカナの一部だけが当たるもの（ブロック→ロック、データベース→ベース）は、kana.ts が語の切れ目で防ぐので、ここには要らない。
 */
export const STOP_WORDS = [
  'ハウス栽培', 'ライブハウス', 'ビニールハウス', 'オペラハウス', 'モデルハウス', 'ラブライブ',
  '愛犬', '愛猫', '愛車', '愛用', '愛読', '愛称', '愛想', '愛媛', '愛知', '愛のない', '愛がない', '暗記',
  'のが好き', '感じが好き', '雰囲気が好き', '曲が好き', '音が好き', '声が好き', '系が好き', '好きな', '猫好き', '犬好き', '大好きな', '音楽好き', '好き嫌い', '大切な', '大切に', '親切な', '別れ道', '恋しい', 'かわいそう', '可哀想',
  '元気がない', '元気のない', '元気をなくし', '元気が出ない', '眠れない', '激しい雨',
  '琴線', '太鼓判', '汽笛', 'ドラム缶', 'ドラム式', 'フォークとナイフ', 'メタル製',
  'スカッと', 'スカっと', 'スカスカ', 'スカウト', 'スカイ', 'スカート',
  'トラップにかか', 'トラップにはま', 'トラップを仕掛', 'トラップに引っ',
  'がパンク', 'パンクした', 'パンクする', 'パンクして',
  'ソウル市', 'ソウルの街', 'ソウル旅行', '韓国のソウル',
  'ロック画面', 'ロック解除', 'ロックを解除', 'ロックする', 'ロックされ', 'ロックが外れ', 'ロックを外', '心のロック',
  'をベースに', 'がベースの', 'ベースとなる', 'ベースになる',
]

/**
 * 場面から考えられる雰囲気とジャンル。
 * 場面だけでは決めきれないので、勝手に足さず「候補」として出す。
 */
export interface Scene { re: RegExp; label: string; moods: string[]; genres: string[]; singer?: SingerId; tip: string }
export const SCENES: Scene[] = [
  { re: /結婚式|披露宴|ウェディング|ウエディング|プロポーズ/, label: '結婚式', moods: ['romantic', 'hopeful', 'uplifting'], genres: ['ballad', 'jpop', 'acoustic'], tip: '会場のざわめきの中で流れても、サビの一言が聞き取れるか' },
  { re: /運動会|体育祭|文化祭|行進|入場曲/, label: '運動会・行事', moods: ['energetic', 'uplifting', 'playful'], genres: ['jpop', 'anison', 'jrock'], tip: '離れた所で小さく聞こえても、体が動く速さか' },
  { re: /(?:ラス)?ボス戦|ラスボス|rpg|ダンジョン|ゲームの/i, label: 'ゲーム', moods: ['energetic', 'mysterious', 'epic'], genres: ['chiptune', 'orchestral', 'jrock'], singer: 'inst', tip: 'くり返し流しても、つなぎ目が気にならないか' },
  { re: /作業用|作業中|作業|勉強|集中|読書/, label: '作業・勉強中', moods: ['chill', 'cozy', 'peaceful'], genres: ['lofi', 'ambient', 'jazz'], singer: 'inst', tip: '小さい音で流して、歌や音が気になって手が止まらないか' },
  { re: /bgm|後ろで流|解説動画|動画の後ろ|(邪魔|じゃま)に(ならない|なりにくい)/i, label: 'BGM', moods: ['chill', 'cozy', 'peaceful'], genres: ['lofi', 'jazz', 'ambient'], singer: 'inst', tip: '話し声と重ねても、言葉が聞き取れるか' },
  { re: /ホラー|怪談|お化け|幽霊/, label: 'ホラー', moods: ['dark', 'haunting', 'mysterious'], genres: ['ambient', 'orchestral'], tip: '音が少ない所で、次に何か起きそうだと感じるか' },
  { re: /ドライブ|高速道路|(^|[^電列汽])車(の中|で)/, label: 'ドライブ', moods: ['nostalgic', 'uplifting', 'romantic'], genres: ['citypop', 'synthwave', 'jpop'], tip: '出だしの10秒で、走り出す気分になれるか' },
  { re: /眠|寝る前|おやすみ|子守/, label: '眠る前', moods: ['peaceful', 'dreamy', 'cozy'], genres: ['ambient', 'acoustic', 'lofi'], tip: '急に大きくなる所や、高い音が刺さる所がないか' },
  { re: /結婚(?!式)|誕生日|娘|息子|孫|両親|母(?=[へにのをが、]|$)|感謝|おかあさん|お母さん|父|家族|ありがとう/, label: '家族・感謝', moods: ['hopeful', 'romantic', 'cozy'], genres: ['ballad', 'acoustic', 'jpop'], tip: '感謝の言葉が、1回聴いただけで聞き取れるか' },
  { re: /子ども|子供|こども|幼児|園児|[0-9]歳の子|親子|キッズ/, label: '子ども・親子', moods: ['playful', 'uplifting', 'cozy'], genres: ['jpop', 'anison', 'acoustic'], tip: '2回目のサビを、いっしょに歌えるくらい言葉が短いか' },
  { re: /受験|テスト前|試合|部活|朝活|通勤|通学|朝の|筋トレ|ワークアウト|ランニング|ジョギング/, label: 'がんばる前', moods: ['uplifting', 'hopeful', 'energetic'], genres: ['jpop', 'jrock', 'anison'], tip: 'サビで気持ちが上がるか。サビまで30秒以上待たされないか' },
  { re: /戦う|戦い|戦闘|合戦|決戦|出陣|バトル|主人公|冒険/, label: '戦い・冒険', moods: ['triumphant', 'energetic', 'epic'], genres: ['anison', 'jrock', 'orchestral'], tip: '出だしの一音で、場面が変わったと分かるか' },
  { re: /夏|海(?!外)|浜辺|花火|祭り/, label: '夏・海・祭り', moods: ['euphoric', 'bittersweet', 'nostalgic'], genres: ['jpop', 'citypop', 'edm'], tip: '夏の景色が、サビまでに1つ浮かぶか' },
  { re: /雨|梅雨/, label: '雨の日', moods: ['chill', 'melancholic', 'dreamy'], genres: ['lofi', 'rnb', 'jazz'], tip: '静かな所で、言葉がきちんと聞こえるか' },
  { re: /冬|雪|クリスマス/, label: '冬・雪', moods: ['romantic', 'nostalgic', 'cozy'], genres: ['ballad', 'jpop', 'rnb'], tip: '寒さやあたたかさが、音から感じられるか' },
  { re: /桜|(^|[^青])春|卒業/, label: '春・卒業', moods: ['bittersweet', 'hopeful', 'nostalgic'], genres: ['jpop', 'ballad', 'jrock'], tip: 'サビの一行だけ聴いて、別れか始まりかが伝わるか' },
  { re: /カフェ|コーヒー|お店/, label: 'カフェ', moods: ['cozy', 'chill', 'romantic'], genres: ['bossa', 'jazz', 'acoustic'], tip: '話し声の後ろで流れていても、じゃまにならないか' },
  { re: /夜(?!明け)|ナイト|星空/, label: '夜', moods: ['nostalgic', 'chill', 'romantic'], genres: ['citypop', 'lofi', 'rnb'], tip: '小さめの音で聴いても、雰囲気が残るか' },
  { re: /猫|犬|うさぎ|動物|(^|[^ァ-ヶー])ペット(?![ァ-ヶー])/, label: '動物', moods: ['playful', 'cozy', 'uplifting'], genres: ['jpop', 'idol', 'acoustic'], tip: '歌い出しで、何の歌か分かるか' },
]

/** 雰囲気でも楽器でもない、音の作りの希望。スタイル欄のいちばん後ろに足す */
export const FEELS: { re: RegExp; tag: string; label: string }[] = [
  { re: /洋楽(っぽ[いくさ]|風|みたい|のよう|テイスト|ライク)?/, tag: 'modern Western pop production', label: '洋楽風' },
  { re: /ライブ感|生音|生演奏|生バンド/, tag: 'live band recording', label: '生演奏の感じ' },
  { re: /(うるさ|やかまし|騒がし)(くない|くなく|すぎない|すぎず)|(派手|激し)(すぎない|すぎず)|主張し(すぎない|ない)/, tag: 'smooth restrained mix', label: 'うるさくない' },
  { re: /打ち込み/, tag: 'programmed electronic beat', label: '打ち込み' },
  { re: /宅録|ホームレコーディング/, tag: 'intimate home recording', label: '宅録の感じ' },
]

/** カタカナの続きの中にあっても、前後の語を別の意味に変えない言葉（ロックバンド、ピアノソロ、トラップビート）。kana.ts が使う */
export const KANA_PARTS = [
  'ファン', 'セット', 'ストリート', 'ガールズ', 'ボーイズ', 'バンド', 'ソロ', 'リフ', 'フレーズ', 'ソング', 'ナンバー', 'チューン', 'サウンド', 'ミュージック', 'ビート', 'リズム', 'メロディ', 'メロディー',
  'コード', 'テイスト', 'アレンジ', 'バージョン', 'ミックス', 'リミックス', 'ライン', 'パート', 'セクション', 'イントロ', 'アウトロ', 'エンディング', 'サビ',
  'ボーカル', 'ヴォーカル', 'ボイス', 'デュエット', 'グループ', 'シーン', 'フェス', 'バー', 'カフェ', 'ラウンジ', 'スタイル', 'テンポ', 'トラック',
  'トーン', 'モード', 'ムード', 'ゲーム', 'アニメ', 'ライブ', 'ステージ', 'インスト', 'セッション', 'アンサンブル', 'トリオ', 'デュオ', 'オンリー', 'メイン',
  'ストーリー', 'レター', 'コメディ', 'ライク', 'ユニット', 'シンガー', 'ダンサー', 'ノイズ',
  'アシッド', 'ハード', 'フリー', 'スムース', 'スムーズ', 'メロディック', 'パワー', 'インディー', 'インディ', 'サイケ', 'サイケデリック', 'ガレージ',
  'ゴシック', 'シンフォニック', 'デス', 'ブラック', 'スラッシュ', 'モダン', 'ネオ', 'ニュー', 'ソフト', 'ライト', 'スロー', 'ミドル', 'ダンス', 'クラブ',
  'レス', 'ミニマル', 'ディープ', 'クリスマス', 'ウェディング', 'ウエディング', 'アメリカン', 'ブリティッシュ', 'ジャパニーズ', 'グランド', 'エレクトリック', 'ピアノ',
]

export function genreById(id: string): Genre | undefined { return GENRES.find((g) => g.id === id) }
export function moodById(id: string): Mood | undefined { return MOODS.find((m) => m.id === id) }
