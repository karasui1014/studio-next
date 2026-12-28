import type { MvIdeaInput } from './types'

/**
 * 固有名詞 → 一般要素への変換。
 * 特定の作家・制作会社・作品の作風をそのまま再現しないための変換表。
 * 名前を見つけたら、色・光・構図・編集の速さなどの一般的な言葉に置き換え、変換メモを残す。
 */

interface StyleConversion {
  /** 検出する表記ゆれ */
  names: string[]
  /** 置き換え後の一般要素(日本語) */
  elements: string
  /** 「◯◯が歌う」のように、登場する人や物として書かれたときの言いかえ。名前だけ抜くと文が壊れるため */
  stand?: string
}

const STYLE_CONVERSIONS: StyleConversion[] = [
  { names: ['新海誠', '新海'], elements: '逆光と強いレンズフレア、彩度の高い空の色、緻密で密度の高い背景、感傷的な色彩設計' },
  { names: ['スタジオジブリ', 'ジブリ', '宮崎駿', '宮﨑駿'], elements: '手描き質感、柔らかい自然光、緑豊かな背景密度、素朴で丸みのあるキャラクター表現、牧歌的な時代感' },
  { names: ['細田守'], elements: 'フラットな陰影の少ない色面、夏の強い日差し、広角気味の構図、日常と非日常の対比' },
  { names: ['庵野秀明', 'エヴァンゲリオン', 'エヴァ'], elements: '大胆な文字組みの挿入、明滅する高速カット、極端なローアングル構図、電柱や鉄塔など無機物の背景密度' },
  { names: ['京都アニメーション', '京アニ'], elements: '柔らかいハイライトの髪の質感、繊細な日常芝居の被写体の動き、透明感のある光、丁寧な背景密度' },
  { names: ['ufotable'], elements: 'エフェクトと3Dカメラワークの融合、コントラストの強い光、疾走感のある編集速度' },
  { names: ['MAPPA'], elements: 'シャープな輪郭線、彩度を抑えた色、重心の低いカメラワーク、リアル寄りのキャラクター表現' },
  { names: ['湯浅政明'], elements: '伸縮する大胆なデフォルメ、原色に近い色使い、うねるカメラワーク、速い編集速度' },
  { names: ['ウェス・アンダーソン', 'ウェスアンダーソン'], elements: '左右対称の構図、パステル調の色、水平・垂直移動だけのカメラワーク、レトロな時代感' },
  { names: ['クリストファー・ノーラン', 'ノーラン'], elements: '実写的な質感、青とオレンジの対比色、時間の交差する編集構成、重低音を意識した編集速度' },
  { names: ['ヴィルヌーヴ'], elements: '霧がかった単色の色面、巨大構造物のスケール構図、ゆっくりとした編集速度、静かな光' },
  { names: ['ティム・バートン', 'ティムバートン'], elements: 'ゴシック調の暗い色、渦巻くシルエットの背景、細長くデフォルメされたキャラクター表現' },
  { names: ['フィンチャー'], elements: '緑や黄色に転んだ暗い色調、正確に固定されたカメラワーク、影の多い光、速すぎない編集速度' },
  { names: ['タランティーノ'], elements: 'ビビッドな色、トランクショットなど遊びのある構図、レトロな時代感、会話主体の長回し編集速度' },
  { names: ['A24'], elements: '自然光中心の淡い色、フィルムグレインの質感、余白の多い構図、ゆったりした編集速度' },
  { names: ['ディズニーランド', 'ディズニーシー', 'ウォルト・ディズニー', 'ディズニー'], elements: '大きく表情豊かなキャラクター表現、宝石のような明るい色、なめらかな動き、おとぎ話の時代感' },
  { names: ['ピクサー'], elements: 'つやのある3DCGの質感、丸みのあるキャラクター表現、暖かい光、奥行きのある構図' },
  { names: ['鬼滅の刃', '鬼滅'], elements: '太い筆の線の効果、水や炎のうねる動き、和装のキャラクター表現、夜の濃い色' },
  { names: ['呪術廻戦', 'チェンソーマン'], elements: '太く荒い線、暗い色調、広角の構図、緩急の強い編集速度' },
  { names: ['ガンダム'], elements: '重さのある機械の動き、宇宙の暗い背景、見上げるローアングル構図', stand: '大きなロボット' },
  { names: ['ピカチュウ', 'ポケモン', 'ポケットモンスター'], elements: '丸く親しみやすい生きものの表現、明るい原色、草原や森の広い背景', stand: '小さな生きもの' },
  { names: ['初音ミク', '鏡音リン', '鏡音レン', '巡音ルカ', '重音テト', '結月ゆかり', '音街ウナ', '可不'], elements: '電子的な光の色、近未来のステージ、細い線のきらめき', stand: '歌い手' },
  { names: ['ドラえもん'], elements: '丸い線、平らで明るい色、昭和の住宅街の時代感', stand: '丸いロボット' },
]

/** 「〇〇風」と書いても、特定の人や作品を指さない英語（様式・機材・ジャンルの名前） */
const GENERIC_LATIN = /^(vhs|sf|mv|pv|cg|3dcg|3d|2d|cm|dj|rpg|edm|rock|pop|jazz|r&b|lo-?fi|lofi|hip-?hop|city|retro|vintage|anime|manga|cyber|cyberpunk|steampunk|y2k|j-?pop|k-?pop|cinematic|film|pixel|dot|neon|gothic|punk|metal|led|tv|ai|sns|live|vlog|noir|art|pop-?art|usa|nyc|uk|ny|la)$/i

/** 正規表現の特殊文字をエスケープする(変換表に記号を含む名前が増えても壊れないように) */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 「〇〇風」「〇〇っぽい」などの語尾ごと当てる */
const TAIL = '(監督|さん|作品|映画|アニメ)?(風の|風な|風|調の|調|っぽい|っぽく|のような|のように|みたいな|みたいに|系の|系|似の|に似た)?'

function patternOf(name: string): RegExp {
  // 「エヴァ」が「エヴァーグリーン」に当たらないように、長音が続くときは外す
  return new RegExp(`${escapeRegExp(name)}(?!ー)${TAIL}`, 'g')
}

/** 固有名詞を一般要素へ変換する。変換した場合はメモを返す */
export function neutralizeStyleText(text: string): { text: string; notes: string[] } {
  let out = String(text ?? '')
  const notes: string[] = []
  for (const conv of STYLE_CONVERSIONS) {
    for (const name of conv.names) {
      const pattern = patternOf(name)
      if (!pattern.test(out)) continue
      pattern.lastIndex = 0
      out = out.replace(pattern, conv.elements)
      notes.push(`「${name}」→ 一般要素(${conv.elements})に変換しました`)
      break
    }
  }
  return { text: out, notes }
}

/** 名前だけを取り除き、代わりに入れる画の要素を別に返す */
function liftNames(text: string): { text: string; found: { name: string; elements: string }[] } {
  let out = String(text ?? '')
  const found: { name: string; elements: string }[] = []
  for (const conv of STYLE_CONVERSIONS) {
    for (const name of conv.names) {
      const pattern = patternOf(name)
      if (!pattern.test(out)) continue
      pattern.lastIndex = 0
      out = out.replace(pattern, (all) => (conv.stand && all === name ? conv.stand : ''))
      if (!found.some((f) => f.elements === conv.elements)) found.push({ name, elements: conv.elements })
    }
  }
  // 表に無いアーティスト名など。「YOASOBI風の」のように、英字の名前に「風」が付くものは名前とみなして外す
  out = out.replace(/([A-Za-z][A-Za-z0-9&.-]{1,})(さん)?(風の?な?|っぽい|みたいな|のような)/g, (all, name: string) => {
    if (GENERIC_LATIN.test(name)) return all
    if (!found.some((f) => f.name === name)) found.push({ name, elements: '' })
    return ''
  })
  if (found.length > 0) {
    out = out
      .replace(/^[\s、,・の]+|[\s、,・]+$/g, '')
      .replace(/([、,])\s*[、,]+/g, '$1')
      // 名前を抜いたあとに残った「の森」「が歌う」の、宙に浮いた助詞を外す
      .replace(/(^|[、。\n])\s*[のがはをにとで](?=[一-龯ァ-ヴ])/g, '$1')
      .replace(/[  ]{2,}/g, ' ')
  }
  return { text: out, found }
}

/** 手で書いた1文から、作家名などだけを外す。画の要素に置きかえると、文の途中では壊れた日本語になるため */
export function removeNames(text: string): { text: string; names: string[] } {
  const done = liftNames(text)
  return { text: done.text, names: done.found.map((f) => f.name) }
}

/**
 * 入力の全部の欄から固有名詞を外す。
 * 「ジブリっぽい女の子」をその場で置き換えると「手描き質感、…牧歌的な時代感女の子」という
 * 壊れた文になるので、登場人物や舞台からは名前だけを抜き、画の要素は「映像表現」に移す。
 * 曲名と歌詞は利用者の作品なので、さわらない。
 */
export function neutralizeInput(input: MvIdeaInput): { input: MvIdeaInput; notes: string[] } {
  const out: MvIdeaInput = { ...input }
  const notes: string[] = []
  const elements: string[] = []

  for (const key of ['visualStyle', 'referenceNote'] as const) {
    const done = neutralizeStyleText(input[key])
    out[key] = done.text
    notes.push(...done.notes)
  }
  const LABELS = {
    description: '曲の説明', genre: 'ジャンル', mood: '感情', characters: '登場人物', stage: '舞台',
    era: '時代', colorMood: '色の雰囲気', audience: '想定する視聴者', availableAssets: '使える素材',
  } as const
  for (const key of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
    const done = liftNames(input[key])
    if (done.found.length === 0) continue
    out[key] = done.text
    for (const f of done.found) {
      if (f.elements && !elements.includes(f.elements)) elements.push(f.elements)
      if (!f.elements) {
        notes.push(`${LABELS[key]}の「${f.name}」は、特定の人や作品の名前に見えたので外しました。似せたい所は「青い光」「速い切りかえ」のような言葉で書くと伝わります`)
        continue
      }
      notes.push(`${LABELS[key]}の「${f.name}」を外し、一般要素(${f.elements})として映像表現に入れました`)
    }
  }
  // 「読み取った話」を直した言葉も、そのままカットと英語に入る
  if (input.storyFix) {
    const fix = { ...input.storyFix }
    for (const [key, label] of [['hero', '主人公'], ['other', '相手'], ['place', '場所'], ['core', '見せ場'], ['end', '最後']] as const) {
      const done = liftNames(fix[key] ?? '')
      if (done.found.length === 0) continue
      fix[key] = done.text
      notes.push(...done.found.map((f) => `直した話の「${label}」の「${f.name}」は、特定の人や作品の名前に見えたので外しました`))
    }
    out.storyFix = fix
  }
  // 避けたい表現は、置き換えると「避けたい画の説明」が増えてしまうので、名前だけを外す
  const avoid = liftNames(input.avoid)
  if (avoid.found.length > 0) {
    out.avoid = avoid.text
    notes.push(...avoid.found.map((f) => `避けたい表現の「${f.name}」は、名前だけを外しました`))
  }
  if (elements.length > 0) {
    out.visualStyle = [out.visualStyle.trim(), ...elements].filter(Boolean).join('、')
  }
  return { input: out, notes }
}
