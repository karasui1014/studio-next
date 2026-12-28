import { PEOPLE_EN } from './lexicon'
import { PRONOUN, SELF, type Clause, type Noun, type Parsed } from './parse'
import { negative } from './inflect'
import { bareVerb, verbEn } from './verbs'

/**
 * 「亡くなった祖母のいた灯台」「君がくれたギター」。名詞にかかる説明の中の人を、話の主役と取りちがえないための読み分け。
 *
 * 説明の中の人（祖母・君）は、その物や場所がどんなものかを言っているだけで、いま動いている人ではない。
 * ただし、だれの物だったかは話のいちばん大事なところなので、落とさずに、物の呼び名のほうへ移す
 * （「祖母のいた灯台」= the lighthouse where the grandmother used to be）。
 */

/** 歌う人から見た間がら。「母が書いた手紙を読む」の読む人は、母ではなく歌う人 */
const RELATIVE = /^(母|父|祖母|祖父|兄|姉|弟|妹|親|両親|夫|妻|旦那|恋人|彼氏|元カレ|元カノ|友達|友だち|ともだち|友人|親友|幼なじみ|幼馴染|仲間|先輩|後輩|先生|恩師|師匠|相棒|戦友|初恋の人|好きな人|お?(母|父|兄|姉|じい|ばあ|じ|ば)(さん|ちゃん)|ママ|パパ|だれか|誰か|みんな)$/
/** 相手のために、または過去にしたこと。この動きの人が、つぎの動きもするとは読まない */
const FOR_OTHERS = /^(くれる|残す|のこす|遺す|好む|いる|贈る|住む|暮らす)$/
/** 物や場所の呼び名に入れるだけで足りる動詞。1枚の画にはしない */
export const LABEL_ONLY = /^(忘れる|好む|いる|ある|残す|のこす|遺す|住む|暮らす|過ごす|眠る|待つ)$/

const PAST: Record<string, string> = {
  gives: 'gave', leaves: 'left', makes: 'made', writes: 'wrote', draws: 'drew', sings: 'sang', finds: 'found', loses: 'lost', throws: 'threw', holds: 'held', keeps: 'kept', reads: 'read', rides: 'rode', runs: 'ran',
  breaks: 'broke', buys: 'bought', eats: 'ate', drinks: 'drank', takes: 'took', teaches: 'taught', wears: 'wore', sends: 'sent', sleeps: 'slept', stands: 'stood', sits: 'sat', hides: 'hid', goes: 'went', comes: 'came',
  sees: 'saw', says: 'said', puts: 'put', lets: 'let', sets: 'set', cuts: 'cut', hits: 'hit', steals: 'stole', forgets: 'forgot', falls: 'fell', flies: 'flew', swims: 'swam', drives: 'drove', gets: 'got', is: 'was', brings: 'brought', catches: 'caught', meets: 'met', fights: 'fought', has: 'had', tells: 'told', spends: 'spent',
}
/** 「slowly fades」の slowly は動詞ではない。先にある副詞を、形を変えずに動詞のうしろへ回す */
const verbFirst = (words: string[]): string[] => (words.length > 1 && words[0].endsWith('ly') ? [words[1], ...words.slice(2), words[0]] : words)
const pastOf = (verb: string): string => PAST[verb] ?? (() => {
  const base = bareVerb(verb)
  if (/^(snap|stop|drop|clap|grab|hug|nod|slip|wrap|step|trip|rub|beg)$/.test(base)) return `${base}${base.slice(-1)}ed`
  return base.endsWith('e') ? `${base}d` : /[^aeiou]y$/.test(base) ? `${base.slice(0, -1)}ied` : `${base}ed`
})()

/** 「the guitar」＋「君がくれた」→ "the guitar from the one they love" */
function describeEn(c: Clause, thing: string, who: string, place: boolean): string | null {
  if (/^(くれる|贈る|送る|渡す|手渡す|届ける|編む|書く)$/.test(c.plain)) return `${thing} from ${who}`
  if (/^(残す|のこす|遺す)$/.test(c.plain)) return `${thing} left behind by ${who}`
  const old = c.reading.form === 'past'
  if (c.plain === '好む') return `${thing} that ${who} ${old ? 'used to love' : 'loves'}`
  if (/^(いる|ある)$/.test(c.plain)) return `${thing} where ${who} ${old ? 'used to be' : 'is'}`
  const en = verbEn(c.plain, c.def)
  if (!en || c.reading.passive || c.reading.neg) return null
  const words = verbFirst(en.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim().split(' '))
  const rest = words.slice(1).join(' ')
  // 「笑っていた」「口ずさんだ」。くり返していたことは、いつもの姿として言う
  const habit = old && (c.reading.going || place || /^(hum|sing|play)/.test(words[0]))
  const verb = habit ? `used to ${bareVerb(words[0])}` : old ? pastOf(words[0]) : words[0]
  return `${thing} ${place ? 'where' : 'that'} ${who} ${verb}${rest ? ` ${rest}` : ''}`
}

/** 説明の節に印をつけ、物や場所の呼び名を「君がくれたギター」に変える。主役にしない人の名前を返す */
export function markRelatives(parsed: Parsed, text: string, nounEn: (n: Noun) => string): Set<string> {
  const hidden = new Set<string>()
  for (const c of parsed.clauses) {
    // 「届かない歌を歌う」「枯れない花」。何もしない物の説明は、呼び名に残す
    const quiet = c.reading.neg && (c.reading.nai === undefined || c.reading.nai.replace(/なかった$/, 'ない') === negative(c.plain)) && !c.reading.passive && c.args.length === 0 && c.head && /^(song|prop|nature|other|place)$/.test(c.head.kind) && !c.adverbs.length ? c.head : undefined
    const not = quiet && parsed.clauses.some((x) => x !== c && x.args.includes(quiet)) ? verbEn(c.plain, c.def)?.replace(/\{[^}]*\}/g, '').trim() : undefined
    if (quiet && not) {
      const base = nounEn(quiet)
      const named: Noun = { ...quiet, text: `${text.slice(c.verbAt, c.reading.end)}${quiet.text}`, en: `${base} that ${base.endsWith('s') ? 'do' : 'does'} not ${bareVerb(not)}` }
      for (const x of parsed.clauses) if (x !== c) x.args = x.args.map((a) => (a === quiet ? named : a))
      c.inside = true
      c.labeled = true
      c.still = true
      continue
    }
    const head = c.head
    if (!head || head.kind === 'who' || head.kind === 'abstract' || /(物語|話|ストーリー)$/.test(head.head)) continue
    // 「君の好きだった歌を歌う」。曲の名前でも、つぎの動きの相手になっていれば、説明として読む
    const used = parsed.clauses.find((x) => x !== c && x.args.includes(head))
    if (!c.aside && !used) continue
    // 「時計の針が止まった町」「星が降る丘」。人ではないものの説明も、場所の名前に残す
    // 「燃える家」「海の底に沈んだ街」「子どものころに住んでいた家」。する人の書いていない説明も、呼び名に残す
    const nobody = used && c.aside && !(c.def?.id === 'passaway' && head.mods.length > 0) && !/^(なる|する|ある|いる|見える|聞こえる)$/.test(c.plain) && !c.args.some((a) => a.kind === 'who' && !a.comma) && /^(place|prop|nature|other)$/.test(head.kind)
    // 「波にさらわれた王冠」。受け身の説明は、したものを主語にして言う
    const around = c.args.filter((a) => a.kind !== 'who')
    const cause = nobody && c.reading.passive && around.length === 1 && /^(に|から)$/.test(around[0].particle) ? around[0] : undefined
    const does = cause && verbEn(c.plain, c.def)
    if (cause && does) {
      const [v, ...rest] = does.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim().split(' ')
      const named: Noun = { ...head, text: `${text.slice(cause.start, c.reading.end)}${head.text}`, en: `${nounEn(head)} that ${nounEn(cause)} ${[pastOf(v), ...rest].join(' ')}` }
      for (const x of parsed.clauses) if (x !== c) x.args = x.args.map((a) => (a === head ? named : a))
      c.inside = true
      c.labeled = true
      c.still = true
      continue
    }
    // 「彼の部屋に残した歯ブラシ」「死者を乗せた列車」。だれがしたかより、どんな物かを言っている
    const PUT: Record<string, string> = { 残す: 'left', 忘れる: 'left behind', 置く: 'left', 隠す: 'hidden', しまう: 'kept', 埋める: 'buried', 飾る: 'displayed' }
    const kept = nobody && c.reading.form === 'past' && Object.hasOwn(PUT, c.plain) && c.args.filter((a) => a.kind !== 'who').length === 1 ? c.args.find((a) => a.particle === 'に' && a.kind !== 'who') : undefined
    const load = used && c.aside && c.plain === '乗せる' && /(列車|電車|汽車|船|舟|バス|車|馬車|飛行機|気球|トラック|そり)$/.test(head.head) ? c.args.find((a) => a.particle === 'を') : undefined
    const with0 = kept ?? load
    if (with0 && !/、/.test(text.slice(with0.start, c.verbAt))) {
      const spot = nounEn(with0)
      const named: Noun = { ...head, text: `${text.slice(with0.start, c.reading.end)}${head.text}`, en: kept ? `${nounEn(head)} ${PUT[c.plain]} ${/^(inside|on|under|in|beside|beyond|at|around|deep) /.test(spot) ? '' : 'in '}${spot}` : `${nounEn(head)} carrying ${spot}` }
      for (const x of parsed.clauses) if (x !== c) x.args = x.args.map((a) => (a === head ? named : a))
      c.inside = true
      c.labeled = true
      c.still = true
      continue
    }
    if (nobody && !c.reading.neg && !c.reading.passive && !c.args.some((a) => /^(が|は|も|を)$/.test(a.particle) && !a.comma)) {
      const raw = verbEn(c.plain, c.def)
      const spots = c.args.filter((a) => a.kind !== 'who')
      const from = Math.min(c.verbAt, ...c.adverbs.filter((a) => !/、/.test(text.slice(a.at, c.verbAt))).map((a) => a.at), ...spots.map((a) => a.start))
      const ja = `${text.slice(from, c.reading.end)}${head.text}`
      if (raw && !raw.includes('{o') && ja.length <= 18 && !/[、。]/.test(ja) && !/そうな/.test(ja)) {
        const lives = /^(住む|暮らす|過ごす|通う|遊ぶ|待つ|泊まる|働く)$/.test(c.plain)
        const child = /子ども|子供|幼い/.test(text.slice(from, c.verbAt)) ? ' as a child' : ''
        const to = spots.find((a) => /^(に|へ|まで)$/.test(a.particle) && a.kind !== 'time')
        const body = verbFirst(raw.replace(/\{t: ([^}]*)\}/, to ? ` $1${nounEn(to).replace(/^(at|in|on) /, '')}` : '').replace(/\{[^}]*\}/g, '').trim().split(' '))
        const old = c.reading.form === 'past'
        const verb = lives && old ? `they used to ${bareVerb(body[0])}` : lives ? `they ${bareVerb(body[0])}` : old ? pastOf(body[0]) : body[0]
        const named: Noun = { ...head, text: ja, en: `${nounEn(head)} ${lives ? 'where' : 'that'} ${[verb, ...body.slice(1)].join(' ')}${child}` }
        for (const x of parsed.clauses) if (x !== c) x.args = x.args.map((a) => (a === head ? named : a))
        c.inside = true
        c.labeled = true
        c.still = true
        continue
      }
    }
    const thing = head.kind === 'place' && used ? c.args.filter((a) => /^(prop|nature)$/.test(a.kind) && /^が$/.test(a.particle) && !a.comma && a.end === c.verbAt).pop() : undefined
    if (thing && !c.args.some((a) => a.kind === 'who' && !a.comma)) {
      const en = verbEn(c.plain, c.def)?.replace(/\{[^}]*\}/g, '').trim()
      const ja = `${thing.text}が${text.slice(c.verbAt, c.reading.end)}${head.text}`
      if (en && !c.reading.neg && ja.length <= 16) {
        const words = en.split(' ')
        const past = c.reading.form === 'past' || c.reading.going ? pastOf(words[0]) : nounEn(thing).endsWith('s') ? bareVerb(words[0]) : words[0]
        const named: Noun = { ...head, text: ja, en: `${nounEn(head)} where ${nounEn(thing)} ${[past, ...words.slice(1)].join(' ')}` }
        for (const x of parsed.clauses) if (x !== c) x.args = x.args.map((a) => (a === head ? named : a))
        c.inside = true
        c.labeled = true
        c.aside = true
      }
      continue
    }
    const doer = c.args.filter((a) => a.kind === 'who' && /^(が|も)$/.test(a.particle) && !a.comma && a.end <= c.verbAt).pop()
    if (!doer || SELF.test(doer.head)) continue
    const other = parsed.clauses.some((x) => x !== c && x.sentence === c.sentence && x.verbAt > c.verbAt && x.args.some((a) => a.kind === 'who' && /^(が|は|も)$/.test(a.particle) && a.start !== doer.start && a.head !== doer.head))
    const related = RELATIVE.test(doer.head) || PRONOUN.test(doer.head)
    if (!(text[doer.end - 1] === 'の' || other || related || (FOR_OTHERS.test(c.plain) && head.kind !== 'time'))) continue
    c.inside = true
    c.aside = true
    hidden.add(doer.head)
    for (const m of doer.mates) hidden.add(m.head)
    if (head.kind === 'time' || !used) continue
    const name = [...doer.mates, doer].map((d) => d.head).join('と')
    const middle = text.slice(doer.end, c.verbAt)
    // 「祖母のいた」「母が編んだ」。書いてある助詞のまま
    const ja = `${name}${text[doer.end - 1]}${middle}${text.slice(c.verbAt, c.reading.end)}${head.text}`
    const who = [...doer.mates, doer].map((d) => nounEn({ ...d, text: d.head, mods: [] })).join(' and ').replace(/the one the song calls (“you”)/, '$1')
    const en = describeEn(c, nounEn(head), Object.hasOwn(PEOPLE_EN, doer.head) || doer.motif ? who : nounEn(doer), head.kind === 'place' && !((verbEn(c.plain, c.def) ?? '').includes('{o') && !c.args.some((a) => a.particle === 'を')))
    if (!en || ja.length > 20 || /、/.test(middle)) continue
    c.labeled = true
    const named: Noun = { ...head, text: ja, en }
    for (const x of parsed.clauses) if (x !== c) x.args = x.args.map((a) => (a === head ? named : a))
    parsed.loose = parsed.loose.map((a) => (a === head ? named : a))
  }
  return hidden
}
