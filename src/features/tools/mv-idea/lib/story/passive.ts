import { passive, teForm } from './inflect'
import { bareVerb } from './verbs'

/**
 * 「名前を呼ばれる」「財布を盗まれる」。だれがしたかを書いていない受け身。
 *
 * 画面にいるのは、されたほうの人。する側の文（名前を呼ぶ）に直してしまうと、話が反対になる。
 * 声をかけられる・肩をたたかれるなど、それだけでは画が決まらないものは、気づいたあとの動き（ふり返る）まで見せる。
 */

/** 過去分詞。辞書に無いものは ed を付ける */
const DONE: Record<string, string> = {
  beat: 'beaten', bite: 'bitten', blow: 'blown', break: 'broken', bring: 'brought', build: 'built', buy: 'bought', catch: 'caught', choose: 'chosen', cut: 'cut', do: 'done', draw: 'drawn', drink: 'drunk', drive: 'driven', eat: 'eaten', feed: 'fed', find: 'found', fly: 'flown',
  forget: 'forgotten', forgive: 'forgiven', get: 'gotten', give: 'given', have: 'had', hear: 'heard', hide: 'hidden', hit: 'hit', hold: 'held', keep: 'kept', know: 'known', lay: 'laid', lead: 'led', leave: 'left', lend: 'lent', let: 'let', light: 'lit', lose: 'lost', make: 'made', meet: 'met', pay: 'paid', put: 'put', read: 'read', ride: 'ridden', say: 'said', ring: 'rung', see: 'seen', sell: 'sold', send: 'sent', set: 'set', shake: 'shaken', shoot: 'shot', show: 'shown', shut: 'shut', sing: 'sung', speak: 'spoken', spend: 'spent', steal: 'stolen', strike: 'struck', sweep: 'swept', take: 'taken', teach: 'taught', tear: 'torn', tell: 'told', think: 'thought', throw: 'thrown', wake: 'woken', wear: 'worn', win: 'won', write: 'written',
}
export function doneOf(verb: string): string {
  const base = bareVerb(verb)
  return DONE[base] ?? (/^(snap|stop|drop|clap|grab|hug|nod|slip|wrap|step|trip|rub|beg|trap|tap|plan)$/.test(base) ? `${base}${base.slice(-1)}ed` : base.endsWith('e') ? `${base}d` : /[^aeiou]y$/.test(base) ? `${base.slice(0, -1)}ied` : `${base}ed`)
}

/** 気づいたあとの動きまで入れて、1つの画になるもの。{W} はした人、{P} は their など */
interface Scene { re: RegExp; after: string; felt: string; by: string; next: string }
const SCENES: Scene[] = [
  { re: /名前を(呼ぶ|叫ぶ|ささやく)$/, after: 'ふり返る', felt: 'hears {P} name called{F}', by: 'hears {W} call {P} name{F}', next: 'turns around' },
  { re: /^(呼ぶ|呼び止める|呼びかける)$/, after: 'ふり返る', felt: 'hears someone calling{F}', by: 'hears {W} calling{F}', next: 'turns around' },
  { re: /^(声をかける|声を掛ける|話しかける)$/, after: '顔を上げる', felt: 'hears a voice{F}', by: 'hears the voice of {W}{F}', next: 'looks up' },
  { re: /^肩を(たたく|叩く)$/, after: 'ふり返る', felt: 'feels a tap on the shoulder{F}', by: 'feels {W} tap {P} shoulder{F}', next: 'turns around' },
  { re: /^肩を(つかむ|掴む|抱く|抱き寄せる)$/, after: 'ふり返る', felt: 'feels a hand on the shoulder{F}', by: 'feels the hand of {W} on {P} shoulder{F}', next: 'turns around' },
  { re: /^(抱きしめる|抱き締める|抱き寄せる|抱く)$/, after: '目を閉じる', felt: 'is held close{F}', by: 'is held close{F} by {W}', next: 'closes the eyes' },
  { re: /^手を(握る|にぎる|取る|とる|つなぐ|重ねる)$/, after: 'となりを見る', felt: 'feels a warm hand take {Q}', by: 'feels the hand of {W} take {Q}', next: 'looks to the side' },
  { re: /^(手|腕|袖|そで|手首)を(つかむ|掴む|引く|引っ張る|引っぱる)$/, after: '足を止めて、ふり返る', felt: 'feels a hand catch {Q}{F}', by: 'feels the hand of {W} catch {Q}{F}', next: 'stops and turns around' },
  { re: /^背中を(押す|たたく|叩く)$/, after: '一歩ふみ出す', felt: 'feels a gentle push on the back', by: 'feels {W} gently push {P} back', next: 'takes one step forward' },
  { re: /^頭を(なでる|撫でる)$/, after: '小さく笑う', felt: 'feels a gentle hand on the head', by: 'feels the gentle hand of {W} on {P} head', next: 'gives a small smile' },
  { re: /^(起こす)$/, after: '目を開ける', felt: 'is gently shaken awake', by: 'is gently shaken awake by {W}', next: 'opens the eyes' },
  { re: /^(告白する)$/, after: '目を見開く', felt: 'hears the words “I love you”', by: 'hears {W} say “I love you”', next: 'stares in surprise' },
  { re: /^(目隠しする|目隠しをする|目をふさぐ|目をおおう)$/, after: '立ち止まる', felt: 'has both eyes covered by someone’s hands{F}', by: 'has both eyes covered by the hands of {W}{F}', next: 'stops still' },
  { re: /^(怒る|叱る|しかる|怒鳴る|怒鳴りつける|どなる)$/, after: 'うつむく', felt: 'is scolded{F}', by: 'is scolded by {W}{F}', next: 'looks down' },
  { re: /^(笑う|からかう|ばかにする|馬鹿にする|バカにする)$/, after: 'うつむく', felt: 'is laughed at{F}', by: 'is laughed at by {W}{F}', next: 'looks down' },
  { re: /^(誘う)$/, after: '顔を上げる', felt: 'is invited along', by: 'is invited along by {W}', next: 'looks up' },
]

/** されて嫌なことではない動き。ほかに出てくる人が1人だけなら、したのはその人と読む */
export const WARM = /(名前を(呼ぶ|ささやく)|^(呼ぶ|呼び止める|呼びかける|声をかける|声を掛ける|話しかける|抱きしめる|抱き締める|抱き寄せる|抱く|起こす|告白する|誘う|助ける|助け出す|救う|救い出す|励ます|慰める|迎える|出迎える|ほめる|許す|目隠しする|目隠しをする|見つける|連れ出す)|^(肩|手|腕|袖|背中|頭|手首)を)/
/** 「食べられる」「見られる」。されたのではなく、できること */
export const CAN_DO = /^(食べる|見る|みる|寝る|着る|出る|起きる|生きる|越える|こえる|受け入れる|覚える|来る|くる|やってくる|帰ってくる|続ける|始める|信じる|感じる|降りる|浴びる|逃げる|決める|立てる)$/

const own = (en: string, poss: string): string => en.replace(/^(the|a|an) /, `${poss} `)

/**
 * 受け身の文。画にならない動き（相手を取らない動詞）なら null。
 * by は、したと分かっている人。owned は「財布を盗まれる」の財布。
 */
export function undergone(plain: string, template: string | undefined, o: { poss: string; by?: string; owned?: { en: string }; from?: string; got?: boolean; rest: (t: string) => string; react: boolean }): { ja: string; after: string; en: string } | null {
  const scene = o.got ? undefined : SCENES.find((s) => s.re.test(plain))
  const fill = (x: string) => x.replace(/\{W\}/g, o.by ?? 'someone').replace(/\{Q\}/g, /^(his|its)$/.test(o.poss) ? o.poss : `${o.poss}s`).replace(/\{P\}/g, o.poss).replace('{F}', o.from ? ` ${o.from}` : '')
  if (scene) return { ja: o.react ? `${teForm(passive(plain))}、${scene.after}` : passive(plain), after: scene.after, en: `${fill(o.by ? scene.by : scene.felt)}${o.react ? ` and ${scene.next}` : ''}` }
  // 「バンドを追い出される」。追い出されるのは人で、バンドは出てきた場所
  if (o.owned && (/^(追い出す|追放する|クビにする)$/.test(plain) || (plain === '追う' && /(country|kingdom|village|town|home|hometown|castle|land|house|city|capital)$/.test(o.owned.en)))) return { ja: passive(plain), after: '', en: `is ${plain === 'クビにする' ? 'fired from' : 'driven out of'} ${o.owned.en}` }
  // 「余命を告げられる」「真実を伝えられる」
  if (o.owned && !o.got && /^(告げる|伝える|知らせる|言い渡す|打ち明ける)$/.test(plain)) return { ja: passive(plain), after: '', en: `is told ${o.owned.en}${o.by ? ` by ${o.by}` : ''}` }
  const ja = o.got ? `${teForm(plain)}もらう` : passive(plain)
  if (!template) return null
  const m = template.match(/^((?:\w+ly )?)(\w+)((?: (?:up|down|on|in|out|off|away|back|over|at|to|after|for|into|through|with|from|along|around|behind|aside|upon))*) \{[ot](?:\|[^}]*)?\}(?:\{[ot](?:\|[^}]*)?\})*(.*)$/)
  if (!m) return null
  const [, adverb, verb, small, tail] = m
  const rest = o.rest(tail)
  const by = o.by ? ` by ${o.by}` : ''
  const did = `${adverb}${doneOf(verb)}${small}`
  return { ja, after: '', en: (o.owned ? `has ${own(o.owned.en, o.poss)} ${did}${rest ? ` ${rest}` : ''}${by}` : `is ${did}${rest ? ` ${rest}` : ''}${by}`) + (o.from ? ` ${o.from}` : '') }
}
