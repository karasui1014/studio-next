/**
 * 動詞の活用。
 * 「追いかけ・見上げる・拾った・のぞくと」のどれで書かれていても、同じ「追いかける・見上げる・拾う・のぞく」と
 * 読めるようにする。形態素解析の部品は入れず、活用の規則だけで読む（端末の中だけで、いつも同じ答えにするため）。
 */

export type VerbClass = 'godan' | 'ichidan' | 'suru' | 'kuru'

/** 文の中での形。次の節とのつながり方が、これで分かる */
export type VerbForm = 'plain' | 'past' | 'te' | 'stem' | 'cond' | 'while' | 'will' | 'wish' | 'purpose' | 'order'

export interface Reading {
  /** 活用の終わり（この位置から次の言葉が始まる） */
  end: number
  form: VerbForm
  /** 「のぞくと」の「と」、「見るのを」の「のを」など、うしろに付いた言葉 */
  link: string
  neg: boolean
  /** 「追われる」。だれがだれにするのかが逆になる */
  passive: boolean
  /** 「〜ている」 */
  going: boolean
  /** 「飛ぼうとする」。まだできていない */
  trying?: boolean
  /** 打ち消しを言い切りの形にそろえたもの。「渡せずに」「渡せなくて」→「渡せない」 */
  nai?: string
}

/** あ・い・う・え・お段 */
const ROWS: Record<string, string> = {
  う: 'わいうえお', く: 'かきくけこ', ぐ: 'がぎぐげご', す: 'さしすせそ', つ: 'たちつてと', ぬ: 'なにぬねの', ぶ: 'ばびぶべぼ', む: 'まみむめも', る: 'らりるれろ',
}
export const GODAN_ENDS = Object.keys(ROWS)
const TE: Record<string, string> = { う: 'って', つ: 'って', る: 'って', く: 'いて', ぐ: 'いで', す: 'して', ぬ: 'んで', ぶ: 'んで', む: 'んで' }

const I_ROW = /[いきぎしじちにひびみり]$/
const E_ROW = /[えけげせぜてでねへべめれ]$/
/** 「走る」のように、い・え段＋「る」でも五段で活用するもの（かなで書かれたとき） */
const GODAN_RU = /(しゃべ|すべ|にぎ|はい|はし|ちぎ|ねじ|ひね|あせ|よこぎ|うらぎ|混じ|交じ)る$/
/** 漢字のすぐあとに「る」が付く、一段の動詞 */
const ICHIDAN_KANJI = /[見着寝出得経似煮居診観]る$/

export function classOf(plain: string): VerbClass {
  // 「手をこする」「カップラーメンをすする」「背中をさする」。「する」で終わっていても、「こすります」と活用する
  if (/^(こする|すする|さする|かする|なする|擦る|啜る|揺する|ゆする|くすぐる)$/.test(plain)) return 'godan'
  if (plain.endsWith('する')) return 'suru'
  if (/(^|[^出])来る$/.test(plain) || plain === 'くる' || plain.endsWith('てくる')) return 'kuru'
  if (!plain.endsWith('る')) return 'godan'
  if (GODAN_RU.test(plain)) return 'godan'
  if (ICHIDAN_KANJI.test(plain)) return 'ichidan'
  const before = plain.slice(0, -1)
  return I_ROW.test(before) || E_ROW.test(before) ? 'ichidan' : 'godan'
}

interface Forms { a: string; i: string; u: string; e: string; o: string; te: string; ta: string }

function formsOf(plain: string, cls: VerbClass = classOf(plain)): Forms {
  if (cls === 'suru') {
    const s = plain.slice(0, -2)
    return { a: `${s}し`, i: `${s}し`, u: plain, e: `${s}すれ`, o: `${s}しよ`, te: `${s}して`, ta: `${s}した` }
  }
  if (cls === 'kuru') {
    const s = plain.slice(0, -2)
    const k = plain.endsWith('来る')
    return k ? { a: `${s}来`, i: `${s}来`, u: plain, e: `${s}来れ`, o: `${s}来よ`, te: `${s}来て`, ta: `${s}来た` }
      : { a: `${s}こ`, i: `${s}き`, u: plain, e: `${s}くれ`, o: `${s}こよ`, te: `${s}きて`, ta: `${s}きた` }
  }
  const stem = plain.slice(0, -1)
  if (cls === 'ichidan') return { a: stem, i: stem, u: plain, e: `${stem}れ`, o: `${stem}よ`, te: `${stem}て`, ta: `${stem}た` }
  const row = ROWS[plain.slice(-1)]
  // 「渡せずに」のような、動詞の言い切りでない文が来ても止まらない。画面が何も言わずに動かなくなるため
  if (!row) return { a: plain, i: plain, u: plain, e: plain, o: plain, te: plain, ta: plain }
  const te = /(行|^い|てい)く$/.test(plain) ? 'って' : TE[plain.slice(-1)]
  return {
    a: stem + row[0], i: stem + row[1], u: plain, e: stem + row[3], o: stem + row[4],
    te: stem + te, ta: stem + te.replace(/て$/, 'た').replace(/で$/, 'だ'),
  }
}

/** 「追いかけ、」のように、文を次へつなぐ形 */
export const passive = (plain: string): string => { const cls = classOf(plain); const f = formsOf(plain, cls); return cls === 'godan' ? `${f.a}れる` : cls === 'suru' ? `${plain.slice(0, -2)}される` : `${f.a}られる` }
export const continuative = (plain: string): string => formsOf(plain).i
export const teForm = (plain: string): string => formsOf(plain).te
/** 「飛ぶ」→「飛ぼうとする」 */
export const attempt = (plain: string): string => `${formsOf(plain).o}うとする`
export const negative = (plain: string): string => (plain === 'ある' ? 'ない' : `${formsOf(plain).a}ない`)

/** 「て」のうしろに付いて、意味を少しだけ変える言葉 */
const AFTER_TE = /^(は|も)?(いる|いた|いて|いない|いなかった|いく|いった|いって|いき|ゆく|ゆき|くる|きた|きて|こない|こなかった|来ない|来なかった|くれない|くれなかった|くれる|くれた|くれて|くれ|もらう|もらった|もらい|もらって|あげる|あげた|しまう|しまった|しまい|しまって|おく|おいた|みる|みた|みて|ある|あった|来る|来た|来て|行く|行った|行って|行き|ほしい|ください|る|た)/
/** 文を次へつなぐ言葉 */
const LINKS = /^(とき|と(?![きもい])|なら|から|ので|のに|のを|のが|のは|のも|ことを|ことが|ことに|けれども|けれど|けど|が(?=[、\s])|し(?=[、\s])|まま|たびに|たび|ほど|まで|ために|ため|ように|ような|ころ|あいだ|うちに|だろう|でしょう|です|のだ|んだ|よ(?=$|[、。\s])|ね(?=$|[、。\s])|って(?=[、。\s一-龯]|い[うっいわ]|$)|だけ)/

const NONE: Omit<Reading, 'end' | 'form' | 'link'> = { neg: false, passive: false, going: false }

function linked(text: string, end: number, form: VerbForm, extra: Partial<Reading> = {}): Reading {
  const link = text.slice(end).match(LINKS)?.[0] ?? ''
  const next: VerbForm = link === 'と' || link === 'なら' || link.startsWith('たび') ? 'cond'
    : /^(ため|ために|ように|まで)$/.test(link) ? 'purpose'
      : /^(から|ので|のに|けれども|けれど|けど|が|し|まま)$/.test(link) ? 'te' : form
  return { ...NONE, end: end + link.length, form: next, link, ...extra }
}

/** 動詞のうしろに付いて、続ける・始めるなどの意味をそえる動詞 */
const HELPERS = ['続ける', 'つづける', '始める', 'はじめる', '終える', '終わる', '合う', 'あう', '切る', 'きる', '抜く', 'ぬく', '直す', 'なおす', 'かける', 'すぎる', '過ぎる', 'まくる']

/** text の at から、その動詞が（どの活用でも）書かれていれば読む。いちばん長く読めたものを返す */
export function readConjugation(text: string, at: number, plain: string, cls: VerbClass = classOf(plain), depth = 0): Reading | null {
  const f = formsOf(plain, cls)
  const rest = text.slice(at)
  const out: Reading[] = []
  const has = (s: string) => rest.startsWith(s)

  if (has(f.te)) {
    let end = at + f.te.length
    let form: VerbForm = 'te'
    let going = false
    let neg = false
    // 「少女に直してもらって」。するのは少女で、されるのが主語。受け身と同じ向き
    const got = depth === 0 ? text.slice(end).match(/^もら(?=[うっい])/) : null
    if (got) {
      const r = readConjugation(text, end, 'もらう', 'godan', 1)
      if (r) out.push({ ...r, passive: true })
    }
    for (let i = 0; i < 3; i++) {
      const aux = text.slice(end).match(AFTER_TE)
      if (!aux) break
      const word = aux[2]
      // 「拾ってたたむ」の「た」を、「拾ってた」の「た」と読まない
      if ((word === 'る' || word === 'た') && /^[ぁ-ん]/.test(text.slice(end + aux[0].length)) && !LINKS.test(text.slice(end + aux[0].length))) break
      end += aux[0].length
      if (/^(い(る|た|て|ない|なかった)|る|た)$/.test(word)) going = true
      if (/ない|なかった/.test(word)) neg = true
      if (/^(ほしい|ください)$/.test(word)) { form = 'wish'; break }
      form = word.endsWith('て') ? 'te' : /(た)$/.test(word) ? 'past' : word.endsWith('ない') ? 'plain' : /[きいれ]$/.test(word) ? 'stem' : 'plain'
      if (form !== 'te') break
    }
    // 「帰ってこない」。「帰らない」とはちがう。書かれた言い方のまま持つ
    const nai = neg && !going ? text.slice(at, end).replace(/なかった$/, 'ない') : undefined
    out.push(form === 'plain' || form === 'past' ? linked(text, end, form, { going, neg, ...(nai ? { nai } : {}) }) : { ...NONE, end, form, link: '', going, neg })
  }
  if (has(f.ta)) {
    const end = at + f.ta.length
    const more = text.slice(end).match(/^(ら|り)/)?.[0]
    if (more) out.push({ ...NONE, end: end + 1, form: more === 'ら' ? 'cond' : 'te', link: more })
    else out.push(linked(text, end, 'past'))
  }
  if (has(f.u)) out.push(linked(text, at + f.u.length, 'plain'))
  const neg = f.a !== f.i || cls !== 'godan' ? rest.slice(f.a.length).match(/^(なくな(って|った|る|り)|なかった|ないで|ない|なくて|なく|ずに|ず|ぬ)/)?.[0] : undefined
  if (neg && has(f.a)) {
    const end = at + f.a.length + neg.length
    const nai = `${f.a}${neg.startsWith('なくな') ? 'なくなる' : 'ない'}`
    // 「行かないで。」と言い切るのは、相手への頼みごと。いま起きていることではない
    const plea = neg === 'ないで' && /^($|[。!！?？\n「」『』]|と)/.test(text.slice(end))
    out.push(/^(ない|なかった|ぬ|なくなった|なくなる)$/.test(neg) ? linked(text, end, 'plain', { neg: true, nai }) : { ...NONE, end, form: plea ? 'wish' : 'te', link: '', neg: true, nai })
  }
  if (has(f.i)) {
    const end = at + f.i.length
    const aux = text.slice(end).match(/^(ながらも|ながら|つつ|たい|たくて|たかった|たがる|ました|ます|ませんか|ません|そうに|そうな)/)?.[0]
    if (aux) {
      const form: VerbForm = /^(ながら|つつ)/.test(aux) ? 'while' : aux.startsWith('た') ? 'wish' : aux === 'ました' ? 'past' : 'plain'
      if (aux === 'ました' || aux === 'ます') out.push(linked(text, end + aux.length, form))
      else out.push({ ...NONE, end: end + aux.length, form, link: '', neg: aux === 'ません' })
    } else if (/^に(行|い[くっき]|来|く|出か|向か|帰|戻|もど)|^に、?[^、。\n]{1,10}?(へ|に|まで|を)(行|向か|来|登|のぼ|走|駆|出|入|忍|戻|帰|旅|飛|乗|急|通|越|渡)/.test(text.slice(end))) out.push({ ...NONE, end: end + 1, form: 'purpose', link: 'に' })
    else if (/^($|[、。,.!！?？\s\u3000])/.test(text.slice(end)) && f.i.length >= 2) out.push({ ...NONE, end, form: 'stem', link: '' })
  }
  // 「負け続けた」「走りはじめる」「投げ合う」。もとの動詞のまま読む
  const helper = depth === 0 && has(f.i) ? HELPERS.find((h) => text.startsWith(h.slice(0, -1), at + f.i.length)) : undefined
  if (helper) {
    const h = readConjugation(text, at + f.i.length, helper, classOf(helper), 1)
    if (h) out.push(h)
  }
  if (has(`${f.e}ば`)) out.push({ ...NONE, end: at + f.e.length + 1, form: 'cond', link: 'ば' })
  // 「飛ぼうとして」。やってみている途中
  const trying = has(`${f.o}う`) ? text.slice(at + f.o.length + 1).match(/^と(しても|して|する|した|し(?=[、。]))/)?.[0] : undefined
  if (trying) out.push({ ...NONE, end: at + f.o.length + 1 + trying.length, form: /して|し$/.test(trying) ? 'te' : 'plain', link: '', trying: true })
  if (has(`${f.o}う`)) out.push({ ...NONE, end: at + f.o.length + 1, form: 'will', link: '' })
  if (depth === 0) {
    // 受け身（追われる）と、「〜できる」（会える）。どちらも、うしろは一段で活用する
    const passive = cls === 'godan' ? `${f.a}れる` : cls === 'suru' ? `${f.u.slice(0, -2)}される` : `${f.a}られる`
    const p = readConjugation(text, at, passive, 'ichidan', 1)
    if (p) out.push({ ...p, passive: true })
    if (cls === 'godan') {
      const can = readConjugation(text, at, `${f.e}る`, 'ichidan', 1)
      if (can) out.push(can)
    }
    // 「告白できずに」
    if (cls === 'suru' && plain.length > 2) {
      const can = readConjugation(text, at, `${plain.slice(0, -2)}できる`, 'ichidan', 1)
      if (can) out.push(can)
    }
  }
  return out.sort((a, b) => b.end - a.end)[0] ?? null
}

/** 「持って」は持つ、「買って」は買う。漢字で、どの行の動詞かを決める */
const TSU = /[持待立勝打育放保断]$/
const U = /[会買使歌思言払洗笑習誘吸失救拾追負迷奪願祝養酔漂向違叶合舞縫這狙装救競繕覆問祓疑伺慕纏]$/
const BU = /[飛遊呼選運並結学喜叫転浮忍及尊]$/
const MU = /[飲読住休込進包盗噛刻踏編摘悩苦望悲沈畳囲歩積摑掴拒臨阻頼憎睨含膨緩]$/

/** 辞書に無い動詞の、もとの形を推測する。読めなければ null */
export function guessVerb(text: string, at: number, startsNoun: (i: number) => boolean): { plain: string; reading: Reading } | null {
  const run = text.slice(at).match(/^[一-龯々]{1,4}/)?.[0]
  const kata = text.slice(at).match(/^[ァ-ヴー]{2,10}/)?.[0]
  // 「恋って言葉」「愛って何」。名詞に「って」が付いたもの。「恋る」という動詞は無い
  if (/^(恋|愛|夢|嘘|君|僕|俺|私|命|心|涙|音|歌|雨|雪|空|海|花|春|夏|秋|冬|朝|夜)って/.test(text.slice(at))) return null
  const ok = (r: Reading | null): r is Reading => {
    if (!r) return false
    // 「灯台にもう一度」。「灯台にむ」という動詞の「もう」ではなく、助詞と「もう」
    if (/[にをがではへと]もう$/.test(text.slice(at, r.end))) return false
    const next = text[r.end] ?? ''
    // 「倒したはずの魔王」。「倒した」で切れる
    return next === '' || !/[ぁ-ん]/.test(next) || startsNoun(r.end) || (r.form === 'past' && text.startsWith('はずの', r.end))
  }
  const tryPlain = (plain: string, cls?: VerbClass) => {
    const reading = readConjugation(text, at, plain, cls)
    return ok(reading) ? { plain, reading } : null
  }
  const noun = kata ?? (run && run.length >= 2 ? run : '')
  if (noun) {
    const hit = tryPlain(`${noun}する`)
    if (hit) return hit
  }
  if (!run || run.length > 2) return null
  const tail = text.slice(at + run.length).match(/^[ぁ-ん]{0,3}/)?.[0] ?? ''
  const found: { plain: string; reading: Reading; rank: number }[] = []
  for (let n = 0; n <= Math.min(2, tail.length); n++) {
    const stem = run + tail.slice(0, n)
    // 「行くって話す」「引っ越すって言う」。「と」の話し言葉で、「行くる」という動詞ではない
    if (/[くすつむるぶぐう]$/.test(stem) && /^っ[てた]/.test(text.slice(at + stem.length)) && !/^(揺す|振る|奮う|震う)$/.test(stem)) continue
    // 「友達ができる」「雨がやむ」の「が」は助詞。「上がる」「曲がる」のような1字の動詞だけが、続きを読める
    if (n > 0 && /^[がはをもとのだ]/.test(tail) && !/^[上下曲転広繋拡挙塞仕]が/.test(stem)) break
    const last = stem.slice(-1)
    // 「母に、」「夜で、」の助詞を、動詞の送りがなと読まない
    if (n > 0 && !/^[にでへ]$/.test(tail.slice(0, n)) && (I_ROW.test(last) || E_ROW.test(last))) {
      const hit = tryPlain(`${stem}る`, 'ichidan')
      if (hit) found.push({ ...hit, rank: n - 0.5 })
    }
    if (n === 0 && ICHIDAN_KANJI.test(`${stem}る`)) {
      const hit = tryPlain(`${stem}る`, 'ichidan')
      if (hit) found.push({ ...hit, rank: -1 })
    }
    for (const c of GODAN_ENDS) {
      if (c === 'ぬ') continue // 「死ぬ」だけなので、「母に、」を動詞と読まない
      if (n > 0 && c === 'る' && (I_ROW.test(last) || E_ROW.test(last))) continue
      const hit = tryPlain(stem + c, 'godan')
      if (!hit) continue
      // 「曲調は明るい」「空が青い」。形容詞を、「明るう」という動詞にしない
      if (c === 'う' && hit.reading.form === 'stem') continue
      // 「三日もう一度」の「三日も」を、「三日む」という動詞にしない
      if (n === 0 && /[一二三四五六七八九十百何半数]?[日年月週回人度]$/.test(stem)) continue
      const doubt = text.startsWith('っ', at + stem.length) ? (c === 'つ' ? (TSU.test(stem) ? 0 : 3) : c === 'う' ? (U.test(stem) ? 0 : 2) : 1)
        : text.startsWith('ん', at + stem.length) ? (c === 'ぶ' ? (BU.test(stem) ? 0 : 2) : c === 'む' ? (MU.test(stem) ? 0 : 1) : 3) : 0
      // 「辞めた」は「辞む」の「できる」の形ではなく「辞める」
      const can = E_ROW.test(text[at + stem.length] ?? '') && !text.startsWith('ば', at + stem.length + 1) ? 1 : 0
      found.push({ ...hit, rank: n + doubt * 0.1 + can })
    }
  }
  // 「化粧をして」は「化粧をす」ではなく「化粧をする」
  if (run) {
    const doing = tryPlain(`${run}をする`)
    if (doing) return doing
  }
  const best = found.sort((a, b) => a.rank - b.rank || b.reading.end - a.reading.end)[0]
  return best ? { plain: best.plain, reading: best.reading } : null
}
