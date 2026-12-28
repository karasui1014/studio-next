import type { CastMember, Found } from '../extract'
import { parseStory } from './parse'
import {
  BLANK_MOTIF, grown, grownUps, mainCharacter, nounEn, personOf, readText, samePerson, sentenceOf, gistOf, pickOther,
  type Story, type StoryCut, type StoryEvent, type StorySource,
} from './story'

/**
 * 読み取った話を、書いた人が直した内容で作り直す。
 *
 * 日本語の読み取りは、どれだけ直しても外れることがある。外れたときに説明の書き方を探させるのではなく、
 * 「主人公・相手・場所・見せ場・最後」をその場で直してもらい、3案・カット・英語・参照画像まで同じ話でそろえる。
 *
 *  - undefined は「読み取りのまま」。空文字は「なし」
 *  - 直した文も、まず説明と同じように読む。読めれば、前後の場面や英語もできる
 *  - 読めない文でも、書いたとおりの場面として必ず使う（英語は引用のまま残り、画面の「英語」の欄で直せる）
 */
export interface StoryFix {
  hero?: string
  other?: string
  place?: string
  core?: string
  end?: string
  /** 使わないと決めた、ほかの場面 */
  off?: string[]
}
const tidy = (t: string): string => t.normalize('NFKC').trim().replace(/[。.!！\s]+$/, '')

export type StoryField = 'hero' | 'other' | 'place' | 'core' | 'end'
export const STORY_FIELDS: readonly StoryField[] = ['hero', 'other', 'place', 'core', 'end']

const FIELD_LABEL: Record<StoryField, string> = { hero: '主人公', other: '相手', place: '場所', core: '見せ場で起きること', end: '最後に起きること' }

/** 直した所を、人が読む形にする（書き出しと、AIに相談する文で使う） */
export const fixLines = (fix: StoryFix | undefined): string[] => (fix ? [
  ...STORY_FIELDS.filter((k) => fix[k] !== undefined).map((k) => `${FIELD_LABEL[k]}: ${fix[k]?.trim() || 'なし'}`),
  ...(fix.off?.length ? [`使わない場面: ${fix.off.join(' / ')}`] : []),
] : [])

export const hasFix = (fix: StoryFix | undefined): fix is StoryFix => fix !== undefined && (STORY_FIELDS.some((k) => fix[k] !== undefined) || (fix.off?.length ?? 0) > 0)

/** 欄の前後の空白や、最後の「。」を落とす */
export function tidyFix(fix: StoryFix): StoryFix {
  const out: StoryFix = fix.off?.length ? { off: fix.off } : {}
  for (const k of STORY_FIELDS) if (fix[k] !== undefined) out[k] = tidy(fix[k])
  return out
}

export interface FixedStory { story: Story | null; hero: CastMember; other: CastMember | null; place: Found | null | undefined }

/** 直す欄に入れる、書いた人の言葉に近い1文。撮れる形に言いかえた文は、ここでは見せない */
export function toldOf(e: StoryEvent): string {
  const names = e.cast.map((c) => c.short).join('と')
  return names ? `${names}が、${e.said}` : e.said
}

/** 話の読み取りにだけ使う、まっさらな材料。前の読み取りの主役や場所に引っぱられないようにする */
const plainSource = (src: StorySource): StorySource => ({ ...src, hero: mainCharacter(src), others: [], places: [], typed: false, lead: undefined, known: undefined })

/** 欄に書いた名前から、出てくる人を作る。辞書に無い名前でも、人として使う */
function personFrom(src: StorySource, text: string): CastMember {
  const [name, ...rest] = tidy(text).split(/[、,]/).map((t) => t.trim()).filter(Boolean)
  const look = rest.length > 0 ? { ja: rest.join('、'), en: rest.map((t) => `“${t}”`).join(', ') } : undefined
  // 「亡くなった妻」。もういない人は、昔のことを見せる光で出す
  const late = name.match(/^(亡くなった|死んだ|亡き)(.+)$/)
  if (late) {
    const p = personFrom(src, late[2])
    return { ...p, ja: name, short: name, en: p.en.replace(/^the /, 'the late '), gone: true, ...(look ? { look } : {}) }
  }
  const read = readText(plainSource(src), `主人公が、${name}と歩く`)?.cast.find((c) => c.word !== '主人公' && (c.ja === name || c.word === name) && !(c.en.includes('“') && c.word !== name))
  if (read) return { ...read, source: 'fix', gone: false, ...(look ? { look } : {}) }
  // 「駅で働く男」。説明まで英語にできないときは、分かる所だけ英語にして、残りは引用で添える
  const part = readText(plainSource(src), `${name}が、歩く`)?.cast.find((c) => c.word !== '主人公' && name.endsWith(c.word) && !c.en.includes('“'))
  if (part) {
    // 「駅で働く男」→「男が、駅で働く」。前に付いた説明が読めれば、the man who works at the station と言える
    const tells = part.ja !== name && /[うくぐすつぬぶむる]$/.test(name.slice(0, -part.word.length))
      ? readText(plainSource(src), `${part.word}が、${name.slice(0, -part.word.length)}`)?.core : undefined
    const whose = tells?.cast.length === 1 && tells.place === null && !/“|exactly this/.test(tells.en) ? `${part.en} who ${tells.en}`
      : tells?.cast.length === 1 && tells.place && !/“|exactly this/.test(tells.en + tells.place.en) ? `${part.en} who ${tells.en} ${/^(in|on|at|under|by|between|inside) /.test(tells.place.en) ? '' : 'at '}${tells.place.en}` : null
    return { ...part, source: 'fix', gone: false, ja: name, en: part.ja === name ? part.en : whose ?? `${part.en} (“${name}”)`, ...(look ? { look } : {}) }
  }
  const at = name.lastIndexOf('の')
  const head = at > 0 && at < name.length - 1 ? name.slice(at + 1) : name
  const made = personOf({ text: name, head, mods: head === name ? [] : [name.slice(0, at + 1)], kind: 'who', start: 0, end: 0, particle: '', comma: false, mates: [] })
  return { ...made, source: 'fix', ja: name, ...(look ? { look } : {}) }
}

/** 欄に書いた場所 */
export function placeFrom(src: StorySource, text: string): Found {
  const name = tidy(text).replace(/(で|に)$/, '')
  const read = readText(plainSource(src), `主人公が、${name}で待つ`)?.core.place
  if (read && read.ja === name) return { ...read, source: 'fix' }
  const cutAt = name.lastIndexOf('の')
  const en = cutAt > 0 && cutAt < name.length - 1 ? nounEn({ head: name.slice(cutAt + 1), mods: [name.slice(0, cutAt + 1)], text: name }) : nounEn({ head: name, mods: [], text: name })
  const id = `free:${name}`
  return {
    id, kind: 'place', ja: name, short: name, en, source: 'fix', word: name, score: 20,
    motifs: [{ ...BLANK_MOTIF, id, kind: 'place', ja: name, en, cuts: [{ ja: `${name}に、光がゆっくり差していく`, en: `light slowly moves across ${en}` }] }],
  }
}

export function applyFix(src: StorySource, base: Story | null, p1: Found | null, fix: StoryFix, typedHero = false): FixedStory {
  const was = base?.hero ?? src.hero
  const mate = base?.other ?? src.others[0] ?? null
  const grownIn = (p: CastMember, texts: (string | undefined)[]): CastMember => (texts.some((t) => t && grownUps(parseStory(tidy(t))).has(p.word)) ? { ...p, en: grown(p.en) } : p)
  const words = [fix.core, fix.end, ...(base?.events.map(toldOf) ?? [])]
  const hero = fix.hero === undefined ? was
    : typedHero ? { ...src.hero, source: 'fix' as const, gone: false }
      : /^(|主人公)$/.test(tidy(fix.hero)) ? mainCharacter(src) : grownIn(personFrom(src, fix.hero), words)
  const other = fix.other === undefined ? mate : tidy(fix.other) === '' ? null : grownIn(personFrom(src, fix.other), words)
  const place = fix.place === undefined ? undefined : tidy(fix.place) === '' ? null : placeFrom(src, fix.place)

  /** 直す前の人を、直したあとの人に置きかえる */
  const swap = (p: CastMember): CastMember | null => (p === was ? hero : p === mate ? other : p)
  const people = (base?.cast ?? []).map(swap).filter((p): p is CastMember => p !== null)
  const known = [...new Set([hero, ...(other ? [other] : []), ...people])]
  const inner: StorySource = { ...src, typed: false, lead: hero, known, places: [...(place ? [place] : []), ...src.places.filter((p) => !(fix.place !== undefined && p1 && p.id === p1.id))] }
  const missed: string[] = []
  const extraNouns: Story['nouns'] = []

  /** 「夜の高速道路を走る」のように、場所が文の中にもあるとき */
  const inText = (e: StoryEvent) => Boolean(place && p1 && e.said.includes(p1.ja))
  const moved = (t: string, from: string | undefined, to: string | undefined) => (place && p1 && from && to ? t.replaceAll(from, to) : t)
  const renamed = (t: string) => [[was, hero], [mate, other]].reduce((s, [from, to]) => (from && to && from !== to ? rename(s, from, to) : s), moved(t, p1?.ja, place?.ja))
  const renamedEn = (t: string) => [[was, hero], [mate, other]].reduce((s, [from, to]) => (from && to && from !== to ? s.replaceAll(from.en, to.en) : s), moved(t, p1?.en, place?.en))
  const changed = hero !== was || other !== mate

  /** 書いてある1文を、できごとにする */
  const eventsOf = (given: string): { events: StoryEvent[]; core: StoryEvent } => {
    const text = tidy(given).replace(/^(最後|ラスト|サビ|見せ場)(は|で|に|では|には)、?/, '')
    const parsed = parseStory(text)
    const doer = parsed.clauses.some((c) => c.args.some((a) => /^(が|は|も)$/.test(a.particle))) || /^[^、]{1,20}(が|は)、/.test(text)
    const full = doer ? text : `${hero.short}が、${text}`
    const read = readText(inner, full)
    if (read) {
      missed.push(...read.unused)
      extraNouns.push(...read.nouns)
      return { events: read.events, core: read.core }
    }
    // 読めない文。書いたとおりの場面として使う
    const m = full.match(/^([^、。]{1,20}?)(?:が|は)、?(.+)$/)
    const who = m ? known.find((p) => samePerson(p, m[1]) || p.ja === m[1]) ?? (m[1] === '主人公' ? hero : personFrom(src, m[1])) : hero
    const ja = m ? m[2] : full
    const event: StoryEvent = {
      id: `fix:${ja}`, plain: ja, ja, said: ja, en: `does exactly this: “${ja}”`, cast: [who], to: null, thing: null, place: null, marker: null,
      past: false, trigger: false, before: [], alts: [], after: [], score: 1, where: '', when: '', aside: false, start: 0, end: 0,
    }
    return { events: [event], core: event }
  }

  /** 直していない場面。人の名前だけが変わったときも、同じ場面のまま、名前と英語を合わせる */
  const carry = (e: StoryEvent): StoryEvent | null => {
    const spot = fix.place !== undefined && e.place && p1 && e.place.id === p1.id ? { place, where: place ? `${place.ja}で` : '' } : null
    const at = spot ? { ...e, place: spot.place ?? null, where: e.where ? spot.where : '' } : e
    if (!inText(e) && (!changed || (!touches(e, was) && !(mate && touches(e, mate))))) return at
    const cast = e.cast.map(swap).filter((p): p is CastMember => p !== null)
    // 相手を「なし」にしたとき、その人だけの場面は使わない
    if (e.cast.length > 0 && cast.length === 0) return null
    const again = readText(inner, `${cast.length > 0 ? `${cast.map((c) => c.short).join('と')}が、` : ''}${renamed(e.said)}`)
    const same = again?.events.find((x) => x.plain === e.plain)
    const keep = { place: at.place, where: at.where, marker: e.marker, past: e.past, trigger: e.trigger, when: e.when, aside: e.aside, inside: e.inside, start: e.start, end: e.end, score: e.score }
    if (same) return { ...same, ...keep }
    const line = <T extends StoryCut>(c: T): T => ({ ...c, ja: renamed(c.ja), en: renamedEn(c.en), cast: c.cast.map(swap).filter((p): p is CastMember => p !== null), ...(c.also ? { also: c.also.map(swap).filter((p): p is CastMember => p !== null) } : {}) })
    return { ...line(at), ...keep, said: renamed(e.said), to: e.to ? swap(e.to) : null, before: e.before.map(line), alts: e.alts.map(line), after: e.after.map(line) }
  }

  const off = new Set(fix.off ?? [])
  const list: StoryEvent[] = []
  let core: StoryEvent | null = null
  let end: StoryEvent | null = null
  let at = 0
  const push = (e: StoryEvent) => { list.push({ ...e, start: at, end: at + 1 }); at += 1; return list[list.length - 1] }
  const pushAll = (given: string): StoryEvent => {
    const made = eventsOf(given)
    let main: StoryEvent | null = null
    for (const e of made.events) { const x = push(e); if (e === made.core) main = x }
    return main ?? list[list.length - 1]
  }
  for (const e of base?.events ?? []) {
    if (e === base?.core && fix.core !== undefined) { if (tidy(fix.core)) core = pushAll(fix.core); continue }
    if (e === base?.end && fix.end !== undefined) continue
    if (e !== base?.core && e !== base?.end && off.has(toldOf(e))) continue
    const x = carry(e)
    if (!x) continue
    const put = push(x)
    if (e === base?.core) core = put
    if (e === base?.end) end = put
  }
  if (!core && fix.core && tidy(fix.core)) core = pushAll(fix.core)
  if (fix.end !== undefined && tidy(fix.end)) end = { ...pushAll(fix.end), marker: 'end' }
  if (end) list.splice(list.findIndex((e) => e.start === end?.start), 1, end)
  // 見せ場を「なし」にしたときは、残った中でいちばん見せたい場面を使う
  core ??= [...list].filter((e) => e !== end).sort((a, b) => b.score - a.score)[0] ?? end
  // 最後だけを書いたときは、その場面へ向かっていくMVにする。書いてもらった場面が、最後のカットに必ず出る
  if (end === core && fix.end === undefined) end = null
  if (!core) return { story: null, hero, other, place }
  // 直した見せ場には、場所の欄の場所を付ける。文の中に場所があれば、そちらのまま
  const spot = place === undefined ? p1 : place
  if (!core.place && spot && fix.core !== undefined) { core.place = spot; core.where = `${spot.ja}で` }

  const seen = new Set(list.flatMap((e) => [...e.cast, ...(e.also ?? []), ...(e.to ? [e.to] : [])]))
  const text = list.map((e) => sentenceOf(e) + e.said).join('。')
  const stays = other && (fix.other !== undefined || seen.has(other) || text.includes(other.short))
  const second = stays ? other : fix.other !== undefined ? null : pickOther(list, core, hero, [...seen].filter((p) => p !== hero))
  const cast = [hero, ...(second ? [second] : []), ...[...seen].filter((p) => p !== hero && p !== second)]
  const used = `${text}。${place?.ja ?? ''}。${cast.map((c) => c.ja).join('。')}`
  const kanji = (t: string) => t.match(/[一-龯々]+|[ァ-ヴー]{2,}/g) ?? []
  const gist = gistOf(list, core, end)
  return {
    hero, other: second, place,
    story: {
      hero, other: second, cast, events: list, core, end,
      journey: fix.place === undefined ? base?.journey ?? null : null, away: base?.away ?? [],
      nouns: [...(base?.nouns ?? []), ...extraNouns], settled: base?.settled ?? [],
      quote: cut(toldOf(core)), gist, sounds: base?.sounds ?? [],
      // 直した文に入っている言葉は、もう「使えていない」とは言わない
      unused: [...new Set([...(base?.unused ?? []).filter((u) => { const w = kanji(u); return w.length === 0 ? !used.includes(u) : !w.every((x) => used.includes(x)) }), ...missed])],
      fromLyrics: base?.fromLyrics ?? false, fixed: true,
      replaced: [base?.gist ?? '', base?.journey?.from?.ja ?? '', base?.journey?.to?.ja ?? '', was.ja, mate?.ja ?? '', p1?.ja ?? '', ...(base?.events.map((e) => `${e.where}${toldOf(e)}`) ?? [])].join('\n'),
    },
  }
}

const cut = (s: string) => (s.length <= 40 ? s : `${s.slice(0, 38)}…`)
const touches = (e: StoryEvent, p: CastMember) => [...e.cast, ...(e.also ?? []), e.to].includes(p) || e.said.includes(p.short)
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 「男」を直しても「男の子」は変えないように、言葉の切れ目で置きかえる */
function rename(t: string, from: CastMember, to: CastMember): string {
  const names = [...new Set([from.ja, from.short, from.word])].filter(Boolean).sort((a, b) => b.length - a.length)
  return t.replace(new RegExp(`(?<![一-龯々ァ-ヴー](?<!毎[日朝晩夜週]|今[日夜]|翌[日朝]))(${names.map(escaped).join('|')})(?=$|[がはもをにへとのでや、。」]|から|まで|より|たち)(?!の(子|人|娘))`, 'g'), to.short)
}
