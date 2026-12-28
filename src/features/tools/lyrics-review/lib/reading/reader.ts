import type { Dictionary, VerbEntry } from './dictionary'
import { readEnglish } from './english'
import { HYPHENATED, LETTERS } from './data/english'
import { isDigit, isHiragana, isKana, isKanji, isKatakana, isLatin, joinOn, kanaMora, normalizeChars, toHiragana, voiced } from './kana'
import { matchCounter, parseKanjiNumber, readCounted, readDigits, readInteger, readJoinedThing, readSlash, readUncounted } from './numbers'
import { createPairGuess } from './pairGuess'
import type { LineReading, ReadingOverrides, ReadingSource, ReadToken, TokenKind } from './types'

/**
 * 1行を語に分けて読む。
 *
 * やり方は「辞書にある切り方をぜんぶ並べて、いちばん無理のない組み合わせを選ぶ」（語の数が少ないほど良い）。
 * 前から長い語を取るだけだと「今日本当に」を「今｜日本｜当に」と切ってしまうため。
 * 乱数も通信も使わないので、同じ行なら必ず同じ答えになる。
 */

/** 切り方の候補1つ。cost が小さいほど自然 */
interface Edge {
  end: number
  cost: number
  reading: string
  source: ReadingSource
  kind: TokenKind
  verb?: VerbEntry
  mora?: number
  ruby?: boolean
  unknown?: boolean
}

/** ほかの漢字とくっついて並んでいても、1語として立ちやすい字（「今君に会いたい」「全部夢だった」） */
const FREE = new Set('君僕俺私今誰夢愛恋心皆昔夜朝昼花空星雨雪風涙春夏秋冬嘘何又只唯雲')

/**
 * すぐ前がかなで、すぐ後ろに FREE の字が来たときは、前の1字も1語として立つ（「あの日君が」「あの時僕は」「あの街君と」）。
 * つなげて音読みにすると「あのにっくんが」になる。辞書にある2字の語（日本・時間・青空）は、そちらのほうが先に選ばれる。
 */
const standsBefore = (text: string, at: number): boolean =>
  at > 0 && isHiragana(text[at - 1]) && FREE.has(text[at + 1] ?? '')
/** 漢字の語のすぐ後ろに付いたときの読み（子供＋達、公園＋側） */
const SUFFIXES: Record<string, string> = {
  達: 'たち', 様: 'さま', 等: 'ら', 的: 'てき', 者: 'しゃ', 性: 'せい', 化: 'か', 感: 'かん', 線: 'せん', 式: 'しき', 用: 'よう', 内: 'ない', 論: 'ろん', 機: 'き', 語: 'ご', 団: 'だん', 隊: 'たい', 軍: 'ぐん', 員: 'いん', 士: 'し',
  師: 'し', 界: 'かい', 症: 'しょう', 集: 'しゅう', 版: 'ばん', 館: 'かん', 室: 'しつ', 園: 'えん', 屋: 'や', 側: 'がわ', 際: 'ぎわ', 頃: 'ごろ', 中: 'ちゅう', 力: 'りょく', 沿: 'ぞ', 越: 'ご', 色: 'いろ', 前: 'まえ', 後: 'ご', 間: 'かん', 号: 'ごう', 型: 'がた', 級: 'きゅう', 権: 'けん', 祭: 'さい', 場: 'じょう', 駅: 'えき', 券: 'けん', 圏: 'けん', 帯: 'たい', 度: 'ど', 型的: 'けいてき',
}
/** 語の後ろに付くと濁るもの（線路沿い、ガラス越し、仕様通り、枠組み） */
const VOICED_SUFFIXES: Record<string, string> = { 沿い: 'ぞい', 越し: 'ごし', 通り: 'どおり', 組み: 'ぐみ', 張り: 'ばり', 構え: 'がまえ', 造り: 'づくり' }
/**
 * 2字以上の熟語のうしろに付いたときだけの読み（幽霊船＝せん、歩道橋＝きょう、終夜灯＝とう）。
 * 1字の語としても歌詞によく出る字なので、SUFFIXES より条件をきびしくする。
 */
const COMPOUND_SUFFIXES: Record<string, string> = {
  船: 'せん', 車: 'しゃ', 街: 'がい', 魚: 'ぎょ', 鏡: 'きょう', 品: 'ひん', 文: 'ぶん', 橋: 'きょう', 球: 'きゅう', 灯: 'とう', 歌: 'か', 音: 'おん', 数: 'すう', 証: 'しょう', 弾: 'だん', 帳: 'ちょう', 箱: 'ばこ', 家: 'か',
}
/** 前の語と1つの言葉になると、頭が濁る語（屋根裏部屋、懐中時計、冬支度） */
const VOICED_WORDS: Record<string, string> = {
  部屋: 'べや', 時計: 'どけい', 小屋: 'ごや', 支度: 'じたく', 細工: 'ざいく', 菓子: 'がし', 太鼓: 'だいこ', 布団: 'ぶとん',
}
/** うしろに名詞が来ても、1つの言葉にはならない語。「毎日船に乗る」は ふね、「一人部屋で泣く」は へや のまま */
const STANDS_APART = /(?:[今君僕俺私皆誰何又只唯昔]|[今昨毎][日夜晩朝年]|明日|[今来先毎]週|[去来]年|(?:真?夜|日|一日|一晩)中|深夜|早朝|夕方|午[前後]|休日|週末|最[近後初]|全[部員然]|突然|時々|結局|本当|一[緒生番度人]|[二三四五]人|自分|二度|何[度回]|大[抵体勢]|普段|絶対|多分|当然|偶然|沢山|両手|片手|途中|[〇一二三四五六七八九十百千万\d][^\s])$/
/** 「〜じゅう」と読む中（そのほかは ちゅう） */
const WHOLE = /(世界|日本|一日|一晩|一年|街|町|国|家|体|身体|学校|部屋|夜|年|村|島|島々|世間|会場|クラス)$/

const A_ROW: Record<string, string> = { く: 'か', ぐ: 'が', す: 'さ', つ: 'た', ぬ: 'な', ぶ: 'ば', む: 'ま', る: 'ら', う: 'わ' }
const I_ROW: Record<string, string> = { く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り', う: 'い' }
const E_ROW: Record<string, string> = { く: 'け', ぐ: 'げ', す: 'せ', つ: 'て', ぬ: 'ね', ぶ: 'べ', む: 'め', る: 'れ', う: 'え' }
const O_ROW: Record<string, string> = { く: 'こ', ぐ: 'ご', す: 'そ', つ: 'と', ぬ: 'の', ぶ: 'ぼ', む: 'も', る: 'ろ', う: 'お' }

/** 「行く」の仲間。た・て の前では、書き方にかかわらず いっ になる（往った・逝って） */
const IKU = new Set(['行', '往', '逝', '征'])

/** 五段動詞の送りがなとして成り立つか。1文字目だけでなく次の字も見る（「空か」は 空＋か、「空かない」は 空く） */
function matchGodan(cls: string, stem: string, next: string, after: string): boolean {
  if (!next) return false
  if (next === cls) return true
  // 「拭いて」「担いで」は 拭く・担ぐ（ふいて・かついで）。拭う・担う なら「拭って」「担って」になる
  if (next === I_ROW[cls]) return !(cls === 'う' && '拭担'.includes(stem) && after !== '' && 'てただで'.includes(after))
  // 「経て」は 経る（へて）、「行って」は 行く（いって）として読む
  if (next === E_ROW[cls]) return !(stem === '経' && next === 'て' && after !== 'ば' && after !== 'な')
  if (next === A_ROW[cls]) return after !== '' && 'なせれさずぬんねばり'.includes(after)
  if (next === O_ROW[cls]) return after === 'う' || after === 'っ' || after === 'ー'
  if (IKU.has(stem) && next === 'っ') return cls === 'く'
  if (cls === 'く') return next === 'い' && after !== '' && 'てたちと'.includes(after)
  if (cls === 'ぐ') return next === 'い' && after !== '' && 'でだじど'.includes(after)
  // 「恋って難しい」は こい＋って。「恋う（こう）」が「恋って」になる言い方は、いまの歌詞には出てこない
  if (stem === '恋' && next === 'っ') return false
  if ('つるう'.includes(cls)) return next === 'っ' && after !== '' && 'てたちとぱ'.includes(after)
  if ('ぬぶむ'.includes(cls)) return next === 'ん' && after !== '' && 'でだじど'.includes(after)
  return false
}

/** 同じ字の五段（終う・優る・触る・弾く…）より、一段で読むほうがふつうの語幹。「触れそう」は ふれそう */
const ICHIDAN_FIRST = new Set(['優れ', '逸れ', '触れ', '擦れ', '弾け', '憶え', '終え', '止め', '温め'])
/** 「〜を」が前にあれば一段（電車を降り＝おり、砂糖を入れ＝いれ）、無ければ五段（雪が降り＝ふり、入れ！＝はいれ） */
const ICHIDAN_AFTER_O = new Set(['降り', '下り', '入れ', '駆け下り'])

/** 一段動詞に続きやすい字 */
const ICHIDAN_NEXT = 'るたてなまられろよずぬちとつんじ'
/** い形容詞に続く字 */
function matchAdjective(next: string, after: string): boolean {
  if (!next) return false
  if ('いくさきそみげめ'.includes(next)) return true
  if (next === 'か') return after === 'っ' || after === 'ろ' || after === 'れ' || after === 'ら'
  if (next === 'け') return after === 'れ' || after === 'り'
  return next === 'す' && after === 'ぎ'
}

/** 「来る」は続く字で く・き・こ に変わる */
function readKuru(next: string): string | null {
  if (!next) return null
  if ('るれ'.includes(next)) return 'く'
  if ('たてまちそつし'.includes(next)) return 'き'
  if ('いよずぬらさん'.includes(next)) return 'こ'
  return null
}

const hiraganaAt = (text: string, at: number): string => (at < text.length && isHiragana(text[at]) ? text[at] : '')

function verbEdge(text: string, end: number, entry: VerbEntry, godanExists: boolean): { cost: number; reading: string } | null {
  const next = hiraganaAt(text, end)
  const after = hiraganaAt(text, end + 1)
  const { cls, stem } = entry
  if (cls === '来') {
    const reading = readKuru(next)
    if (next === 'な') return { cost: 8, reading: 'がさ'.includes(after) && after ? 'き' : 'こ' }
    return reading ? { cost: 8, reading } : null
  }
  if (cls === 'い') {
    if (!matchAdjective(next, after)) return null
    // 良い（いい）は、活用すると よく・よかった
    const reading = entry.reading === 'い' && stem.length === 1 && next !== 'い' ? 'よ' : entry.reading
    return { cost: 8, reading }
  }
  if (cls === '1') {
    const okurigana = isHiragana(stem[stem.length - 1])
    const usual = next !== '' && ICHIDAN_NEXT.includes(next)
    if (!okurigana) {
      // 見る・着る のように漢字1字のものは、送りがなが合うときだけ（「見の」とは言わない）
      if (usual) return { cost: 8, reading: entry.reading }
      return next !== '' && 'さそにゆやく'.includes(next) ? { cost: 9, reading: entry.reading } : null
    }
    // 雨や雪が「降り」そうなときは ふり。電車や坂を「降り」るときは おり
    if (stem === '降り' && /[雨雪星雹霰霙灰]/.test(text.slice(Math.max(0, end - 7), end - 2))) return null
    if (usual) return { cost: 8, reading: entry.reading }
    if (next !== 'ば' && next !== 'ど' && ICHIDAN_FIRST.has(stem)) return { cost: 7, reading: entry.reading }
    if (next === '' && ICHIDAN_AFTER_O.has(stem) && text[end - stem.length - 1] === 'を') return { cost: 7, reading: entry.reading }
    // 「開けば」「拓け！」は五段（ひらけ）。同じ漢字の五段が無ければ一段のまま
    if (godanExists && (next === '' || next === 'ば' || next === 'ど')) return null
    return { cost: 12, reading: entry.reading }
  }
  if (!matchGodan(cls, stem, next, after)) return null
  // 「光に包まれる」は つつまれる（包まる＝くるまる ではない）
  if (stem === '包ま' && next === 'れ') return null
  // 「お腹が空いた」は すいた、「席が空いた」は あいた
  if (stem === '空' && /(腹|おなか|はら)[がもはの]?$/.test(text.slice(0, end - 1))) return { cost: 7, reading: 'す' }
  // 「嫁入り」「仲間入り」のように、漢字の語に付くと いり
  if (stem === '入' && next === 'り' && end > 1 && isKanji(text[end - 2])) return { cost: 8, reading: 'い' }
  if (IKU.has(stem) && next === 'っ') return { cost: 8, reading: 'い' }
  const before = text.slice(0, end - stem.length)
  // 「袖を捲る」は まくる、「煙草を燻らせる」は くゆらせる
  if (stem === '捲' && cls === 'る' && /(?:袖|裾|腕|シャツ)を?$/.test(before)) return { cost: 7, reading: 'まく' }
  if (stem === '燻' && /(?:煙草|タバコ|葉巻|パイプ|煙管|煙|紫煙|お?香)[をがの]?$/.test(before)) return { cost: 7, reading: 'くゆ' }
  // 楽器や音のことなら ひずむ（「弦を歪ませて」）。そのほかは ゆがむ
  if (stem === '歪' && /(?:音|弦|ギター|ベース|アンプ|リフ|コード|エフェクター)[をがのも]?$/.test(text.slice(0, end - 1))) return { cost: 7, reading: 'ひず' }
  if (stem === '歪' && /^ませ[たる]?(?:音|弦|ギター|ベース|リフ|コード)/.test(text.slice(end))) return { cost: 7, reading: 'ひず' }
  // 「学校に通った」は かよった、「道を通った」は とおった
  if (stem === '通' && cls === 'う' && next === 'っ' && text[end - 2] !== 'に') return null
  return { cost: stem === '通' && cls === 'う' ? 7 : 8, reading: entry.reading }
}

/** 1字の語のうち、まわりの言葉で読みが変わるもの */
function contextReading(text: string, at: number, surface: string, fallback: string): string {
  const rest = text.slice(at + surface.length)
  const prev = at > 0 ? text[at - 1] : ''
  switch (surface) {
    case '人気':
      // 「人気のない道」は ひとけ。「人気の店」は にんき
      return /^[のがも]?(?:な[いくか]|無[いくか])/.test(rest) ? 'ひとけ' : fallback
    case '何':
      return /^[でとだのなてら]|^って|^[一二三四五六七八九十百千万億]/.test(rest) ? 'なん' : 'なに'
    case '方':
      // 「愛し方」「見え方」は かた、「優しい方」「した方」は ほう。「あの方」は かた
      if (/[きぎしちにびみりえけせてねべめれ]/.test(prev) && at > 1 && isKanji(text[at - 2])) return 'かた'
      return /(あの|この|その)$/.test(text.slice(0, at)) && !/^[がにへ]/.test(rest) ? 'かた' : 'ほう'
    case '金':
      return /^の[^なた]/.test(rest) ? 'きん' : fallback
    case '紅':
      return /^を?(引|差|さ|ひ)/.test(rest) ? 'べに' : fallback
    case '夜':
      // 「夜が明ける」「夜を明かす」は よ。「夜」だけなら よる
      return /^[がもはを](明|更|ふけ|あけ|徹)/.test(rest) ? 'よ' : fallback
    case '術': {
      // 「なす術もない」「知る術は」は すべ。「魔法の術」「変身の術」は じゅつ
      const before = text.slice(0, at)
      return /[うくすつぬぶむるぐ]$/.test(before) || (/^[がもはを]?(?:な[いくかし]|無[いくかし]|知ら|持た)/.test(rest) && !before.endsWith('の')) ? 'すべ' : fallback
    }
    case '上手':
      // 「上手から光が差す」は舞台の かみて。「上手に笑う」は じょうず
      return /^(?:から|へ)/.test(rest) || (/^[にのをで]/.test(rest) && /(?:舞台|ステージ|客席|花道|幕)[のに]$/.test(text.slice(0, at))) ? 'かみて' : fallback
    case '下手':
      return /^(?:から|へ)/.test(rest) || (/^[にのをで]/.test(rest) && /(?:舞台|ステージ|客席|花道|幕)[のに]$/.test(text.slice(0, at))) ? 'しもて' : fallback
    case '間':
      return /^も?(な|無)く/.test(rest) ? 'ま' : fallback
    case '後':
      return rest.startsWith('ろ') ? 'うし' : fallback
    case '怒り':
      // 名詞なら いかり、「怒りたい」「怒ります」は おこり
      return /^(?:た|ます|ません|ました|だ[しす]|なが|そう|すぎ)/.test(rest) ? 'おこり' : fallback
    case '罰':
      return /^[がも]?(?:当|あた)/.test(rest) ? 'ばち' : fallback
    case '頭':
      return /^を(?:垂|た[れら])/.test(rest) ? 'こうべ' : fallback
    case '額':
      return /(?:絵|写真|賞状|ポスター)[のをが]?$/.test(text.slice(0, at)) || /^に(?:入|飾|収|納)/.test(rest) ? 'がく' : fallback
    case '仇':
      return /^(?:で返|と?に?な[るっり]|をなす)/.test(rest) ? 'あだ' : fallback
    case '風車':
      // 丘や海辺に建つものは ふうしゃ、手に持って吹くものは かざぐるま。決め手が無ければ かざぐるま にして、画面で確かめてもらう
      return /丘|小屋|オランダ|草原|平原|牧場|麦|粉|水車|発電|巨大|大きな|羽根|並ぶ|建[つてっ]/.test(text) && !/縁日|祭|屋台|手に|持っ|吹[いくけ]|息|折り紙|赤い|子供|子ども|挿し/.test(text) ? 'ふうしゃ' : fallback
    case '瞬き':
      // 「星の瞬き」は またたき、目を閉じるのは まばたき
      return /(?:星|光|[灯明]かり|灯り|灯|ネオン|街|銀河|蛍)[の々たちが]*$/.test(text.slice(0, at)) ? 'またたき' : fallback
    case '組':
      // 3年B組・赤組
      return /[A-Za-z]/.test(prev) || (prev !== '' && isKanji(prev)) ? 'ぐみ' : fallback
    case '入り':
      return prev !== '' && isKanji(prev) ? 'いり' : fallback
    case '辺':
      return rest.startsWith('り') ? 'あた' : fallback
    default:
      return fallback
  }
}

/** ふりがなとは考えにくい、合いの手や掛け声 */
const INTERJECTION = /^(?:[あおえいうー]+|ら+|らら.*|な+|ねえ?|へい|いえ[ーい]?|いぇ.*|うぉ.*|ふー.*|わー.*|はい|そう|さあ?|もっと|ずっと|きっと|おーけー|さび|さびまえ)$/

/** 動詞・形容詞の後ろに続く、活用や助動詞の部分（見た目を1語にまとめるためだけに使う。拍には影響しない） */
const TAIL =
  /^(?:なければ|なかった|なくちゃ|なくて|なきゃ|ないで|ながら|なさい|ない|なく|ません|ました|ましょう|まして|ませ|ます|たかった|たくて|たければ|たい|たく|たら|たり|ちゃった|ちゃう|ちゃ|じゃう|てしまった|てしまう|てしまい|てしま|てくれた|てくれる|てくれ|てください|てほしい|ていた|ている|ていく|ていけ|ていこう|ていて|てい|てる|てた|てて|てく|てき|てみ|ても|ては|て|だら|だり|でいた|でいる|でいく|でいけ|でいて|でい|でる|でく|でも|では|で|だ|た|られる|られた|られ|させる|させて|させ|せない|せる|せた|せて|せ|れない|れる|れた|れて|れば|れ|よう|そう|すぎる|すぎた|すぎて|すぎ|ずに|ず|ぬ|ば|って|った|んで|んだ|いて|いた|う|る|ろ|い|く|き|さ|け|かった|かろう|くて|くない|くなる|くなった|くなれ|くなり)/

/** 助詞。長いものから */
const PARTICLES = ['からは', 'までも', 'までは', 'には', 'では', 'とは', 'にも', 'へと', 'へは', 'から', 'まで', 'より', 'だけ', 'さえ', 'しか', 'こそ', 'なら', 'って', 'など', 'ほど', 'くらい', 'ぐらい', 'ばかり', 'が', 'を', 'に', 'は', 'も', 'の', 'と', 'で', 'へ', 'や', 'か']
/** 助詞に見えて、別の語の頭であるもの */
const NOT_PARTICLE = /^(?:もう|もっと|もし|もの|でき|できる|とき|とても|とお|とど|はな|はる|はじ|はず|はや|はて|はか|はし|はい|はね|へや|へん|へた|やさ|やっ|かな|かわ|かけ|かか|にお|にじ|にげ|のび|のぼ|のこ|のぞ|がん|がら)/

/** 助詞の は・へ・を を、声に出したときの音に直す */
function particleSound(kana: string): string | undefined {
  const sound = kana.replace(/を/g, 'お').replace(/は$/, 'わ').replace(/^へ/, 'え')
  return sound === kana ? undefined : sound
}

/** かなだけの部分の中にある「は」「へ」「を」。言い切れるものだけ直す */
function kanaSound(kana: string): string | undefined {
  const sound = kana
    .replace(/を/g, 'お')
    .replace(/(ぼく|きみ|わたし|あたし|おれ|あなた|かれ|これ|それ|あれ|どれ|ここ|そこ|いま|きょう|あした|こころ|ひとり|ふたり|みんな|とき|こと|もの|には|では|とは|からは|までは|こんにち|こんばん)は/g, '$1わ')
    .replace(/([にでとの]|から|まで)は$/, '$1わ')
    .replace(/(どこ|ここ|そこ|むこう|みらい|そら|あした)へ/g, '$1え')
  return sound === kana ? undefined : sound
}

export interface Reader {
  readLine: (line: string, overrides?: ReadingOverrides) => LineReading
  dictionary: Dictionary
}

export function createReader(dictionary: Dictionary): Reader {
  const { words, verbs, kanji } = dictionary
  const kunPair = createPairGuess(words, kanji)

  /** 「誰かの読み」を引く。1字が立っているとき */
  const singleKun = (ch: string): string => kanji.get(ch)?.kun || kanji.get(ch)?.on || ''
  const singleOn = (ch: string): string => kanji.get(ch)?.on || kanji.get(ch)?.kun || ''

  function edgesAt(text: string, at: number, overrides: ReadingOverrides, longestKey: number): Edge[] {
    const edges: Edge[] = []
    const ch = text[at]
    const prev = at > 0 ? text[at - 1] : ''
    const prevKanji = prev !== '' && isKanji(prev)

    // --- 利用者が直した読み（数字や英字も直せるように、いちばん先に見る） ---
    for (let length = Math.min(longestKey, text.length - at); length >= 1; length -= 1) {
      const surface = text.slice(at, at + length)
      const own = overrides[surface]
      if (own === undefined) continue
      const after = text[at + length] ?? ''
      // 英単語や数の途中だけを置きかえない（I を直しても Is は変えない）
      const last = surface[length - 1]
      if ((isLatin(ch) && isLatin(prev)) || (isLatin(last) && isLatin(after)) || (isDigit(ch) && isDigit(prev)) || (isDigit(last) && isDigit(after))) continue
      // 1字の見出しで、熟語の一部を切り取らない（「今」を直しても「今日」は変えない）
      const joined = length === 1 && isKanji(surface) && (prevKanji || isKanji(after))
      edges.push({ end: at + length, cost: joined ? 11.9 : isLatin(ch) || isDigit(ch) ? 0.5 : 5, reading: toHiragana(own), source: 'user', kind: isLatin(ch) ? 'english' : isDigit(ch) ? 'number' : 'word' })
    }

    // --- 英字・数字・記号 ---
    if (isLatin(ch) || (ch === "'" && /^'(?:cause|til)\b/i.test(text.slice(at)))) {
      let end = at + 1
      while (end < text.length && (isLatin(text[end]) || (text[end] === "'" && (isLatin(text[end + 1] ?? '') || text[end - 1] === 'n')))) end += 1
      const word = text.slice(at, end)
      // Wi-Fi・Lo-fi・X'mas は、つないで1語
      const joined = HYPHENATED.exec(text.slice(at))
      if (joined) {
        const whole = readEnglish(joined[0].toLowerCase().replace(/[^a-z]/g, ''))
        return [...edges, { end: at + joined[0].length, cost: 1, reading: whole.reading, source: 'dict', kind: whole.kind, mora: whole.mora }]
      }
      // 「AM2時」「11PM」は時刻。「I AM」は英語の am
      if (/^[AP]M$/.test(word) && (/^\s?\d/.test(text.slice(end)) || /\d\s?$/.test(text.slice(0, at)))) {
        return [...edges, { end, cost: 1, reading: `${LETTERS[word[0]]}えむ`, source: 'rule', kind: 'acronym' }]
      }
      // R&B・D&D のような略語
      const amp = /^[A-Z]&[A-Z](?![A-Za-z])/.exec(text.slice(at))
      if (amp) return [...edges, { end: at + 3, cost: 1, reading: `${LETTERS[amp[0][0]]}あんど${LETTERS[amp[0][2]]}`, source: 'rule', kind: 'acronym' }]
      // No.1 は なんばーわん
      const no = /^No\.\s?(\d+)/i.exec(text.slice(at))
      if (no) return [...edges, { end: at + no[0].length, cost: 1, reading: `なんばー${no[1] === '1' ? 'わん' : readInteger(no[1])}`, source: 'rule', kind: 'number' }]
      // 「Aメロ」「プランB」のように日本語とくっついた1文字は字の名前、「a girl」「I love」は英単語
      const touches = isKana(prev) || isKanji(prev) || isKana(text[end] ?? '') || isKanji(text[end] ?? '')
      const alone = word.length === 1 && (touches || (!/[A-Za-z]\s*$/.test(text.slice(0, at)) && !/^\s*[A-Za-z]/.test(text.slice(end))))
      if (alone && LETTERS[word.toUpperCase()]) {
        const reading = LETTERS[word.toUpperCase()]
        return [...edges, { end, cost: 1, reading, source: 'rule', kind: 'acronym' }]
      }
      const read = readEnglish(word)
      return [...edges, { end, cost: 1, reading: read.reading, source: read.known ? (read.kind === 'acronym' ? 'rule' : 'dict') : 'guess', kind: read.kind, mora: read.mora }]
    }
    if (isDigit(ch)) return [...edges, ...numberEdges(text, at)]
    if (!isKana(ch) && !isKanji(ch)) return [...edges, { end: at + 1, cost: 0, reading: '', source: 'rule', kind: 'symbol', mora: 0 }]

    // --- 辞書 ---
    for (let length = Math.min(dictionary.longest, text.length - at); length >= 1; length -= 1) {
      const surface = text.slice(at, at + length)
      const end = at + length
      const word = words.get(surface)
      if (word !== undefined) {
        if (length > 1) {
          // 「お星様に」の 様に は さま＋に。「〜の様に」だけが ように
          if (ch === '様' && prevKanji) continue
          // 「細かった」は 細い（ほそかった）。細か＋った とは切らない
          if (surface.endsWith('か') && text.startsWith('った', end)) continue
          edges.push({ end, cost: 10, reading: contextReading(text, at, surface, word), source: 'dict', kind: 'word' })
        } else {
          const touching = prevKanji || isKanji(text[end] ?? '')
          // 「現れる」を 現（うつつ）＋れる と読まないように、すぐ後ろが る・れ の1字は「推定」に回す
          const conjugated = isKanji(ch) && 'るれ'.includes(text[end] ?? ' ')
          edges.push({ end, cost: conjugated ? 30 : touching ? (FREE.has(surface) || standsBefore(text, at) ? 12 : 20) : 10, reading: contextReading(text, at, surface, word), source: 'dict', kind: 'word' })
        }
      }
      const entries = verbs.get(surface)
      if (entries) {
        const godanExists = isHiragana(surface[length - 1]) && (verbs.get(surface.slice(0, -1)) ?? []).some((v) => v.cls !== '1' && v.cls !== 'い' && matchGodan(v.cls, v.stem, surface[length - 1], hiraganaAt(text, end)))
        for (const entry of entries) {
          const hit = verbEdge(text, end, entry, godanExists)
          if (!hit) continue
          const own = overrides[`${entry.stem}〜`]
          // 「臭い」は 臭う（におい）より、形容詞の くさい を先に
          const adjectiveFirst = entry.cls === 'う' && text[end] === 'い' && !'たまなつ'.includes(text[end + 1] ?? '　') && entries.some((v) => v.cls === 'い')
          edges.push({ end, cost: hit.cost + (adjectiveFirst ? 1 : 0), reading: own !== undefined ? toHiragana(own) : hit.reading, source: own !== undefined ? 'user' : 'dict', kind: 'verb', verb: entry })
        }
      }
    }

    // --- かな ---
    if (isKatakana(ch)) {
      let end = at + 1
      while (end < text.length && (isKatakana(text[end]) || text[end] === 'ー')) end += 1
      edges.push({ end, cost: 4, reading: toHiragana(text.slice(at, end)), source: 'rule', kind: 'kana' })
      return edges
    }
    if (isKana(ch)) {
      const reading = ch === 'ゝ' ? toHiragana(prev) : ch === 'ゞ' ? voiced(toHiragana(prev)) : ch
      edges.push({ end: at + 1, cost: 3, reading, source: 'rule', kind: 'kana' })
      return edges
    }

    // --- 漢字の決まり ---
    if (ch === '何' || ch === '数') {
      // 何十回＝なんじゅっかい、数十年＝すうじゅうねん、何本＝なんぼん
      const head = ch === '何' ? 'なん' : 'すう'
      const cost = 9
      const next = text[at + 1] ?? ''
      if ('十百千万億'.includes(next) && next) {
        for (const edge of numberEdges(text, at + 1)) {
          // 何百＝なんびゃく、何千＝なんぜん。数百＝すうひゃく は濁らない
          const reading = ch === '何' ? edge.reading.replace(/^ひゃ/, 'びゃ').replace(/^せん/, 'ぜん') : edge.reading
          edges.push({ ...edge, cost, reading: head + reading.replace(/^いち(?=まん|おく)/, '') })
        }
      } else {
        const counter = matchCounter(text, at + 1)
        // 「何日」は なんにち、「数日」は すうじつ。どちらも数字の「1日」とは別の読みなので words.ts に書いてある
        if (counter && counter !== '日' && counter !== 'つ') edges.push({ end: at + 1 + counter.length, cost: 11, reading: readUncounted(head, counter), source: 'rule', kind: 'number' })
      }
    }
    if (ch === '第') {
      // 第3章＝だいさんしょう、第二幕＝だいにまく
      for (const edge of numberEdges(text, at + 1)) edges.push({ ...edge, cost: edge.cost + 1, reading: `だい${edge.reading}` })
    }
    edges.push(...numberEdges(text, at))
    if (prevKanji || (prev !== '' && isKatakana(prev))) {
      // 「線路沿い」「ガラス越し」のように、語の後ろに付くと濁る
      const joined = VOICED_SUFFIXES[text.slice(at, at + 2)]
      if (joined) edges.push({ end: at + 2, cost: 8, reading: joined, source: 'dict', kind: 'word' })
    }
    // 「DTM部屋」「ゲーム部屋」
    if ((isLatin(prev) || isKatakana(prev)) && text.startsWith('部屋', at)) edges.push({ end: at + 2, cost: 8, reading: 'べや', source: 'dict', kind: 'word' })
    if (prevKanji && !STANDS_APART.test(text.slice(Math.max(0, at - 3), at))) {
      const voicedWord = VOICED_WORDS[text.slice(at, at + 2)]
      if (voicedWord) edges.push({ end: at + 2, cost: 8, reading: voicedWord, source: 'dict', kind: 'word' })
      // 「仕事帰り」は がえり。「部活帰りたい」は動詞
      if (/^帰り(?![たまなそつ])/.test(text.slice(at))) edges.push({ end: at + 2, cost: 8, reading: 'がえり', source: 'dict', kind: 'word' })
      const own = overrides[ch]
      if (COMPOUND_SUFFIXES[ch] && at > 1 && isKanji(text[at - 2]) && !isKanji(text[at + 1] ?? '')) {
        edges.push({ end: at + 1, cost: 9, reading: own === undefined ? COMPOUND_SUFFIXES[ch] : toHiragana(own), source: own === undefined ? 'dict' : 'user', kind: 'word' })
      }
    }
    const suffix = SUFFIXES[ch]
    if (suffix && prevKanji) {
      const reading = ch === '中' && WHOLE.test(text.slice(0, at)) ? 'じゅう' : suffix
      const own = overrides[ch]
      edges.push({ end: at + 1, cost: 9, reading: own === undefined ? reading : toHiragana(own), source: own === undefined ? 'dict' : 'user', kind: 'word' })
    }
    if (text[at + 1] === '々') {
      // 山々＝やまやま、国々＝くにぐに。辞書に無いくり返しは、訓を重ねて2つ目を濁らせる
      const base = words.get(ch) ?? singleKun(ch)
      if (base) edges.push({ end: at + 2, cost: 14, reading: base + voiced(base), source: 'rule', kind: 'word' })
    }

    // --- 推定 ---
    let run = at
    while (run < text.length && isKanji(text[run]) && text[run] !== '々') run += 1
    for (let end = at + 2; end <= run; end += 1) {
      const parts = Array.from(text.slice(at, end), singleOn)
      // 1字でも読めない字があれば、残りの字の読みも出さない。「惣菜」を「さい」と読んだことにしてしまうため
      const unknown = parts.some((p) => !p)
      // 「高鳴る」は 高＋鳴る。後ろの字が動詞として読めるなら、まとめて音読みにしない
      const splitsVerb = end === run && isHiragana(text[end] ?? '') && (verbs.get(text[end - 1]) ?? []).some((v) => verbEdge(text, end, v, false))
      // ほかの漢字とつながっていない2字だけは、訓でつなぐ語かどうかも見る（雪煙＝ゆきけむり）
      const kun = !unknown && end === at + 2 && end === run && !prevKanji ? kunPair(text[at], text[at + 1]) : null
      const joined = kun ?? joinOn(parts)
      edges.push({ end, cost: 22 + 5 * (end - at) + (splitsVerb ? 8 : 0), reading: unknown ? '' : joined, source: 'guess', kind: 'word', mora: guessMora(parts, joined), ...(unknown ? { unknown } : {}) })
    }
    const okuri = isHiragana(text[at + 1] ?? '')
    const single = prevKanji && !okuri ? singleOn(ch) : singleKun(ch)
    const own = okuri ? overrides[`${ch}〜`] : undefined
    if (own !== undefined) edges.push({ end: at + 1, cost: 27, reading: toHiragana(own), source: 'user', kind: 'verb' })
    else edges.push({ end: at + 1, cost: 27, reading: single, source: 'guess', kind: okuri ? 'verb' : 'word', mora: guessMora([single], single), ...(single ? {} : { unknown: true }) })
    return edges
  }

  /** 表に無い漢字は読みを作れないので、2拍と見なす（音読みの平均） */
  function guessMora(parts: string[], joined: string): number {
    return kanaMora(joined) + parts.filter((p) => !p).length * 2
  }

  function numberEdges(text: string, at: number): Edge[] {
    const arabic = /^(?:\d{1,3}(?:,\d{3})+|\d+)/.exec(text.slice(at))
    let digits: string
    let end: number
    if (arabic) {
      digits = arabic[0].replace(/,/g, '')
      end = at + arabic[0].length
      // 23:59 のような時刻、3.14 のような小数
      const clock = /^(\d{1,2}):(\d{2})(?!\d)/.exec(text.slice(at))
      if (clock) {
        const minutes = Number(clock[2])
        return [{ end: at + clock[0].length, cost: 5, reading: readCounted(String(Number(clock[1])), '時') + (minutes ? readCounted(String(minutes), '分') : ''), source: 'rule', kind: 'number' }]
      }
      const slash = readSlash(text.slice(at))
      if (slash) return [{ end: at + slash.length, cost: 5, reading: slash.reading, source: 'rule', kind: 'number' }]
      const decimal = /^\.(\d+)/.exec(text.slice(end))
      if (decimal) {
        const whole = readInteger(digits)
        const stop = end + decimal[0].length
        const percent = text[stop] === '%'
        return [{ end: percent ? stop + 1 : stop, cost: 5, reading: `${whole}てん${readDigits(decimal[1])}${percent ? 'ぱーせんと' : ''}`, source: 'rule', kind: 'number' }]
      }
      // 「100万回」は、続く漢数字の位もまとめて読む
      const unit = /^[万億兆]/.exec(text.slice(end))
      if (unit && Number(digits) < 10000) {
        digits = String(Number(digits) * (unit[0] === '万' ? 1e4 : unit[0] === '億' ? 1e8 : 1e12))
        end += 1
      }
    } else {
      const run = /^[〇一二三四五六七八九十百千万億兆]+/.exec(text.slice(at))
      if (!run) return []
      const value = parseKanjiNumber(run[0])
      if (value === null) return []
      digits = String(value)
      end = at + run[0].length
    }
    const edges: Edge[] = []
    // 数字は必ずひとかたまりで読む。漢数字は熟語（一途・千鳥）のほうを優先するので、少し高くしておく
    const base = arabic ? 5 : 10.5
    let counter = matchCounter(text, end)
    // 「4つ打ち」「三つ編み」は、よつ・みつ。「四つ、」「三つの」は よっつ・みっつ のまま
    const joinedThing = text[end] === 'つ' || text[end] === 'ツ' ? readJoinedThing(digits, text.slice(end + 1)) : null
    if (joinedThing) edges.push({ end: end + 1 + joinedThing.length, cost: arabic ? 4 : 8, reading: joinedThing.reading, source: 'rule', kind: 'word' })
    // 「四分音符」「8分休符」の分は ぶ
    if (counter === '分' && /^分[音休]符/.test(text.slice(end))) {
      edges.push({ end: end + 1, cost: base, reading: `${digits === '4' ? 'し' : readInteger(digits)}ぶ`, source: 'rule', kind: 'number' })
      counter = null
    }
    // 「三分の一」の分は ぶん
    if (counter === '分' && /^分の[\d一二三四五六七八九十]/.test(text.slice(end))) {
      edges.push({ end: end + 1, cost: base, reading: `${readInteger(digits)}ぶん`, source: 'rule', kind: 'number' })
      counter = null
    }
    // 「3人組」の人や「千の」のように、助数詞の先に続きがあっても、数え方はそこまでで決まる
    if (counter) {
      let reading = readCounted(digits, counter)
      if (counter === '日' && digits === '1' && /[月]$/.test(text.slice(0, at))) reading = 'ついたち'
      // 「3周目」「2段目」の目は、どの数え方に付いても め（「1日目」のように表にあるものは、そちらで読む）
      const nth = text[end + counter.length] === '目' && !counter.endsWith('目')
      edges.push({ end: end + counter.length + (nth ? 1 : 0), cost: base, reading: nth ? `${reading}め` : reading, source: 'rule', kind: 'number' })
    }
    edges.push({ end, cost: arabic ? 14 : 16, reading: readInteger(digits), source: 'rule', kind: 'number' })
    return edges
  }

  /** いちばん安い切り方を選ぶ。同じなら、先に見つけたほう（辞書で上にある読み）を取る */
  function bestPath(text: string, overrides: ReadingOverrides): { at: number; edge: Edge }[] {
    const longestKey = Math.max(0, ...Object.keys(overrides).map((k) => k.length))
    const cost = Array.from({ length: text.length + 1 }, () => Infinity)
    const from = Array.from<unknown, { at: number; edge: Edge } | null>({ length: text.length + 1 }, () => null)
    cost[0] = 0
    for (let at = 0; at < text.length; at += 1) {
      if (cost[at] === Infinity) continue
      for (const edge of edgesAt(text, at, overrides, longestKey)) {
        const total = cost[at] + edge.cost
        if (total < cost[edge.end] - 1e-9) {
          cost[edge.end] = total
          from[edge.end] = { at, edge }
        }
      }
    }
    const path: { at: number; edge: Edge }[] = []
    for (let end = text.length; end > 0; ) {
      const step = from[end]
      if (!step) break
      path.unshift(step)
      end = step.at
    }
    return path
  }

  /** 「宇宙（そら）」のような書きそえ。漢字のすぐ後ろの、かなだけの（ ）を読みとして扱う */
  function findRuby(text: string): Map<number, { end: number; reading: string; close: number }> {
    const found = new Map<number, { end: number; reading: string; close: number }>()
    const pattern = /([㐀-䶿一-鿿々]+)[(《]([ぁ-ゖァ-ヺー]{1,10})[)》]/g
    for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
      const reading = toHiragana(m[2])
      if (INTERJECTION.test(reading)) continue
      const run = m[1]
      // 漢字の数に対して長すぎる・短すぎるものは、合いの手とみなす
      if (kanaMora(reading) > run.length * 5) continue
      let from = 0
      // 「今宵月（よる）」のように前の語とくっついているときは、読みの合う後ろの語だけに付ける
      // 「生命（いのち）」のように全体で1語なら、全体の読みとして扱う
      for (let i = 1; i < run.length && !words.has(run); i += 1) {
        if (words.get(run.slice(i)) === reading) from = i
      }
      found.set(m.index + from, { end: m.index + run.length, reading, close: m.index + m[0].length })
    }
    return found
  }

  function readLine(line: string, overrides: ReadingOverrides = {}): LineReading {
    const marked = normalizeChars(line)
    // 2文字で1つの字（ｶﾞ・𠮷 など）を1文字につめ、もとの位置は where で覚えておく
    let text = ''
    const where: number[] = []
    for (let i = 0; i < marked.length; i += 1) {
      if (marked[i] === '\u0000') continue
      where.push(i)
      text += marked[i]
    }
    where.push(line.length)
    const tokens: ReadToken[] = []
    const push = (start: number, end: number, reading: string, source: ReadingSource, kind: TokenKind, extra: Partial<ReadToken> = {}) => {
      tokens.push({ surface: line.slice(where[start], where[end]), reading, mora: extra.mora ?? kanaMora(reading), source, kind, start: where[start], ...extra })
    }

    /** ふりがなで区切った前後を、それぞれふつうに読む */
    const readPart = (partStart: number, partEnd: number) => {
      // 位置をずらさないために、前の部分は空白で埋める
      const path = bestPath(' '.repeat(partStart) + text.slice(partStart, partEnd), overrides).filter((step) => step.at >= partStart)
      for (let i = 0; i < path.length; i += 1) {
        const { at, edge } = path[i]
        if (edge.kind === 'symbol') {
          push(at, edge.end, '', 'rule', 'symbol', { mora: 0 })
          continue
        }
        if (edge.kind === 'kana') {
          // 1文字ずつのかなをつないで、助詞とそれ以外に分ける
          let j = i
          let reading = ''
          const katakana = isKatakana(text[at])
          // 「シャツを」は シャツ＋を。カタカナの語とひらがなは分ける（「なんちゃッて」のような1文字だけの混ざりはつなぐ）
          while (j < path.length && path[j].edge.kind === 'kana' && !(j > i && katakana !== isKatakana(text[path[j].at]) && Math.max(path[j].edge.end - path[j].at, path[j - 1].edge.end - path[j - 1].at) > 1)) {
            reading += path[j].edge.reading
            j += 1
          }
          splitKana(at, path[j - 1].edge.end, reading)
          i = j - 1
          continue
        }
        let end = edge.end
        let reading = edge.reading
        if (edge.kind === 'verb') {
          const stem = { surface: text.slice(at, end), reading }
          // 送りがなと助動詞を、動詞にまとめる
          let j = i + 1
          let kana = ''
          while (j < path.length && path[j].edge.kind === 'kana' && isHiragana(text[path[j].at])) {
            kana += path[j].edge.reading
            j += 1
          }
          const tail = takeTail(kana, edge.verb?.cls ?? '')
          if (tail > 0) {
            end += tail
            reading += kana.slice(0, tail)
            i += tail
          }
          push(at, end, reading, edge.source, 'verb', { stem, ...(edge.unknown ? { unknown: true } : {}), ...(edge.mora !== undefined ? { mora: edge.mora + kanaMora(kana.slice(0, tail)) } : {}) })
          continue
        }
        push(at, end, reading, edge.source, edge.kind, { ...(edge.unknown ? { unknown: true } : {}), ...(edge.mora !== undefined ? { mora: edge.mora } : {}) })
      }
    }

    const splitKana = (start: number, end: number, reading: string) => {
      let at = start
      let rest = reading
      const before = tokens[tokens.length - 1]
      // 助詞が来るのは語の後ろだけ。行の頭や空白のあとの「はな」は助詞ではない
      const afterRuby = tokens[tokens.length - 2]?.ruby === true && before.surface.length > 1
      if (before && (before.kind !== 'symbol' || afterRuby)) {
        for (let n = 0; n < 3 && rest && !isKatakana(text[at]) && !NOT_PARTICLE.test(rest); n += 1) {
          const hit = PARTICLES.find((p) => rest.startsWith(p))
          if (!hit) break
          push(at, at + hit.length, hit, 'rule', 'particle', { sound: particleSound(hit) })
          at += hit.length
          rest = rest.slice(hit.length)
        }
      }
      if (rest) push(at, end, rest, 'rule', 'kana', { sound: kanaSound(rest) })
    }

    let at = 0
    for (const [start, ruby] of findRuby(text)) {
      if (start < at) continue
      if (start > at) readPart(at, start)
      push(start, ruby.end, ruby.reading, 'rule', 'word', { ruby: true })
      push(ruby.end, ruby.close, '', 'rule', 'symbol', { mora: 0 })
      at = ruby.close
    }
    if (at < text.length) readPart(at, text.length)

    for (const token of tokens) if (token.sound === undefined) delete token.sound
    return {
      text: line,
      tokens,
      reading: tokens.map((t) => (t.kind === 'symbol' ? (/\s/.test(t.surface) ? ' ' : '') : t.unknown ? t.surface : t.reading)).join('').replace(/ +/g, ' ').trim(),
      mora: tokens.reduce((sum, t) => sum + t.mora, 0),
      hasGuess: tokens.some((t) => t.source === 'guess'),
    }
  }

  return { readLine, dictionary }
}

/** 動詞・形容詞に続くかなのうち、どこまでを1語と見るか */
function takeTail(kana: string, cls: string): number {
  if (!kana) return 0
  // 五段と形容詞は、最初の1文字が必ず送りがな。一段は語幹がもう送りがなまで含んでいる
  let at = cls === '1' || cls === '' ? 0 : 1
  for (let n = 0; n < 6; n += 1) {
    const hit = TAIL.exec(kana.slice(at))
    if (!hit) break
    // 「光って」の「て」のあとの「は」「も」などは TAIL に入れてある。語の頭に見えるものはここで止める
    if (n > 0 && NOT_PARTICLE.test(kana.slice(at))) break
    at += hit[0].length
  }
  return Math.min(at, kana.length)
}

/**
 * 利用者が読みを直したときに、覚えておく見出しと読みを作る。
 * 動詞は送りがなを外して「抱〜＝だ」にする（抱いて を直せば 抱く・抱けば にも効く）。
 */
export function overrideFor(token: ReadToken, reading: string): { key: string; reading: string } {
  const wanted = toHiragana(reading.trim())
  if (token.stem) {
    const tail = token.reading.slice(token.stem.reading.length)
    if (wanted.endsWith(tail) && wanted.length > tail.length) {
      return { key: `${token.stem.surface}〜`, reading: wanted.slice(0, wanted.length - tail.length) }
    }
  }
  return { key: normalizeChars(token.surface).split('\u0000').join(''), reading: wanted }
}
