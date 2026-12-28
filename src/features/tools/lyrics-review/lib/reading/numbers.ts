/** 数字の読み（位取り・助数詞） */

const DIGITS = ['ぜろ', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう']
const KANJI_DIGITS = '〇一二三四五六七八九'
const BIG_UNITS = ['', 'まん', 'おく', 'ちょう']

/** 4桁までを読む */
function readUnder10000(n: number): string {
  let out = ''
  const thousands = Math.floor(n / 1000)
  const hundreds = Math.floor(n / 100) % 10
  const tens = Math.floor(n / 10) % 10
  const ones = n % 10
  if (thousands) out += thousands === 1 ? 'せん' : thousands === 3 ? 'さんぜん' : thousands === 8 ? 'はっせん' : `${DIGITS[thousands]}せん`
  if (hundreds) {
    out += hundreds === 1 ? 'ひゃく' : hundreds === 3 ? 'さんびゃく' : hundreds === 6 ? 'ろっぴゃく' : hundreds === 8 ? 'はっぴゃく' : `${DIGITS[hundreds]}ひゃく`
  }
  if (tens) out += tens === 1 ? 'じゅう' : `${DIGITS[tens]}じゅう`
  if (ones) out += DIGITS[ones]
  return out
}

/** 整数を位取りで読む（2026＝にせんにじゅうろく）。1000兆より大きい数は1桁ずつ */
export function readInteger(digits: string): string {
  if (digits.length > 16 || (digits.length > 1 && digits.startsWith('0'))) return readDigits(digits)
  let rest = Number(digits)
  if (rest === 0) return 'ぜろ'
  const parts: string[] = []
  for (let unit = 0; rest > 0; unit += 1) {
    const chunk = rest % 10000
    // 「1000万」は「いっせんまん」と読むのがふつう。拍の数は「せんまん」より2つ多い
    if (chunk) parts.unshift((unit > 0 && chunk === 1000 ? 'いっせん' : readUnder10000(chunk)) + BIG_UNITS[unit])
    rest = Math.floor(rest / 10000)
  }
  return parts.join('')
}

export function readDigits(digits: string): string {
  return [...digits].map((d) => DIGITS[Number(d)] ?? '').join('')
}

/** 漢数字を数にする。読めない並びは null */
export function parseKanjiNumber(text: string): number | null {
  if (/^[〇一二三四五六七八九]+$/.test(text)) {
    // 「二〇二六」のように並べただけの書き方
    return Number([...text].map((ch) => KANJI_DIGITS.indexOf(ch)).join(''))
  }
  let total = 0
  let section = 0
  let current = 0
  for (const ch of text) {
    const digit = KANJI_DIGITS.indexOf(ch)
    if (digit >= 0) {
      if (current) return null
      current = digit
    } else if (ch === '十' || ch === '百' || ch === '千') {
      section += (current || 1) * (ch === '十' ? 10 : ch === '百' ? 100 : 1000)
      current = 0
    } else if (ch === '万' || ch === '億' || ch === '兆') {
      total += (section + current || 1) * (ch === '万' ? 1e4 : ch === '億' ? 1e8 : 1e12)
      section = 0
      current = 0
    } else {
      return null
    }
  }
  return total + section + current
}

/**
 * 助数詞の音の変わり方。
 * - plain … 変わらない（2枚・3度）
 * - k/s/t/h/p … 頭の音ごとの決まり（1回＝いっかい、1冊＝いっさつ、1通＝いっつう、1本＝いっぽん、1分＝いっぷん）
 * hb は 3 のとき b になるもの（3本＝さんぼん）、p は 3 のとき p になるもの（3分＝さんぷん）
 */
type Euphony = 'plain' | 'k' | 'kg' | 's' | 'sz' | 't' | 'hb' | 'p'

const COUNTERS: Record<string, [string, Euphony]> = {
  回: ['かい', 'k'], 階: ['かい', 'kg'], 個: ['こ', 'k'], 均: ['きん', 'k'], 曲: ['きょく', 'k'], ヶ月: ['かげつ', 'k'], か月: ['かげつ', 'k'], カ月: ['かげつ', 'k'], ヵ月: ['かげつ', 'k'], ケ月: ['かげつ', 'k'],
  箇月: ['かげつ', 'k'], ヶ国: ['かこく', 'k'], ヶ所: ['かしょ', 'k'], か所: ['かしょ', 'k'], 区: ['く', 'k'], 件: ['けん', 'k'], 軒: ['けん', 'kg'], 機: ['き', 'k'], 期: ['き', 'k'], 球: ['きゅう', 'k'], 級: ['きゅう', 'k'], 組: ['くみ', 'plain'],
  歳: ['さい', 's'], 才: ['さい', 's'], 冊: ['さつ', 's'], 足: ['そく', 'sz'], 週間: ['しゅうかん', 's'], 週: ['しゅう', 's'], 小節: ['しょうせつ', 's'], 周: ['しゅう', 's'], 周年: ['しゅうねん', 's'], 章: ['しょう', 's'], 色: ['しょく', 's'], 隻: ['せき', 's'], 世紀: ['せいき', 's'], 戦: ['せん', 's'], cm: ['せんち', 's'], センチ: ['せんち', 's'], 種類: ['しゅるい', 's'],
  通: ['つう', 't'], 着: ['ちゃく', 't'], 丁目: ['ちょうめ', 't'], 頭: ['とう', 't'], 点: ['てん', 't'], 等: ['とう', 't'], 等星: ['とうせい', 't'], 対: ['つい', 't'], 滴: ['てき', 't'], 体: ['たい', 't'], トン: ['とん', 't'], 都: ['と', 't'],
  本: ['ほん', 'hb'], 匹: ['ひき', 'hb'], 杯: ['はい', 'hb'], 百: ['ひゃく', 'hb'], 票: ['ひょう', 'hb'], 泊: ['はく', 'p'], 発: ['はつ', 'p'], 歩: ['ほ', 'p'], 分: ['ふん', 'p'], 分間: ['ふんかん', 'p'], 拍: ['はく', 'p'], 編: ['へん', 'p'], 遍: ['へん', 'p'], 品: ['ひん', 'p'], 拍子: ['びょうし', 'plain'],
  枚: ['まい', 'plain'], 度: ['ど', 'plain'], 度目: ['どめ', 'plain'], 番: ['ばん', 'plain'], 番目: ['ばんめ', 'plain'], 番線: ['ばんせん', 'plain'], 秒: ['びょう', 'plain'], 秒間: ['びょうかん', 'plain'], 円: ['えん', 'plain'], 名: ['めい', 'plain'], 台: ['だい', 'plain'], 話: ['わ', 'plain'], 行: ['ぎょう', 'plain'], 畳: ['じょう', 'plain'], 倍: ['ばい', 'plain'], 夜: ['や', 'plain'], 両: ['りょう', 'plain'], 輪: ['りん', 'plain'], 番地: ['ばんち', 'plain'], 号: ['ごう', 'plain'], 号線: ['ごうせん', 'plain'], 号車: ['ごうしゃ', 'plain'], 号室: ['ごうしつ', 'plain'], 段: ['だん', 'plain'], 割: ['わり', 'plain'], 代: ['だい', 'plain'], 億: ['おく', 'plain'], 字: ['じ', 'plain'], 文字: ['もじ', 'plain'], 光年: ['こうねん', 'plain'], 面: ['めん', 'plain'], 部: ['ぶ', 'plain'], 位: ['い', 'plain'], 連: ['れん', 'plain'], 連勝: ['れんしょう', 'plain'], 弦: ['げん', 'plain'], 次元: ['じげん', 'plain'], 児: ['じ', 'plain'], 女: ['じょ', 'plain'], 男: ['なん', 'plain'], 羽: ['わ', 'plain'], メートル: ['めーとる', 'plain'], m: ['めーとる', 'plain'], キロ: ['きろ', 'plain'], km: ['きろ', 'plain'], '%': ['ぱーせんと', 'plain'], パーセント: ['ぱーせんと', 'plain'], ミリ: ['みり', 'plain'], グラム: ['ぐらむ', 'plain'], ページ: ['ぺーじ', 'plain'], 頁: ['ぺーじ', 'plain'], ドル: ['どる', 'plain'], つ: ['つ', 'plain'],
  駅: ['えき', 'plain'], 連符: ['れんぷ', 'plain'], 拍目: ['はくめ', 'p'], 小節目: ['しょうせつめ', 's'], 便: ['びん', 'plain'], 席: ['せき', 's'], 店: ['てん', 't'], 店舗: ['てんぽ', 't'], 皿: ['さら', 'plain'], 幕: ['まく', 'plain'], 楽章: ['がくしょう', 'plain'], 回戦: ['かいせん', 'k'], 人分: ['にんぶん', 'plain'], 人前: ['にんまえ', 'plain'], 番星: ['ばんぼし', 'plain'], 番街: ['ばんがい', 'plain'], 号棟: ['ごうとう', 'plain'], 時台: ['じだい', 'plain'],
  人: ['にん', 'plain'], 人目: ['にんめ', 'plain'], 日: ['にち', 'plain'], 日間: ['にちかん', 'plain'], 日目: ['にちめ', 'plain'], 月: ['がつ', 'plain'], 時: ['じ', 'plain'], 時間: ['じかん', 'plain'], 時間目: ['じかんめ', 'plain'], 時半: ['じはん', 'plain'], 時限: ['じげん', 'plain'], 限目: ['げんめ', 'plain'], 年: ['ねん', 'plain'], 年間: ['ねんかん', 'plain'], 年目: ['ねんめ', 'plain'], 年生: ['ねんせい', 'plain'], 年前: ['ねんまえ', 'plain'], 年後: ['ねんご', 'plain'], 回目: ['かいめ', 'k'], 個目: ['こめ', 'k'], 曲目: ['きょくめ', 'k'], 本目: ['ほんめ', 'hb'], 杯目: ['はいめ', 'hb'], 発目: ['はつめ', 'p'], 歩目: ['ほめ', 'p'], 枚目: ['まいめ', 'plain'], 列: ['れつ', 'plain'], 巻: ['かん', 'k'], 号機: ['ごうき', 'plain'], 車線: ['しゃせん', 's'], 往復: ['おうふく', 'plain'], 行目: ['ぎょうめ', 'plain'], つ目: ['つめ', 'plain'], 歳児: ['さいじ', 's'],
}

/** 長い助数詞から当てる */
const COUNTER_KEYS = Object.keys(COUNTERS).sort((a, b) => b.length - a.length)

export function matchCounter(text: string, at: number): string | null {
  // 「2000年生まれ」「10年生きた」は 年＋生まれ・生きた。「3年生まで」は 年生
  if (/^年(?:生まれ|生き(?!っ))/.test(text.slice(at))) return '年'
  return COUNTER_KEYS.find((key) => text.startsWith(key, at)) ?? null
}

/** 数え方が丸ごと決まっている日と、「ひとつ」の系列 */
const DAYS: Record<number, string> = { 2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか', 9: 'ここのか', 10: 'とおか', 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか' }
const THINGS = ['', 'ひとつ', 'ふたつ', 'みっつ', 'よっつ', 'いつつ', 'むっつ', 'ななつ', 'やっつ', 'ここのつ']

/** 頭の音を p に変える（ほん→ぽん） */
const toP = (kana: string): string => {
  const at = 'はひふへほ'.indexOf(kana[0])
  return at < 0 ? kana : 'ぱぴぷぺぽ'[at] + kana.slice(1)
}
const toB = (kana: string): string => {
  const at = 'はひふへほかきくけこさしすせそ'.indexOf(kana[0])
  return at < 0 ? kana : 'ばびぶべぼがぎぐげござじずぜぞ'[at] + kana.slice(1)
}

/** 末尾の「いち・ろく・はち・じゅう・ひゃく」を、続く音に合わせて詰める */
function joinNumber(number: string, counter: string, euphony: Euphony): string {
  if (euphony === 'plain') return number + counter
  const h = euphony === 'hb' || euphony === 'p'
  const k = euphony === 'k' || euphony === 'kg'
  if (/(さん|せん|まん|なん)$/.test(number)) {
    // 「何」は「三」と同じ濁り方をする（三本＝さんぼん、何本＝なんぼん）
    const isThree = number.endsWith('さん') || number.endsWith('なん')
    if (euphony === 'hb') return number + (isThree || number.endsWith('せん') || number.endsWith('まん') ? toB(counter) : counter)
    if (euphony === 'p') return number + toP(counter)
    if ((euphony === 'kg' || euphony === 'sz') && isThree) return number + toB(counter)
    return number + counter
  }
  if (euphony === 'p' && number.endsWith('よん')) return number + toP(counter)
  if (number.endsWith('いち')) return `${number.slice(0, -1)}っ${h ? toP(counter) : counter}`
  if (number.endsWith('はち')) return `${number.slice(0, -1)}っ${h ? toP(counter) : counter}`
  if (number.endsWith('じゅう')) return `${number.slice(0, -1)}っ${h ? toP(counter) : counter}`
  if (/(ろく|ひゃく|びゃく|ぴゃく)$/.test(number) && (k || h)) return `${number.slice(0, -1)}っ${h ? toP(counter) : counter}`
  return number + counter
}

/** 数＋助数詞の読み（100回＝ひゃっかい、2026年＝にせんにじゅうろくねん） */
export function readCounted(digits: string, counterKey: string): string {
  const [counter, euphony] = COUNTERS[counterKey]
  const n = Number(digits)
  const last = n % 10
  const base = readInteger(digits)
  const swap = (from: string, to: string) => base.replace(new RegExp(`${from}$`), to)

  if (counterKey.startsWith('つ')) return n >= 1 && n <= 9 ? THINGS[n] + counter.slice(1) : base + counter
  if (counterKey === '人' || counterKey === '人目') {
    if (n === 1) return `ひとり${counter.slice(2)}`
    if (n === 2) return `ふたり${counter.slice(2)}`
    return (last === 4 ? swap('よん', 'よ') : base) + counter
  }
  // 1人分＝ひとりぶん、1人前＝いちにんまえ
  if (counterKey === '人分' && (n === 1 || n === 2)) return n === 1 ? 'ひとりぶん' : 'ふたりぶん'
  if (counterKey === '人分' || counterKey === '人前') return (last === 4 ? swap('よん', 'よ') : base) + counter
  if ((counterKey === '駅' || counterKey === '皿') && (n === 1 || n === 2)) return (n === 1 ? 'ひと' : 'ふた') + counter
  if (counterKey.startsWith('日')) {
    if (DAYS[n]) return DAYS[n] + counter.slice(2)
    return base + counter
  }
  if (counterKey === '月') return (n === 4 ? 'し' : n === 7 ? 'しち' : n === 9 ? 'く' : base) + counter
  if (counterKey.startsWith('時')) {
    if (n === 0) return `れい${counter}`
    return (last === 4 ? swap('よん', 'よ') : last === 7 ? swap('なな', 'しち') : last === 9 ? swap('きゅう', 'く') : base) + counter
  }
  if (counterKey.startsWith('年')) return (last === 4 ? swap('よん', 'よ') : base) + counter
  if ((counterKey === '歳' || counterKey === '才') && n === 20) return 'はたち'
  if (counterKey === '色' && n === 7) return 'なないろ'
  if (counterKey === '夜' && n === 1) return 'いちや'
  return joinNumber(base, counter, euphony)
}

/** 「何回」「数本」のように、数の代わりに 何・数 が付くとき */
export function readUncounted(head: 'なん' | 'すう', counterKey: string): string {
  const [counter, euphony] = COUNTERS[counterKey]
  return joinNumber(head, counter, euphony)
}

/** 「つ」のうしろに付いて1つの言葉になるもの。見出し・読み・これに続くなら別の言葉、の順 */
const JOINED_THINGS: [string, string, RegExp?][] = [
  ['打ち', 'うち', /^[上込明寄]/], ['編み', 'あみ'], ['葉', 'ば', /^っ/], ['角', 'かど'], ['星', 'ぼし'], ['巴', 'どもえ'], ['折り', 'おり'], ['子', 'ご', /^供/], ['又', 'また'],
]
const JOINED_HEADS: Record<string, string> = { 3: 'みつ', 4: 'よつ', 5: 'いつつ', 6: 'むつ', 7: 'ななつ', 8: 'やつ' }

/** 「4つ打ち＝よつうち」「三つ編み＝みつあみ」。rest は「つ」のうしろの文字 */
export function readJoinedThing(digits: string, rest: string): { length: number; reading: string } | null {
  const head = JOINED_HEADS[digits]
  const hit = head && JOINED_THINGS.find(([surface, , not]) => rest.startsWith(surface) && !not?.test(rest.slice(surface.length)))
  return hit ? { length: hit[0].length, reading: head + hit[1] } : null
}

/**
 * 「1/2の約束」「12/25」「24/7」。
 * 同じ形でも、割合・日付・決まり文句のどれかで読みが変わる。どれとも言えない形（9/7 など）は、日付として読む。
 */
export function readSlash(text: string): { length: number; reading: string } | null {
  const hit = /^(\d{1,2})\/(\d{1,2})(?![\d/])/.exec(text)
  if (!hit) return null
  const [a, b] = [Number(hit[1]), Number(hit[2])]
  const length = hit[0].length
  if (a === 24 && b === 7) return { length, reading: 'とぅえんてぃーふぉーせぶん' }
  if (a >= 1 && a < b && b <= 10) return { length, reading: `${readInteger(String(b))}ぶんの${readInteger(String(a))}` }
  if (a >= 1 && a <= 12 && b >= 1 && b <= 31) {
    return { length, reading: readCounted(String(a), '月') + (b === 1 ? 'ついたち' : readCounted(String(b), '日')) }
  }
  return null
}
