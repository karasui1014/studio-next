import { labelEn } from './story/label'
import { STYLES, findGenre, findStyle, type GenreFamily } from './genres'
import { parseLyrics, type ParsedLyrics } from './lyrics'
import { MOODS, findMoods, moodById, type Mood } from './moods'
import { matchMotifs, motifById, OUT_OF_REACH, PERSON_PREFIX, type Line, type Motif, type MotifMatch, type TimeOfDay } from './motifs'
import { PEOPLE_EN, SOUND_OF, SOUND_SOURCE } from './story/lexicon'
import { parseStory } from './story/parse'
import type { MvIdeaInput } from './types'

/**
 * 曲の説明・歌詞・曲名から、この曲だけの場所・小道具・人物を拾う。
 * 重みは「利用者が入れた欄 ＞ 説明 ＞ 歌詞（サビは少し重く）＞ 曲名」。
 * 何を根拠に拾ったかを必ず返し、拾えなかったものは、拾えなかったと正直に返す。
 */

export type FoundSource = 'input' | 'added' | 'description' | 'lyrics' | 'title' | 'guess' | 'fallback' | 'fix'

export const SOURCE_LABEL: Record<FoundSource, string> = {
  input: '入力した条件',
  added: '自分で足した',
  description: '曲の説明',
  lyrics: '歌詞',
  title: '曲名',
  guess: '曲の説明（推測）',
  fallback: '仮に置いたもの',
  fix: '直した内容',
}

const WEIGHT: Record<FoundSource, number> = {
  input: 20, added: 15, description: 3, title: 1.6, lyrics: 1, guess: 1.2, fallback: 0, fix: 20,
}

export interface Found {
  /** 外す・足すときに使う印。辞書に無い言葉は「free:◯◯」 */
  id: string
  kind: Motif['kind']
  /** 企画の文に入れる呼び名（「港町の灯台」） */
  ja: string
  /** ショットの文に入れる短い呼び名（「灯台」） */
  short: string
  /** プロンプト用。辞書に無い日本語は訳さず、そのまま引用する */
  en: string
  source: FoundSource
  /** 根拠になった言葉 */
  word: string
  score: number
  /** 辞書のどれに当たったか。2つの言葉が1つの場所を指すときは2つ入る */
  motifs: Motif[]
}

export interface CastMember extends Found {
  /** もういない人・会えない人。姿ではなく気配で見せる */
  gone: boolean
  plural: boolean
  creature: boolean
  look?: Line
  /** 「もう一人の自分」。主人公と同じ顔の二人目。参照画像は主人公の1枚をそのまま使う */
  double?: boolean
}

export interface TimeSetting extends Line {
  id: TimeOfDay
  source: FoundSource
  word: string
}

export interface Evidence {
  id: string
  kind: Motif['kind']
  label: string
  source: FoundSource
  word: string
}

export interface Extraction {
  hero: CastMember
  others: CastMember[]
  places: Found[]
  props: Found[]
  nature: Found[]
  acts: Found[]
  time: TimeSetting
  /** 時刻は書いていないが、昼の話だと分かる（「晴れの日」「昼寝」） */
  daytime: boolean
  /** 文の終わりに別の時間が出てくるとき（夜→夜明け） */
  timeEnd: TimeSetting | null
  weather: 'rain' | 'snow' | null
  moods: Mood[]
  /** 感情の言葉が辞書に当たったか */
  moodMatched: boolean
  genre: GenreFamily
  genreMatched: boolean
  style: Line
  lyrics: ParsedLyrics
  /** 説明に書かれた「最後は…」「サビで…」「冒頭は…」 */
  told: { ending?: string; chorus?: string; opening?: string }
  /** 画面に札で出すもの（外す・足すができる） */
  evidence: Evidence[]
  /** 拾えなかったものの説明 */
  missing: string[]
  /** 場所か物か分からず、使えなかった言葉 */
  unread: string[]
  /** 感情を、どう読んだか（読めたときは空） */
  moodNote: string
  /** 避けたい表現に当たる文か */
  isAvoided: (text: string) => boolean
}

/** 同じ文字列なら必ず同じ数になる。案の選び方を「曲ごとに違うが、毎回同じ」にするための種 */
export function hashText(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export const TIMES: Record<TimeOfDay, Line & { light: Line }> = {
  dawn: { ja: '夜明け', en: 'dawn', light: { ja: '地平線からの細いオレンジの光', en: 'a thin band of orange light from the horizon' } },
  morning: { ja: '朝', en: 'morning', light: { ja: '窓や木のあいだから入る、朝の低い光', en: 'low morning light' } },
  noon: { ja: '昼', en: 'midday', light: { ja: '真上に近い、昼のはっきりした光', en: 'clear midday sunlight' } },
  dusk: { ja: '夕方', en: 'dusk', light: { ja: '西からの低い夕日', en: 'low sunset light from the west' } },
  night: { ja: '夜', en: 'night', light: { ja: '街灯や窓の明かりだけの夜の光', en: 'night, lit only by lamps and windows' } },
}

// ---------------------------------------------------------------------------
// 文の下ごしらえ
// ---------------------------------------------------------------------------

export const SONG_WORDS =
  '(曲|歌|楽曲|ソング|バラード|ロック|ポップス?|演歌|アニソン|EDM|BGM|ローファイ|ナンバー|チューン|アンセム|サウンド|音楽|テーマ|MV|作品|物語|ラップ|童謡|ワルツ|メタル|パンク|ジャズ)'

/**
 * 「…を歌ったバラード」「…しながら聴く曲」の「歌った」「聴く」は、曲の説明のための言葉で、
 * 画面の中の動きではない。同じ長さの空白にして、拾わないようにする（位置はずらさない）。
 */
export function maskMeta(text: string): string {
  const meta = new RegExp(
    `(を|について|の気持ちを|をテーマに|を題材に|が)?(歌う|歌った|歌っている|描く|描いた|表現する|表現した|つづった|綴った|聴く|聴きたい|聴いてほしい|流したい|踊れる|歌える)([^、。\\n]{0,14}?)${SONG_WORDS}`,
    'g',
  )
  const blank = (m: string) => '\u3000'.repeat(m.length)
  return text
    .replace(meta, blank)
    // 「子ども向けの歌」の子どもは、聞く人のこと。「地球に向けて歌う」「背を向ける」は、画面の中の動きなので残す
    .replace(/(子ども|子供|こども|キッズ|大人|女性|男性|若者|[^、。\sがはをにへでと]{1,6})向け(?![てたるらろよなま])(の|に)?/g, blank)
}

/** 「ピアノバラード」「アイドル曲」のように、曲の種類を言っているだけの言葉 */
const AS_GENRE = new RegExp(`^${SONG_WORDS}`)

/**
 * 見つけた言葉のままだと、場所や物の名前として読めないもの。
 * （「終電を訪れる」「優勝に手をのばす」のような文にしない）
 */
const RELABEL: Record<string, string> = {
  終電: '終電のホーム', 始発: '始発のホーム', 電車: '電車の中', 汽車: '汽車の中', 列車: '列車の中',
  夜汽車: '夜汽車の中', 夜行列車: '夜行列車の中', 新幹線: '新幹線の中', 地下鉄: '地下鉄の中', 車窓: '電車の中',
  線路: '線路ぞい', 信号: '交差点', 信号待ち: '交差点', 横断歩道: '横断歩道', 残業: '残業中のオフィス',
  洗濯機: 'コインランドリー', 自販機: '自動販売機の前', 自動販売機: '自動販売機の前', コンビニ: 'コンビニの前',
  船: '船の上', 帆船: '帆船の上', 海賊船: '海賊船の上', 客船: '客船の甲板', フェリー: 'フェリーの甲板', 山: '山の上', 丘: '丘の上',
  橋: '橋の上', 屋根裏: '屋根裏部屋', 宇宙船: '宇宙船の中', ブランコ: '公園', 'すべり台': '公園', ベンチ: '公園', 観覧車: '観覧車',
  決戦: '決戦の地', 戦い: '戦いのあとの荒れ地', 食卓: '台所', ステージ: 'ステージの上', 舞踏会: '舞踏会の広間', 牢屋: '牢屋の中', 客席: '劇場', 川: '川の土手', 森の動物: '森の動物たち', 水没: '水にしずんだ街',
}
const USE_DICTIONARY_NAME = new Set((
  '絵描き 船出 航海 船旅 リハーサル レコーディング 帰省 田舎 地元 黒板 リング フェス コンサート ミラーボール 祭り お祭り 花火大会 盆踊り 部室 '
  + '優勝 着信 メッセージ 既読 電話 携帯 ドライブ ツーリング 乾杯 料理 部活 サッカー 野球 バスケ バスケットボール テニス ギャンブル カジノ '
  + '弾き語り 夜間飛行 パイロット 素顔 仮装 ゲーム 足音 子守唄 子守歌 深夜放送 旅支度 荷物 欠けた ひび割れ 魔法 まほう 呪文 おまじない '
  + '眠れない 動物 どうぶつ 旅 芸術 冒険 街中 都市'
).split(' '))

const GONE_BEFORE = /(飼っていた|亡くな|亡き|死ん|死別|他界|天国の|天国に|逝っ|逝き|いなくな|会えな|去っ|離れて|別れた|消えた)[^、。\n]{0,8}$/
const GONE_AFTER = /^(たち)?(が|は|の|も)?(もう)?(いない|いなくな|いなかっ|亡くな|死ん|逝っ|他界|去っ|残し)/
/** 「孫が亡くなった祖母を」の「亡くなった」は、孫ではなく祖母のこと */
const GONE_IS_NEXT = /^(が|は|も)(もう)?(いない|いなくなった|亡くなった|死んだ|逝った|他界した|去った)(?!(あと|後|日|夜|朝|時|年|春|夏|秋|冬|翌|今|人生))[一-龯ぁ-んァ-ヴ]{0,6}(祖|父|母|兄|姉|弟|妹|友|恋人|夫|妻|人|犬|猫|君|彼|ばあ|じい)/
const COUNT = /^(たち|達|[0-9０-９一二三四五六七八九十]{1,2}人組?|ふたり)/

/** 「大人になった孫」「港町の灯台」の、前につく言葉を取り出す */
function modifierBefore(text: string, at: number, max = 14): string {
  const head = text.slice(Math.max(0, at - 24), at)
  const chunk = head.split(/[、。，．,.!！?？\n\s\u3000「」『』()（）・/]/).pop() ?? ''
  if (!chunk) return ''
  if (chunk.endsWith('の')) {
    // 「雨の日の」「冬の朝の」は、ひとかたまりで1つの言葉。「日の図書館」にしない
    const day = chunk.match(/((?:晴れ|くもり|曇り|休み|祭り|別れ|始まり|はじまり|終わり|[一-龯々]{1,4}|[ァ-ヴー]{2,8})の(?:日|夜|朝|昼|午後|夕方|夕暮れ)の)$/)?.[1]
    if (day && day.length <= max) return day
    // 「…してくれた港町の」から「港町の」だけを取る。ひらがなは、決まった言い方だけ
    const noun = chunk.match(/([一-龯々ァ-ヴーA-Za-z0-9]{1,8}の|いつもの|あの日の|ふたりの|だれかの|誰かの|はじめての|さいごの)$/)?.[1] ?? ''
    return /^(人|事|時|日|方|間|中|前|後|上|下|曲|歌)の$/.test(noun) ? '' : noun.length <= max ? noun : ''
  }
  if (!/(た|だ|ない|いる|ある|える|な|しい|きい|かい|さい|るい|まる)$/.test(chunk)) return ''
  // 「祖母が毎晩ともしてくれた」のように主語をふくむものは、別の人の話なので付けない。
  // ただし「女が誰もいない駅で」の「誰もいない」のような、様子を言う言葉は取る
  if (/[がは]/.test(chunk)) {
    const rest = chunk.split(/[がは]/).pop() ?? ''
    return /(ない|しい|きい|な)$/.test(rest) && rest.length >= 2 && rest.length <= max ? rest : ''
  }
  // 「山のふもとに小さなパン屋」の「山のふもとに」は、パン屋のようすではない（「海に沈んだ街」は、そのまま）
  const look = chunk.match(/[一-龯ァ-ヴーぁ-ん](?:に|で|を|へ)([一-龯]{1,3}[ぁ-ん]{0,3}(?:な|い))$/)?.[1]
  if (look && /^(小さな|大きな|古い|新しい|静かな|にぎやかな|暗い|明るい|白い|赤い|青い|黒い|広い|狭い|高い|低い|美しい|寂しい|懐かしい)$/.test(look)) return look
  if (chunk.length <= max) return chunk
  const cut = chunk.split(/(?<=[てで])/).pop() ?? ''
  // 「捨てられない」を「られない」に切らない
  return cut.length >= 2 && cut.length <= max && !/^(ら|いる|いた|いな|しま|き|く|も|は|み|お)/.test(cut) ? cut : ''
}

/** 「くまの親子」「ねこの兄弟」の、だれの話かを言う言葉 */
function creatureBefore(text: string, at: number): string {
  const word = text.slice(Math.max(0, at - 8), at).match(/([ぁ-んァ-ヴー一-龯]{1,6})の$/)?.[1]
  const hit = word ? matchMotifs(word).find((m) => m.motif.creature) : undefined
  return hit && word?.endsWith(hit.word) ? `${hit.word}の` : ''
}

const ROLE_EN: Record<string, string> = { 女: 'female', 男: 'male', 若: 'young', 老: 'old', 新: 'new' }

/** 「3人」「たち」を英語の頭につける。英語は1つのまとまりとして単数で受ける */
function groupEn(en: string, suffix: string): string {
  const noun = en.replace(/^(the|a|an) /, '')
  const plural = /(s|x|ch|sh)$/.test(noun) ? `${noun}es` : /[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`
  const fixed = plural.replace(/childs$/, 'children').replace(/womans$/, 'women').replace(/mans$/, 'men').replace(/(fish|sheep)es$/, '$1')
  const digits = suffix.normalize('NFKC').match(/[0-9]+/)?.[0]
  const kanji = '一二三四五六七八九十'.indexOf(suffix[0]) + 1
  const n = digits ? Number(digits) : suffix === 'ふたり' ? 2 : kanji
  if (n === 2) return `the pair of ${fixed}`
  if (n === 3) return `the trio of ${fixed}`
  if (n > 3) return `the group of ${n} ${fixed}`
  return `the group of ${fixed}`
}

/** 日本語の呼び名が辞書の言葉より詳しいときは、訳さずに引用を添える */
export function quoteEn(en: string, label: string, plain: string): string {
  if (!label || label === plain || !/[ぁ-んァ-ヶ一-龯]/.test(label)) return en
  // 話の辞書で全部訳せるなら、日本語を残さない
  return labelEn(label) ?? `${en} (“${label}”)`
}

const INSTRUMENT_AS_SOUND = /^(の音|の?ソロ|の?サウンド|ロック|アレンジ|伴奏|主体|中心|メイン|と|や|が鳴|が響|の?リフ|の?イントロ|による|1本|一本)/

/** 辞書の言葉がそのまま名詞として使えるか（「水没した」「思い出の写真」などを見分ける） */
function isNounWord(word: string): boolean {
  return /[ぁ-んァ-ヶ一-龯ー]$/.test(word) && !/(した|して|った|って|んだ|ない|の|し|り|く|る)$/.test(word)
}

// ---------------------------------------------------------------------------
// 辞書に無い言葉の推測
// ---------------------------------------------------------------------------

/** 形の無い言葉。物や場所として映せないので推測に使わない */
const ABSTRACT = new RegExp(
  '自分|世界|人生|気持|想い|思い|心|勇気|希望|言葉|時間|時代|瞬間|最後|最初|毎日|毎晩|毎朝|日々|過去|未来|現在|恋|愛|夢|命|運命|約束|全部|全力|本気|本当|感情|感じ|雰囲気|曲|歌|テーマ|イメージ|メロディ|リズム|ビート|サビ|イントロ|テンポ|ボーカル|ヴォーカル|サウンド|ジャンル|ストーリー|シーン|ムード|メッセージ|フレーズ|声|音|作業|勉強|応援|全員|青春|失恋|後悔|葛藤|孤独|成長|別れ|出会|挑戦|努力|限界|自由|平和|戦争|社会|日常|現実|理想|関係|場所|方法|意味|理由|存在|本音|裏切|秘密|記憶|季節|一人|二人|大人|今日|明日|昨日|今夜|一瞬|突然|同時|途中|笑顔|幸せ|悲|怒|寂|切|懐|疲|後半|前半|視点|主人公|舞台|登場|設定|バラード|ポップ|ロック|ダーク|クール|スピード|エネルギ|パワー|リスナー|アーティスト|アニメ|ゲーム|ドラマ|コメディ|ファンタジ|ホラー|ラブ|ハッピー|ポジティブ|ネガティブ|キラキラ|ドキドキ|ワクワク|ノスタルジ|シティ|シンセ|スト(リングス|ーリー)|エモ',
)
const PLACE_TAIL = /(町|村|市|県|駅|店|屋|館|室|場|園|島|湖|寺|城|塔|所|堂|街|国|区|港|谷|浜|ランド|パーク|ホール|センター|タワー|ルーム|ハウス|スタジアム|アリーナ|ビル|フロア|カフェ)$/
/** 主語になっていても、画面に出せる人や生きものではない言葉 */
const NOT_SUBJECT = /^(それ|これ|あれ|どれ|だれ|どこ|なに|いつ|みんな|すべて|ぜんぶ|わたし|ぼく|おれ|あたし|じぶん|ひとり|ふたり|こころ|きもち|おもい|ことば|なみだ|えがお|いのち|ひかり|あした|きょう|きのう|あの|この|その|さいご|さいしょ|サビ|ここ|そこ|とき|ところ|ほんとう|たいせつ|しあわせ|うた|おと|こえ|かぜ|そら|あめ|ゆき|はな|うみ|よる|あさ|はる|なつ|あき|ふゆ|いま|むかし)/
const HOLD_VERB = /^を(片手に)?(持|握|抱|置|拾|食|飲|着|かぶ|開|閉|投|育|磨|直|作|売|買|運|乗|弾|吹(?!雪)|並|飾|割|集|背負|つか|こぐ|なら|身に)/

/** 辞書に無い仕事や立場の人（「郵便配達員が」）。上手・右手・拍手などは人ではない */
const PERSON_TAIL = /(員|士|師|者|手|家|屋|長|娘|人|兵|職人|選手|監督|さん)$/
const NOT_PERSON = /(上手|下手|両手|片手|右手|左手|拍手|相手|身長|成長|部屋|小屋|他人|家)$/

interface Guess { word: string; kind: 'place' | 'prop' | 'who'; index: number }

function guessWords(text: string, matches: MotifMatch[]): Guess[] {
  const out: Guess[] = []
  for (const m of text.matchAll(/[一-龯々ァ-ヴー]{2,10}/g)) {
    const word = m[0]
    const at = m.index
    if (ABSTRACT.test(word) || OUT_OF_REACH.test(text.slice(at + word.length, at + word.length + 14))) continue
    if (matches.some((x) => at < x.index + x.word.length && x.index < at + word.length)) continue
    const after = text.slice(at + word.length, at + word.length + 6)
    if (PERSON_TAIL.test(word) && (/(作|画|写真|漫画|芸術|音楽|冒険)家$/.test(word) || !NOT_PERSON.test(word)) && /^(が|は)/.test(after)) out.push({ word, kind: 'who', index: at })
    // 「閉店の日」「登場の場面」。場所の字で終わっていても、できごとの言葉
    else if (PLACE_TAIL.test(word) && !/^([閉開来出入退返]店|[登退入出欠開相立]場|[閉開来入]館|[閉開入卒]園|[帰入出建]国|[入出帰寄]港|[入退]室)$/.test(word) && /^(で|に|へ|の|を)/.test(after)) out.push({ word, kind: 'place', index: at })
    // 「猟師を守る」。人は、小道具にしない
    else if (Object.hasOwn(PEOPLE_EN, word)) continue
    else if (HOLD_VERB.test(after)) out.push({ word, kind: 'prop', index: at })
    else if (/^[ァ-ヴー]{3,}$/.test(word) && after.startsWith('を')) out.push({ word, kind: 'prop', index: at })
  }
  // 「おもちゃが、夜に動きだす」のように、文の頭にひらがなで主語が書いてあるもの
  for (const m of text.matchAll(/(?:^|[。\n!！?？])\s*([ぁ-んー]{3,8}?)(?:が|は)(?=[、一-龯ァ-ヴぁ-ん])/g)) {
    const word = m[1]
    const at = m.index + m[0].indexOf(word)
    if (NOT_SUBJECT.test(word) || matches.some((x) => at < x.index + x.word.length && x.index < at + word.length)) continue
    out.unshift({ word, kind: 'who', index: at })
  }
  // 「はちみつをさがす」のように、ひらがなで書いた物
  for (const m of text.matchAll(/(?:^|[がはでに、。\n])([ぁ-んー]{3,6})(?=を)/g)) {
    const word = m[1]
    const at = m.index + m[0].length - word.length
    if (NOT_SUBJECT.test(word) || matches.some((x) => at < x.index + x.word.length && x.index < at + word.length)) continue
    const after = text.slice(at + word.length, at + word.length + 6)
    if (HOLD_VERB.test(after) || /^を(さが|探|集め|あつめ)/.test(after)) out.push({ word, kind: 'prop', index: at })
  }
  return out.slice(0, 3)
}

/**
 * 「スケボーパークで」「アトラクションに」のように、場所か物か決められない言葉。
 * まちがえて使うより、使っていないことを知らせて「舞台」に書いてもらう。
 */
function unreadPlaces(text: string, matches: MotifMatch[], guesses: Guess[]): string[] {
  return [...text.matchAll(/([ァ-ヴー]{3,12})(で|に)[、一-龯ぁ-ん]/g)]
    .filter((m) => !ABSTRACT.test(m[1])
      && ![...matches, ...guesses].some((x) => m.index < x.index + x.word.length && x.index < m.index + m[1].length))
    .map((m) => m[1]).slice(0, 2)
}

/** 辞書に無い場所・物を、日本語を引用したまま使える形にする */
export function freeFound(kind: 'place' | 'prop', text: string, source: FoundSource, index = 0, en?: string): Found {
  const label = text.trim()
  // 「ホール」「練習室」。映像の辞書に無くても、話の辞書で訳せるなら英語にする
  const name = en ?? labelEn(label)
  const quoted = name?.replace(/^(inside|on top of|under|in front of|beside|beyond|deep in|at the edge of|in the middle of|around) /, '') ?? `“${label}”`
  const motif: Motif = kind === 'place'
    ? {
        id: `free:${label}`, kind, ja: label, en: quoted, keys: [], near: [],
        cuts: [
          { ja: `${label}の全景に、光がゆっくり差していく`, en: `light slowly moves across the whole view of ${quoted}` },
          { ja: `だれもいない${label}を、低い位置から見る`, en: `${quoted} stands empty, seen from low down` },
        ],
        acts: [
          { ja: `${label}に入ってきて、足を止める`, en: `enters ${quoted} and stops` },
          { ja: `${label}を、ゆっくり見わたす`, en: `slowly looks around ${quoted}` },
        ],
      }
    : {
        id: `free:${label}`, kind, ja: label, en: quoted, keys: [], near: [],
        cuts: [
          { ja: `手前に置かれた${label}に、光が当たる`, en: `light falls on ${quoted}, resting in the foreground` },
        ],
        acts: [{ ja: `${label}に、片手をのばす`, en: `reaches one hand toward ${quoted}` }],
      }
  return { id: motif.id, kind, ja: label, short: label, en: name ?? quoted, source, word: label, score: WEIGHT[source] - index * 0.002, motifs: [motif] }
}

// ---------------------------------------------------------------------------
// 説明に書かれた指示（「最後は」「サビで」「舞台は」）
// ---------------------------------------------------------------------------

/** 「主人公は泣かない」「主人公は、いつもひとり」。人の名前ではなく、することや、ようす */
function heroName(v: string | undefined): string | undefined {
  // 「探偵ではなく怪盗」は、怪盗のほう
  const name = v?.replace(/^.*?(では|じゃ)な(くて|く)、?/, '')
  if (!name || /(ない|なかった|ません|たい|ている|ていた|です|ます)$/.test(name)) return undefined
  if (/[ぁ-ん]/.test(name) && !matchMotifs(name).some((m) => m.motif.kind === 'who' && name.endsWith(m.word)) && parseStory(name).clauses.some((c) => !c.head)) return undefined
  return name
}

function readTold(text: string): Extraction['told'] & { stage?: string; hero?: string } {
  const grab = (re: RegExp, max: number) => {
    const v = text.match(re)?.[1]?.trim()
    return v && v.length >= (max <= 24 ? 1 : 3) && v.length <= max ? v : undefined
  }
  // 「サビで爆発する曲」。曲のことを言っている最後の言葉は、場面ではないので外す
  const scene = (v: string | undefined) => v?.replace(new RegExp(`(?<=[るうくすつむぶぐ])(感動的な|元気な)?${SONG_WORDS}(です|だ)?$`), '')
  const naming = (re: RegExp, max: number) => { const v = grab(re, max); return v && !/[をが]|[^の]で[^す]/.test(v) ? v : undefined }
  return {
    ending: scene(grab(/(?:最後|ラスト|結末|終わり|エンディング)(?:に|は|で|には|では)[、,]?\s*([^。\n!！]+)/, 60)),
    chorus: /サビ(?:で|では|は|に)[、,]?\s*爆発(?!する|させ)/.test(text) ? '爆発する' : scene(grab(/サビ(?:で|では|は|に)[、,]?\s*([^。\n!！]+)/, 60)),
    opening: grab(/(?:冒頭|最初|出だし|イントロ)(?:は|で|では|に)[、,]?\s*([^。\n!！]+)/, 60),
    stage: grab(/舞台(?:は|:|：)\s*([^。、\n!！]+?)(?:です|だ|で)?(?:[。、\n!！]|$)/, 24),
    // 「主人公は橋の上でそれを読み、走り出す」は、名前ではなく、すること
    hero: heroName(naming(/主人公(?:は|:|：)\s*([^。、\n!！]+?)(?:です|だ|で)?(?:[。、\n!！]|$)/, 24)),
  }
}

// ---------------------------------------------------------------------------
// 本体
// ---------------------------------------------------------------------------

function toCast(f: Found, o: Partial<CastMember> = {}): CastMember {
  const m = f.motifs[0]
  return { ...f, gone: false, plural: m?.plural ?? false, creature: m?.creature ?? false, look: m?.look, ...o }
}

interface Hit extends MotifMatch {
  source: FoundSource
  text: string
  score: number
}

function avoidTester(avoid: string): { ids: Set<string>; test: (text: string) => boolean } {
  const words = avoid.normalize('NFKC')
    .split(/[、,。・/\n\s]+/)
    .map((w) => w.replace(/(は|を)?(避け.*|なし|ng|NG|禁止|出さない.*|使わない.*|入れない.*|いや|嫌.*)$/, '').replace(/(の)?(表現|シーン|場面|描写|カット|映像)$/, '').trim())
    .filter((w) => w.length >= 1)
  const ids = new Set(matchMotifs(words.join('、')).map((m) => m.motif.id))
  return {
    ids,
    test: (text) => words.some((w) => text.includes(w)),
  }
}

export function extractSong(input: MvIdeaInput): Extraction {
  const description = maskMeta(input.description.normalize('NFKC'))
  const title = input.title.normalize('NFKC')
  const avoid = avoidTester(input.avoid)
  const off = new Set(input.motifOff ?? [])
  const told = readTold(description)
  // 時刻つきの歌詞があれば、そちらを正とする
  const parsed = parseLyrics(input.timedLyrics?.trim() ? input.timedLyrics : input.lyrics)
  const usable = (id: string) => !off.has(id) && !avoid.ids.has(id)

  // --- 言葉を集める ---
  const hits: Hit[] = []
  const collect = (text: string, source: FoundSource, rate = 1) => {
    for (const m of matchMotifs(text)) {
      if (m.absent && m.motif.kind !== 'who') continue
      // 「探偵ではなく怪盗」の探偵は、ちがうと言っている言葉
      if (/^(では|じゃ)な[くい]/.test(text.slice(m.index + m.word.length))) continue
      const after = text.slice(m.index + m.word.length, m.index + m.word.length + 10)
      if (source === 'description' && m.motif.kind !== 'act' && AS_GENRE.test(after)) continue
      // 「ギターの歪み」「ドラムの鼓動」は、音のこと。画面に出す物にしない
      if (source === 'description' && m.motif.kind === 'prop' && SOUND_SOURCE.test(m.word) && SOUND_OF.test(after)) continue
      let score = WEIGHT[source] * rate - m.index * 0.002
      if (/^(の|みたい|のよう)(よう|な|に)/.test(after)) score *= 0.5
      if (m.motif.kind === 'prop' && m.motif.material === 'sound' && source === 'description'
        && INSTRUMENT_AS_SOUND.test(after)) score *= 0.4
      if (m.motif.kind === 'place' && /^(で|に)/.test(after)) score += 0.4 * rate
      // 「文化祭の前の夜に」の文化祭は、日にちを言うための言葉。いる場所ではない
      if (m.motif.kind === 'place' && /^の(前|まえ|あと|後|次)(の|に|、)/.test(after)) score *= 0.15
      // これから行く先より、いまいる場所を主にする（「海辺の町に引っ越す友達を駅で見送る」は駅の話）
      if (m.motif.kind === 'place' && /^(に|へ)(引っ越|引越|嫁|転校|転勤|帰っていく|旅立)/.test(after)) score *= 0.4
      if (/^を?(逃し|逃す|乗り過ご|忘れ|なくし)/.test(after)) score *= 0.4
      if (told.stage && m.motif.kind === 'place' && told.stage.includes(m.word) && source === 'description') score += 6
      // 「海の写真」「森の絵本」「故郷の星」。写っているだけで、そこにいるのではない
      if (m.motif.kind === 'place' && /^の(写真|絵本|絵(?!の具)|絵はがき|絵葉書|絵画|ポスター|地図|模型|図鑑|チケット|切符|おみやげ|お土産|スノードーム)/.test(after)) continue
      if (m.motif.kind === 'place' && /^(故郷|ふるさと|地元|実家)$/.test(m.word) && /^の(星|味|歌|空|人|友|母|父|家族|言葉)/.test(after)) continue
      // 「山のふもとの小さなパン屋」。山の上にいるのではない
      if (m.motif.id === 'mountain' && /^の(ふもと|麓)/.test(after)) score *= 0.2
      // 「会社帰りの男性」の会社は、場所ではなく、その人のようす
      if (m.motif.kind === 'place' && /^帰り(の|に|で|、|$)/.test(after)) continue
      // 「終電の中」は、ホームではなく電車の中の話
      const aboard = m.motif.kind === 'place' && /^の(中|車内)/.test(after) && /^(終電|始発|電車|列車|最終電車|地下鉄)$/.test(m.word) ? motifById('trainride') : undefined
      hits.push({ ...m, ...(aboard ? { motif: aboard } : {}), source, text, score })
    }
  }
  collect(description, 'description')
  collect(title, 'title')
  for (const s of parsed.sections) {
    collect(s.lines.map((l) => l.text).join('\n').normalize('NFKC'), 'lyrics', s.kind === 'chorus' ? 1.5 : 1)
  }

  // --- 同じ辞書の言葉を1つにまとめる ---
  const merged = new Map<string, { best: Hit; score: number; hits: Hit[] }>()
  for (const h of hits) {
    if (!usable(h.motif.id)) continue
    const m = merged.get(h.motif.id)
    if (!m) merged.set(h.motif.id, { best: h, score: h.score, hits: [h] })
    else {
      m.hits.push(h)
      m.score += Math.min(0.4, h.score * 0.3)
      if (h.score > m.best.score) m.best = h
    }
  }
  const toFound = ({ best, score }: { best: Hit; score: number }): Found => {
    const m = best.motif
    const named = isNounWord(best.word) && !USE_DICTIONARY_NAME.has(best.word)
      // 歌詞の言葉は、1字だと読みちがえやすいので、物の名前がはっきりしているときだけ使う
      && (best.source !== 'lyrics' || (m.kind === 'prop' && best.word.length >= 2))
    const role = m.kind === 'who' && named ? best.text.slice(Math.max(0, best.index - 2), best.index).match(PERSON_PREFIX)?.[1] ?? '' : ''
    const readable = `${role}${named ? (m.id === 'trainride' && best.text.slice(best.index + best.word.length).startsWith('の中') ? `${best.word}の中` : RELABEL[best.word] ?? best.word) : m.ja}`
    const start = best.index - role.length
    const mod = best.source === 'description' && named
      ? modifierBefore(best.text, start) || (m.kind === 'who' ? creatureBefore(best.text, start) : '') : ''
    const ja = m.kind === 'place' || m.kind === 'prop' || m.kind === 'who' ? `${mod}${readable}` : m.ja
    return {
      id: m.id, kind: m.kind, ja, short: m.kind === 'act' || m.kind === 'nature' || m.kind === 'time' ? m.ja : readable,
      en: role ? m.en.replace(/^(the|a|an) /, `$1 ${ROLE_EN[role]} `) : m.en, source: best.source, word: `${role}${best.word}`, score, motifs: [m],
    }
  }
  const byKind = (kind: Motif['kind']) =>
    [...merged.values()].filter((v) => v.best.motif.kind === kind).map(toFound).sort((a, b) => b.score - a.score)

  // --- 場所 ---
  let places = byKind('place')
  // 「水没した未来都市」は1つの場所。形容している側を、同じ場所にまとめる
  for (const p of places) {
    const inner = places.find((q) => q.id !== p.id && p.ja !== p.short && p.ja.slice(0, -p.short.length).includes(q.word)
      && !isNounWord(q.word))
    if (inner) {
      p.motifs = [...inner.motifs, ...p.motifs]
      p.en = inner.en
      p.score = Math.max(p.score, inner.score)
      places = places.filter((q) => q !== inner)
    }
  }
  // 「港町の灯台」のように、ある場所がほかの場所の説明になっているときは、くわしいほうを主役にする
  for (const p of places) {
    const host = places.find((q) => q.id !== p.id && q.ja.startsWith(`${p.ja}の`))
    if (host && host.score <= p.score) p.score = host.score - 0.1
  }
  // 「病室の窓」は病室の話。窓や階段は、その中の一部として後ろに回す
  for (const p of places) {
    const whole = PARTS.has(p.id) || p.word.startsWith('ベッド') ? places.find((q) => q.id !== p.id && p.ja.startsWith(`${q.ja}の`)) : undefined
    if (whole) {
      whole.score = Math.max(whole.score, p.score)
      places = places.filter((q) => q !== p)
    }
  }
  places.sort((a, b) => b.score - a.score)
  const stageText = (input.stage.trim() || told.stage || '').normalize('NFKC').trim()
  const stageSource: FoundSource = input.stage.trim() ? 'input' : 'description'
  if (stageText) {
    const inStage = matchMotifs(stageText).filter((m) => m.motif.kind === 'place' && usable(m.motif.id))
    if (inStage.length > 0) {
      const stagePlaces = inStage.map((m, i): Found => {
        // 舞台の欄に書いた呼び名は、短ければそのまま使う（「空中庭園」を「庭園」に縮めない）
        const whole = stageText.split(/[、,。\n(（]/)[0].trim()
        if (inStage.length === 1 && whole.length <= 14 && whole.includes(m.word) && isNounWord(m.word)) {
          const plain = whole === m.word || whole === m.motif.ja
          return {
            id: m.motif.id, kind: 'place', ja: whole, short: whole.length <= 8 ? whole : m.word,
            en: plain ? m.motif.en : quoteEn(m.motif.en, whole, m.word),
            source: stageSource, word: m.word, score: WEIGHT.input, motifs: [m.motif],
          }
        }
        const mod = modifierBefore(stageText, m.index, 12)
        const word = isNounWord(m.word) && !USE_DICTIONARY_NAME.has(m.word) ? (RELABEL[m.word] ?? m.word) : m.motif.ja
        return {
          id: m.motif.id, kind: 'place', ja: `${mod}${word}`, short: word, en: m.motif.en,
          source: stageSource, word: m.word, score: WEIGHT.input - i, motifs: [m.motif],
        }
      })
      places = [...stagePlaces, ...places.filter((p) => !stagePlaces.some((s) => s.id === p.id))]
    } else if (usable(`free:${stageText}`)) {
      places = [freeFound('place', stageText, stageSource), ...places]
    }
  }

  // --- 小道具 ---
  const props = byKind('prop')

  // --- 辞書に無い言葉の推測（説明だけ。歌詞は言葉が抽象的で外れやすい） ---
  const guessedWho: Found[] = []
  // 位置をくらべるので、説明の言葉だけを渡す（曲名や歌詞の位置と混ぜると、関係のない言葉が消える）。
  // 「海のない街」の海のように使わないと決めた言葉も、推測でもう一度拾わないように入れておく
  const inText = matchMotifs(description)
  const guesses = guessWords(description, inText)
  for (const g of guesses) {
    if (avoid.test(g.word) || !usable(`free:${g.word}`)) continue
    if (places.some((p) => p.ja.includes(g.word)) || props.some((p) => p.ja.includes(g.word))) continue
    if (g.kind === 'who') {
      const f = heroFromText(g.word, 'guess')
      if (usable(f.id)) guessedWho.push(f)
      continue
    }
    ;(g.kind === 'place' ? places : props).push(freeFound(g.kind, g.word, 'guess', g.index))
  }

  // --- 利用者が足したもの ---
  const nature = byKind('nature')
  // 乗り物の曲の「走る」は、足で走ることではない
  const riding = props.some((p) => ['motorcycle', 'car', 'bicycle'].includes(p.id)) || places.some((p) => p.id === 'highway')
  const acts = byKind('act').map((a) => {
    const drive = riding && a.id === 'run' ? motifById('drive') : undefined
    return drive ? { ...a, id: 'drive', ja: drive.ja, short: drive.ja, en: drive.en, motifs: [drive] } : a
  }).filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i)
    // 札で「走らせる」を外したら、元の「走る」が「走らせる」に変わって戻ってこないようにする
    .filter((a) => usable(a.id))
  const addedWho: Found[] = []
  for (const id of input.motifOn ?? []) {
    const m = motifById(id)
    if (!m) continue
    const f: Found = { id, kind: m.kind, ja: m.ja, short: m.ja, en: m.en, source: 'added', word: m.ja, score: WEIGHT.added, motifs: [m] }
    const list = m.kind === 'place' ? places : m.kind === 'prop' ? props : m.kind === 'nature' ? nature : m.kind === 'act' ? acts : m.kind === 'who' ? addedWho : null
    if (list && !list.some((x) => x.id === id)) list.push(f)
  }
  places.sort((a, b) => b.score - a.score)
  props.sort((a, b) => b.score - a.score)

  // --- 人物 ---
  const { hero, others } = pickCast(input, told.hero, merged, toFound, addedWho, guessedWho, usable)

  // --- 感情・ジャンル・画風 ---
  const genreHit = findGenre(input.genre)
  const genre = genreHit.matched ? genreHit.family : findGenre(input.description).family
  const direct = findMoods(input.mood)
  // 「結婚式で流したい明るい曲」の「明るい」は、感情の手がかり。場所や物とちがい、伏せずに読む
  const indirect = findMoods(input.description.normalize('NFKC')).filter((h) => !direct.some((d) => d.mood.id === h.mood.id))
  // 感情も説明も書かれていない曲（歌詞だけ貼った曲）は、歌詞の言葉から感情を読む
  const sung = direct.length + indirect.length > 0 ? []
    : findMoods(parsed.sections.flatMap((s) => s.lines.map((l) => l.text)).join('\n'))
  // 感情の言葉そのものが無くても、別れや涙の歌を「楽しい」とは読まない
  const words = parsed.sections.flatMap((s) => s.lines.map((l) => l.text)).join('\n')
  if (direct.length + indirect.length + sung.length === 0 && /さよなら|さようなら|サヨナラ|涙|泣[いきくけ]|会えない|逢えない|戻れない|もういない|別れ/.test(words)) sung.push(...findMoods('切ない'))
  const moodHits = [...direct, ...indirect, ...sung].slice(0, 3)
  const moods = moodHits.length > 0 ? moodHits.map((h) => h.mood) : [moodById(genreHit.matched || genre !== findGenre('').family ? genre.mood : 'calm') ?? MOODS[0]]
  const style = findStyle(input.visualStyle) ?? STYLES[genre.style]

  // --- 時間と天気 ---
  const stageTime = stageText ? matchMotifs(stageText).find((m) => m.motif.time && (m.motif.kind === 'time' || m.motif.kind === 'nature')) : undefined
  const clock = [...merged.values()]
    .filter((v) => (v.best.motif.kind === 'time' || v.best.motif.kind === 'nature') && v.best.motif.time)
    .sort((a, b) => (b.score + (b.best.motif.kind === 'time' ? 1 : 0)) - (a.score + (a.best.motif.kind === 'time' ? 1 : 0)))
  const place = places[0]
  // 灯りをともす話なら、暗い時間にする（朝の庭で灯りをともしても見えない）
  const lit = props[0]?.id === 'flame' || acts.some((a) => a.id === 'light')
  const defaultTime: TimeOfDay = lit ? 'night'
    // 「晴れの日」「夏休み」「昼寝」は、時刻が書いてなくても昼の話
    : DAYTIME.test(description) ? 'noon'
    : place?.motifs.find((m) => m.time)?.time
    ?? hero.motifs[0]?.time
    ?? props[0]?.motifs[0]?.time
    ?? (['dark', 'lonely', 'calm', 'cool', 'sexy', 'jealous', 'revenge'].includes(moods[0].id) ? 'night'
      : ['happy', 'cute', 'comic', 'hope', 'speed'].includes(moods[0].id) ? 'noon' : 'dusk')
  const setTime = (id: TimeOfDay, source: FoundSource, word: string): TimeSetting => ({ ...TIMES[id], id, source, word })
  const time0 = stageTime?.motif.time ? setTime(stageTime.motif.time, stageSource, stageTime.word)
    : clock[0]?.best.motif.time ? setTime(clock[0].best.motif.time, clock[0].best.source, clock[0].best.word)
      : setTime(defaultTime, 'fallback', '')
  // 夜の話のあとに朝が出てくるなら、夜から朝へ進む曲とみなす
  const later = clock
    .filter((v) => v.best.motif.kind === 'time' && v.best.source === clock[0].best.source
      && v.best.index > clock[0].best.index && v.best.motif.time !== time0.id)
    .sort((a, b) => b.best.index - a.best.index)[0]
  const found = later?.best.motif.time ? setTime(later.best.motif.time, later.best.source, later.best.word) : null
  // 「夜が明けると」「朝になると」。その前は夜、そのあとは朝
  const turn = !found && !stageTime ? description.match(/夜が明け(?:ると|たら|て)|朝(?:になると|が来ると|になったら)/)?.[0] : undefined
  const time = turn && (time0.source === 'fallback' || time0.id === 'dawn' || time0.id === 'morning') ? setTime('night', 'description', turn) : time0
  const timeEnd = turn && time.id === 'night' ? setTime(turn.startsWith('夜') ? 'dawn' : 'morning', 'description', turn) : found
  const weatherOf = (list: { motifs: Motif[] }[]) => list.flatMap((f) => f.motifs).find((m) => m.weather)?.weather
  const weather = weatherOf(nature) ?? weatherOf(places.slice(0, 2))
    ?? (stageText ? matchMotifs(stageText).find((m) => m.motif.weather)?.motif.weather : undefined) ?? null

  // --- 札と、拾えなかったもの ---
  const timeFound = byKind('time')
  const evidence: Evidence[] = []
  const add = (f: Found) => {
    if (f.source === 'fallback' || evidence.some((e) => e.id === f.id)) return
    evidence.push({ id: f.id, kind: f.kind, label: f.ja, source: f.source, word: f.word })
  }
  if (hero.source !== 'fallback') add(hero)
  ;[...others, ...places.slice(0, 5), ...props.slice(0, 6), ...nature.slice(0, 4), ...timeFound.slice(0, 3), ...acts.slice(0, 5)].forEach(add)

  const missing: string[] = []
  const unread = unreadPlaces(description, inText, guesses).filter((w) => !avoid.test(w) && !stageText.includes(w))
  if (unread.length > 0) missing.push(`「${unread.join('」「')}」は、場所か物か分からなかったので使っていません。場所なら「舞台」に入れてください`)
  const foundCount = evidence.filter((e) => e.source !== 'input').length
  if (foundCount === 0 && !stageText) {
    missing.push('説明・歌詞・曲名から、場所や物を拾えませんでした。ジャンルと感情だけで仮に組んでいます')
  }
  if (places.length === 0) missing.push('場所が見つかりませんでした。「舞台」に入れると、その場所の企画になります')
  if (hero.source === 'fallback') missing.push('だれの話かが見つかりませんでした。「登場人物」に入れると、その人の企画になります')
  if (props.length === 0) missing.push('小道具が見つかりませんでした。説明に、曲に出てくる物を1つ足すと具体的になります')
  let moodNote = ''
  if (moodHits.length === 0) {
    moodNote = (input.mood.trim()
      ? `感情の言葉が辞書に無かったので、「${moods[0].ja}」で仮に組んでいます`
      : `感情が分からなかったので、「${moods[0].ja}」で仮に組んでいます。「感情」に入れると変わります`)
  } else if (sung.length > 0) {
    moodNote = `感情は、歌詞の言葉から「${moods[0].ja}」と読みました。ちがうときは「感情」に入れてください`
  }
  if (moodNote) missing.push(moodNote)

  return {
    hero, others, places, props, nature, acts, time, timeEnd, weather, moods, moodMatched: moodHits.length > 0,
    genre, genreMatched: genreHit.matched, style, lyrics: parsed,
    daytime: ['morning', 'noon'].includes(time.id) && (time.source !== 'fallback' || DAYTIME.test(description)),
    told: { ending: told.ending, chorus: told.chorus, opening: told.opening },
    evidence, missing, unread, moodNote,
    isAvoided: avoid.test,
  }
}

const DAYTIME = /(晴れ|雨|雪|くもり|曇り|休み|休|春|夏|秋|冬|祝)の日(?!の(夜|晩|夕|暮))|晴れた|昼寝|ひるね|日なた|ひなた|ピクニック|体操|運動会|体育祭|海水浴|虫取り|夏休み|洗濯物|遠足|昼休み/

/** 建物の一部。大きい場所といっしょに出たら、主役にしない */
const PARTS = new Set(['window', 'stairs', 'elevator', 'veranda', 'engawa'])

const DEFAULT_HERO: Motif = {
  id: 'hero', kind: 'who', ja: '主人公', en: 'the main character', keys: [], cuts: [], acts: [], near: [],
}

function defaultHero(): CastMember {
  return toCast({
    id: 'hero', kind: 'who', ja: '主人公', short: '主人公', en: 'the main character',
    source: 'fallback', word: '', score: 0, motifs: [DEFAULT_HERO],
  })
}

/** 登場人物の欄（または「主人公は…」）から主役を作る */
function heroFromText(text: string, source: FoundSource): CastMember {
  const plain = text.normalize('NFKC').trim()
  const first = plain.split(/[、,。\n(（]/)[0].trim() || plain
  const matches = matchMotifs(first).filter((m) => m.motif.kind === 'who')
  const m = matches[matches.length - 1]
  const label = first.length <= 16 ? first : m ? m.word : '主人公'
  if (!m) {
    return toCast({
      id: `free:${label}`, kind: 'who', ja: label, short: label, en: quoteEn('the main character', label, '主人公'),
      source, word: label, score: WEIGHT[source], motifs: [DEFAULT_HERO],
    })
  }
  const after = first.slice(m.index + m.word.length)
  const suffix = after.match(COUNT)?.[0] ?? ''
  const both = matches.length >= 2 && /^(と|や)/.test(first.slice(matches[0].index + matches[0].word.length))
  const en = both ? matches.map((x) => x.motif.en).join(' and ') : suffix ? groupEn(m.motif.en, suffix) : m.motif.en
  // 呼び名が「黒髪の少女」のように短ければ、そのままショットの文にも使う
  const short = both ? label : label.length <= 8 ? label : `${m.word}${suffix}`
  return toCast({
    id: m.motif.id, kind: 'who', ja: label, short, en, source, word: m.word, score: WEIGHT[source], motifs: [m.motif],
  }, { plural: both || suffix !== '' || (m.motif.plural ?? false) })
}

/** 曲の中で「思い出す相手」になりやすい人 */
const FAMILY = new Set(['grandmother', 'grandfather', 'mother', 'father', 'family', 'lover', 'friend', 'you', 'wife', 'husband', 'sibling'])

function pickCast(
  input: MvIdeaInput,
  toldHero: string | undefined,
  merged: Map<string, { best: Hit; score: number; hits: Hit[] }>,
  toFound: (v: { best: Hit; score: number }) => Found,
  added: Found[],
  guessed: Found[],
  usable: (id: string) => boolean,
): { hero: CastMember; others: CastMember[] } {
  const people = [...merged.values()].filter((v) => v.best.motif.kind === 'who').map((v) => {
    const { best } = v
    const before = best.text.slice(Math.max(0, best.index - 16), best.index)
    const tail = best.text.slice(best.index + best.word.length)
    const suffix = tail.match(COUNT)?.[0] ?? ''
    const after = tail.slice(suffix.length)
    const gone = v.hits.some((h) =>
      GONE_BEFORE.test(h.text.slice(Math.max(0, h.index - 16), h.index).split(/[、。\n]/).pop() ?? '')
      || (GONE_AFTER.test(h.text.slice(h.index + h.word.length)) && !GONE_IS_NEXT.test(h.text.slice(h.index + h.word.length)))
      || h.word.startsWith('会えない'))
    let lead = v.score
    if (/^(が|は|も)/.test(after) || /^の(お?話|物語|歌|曲|日常|一日|暮らし|人生)/.test(after)) lead += 4
    else if (/^(へ|に|と|を|から)/.test(after)) lead -= 2
    // 「祖母の手紙」は思い出の相手、「男の冬」「少女の涙」は本人の話
    else if (after.startsWith('の') && (best.motif.partner || FAMILY.has(best.motif.id))) lead -= 2
    if (best.motif.partner) lead -= 1.5
    if (best.source === 'lyrics' && best.motif.partner) lead -= 3
    const f = toFound(v)
    const withCount: Found = suffix
      ? { ...f, ja: `${f.ja}${suffix}`, short: `${f.short}${suffix}`, en: groupEn(f.en, suffix) }
      : f
    return {
      member: toCast(withCount, { gone, plural: suffix !== '' || (best.motif.plural ?? false) }),
      lead: gone ? -10 : lead,
      pairWith: before.match(/(と|や)$/) ? best.index : -1,
      source: best.source,
      end: best.index + best.word.length + suffix.length,
      index: best.index,
    }
  })

  const typed = input.characters.trim()
  let hero: CastMember | null = null
  if (typed) hero = heroFromText(typed, 'input')
  else if (toldHero) hero = heroFromText(toldHero, 'description')
  else {
    const extra = added.map((f) => ({ member: toCast(f), lead: WEIGHT.added, pairWith: -1, source: 'added' as FoundSource, end: -1, index: -1 }))
    // 辞書に無い仕事の人は、「◯◯が」「◯◯は」と書かれているので主役の候補にする
    const maybe = guessed.map((f) => ({ member: toCast(f), lead: WEIGHT.guess + 4, pairWith: -1, source: 'description' as FoundSource, end: -1, index: -1 }))
    const ranked = [...people, ...extra, ...maybe].sort((a, b) => b.lead - a.lead)
    const top = ranked[0]
    if (top && top.lead >= 1.5) {
      hero = top.member
      // 「少年と少女」は、ふたりで1組の主役にする
      const mate = top.pairWith > 0
        ? people.find((p) => p !== top && p.source === top.source && p.end === top.index - 1)
        : people.find((p) => p !== top && p.source === top.source && p.pairWith >= 0 && top.end === p.index - 1)
      if (mate && !mate.member.gone) {
        const [a, b] = mate.index < top.index ? [mate.member, hero] : [hero, mate.member]
        hero = {
          ...hero, ja: `${a.ja}と${b.ja}`, short: `${a.short}と${b.short}`, en: `the pair, ${a.en} and ${b.en},`,
          plural: true, look: undefined, motifs: [...hero.motifs, ...mate.member.motifs],
        }
      }
    }
  }
  // 「父と娘」のように2人だけが書かれている曲は、その2人の話とみなす
  if (!hero) {
    const alive = people.filter((p) => !p.member.gone && p.source === 'description').sort((a, b) => a.index - b.index)
    const pair = alive.length === 2 && alive[1].pairWith >= 0 && alive[0].end === alive[1].index - 1
    if (pair) {
      const [a, b] = alive.map((p) => p.member)
      hero = {
        ...a, ja: `${a.ja}と${b.ja}`, short: `${a.short}と${b.short}`, en: `the pair, ${a.en} and ${b.en},`,
        plural: true, look: undefined, motifs: [...a.motifs, ...b.motifs],
      }
    }
  }
  const chosen = hero ?? defaultHero()
  const others = people
    .map((p) => p.member)
    // 曲名に出てくるだけの人は、相手役にはしない（「嘘つきピエロ」のピエロは主役の候補にはなる）
    .filter((m) => usable(m.id) && m.source !== 'title' && !chosen.motifs.some((x) => x.id === m.id))
    .sort((a, b) => Number(b.gone) - Number(a.gone) || b.score - a.score)
    .slice(0, 3)
  return { hero: chosen, others }
}
