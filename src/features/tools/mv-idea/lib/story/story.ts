import type { CastMember, Found } from '../extract'
import { matchMotifs, type Line, type Motif } from '../motifs'
import { attempt, continuative, negative, passive, teForm, type Reading } from './inflect'
import { ADJECTIVES, DRESSED, PEOPLE_EN, PLACE_OF, THINGS_EN, VOICE } from './lexicon'
import { CAN_DO, WARM, undergone } from './passive'
import { BETWEEN, COMES_FOR, PAIR, PRONOUN, ROLE, SELF, parseStory, personWord, type Clause, type Marker, type Noun, type Parsed } from './parse'
import { LABEL_ONLY, markRelatives } from './relative'
import { romaji } from './romaji'
import { bareVerb, ingOf, verbEn, verbOf, type VerbCut, type VerbDef, AROUND, IN_HAND, type Bulk } from './verbs'

/**
 * 読み取った節（parse.ts）を、「この曲の話」にまとめる。
 *  - 出てくる人（2人以上でも、それぞれ別の人として持つ）
 *  - できごと（書かれた順）。いちばん見せたいもの＝核、終わりのできごと
 *  - 移動（AからBへ）、音のことば、使えなかった部分
 * ここで作った文が、3案の企画の文・カット・英語のプロンプトの、どれにも同じ形で使われる。
 */

/** 1枚の画にできる場面。cast が空なら、人のいない画 */
export interface StoryCut extends Line {
  cast: CastMember[]
  /** 主語ではないが、同じ画に映る人（追いかけられる怪盗）。参照画像はこの人のぶんも付ける */
  also?: CastMember[]
  /** 主語が英語で複数になる文か（"the detective and the thief stand"） */
  many?: boolean
}

export interface StoryEvent extends StoryCut {
  id: string
  plain: string
  def?: VerbDef
  /** 書かれたままに近い言い方。企画の文に使う（line のほうは、撮れる形に言いかえてある） */
  said: string
  /** 相手 */
  to: CastMember | null
  /** 「スノードーム」。を・に で受ける物 */
  thing: Thing | null
  place: Found | null
  /** 場所が、この文には書いていなくて、前の文から続いているもの */
  held?: boolean
  /** 場所が書いていないので、動きに合う場所を仮に置いたもの（songKit.ts） */
  assumed?: boolean
  marker: Marker
  /** 昔のこと・もういない人のこと。金色の光で見せる */
  past: boolean
  /** 「〜すると」。次のできごとの、きっかけ */
  trigger: boolean
  before: StoryCut[]
  alts: StoryCut[]
  after: StoryCut[]
  score: number
  /** 「屋上で」。書いてあれば、企画の文に入れる */
  where: string
  /** 「翌朝」「10年後」。前のできごとから、時間がたったことを言う言葉 */
  when: string
  aside: boolean
  /** 「母が編んだマフラー」の、編む母。企画の文では物の呼び名に入っているので、くり返さない */
  inside?: boolean
  start: number
  end: number
}

export interface Thing { ja: string; short: string; en: string; motifs: Motif[] }

const IN_SKY = /^(空|青空|夜空|星空|朝焼け|夕焼け|夕焼け空|夕日|夕陽|朝日|太陽|月|満月|三日月|虹|雲|入道雲|流れ星|流星|オーロラ|天の川|花火|打ち上げ花火|飛行機雲|一番星|初日の出|星|北極星)$/
const HOUSE = /(館|屋敷|小屋|家|店|屋|城|ハウス|ホール|カフェ|バー|クラブ|学校|校|園|教室|部屋|室|神社|寺|教会|洞窟|トンネル|塔|灯台|神殿|劇場|工場|倉庫|スタジオ|駅|列車|電車|船|バス|宿|ホテル|旅館|食堂|酒場|アパート|温室|基地|アジト|ビル|遺跡|宮殿|キオスク|屋台)$/
const WIDE = /(島|海|森|林|道|街|町|村|庭|公園|花畑|畑|草原|丘|山|川|湖|池|泉|滝|谷|砂漠|砂浜|浜辺|広場|空き地|国|世界|オアシス|港|故郷|ふるさと|宇宙|草むら|雪原)$/
const BIG = /(車|自動車|バイク|オートバイ|自転車|トラック|戦車|ピアノ|オルガン|木|大木|大樹|像|銅像|石像|階段|橋|ロケット|飛行機|ヘリコプター|気球|観覧車|メリーゴーランド|ブランコ|滑り台|すべり台|扉|ドア|門|井戸|墓|お墓|看板|機械|装置|ベッド|ソファ|冷蔵庫|自販機|自動販売機|電話ボックス|ジュークボックス|鐘|柱|岩|壁|壁画|ステージ|舞台|噴水|ベンチ|テーブル|机|本棚|ボート|小舟|ヨット|いかだ|大砲|姿見|鳥居|時計台|魔法陣|石碑)$/
/** 手に持てないものか。物のほうの「城の絵」「海の写真」は、うしろの名詞で決まるので持てる */
export function bulkOf(t: Thing): Bulk | null {
  const name = t.short
  if (IN_SKY.test(name)) return 'sky'
  if (/(砂の城|模型|おもちゃ|ドールハウス|鳥かご|犬小屋|ミニカー|おもちゃの.+|ミニチュアの.+)$/.test(t.ja)) return null
  if (BIG.test(name) || /^(巨大な|大きな)?(恐竜|クジラ|くじら|マンモス|竜|ドラゴン|象|ゾウ|巨人)の/.test(t.ja)) return 'big'
  if (HOUSE.test(name)) return 'house'
  if (WIDE.test(name)) return 'wide'
  return t.motifs.some((m) => m.kind === 'place') && !t.motifs.some((m) => m.kind === 'prop') ? 'wide' : null
}

export interface Story {
  hero: CastMember
  other: CastMember | null
  /** 出てくる人の全員。先頭が主役、2番目が相手 */
  cast: CastMember[]
  events: StoryEvent[]
  core: StoryEvent
  /** 「最後は…」や、核のあとに書かれた最後のできごと */
  end: StoryEvent | null
  /** 「AからBへ」。見せ場の人が見送る側のときは、旅をしていないので null */
  journey: { from: Found; to: Found } | null
  /** 見送られる人だけが行く先。残る側のカットの場所にしない */
  away: string[]
  /** 文に出てきた名詞。使えなかった言葉を、途中で切らずに見せるために持つ */
  nouns: { head: string; text: string }[]
  /** 「探偵ではなく」の探偵や、「犯人は少女」の犯人。読んだうえで、画面には出さないもの */
  settled: string[]
  /** 核のできごとが書いてある文。書かれたまま */
  quote: string
  /** 話を1つにつないだ文。「探偵が怪盗を追いかけ、最後は二人で踊る」 */
  gist: string
  sounds: string[]
  /** 使えなかった部分。書いた言葉のまま */
  unused: string[]
  /** 歌詞から読んだ話か */
  fromLyrics: boolean
  /** 書いた人が、読み取りを直した話か（fix.ts） */
  fixed?: boolean
  /** 直す前の話に出ていた言葉。わざと使わなくなったものなので、「使えていない」と言わないために持つ */
  replaced?: string
}

export interface StorySource {
  description: string
  lyricLines: { text: string; chorus: boolean }[]
  hero: CastMember
  others: CastMember[]
  places: Found[]
  props: Found[]
  /** 登場人物の欄に書いてあるか（書いてあれば、その人を主役のまま使う） */
  typed: boolean
  usable: (motifId: string) => boolean
  isAvoided: (text: string) => boolean
  /** もう決まっている主役と、出てくる人（読み取りを直したとき） */
  lead?: CastMember
  known?: CastMember[]
}

// ---------------------------------------------------------------------------
// 名詞を、日本語と英語の組にする
// ---------------------------------------------------------------------------

const PREPOSED = /^(above|between|outside|at the foot of|inside|on top of|under|in front of|beside|beyond|deep in|at the edge of|in the middle of|around|by|near) /
const POSITION: [RegExp, string][] = [
  [/の?中$/, 'inside'], [/の?上$/, 'on top of'], [/の?下$/, 'under'], [/の?前$/, 'in front of'], [/の?(横|隣|そば|近く)$/, 'beside'], [/の?(むこう|向こう)$/, 'beyond'], [/の?(奥|底)$/, 'deep in'], [/の?(端|すみ|隅)$/, 'at the edge of'], [/の?(間|あいだ|はざま|狭間|すきま|隙間)$/, 'between'], [/の?ふもと$/, 'at the foot of'], [/の?ほとり$/, 'beside'], [/の?外$/, 'outside'], [/の?てっぺん$/, 'on top of'], [/の?真ん中$/, 'in the middle of'], [/の?(まわり|周り)$/, 'around'],
]
const has = (o: Record<string, string>, k: string) => Object.hasOwn(o, k)

const FRONT_EN: Record<string, string> = {
  女: 'female', 女性: 'female', 女子: 'female', 男: 'male', 男性: 'male', 男子: 'male', 少年: 'boy', 少女: 'girl', 美少女: 'beautiful girl', 老: 'old', 元: 'former', 新人: 'rookie', 新米: 'rookie', 若手: 'young', 天才: 'genius', 見習い: 'apprentice', 名物: 'famous', 名: 'great', 敏腕: 'brilliant', 凄腕: 'ace', 双子の: 'twin', 美人: 'beautiful', イケメン: 'handsome', 悪徳: 'crooked', 伝説の: 'legendary',
}
/** 「夢と現実のあいだ」の、夢や現実。物の名前ではなく、世界やようすのことを言っている */
const SIDE_EN: Record<string, string> = {
  夢: 'dreams', ゆめ: 'dreams', 現実: 'reality', 理想: 'ideals', 生: 'life', 死: 'death', 命: 'life', 昼: 'day', 夜: 'night', 光: 'light', ひかり: 'light', 影: 'shadow', 闇: 'darkness', 過去: 'the past', 未来: 'the future', 現在: 'the present', 今: 'now', 空: 'the sky', 海: 'the sea', 天国: 'heaven', 地獄: 'hell', 天: 'heaven', 地: 'earth', 嘘: 'lies', うそ: 'lies', 本当: 'truth', 真実: 'truth', 善: 'good', 悪: 'evil', 大人: 'adulthood', 子ども: 'childhood', 子供: 'childhood', こども: 'childhood', 愛: 'love', 憎しみ: 'hatred', 恋: 'love', 友情: 'friendship', 希望: 'hope', 絶望: 'despair', 夏: 'summer', 秋: 'autumn', 冬: 'winter', 春: 'spring', 眠り: 'sleep', 目覚め: 'waking', 仕事: 'work', 家庭: 'family', 家族: 'family', 昨日: 'yesterday', 明日: 'tomorrow', 今日: 'today', 朝: 'morning', 白: 'white', 黒: 'black', 人: 'people', 人間: 'humans', 機械: 'machines', 神: 'gods', 記憶: 'memory', 忘却: 'oblivion', 静けさ: 'silence', 音: 'sound', 自由: 'freedom', 孤独: 'loneliness', あの世: 'the afterlife', この世: 'this world',
}
const sideEn = (word: string): string => SIDE_EN[word] ?? wordEn(word) ?? `“${word}”`

/** 言葉そのものの英語。辞書に無ければ null */
function wordEn(word: string, motif?: Motif): string | null {
  if (word === '主人公') return 'the main character'
  const gap = word.match(BETWEEN)
  if (gap) return `between ${sideEn(gap[1])} and ${sideEn(gap[2])}`
  if (has(PEOPLE_EN, word)) return PEOPLE_EN[word]
  if (has(THINGS_EN, word)) return THINGS_EN[word]
  const own = matchMotifs(word).filter((m) => m.motif.kind !== 'act')
  const exact = own.find((m) => m.word === word)
  if (exact) return exact.motif.en
  for (const [re, prep] of POSITION) {
    const base = word.replace(re, '')
    if (base !== word && base.length > 0) {
      const en = wordEn(base)
      if (en) return prep === 'between' ? `between the ${plural(en)}` : `${prep} ${en}`
    }
  }
  // 「女探偵」「老ピアニスト」「新人アイドル」
  const who = personWord(word)
  if (who) return wordEn(who.base)?.replace(/^the /, `the ${FRONT_EN[who.front] ?? 'young'} `) ?? null
  // 「夕暮れ公園」のように、うしろが知っている言葉なら、それに元の言葉を添える
  for (let i = 1; i < word.length; i++) {
    const tail = word.slice(i)
    if (tail.length >= 2 && (has(PEOPLE_EN, tail) || has(THINGS_EN, tail))) return `${PEOPLE_EN[tail] ?? THINGS_EN[tail]} (“${word}”)`
  }
  return motif ? `${motif.en} (“${word}”)` : null
}

const plural = (en: string): string => { const x = en.replace(/^the /, ''); return /(s|people|children|sheep|deer|crowd|samurai|ninja|fish)$/.test(x) ? x : /(ch|sh|x)$/.test(x) ? `${x}es` : /[^aeiou]y$/.test(x) ? `${x.slice(0, -1)}ies` : `${x}s` }
function groupEn(n: Pick<Noun, 'head' | 'mods'>): string | null {
  const of = n.mods[n.mods.length - 1]?.replace(/の$/, '')
  if (!of) return null
  if (n.head === '人' && /^(町|街|村|国|島)(じゅう|中)$/.test(of)) return `everyone in ${wordEn(of[0]) ?? 'the town'}`
  if (/^(全員|一同|みんな)$/.test(n.head)) {
    if (/^(クラス|学校|会社|村|町|街|チーム|家族|バンド)$/.test(of)) return `everyone in the ${{ クラス: 'class', 学校: 'school', 会社: 'office', 村: 'village', 町: 'town', 街: 'town', チーム: 'team', 家族: 'family', バンド: 'band' }[of]}`
    const x = /^(フロア|ダンスフロア)$/.test(of) ? 'the dance floor' : wordEn(of)
    // 「村人全員」「乗客全員」。人の呼び名に付いたとき
    if (x && (has(PEOPLE_EN, of) || matchMotifs(of).some((m) => m.motif.kind === 'who' && m.word === of))) return /(audience|crowd|orchestra|choir|troupe|group|team|band)$/.test(x) ? x.replace(/^the /, 'the whole ') : `all the ${plural(x)}`
    return x ? `everyone ${/floor|stage|platform/.test(x) ? 'on' : 'in'} ${x}` : null
  }
  if (n.head === 'メンバー') { const x = of === 'チーム' ? 'the team' : wordEn(of); return x ? `the members of ${x}` : null }
  if (/^(部長|主将|キャプテン)$/.test(n.head) && of.endsWith('部')) { const x = wordEn(of); return x ? `the captain of ${x}` : null }
  if (n.head === '群れ') { const x = wordEn(of); return x ? `the ${/羊|牛|馬|鹿|象|ゾウ/.test(of) ? 'herd' : /魚|イルカ|クジラ/.test(of) ? 'school' : /狼|オオカミ|犬/.test(of) ? 'pack' : 'flock'} of ${plural(x)}` : null }
  return null
}

/** 同じようすを言う言葉が、もう英語に入っているか */
const SAME_LOOK = [/^(small|little|tiny)$/, /^(old|ancient|aged|worn)$/, /^(big|large|huge|gigantic|great)$/, /^(tall|high)$/, /^(young|little)$/]
const saidAlready = (en: string, adj: string): boolean => {
  const words = en.replace(/ (of|in|on|from|with|that|who|at) .*$/, '').replace(/^(the|a|an) /, '').split(' ').slice(0, -1)
  const group = SAME_LOOK.find((re) => re.test(adj))
  return words.some((w) => w === adj || (group?.test(w) ?? false))
}

/** 手をはなれて、飛んだり流れたりしていく動き */
const FLUNG = /^(飛ばす|流す|放つ|送る|浮かべる|上げる|投げる|打ち上げる|届ける)$/
/** どんなふうに、を言う言葉。英語でも落とさない。3つ目は、もう入っているとき */
const HOW_EN: [RegExp, string, RegExp][] = [
  [/^(朝|毎朝)早く(に|から)?$/, 'early in the morning', /morning/], [/^(夜|毎晩)遅く(に)?$/, 'late at night', /night/], [/^(夜|毎晩)遅くまで$/, 'until late at night', /night/], [/^早く(に|から)?$/, 'early', /early/], [/^遅くまで$/, 'until late', /late/], [/^遅く(に)?$/, 'late', /late/],
  [/^短く$/, 'short', /short/], [/^薄く$/, 'into thin slices', /thin/], [/^細かく$/, 'into small pieces', /small/], [/^細く$/, 'into thin strips', /thin/], [/^長く$/, 'long', /long/], [/^深く$/, 'deeply', /deep/], [/^(固|硬|堅)く$/, 'tightly', /tight/], [/^低く$/, 'low', /low/], [/^(素早|手早)く$/, 'quickly', /quick/],
  [/^赤く$/, 'red', /red/], [/^青く$/, 'blue', /blue/], [/^白く$/, 'white', /white/], [/^青白く$/, 'pale blue', /pale/], [/^黒く$/, 'black', /black/],
  [/^雨の中$/, 'in the rain', /rain/], [/^雪の中$/, 'in the snow', /snow/], [/^こっそり/, 'in secret', /secret|sneak/], [/^(静かに)$/, 'quietly', /quiet|softly|silen/], [/^(だまって|黙って|無言で|何も言わずに)$/, 'without a word', /silen|nothing|word/], [/^(だれ|誰)にも(言わ|告げ|話さ|伝え|知らせ)ずに$/, 'without telling anyone', /anyone/], [/^(だれ|誰)にも(見つから|気づかれ|気付かれ|見られ)ずに$/, 'without being noticed', /notice/], [/^(だれ|誰)にもかけずに$/, 'without calling anyone', /calling/], [/^(大声で|大きな声で)$/, 'at the top of their voice', /shout|loud/], [/^小声で$/, 'in a low voice', /whisper|soft/],
  [/^(最初に|いちばんに|一番に|真っ先に|まっさきに)$/, 'before anyone else', /first|before any/], [/^(順番に|交代で|かわるがわる|代わる代わる|交互に)$/, 'one after another', /one (after|by)|turn/], [/^次々(と|に)$/, 'one after another', /one (after|by)/], [/^(空|夜空|青空)いっぱいに$/, 'all across the sky', /across/], [/^壁いっぱいに$/, 'across the whole wall', /across/], [/^(部屋|教室|会場)いっぱいに$/, 'filling the whole room', /fill/], [/^(街|町)いっぱいに$/, 'all over the town', /all over/], [/^(床|天井|窓|画面|ページ|紙)いっぱいに$/, 'from edge to edge', /edge/], [/^(ゆっくり|ゆっくりと)$/, 'slowly', /slow/], [/^そっと$/, 'gently', /gent|soft|quiet/], [/^ぎゅっと$/, 'tightly', /tight|close/], [/^(全力で|力いっぱい|思いきり|思い切り)$/, 'with all their might', /might/], [/^必死に$/, 'desperately', /desperat/], [/^激しく$/, 'fiercely', /fierce/], [/^まっすぐ(に)?$/, 'straight ahead', /straight/], [/^少しずつ$/, 'little by little', /little by/], [/^高く$/, 'high', /high|sky/], [/^遠くへ$/, 'far away', /far/],
]
/** だれか分からない人 */
const NOBODY = /^(だれか|誰か|何者か|見知らぬ人|知らない人)$/
/** その人が、だれかにとってどういう人かを言う言葉 */
/** 学校に通っている人の呼び名。「女子高生の娘」「大学生の兄」は、その人が学生だということ */
const STUDENT = /(高校生|女子高生|男子高生|女子校生|中学生|小学生|大学生|大学院生|専門学生|受験生|浪人生|学生|園児|JK)$/
/** 学生でありうる家族と友だち。「中学生の母」は、中学生の、お母さん */
const YOUNG_KIN = /^(兄|姉|弟|妹|お兄さん|お姉さん|お兄ちゃん|お姉ちゃん|娘|息子|孫|孫娘|孫息子|いとこ|彼氏|彼女|恋人|友達|友だち|親友|幼なじみ|幼馴染)$/
/** 仕事を持っていそうな家族と友だち。「漁師の娘」は、漁師の家の、娘 */
const GROWN_KIN = /^(父|母|父親|母親|祖父|祖母|兄|姉|弟|妹|夫|妻|旦那|恋人|彼|彼女|彼氏|お父さん|お母さん|おじいちゃん|おばあちゃん|おじいさん|おばあさん|お兄さん|お姉さん|お兄ちゃん|お姉ちゃん|親友|友達|友だち)$/
const JOB = /(職人|師|員|士|家|屋|者|手|ニスト|リスト|マン|シェフ|ドライバー|ダンサー|ドラマー|大工|教師|医者|歌手|先生|官|医|アナウンサー|シンガー|バリスタ|エンジニア|デザイナー|パイロット|アイドル|モデル|ナース|農夫|船乗り|マスター|店主)$/
/** 「漁師の父」の「漁師」と「父」が、同じ1人のことか */
function samePersonAs(mod: string, head: string): boolean {
  const inner = mod.replace(/の$/, '')
  return inner !== mod && (STUDENT.test(inner) ? YOUNG_KIN.test(head) : GROWN_KIN.test(head) && JOB.test(inner) && !(inner === '漁師' && head === '妻'))
}
const KIN = /^(幼なじみ|幼馴染|親友|友達|友だち|ともだち|友人|同級生|クラスメイト|仲間|相棒|戦友|恋人|初恋の人|ライバル|宿敵|先輩|後輩|双子)$/

/** 「自分の写真を撮る」の英語。だれ・何を撮るのかが英語にできないときは、写真を撮ることだけを言う */
function photoEn(o: Noun | undefined, front = ''): string {
  // 「記念写真」も、「写真」を動詞の一部として読んだときの「父の」も、だれの・何の写真か
  const whose = o ? (o.mods[o.mods.length - 1]?.replace(/の$/, '') ?? o.head.replace(/の?写真$/, '')) : front.replace(/の$/, '')
  if (SELF.test(whose)) return 'takes a photo of themselves'
  if (/^(最後|記念|最初)$/.test(whose)) return `takes a ${{ 最後: 'last', 記念: 'commemorative', 最初: 'first' }[whose]} photo`
  const en = whose ? wordEn(whose) : null
  return en ? `takes a photo of ${en}` : 'takes a photo'
}
export function nounEn(n: Pick<Noun, 'head' | 'mods' | 'motif' | 'text'> & { only?: boolean; en?: string }): string {
  if (n.en) return n.en
  // 「バンドのメンバー」「フロアの全員」「渡り鳥の群れ」。前の言葉と合わせて、はじめて何のことか分かるもの
  const group = groupEn(n)
  if (group) return group
  if (n.only) return `only ${nounEn({ ...n, only: false, text: n.text.replace(/だけ$/, '') }).replace(/^the (?=[\w-]+s$)/, '')}`
  // 「二人の登山者」「三人の兵士」。人数を、名詞の前に出す
  const several = n.mods.find((m) => /^([二三四五六七八九]|[2-9２-９])人の$/.test(m) || m === 'ふたりの')
  if (several && (n.motif?.kind === 'who' || has(PEOPLE_EN, n.head))) return nounEn({ ...n, head: `${n.head}${several === 'ふたりの' ? '二人' : several.slice(0, -1)}`, mods: n.mods.filter((m) => m !== several) })
  // 「高校生の4人」「三人」。人数だけが頭に来る書き方
  if (/^([0-9０-９]{1,2}|[三四五六七八九])人組?$/.test(n.head)) {
    const who = n.mods[n.mods.length - 1]?.replace(/の$/, '')
    // 「軽音部の四人」
    const club = who && /(部|団|隊|チーム|クラブ|バンド)$/.test(who) ? wordEn(who) : null
    if (club) return `the group of ${'一二三四五六七八九'.indexOf(n.head[0]) + 1 || Number(n.head.normalize('NFKC').match(/\d+/)?.[0])} members of ${club}`
    if (who && wordEn(who) && (has(PEOPLE_EN, who) || matchMotifs(who).some((m) => m.motif.kind === 'who'))) return nounEn({ ...n, head: `${who}${n.head}`, mods: n.mods.slice(0, -1) })
    if (n.mods.length === 0) return `the group of ${'一二三四五六七八九'.indexOf(n.head[0]) + 1 || Number(n.head.normalize('NFKC').match(/\d+/)?.[0])} people`
  }
  // 「録音された母の」。前の説明は、「母」ではなく、うしろの「声」にかかる
  // 「亡き父の口笛」。亡くなったのは父で、口笛ではない
  const at0 = n.mods.findIndex((m, i) => /^(亡き|幼い|年老いた|若い)$/.test(m) && (n.mods[i + 1] ?? '').endsWith('の') && has(PEOPLE_EN, n.mods[i + 1].slice(0, -1)))
  if (at0 >= 0 && !has(PEOPLE_EN, n.head)) return `${nounEn({ ...n, mods: [...n.mods.slice(0, at0), ...n.mods.slice(at0 + 2)] })} of ${nounEn({ head: n.mods[at0 + 1].slice(0, -1), mods: [n.mods[at0]], motif: undefined, text: `${n.mods[at0]}${n.mods[at0 + 1].slice(0, -1)}` })}`
  const led = n.mods.findIndex((m) => /^録音された./.test(m))
  if (led >= 0) return nounEn({ ...n, mods: [...n.mods.slice(0, led), '録音された', n.mods[led].slice(5), ...n.mods.slice(led + 1)] })
  const count = n.head.match(/([0-9０-９一二三四五六七八九]{1,2})(人組?|匹)$/)?.[0]
  const bare = count ? n.head.slice(0, -count.length) : n.head.replace(/(たち|(?<!友)達)$/, '')
  // 「水槽の外の花火」
  const outside = n.mods.length === 2 && n.mods[1] === '外の' ? wordEn(n.mods[0].replace(/の$/, '')) : null
  if (outside) return `${nounEn({ ...n, mods: [] })} outside ${outside}`
  // 「雪の上」「木の下」
  const side = n.mods.length === 0 ? n.head.match(/^(.+)の(上|下)$/) : n.mods.length === 1 && /^[上下]$/.test(n.head) ? [n.text, n.mods[0].replace(/の$/, ''), n.head] : null
  const base0 = side && !(n.mods.length === 0 && has(THINGS_EN, n.head)) ? wordEn(side[1]) : null
  if (side && base0) return `${side[2] === '上' ? 'on top of' : 'under'} ${base0}`
  // 「花火の音」。曲ではなく、鳴っている音
  if (n.head === '音' && n.mods.length > 0) { const x = wordEn(n.mods[n.mods.length - 1].replace(/の$/, '')); if (x) return `the sound of ${x}` }
  if (n.text === '窓の外') return 'the view outside the window'
  // 「歌う人のまわりに」
  const middle = /^(まわり|周り)$/.test(n.head) ? wordEn(n.mods[n.mods.length - 1]?.replace(/の$/, '') ?? '') : null
  if (middle) return `around ${middle}`
  const base = n.head === '笑顔' ? 'a smile' : 'kind' in n && n.kind !== 'who' && has(THINGS_EN, n.head) ? THINGS_EN[n.head] : wordEn(bare || n.head, n.motif)
  // 「自分の◯◯」。辞書に無くても、だれのものかは英語で言える
  const mine = n.mods[0] === '自分の' && n.mods.length === 1
  if (!base) return mine ? `their own “${n.head}”` : `“${n.text}”`
  if (n.mods.includes('敵同士の')) return `the pair of enemy ${base.replace(/^the /, '')}s`
  // 「村の娘」。だれかの娘ではなく、村の若い女の人
  // 「足の遅い少年」「背の高い男」。2つで1つのようすを言う
  // 「飼っていた犬の写真」。飼っていたのは犬で、写真ではない
  const kept = n.mods.length >= 2 && n.mods[0].startsWith('飼って') && n.mods[1].endsWith('の') ? wordEn(n.mods[1].slice(0, -1)) : null
  if (kept) return nounEn({ ...n, mods: n.mods.slice(1) }).replace(kept, kept.replace(/^the /, 'the pet '))
  // 「彼の背中」。だれの背中かが書いてあれば、「前の人の背中」ではない
  if (n.head === '背中' && n.mods.length === 1 && n.mods[0].endsWith('の') && !SELF.test(n.mods[0].slice(0, -1))) { const whose = wordEn(n.mods[0].slice(0, -1)); if (whose) return `the back of ${whose}` }
  const pairAt = n.mods.findIndex((m, i) => has(ADJECTIVES, `${m}${n.mods[i + 1] ?? ''}`) && n.mods[i + 1] !== undefined)
  if (pairAt >= 0) return nounEn({ ...n, mods: [...n.mods.slice(0, pairAt), `${n.mods[pairAt]}${n.mods[pairAt + 1]}`, ...n.mods.slice(pairAt + 2)] })
  let en = n.head === '娘' && n.mods.some((m) => /^(村|町|街|島|山|港町|里|宿|酒場|花屋|茶屋)の$/.test(m)) ? 'the young woman' : base
  if (count || bare !== n.head) {
    const digit = count ? '一二三四五六七八九'.indexOf(count[0]) + 1 || Number(count.normalize('NFKC').match(/\d+/)?.[0]) : 0
    const noun = en.replace(/^the /, '')
    const many = /(samurai|ninja|sheep|deer|fish)$/.test(noun) || /[^su]s$/.test(noun) ? noun : /(s|x|ch|sh)$/.test(noun) ? `${noun}es` : /[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`
    if (!count && /(people|people nearby|villagers|islanders)$/.test(noun)) en = `the ${noun}`
    else if (!count && noun.endsWith('ions')) en = `the group of ${noun}`
    else en = `the group of ${digit ? `${digit} ` : ''}${many.replace(/childs$/, 'children').replace(/womans$/, 'women').replace(/mans$/, 'men')}`
  }
  const prep = en.match(PREPOSED)?.[0] ?? ''
  if (prep) en = en.slice(prep.length)
  const back: string[] = []
  /** 「古い写真の中の母」の「古い」は、母ではなく写真のこと */
  let skip = ''
  const list = [...n.mods].reverse()
  for (const [i, m] of list.entries()) {
    if (m === skip) { skip = ''; continue }
    // 「自分の名前」「僕の部屋」。だれのかは、主語が決まってから his / her に直す（toEvent）
    if (/^(自分|自分自身|自ら|おのれ|己|僕|私|俺|わたし|あたし|ぼく|おれ)の$/.test(m)) { en = en.replace(/^(the|a|an) /, /^(自|おのれ|己)/.test(m) ? 'their own ' : 'their '); continue }
    const gap = m.replace(/の$/, '').match(BETWEEN)
    if (gap) { back.push(`between ${sideEn(gap[1])} and ${sideEn(gap[2])}`); continue }
    const deep = m.match(/^(.+?)の(中|上|下|前|そば|横)の$/)
    if (deep && (n.motif?.kind === 'who' || has(PEOPLE_EN, n.head)) && !has(PLACE_OF, m)) {
      const x = wordEn(deep[1])
      const adj = list[i + 1]
      if (adj && has(ADJECTIVES, adj) && !ADJECTIVES[adj].startsWith('who ')) skip = adj
      const at = { 中: 'in', 上: 'on', 下: 'under', 前: 'in front of', そば: 'beside', 横: 'beside' }[deep[2]] ?? 'in'
      back.push(x ? `${at} ${skip ? x.replace(/^the /, `the ${ADJECTIVES[skip]} `) : x}` : `(“${m.replace(/の$/, '')}”)`)
      continue
    }
    const as = m.match(DRESSED)?.[1]
    if (as) back.push(`dressed as ${(wordEn(as) ?? `“${as}”`).replace(/^the /, 'a ')}`)
    else if (has(ADJECTIVES, m) && ADJECTIVES[m].startsWith('who is ') && !samePersonAs(m, n.head) && /^(息子|娘|妻|弟子|孫|子ども|子|母|父|家族)$/.test(n.head)) en = en.replace(/^the /, `the ${ADJECTIVES[m].replace(/^who is (an?|the) /, '')}’s `)
    else if (has(ADJECTIVES, m) && ADJECTIVES[m].startsWith('who ')) back.push(ADJECTIVES[m])
    // 「小さなライブハウス」のライブハウスは、辞書がもう small を持っている
    else if (m === '別々の' && /^the [\w’ -]+$/.test(en)) en = `separate ${/[^s]s$/.test(en) ? en.replace(/^the /, '') : plural(en).replace(/^the /, '')}`
    else if (has(ADJECTIVES, m)) en = saidAlready(en, ADJECTIVES[m]) ? en : en.startsWith('the ') ? en.replace(/^the /, `the ${ADJECTIVES[m]} `) : `${ADJECTIVES[m]} ${en}`
    else if (has(PLACE_OF, m)) back.push(PLACE_OF[m])
    else {
      const inner = m.replace(/(からの|までの|への|での|との|の)$/, '')
      const x = inner === m ? null : wordEn(inner) ?? (/(たち|達)$/.test(inner) ? ((s) => (s ? `the ${plural(s).replace(/childs$/, 'children')}` : null))(wordEn(inner.replace(/(たち|達)$/, ''))) : null)
      const person = n.motif?.kind === 'who' || has(PEOPLE_EN, n.head)
      // 「灯台守の老人」「幼なじみの漁師」。人＋人の「の」は、同じ人のこと。「漁師のもの」ではない
      if (x && person && has(PEOPLE_EN, inner)) {
        if (/^(老人|老婆|おじいさん|おばあさん)$/.test(n.head)) { en = `the old ${x.replace(/^the /, '')}`; continue }
        if (KIN.test(inner) && !KIN.test(n.head)) { back.push(`who is ${x.replace(/^the /, /^the [aeiou]/.test(x) ? 'an ' : 'a ')}`); continue }
      }
      // 「パン職人の父」。父がパン職人。「漁師の娘」は、漁師の家の娘
      if (x && has(PEOPLE_EN, inner) && samePersonAs(m, n.head)) { back.push(`who is ${x.replace(/^the /, /^the [aeiou]/.test(x) ? 'an ' : 'a ')}`); continue }
      // 「バレリーナの人形」
      if (x && /^(人形|ぬいぐるみ|像|銅像|マスコット)$/.test(n.head) && has(PEOPLE_EN, inner)) { en = en.replace(/^the /, `${x} `); continue }
      // 「アンドロイドの少女」は、少女であってアンドロイドでもある
      if (x && person && (/^(AI|人工知能|サイボーグ)$/.test(inner) || matchMotifs(inner).some((k) => k.motif.creature && k.word === inner))) {
        en = en.replace(/^the /, `the ${x.replace(/^the /, '')} `)
        continue
      }
      // 「仮面の男」「人間の子ども」。持ち主ではなく、どんな人か
      if (person && (inner === '仮面' || inner === '覆面')) { en = en.replace(/^the /, 'the masked '); continue }
      if (person && inner === '人間') { en = en.replace(/^the /, 'the human '); continue }
      if (x && person && /(帽子|マント|ドレス|着物|制服|スーツ|マフラー|コート|エプロン|鎧|ローブ|ワンピース|パーカー|ジャケット|セーター|白衣)$/.test(inner)) { back.push(`in ${x}`); continue }
      if (x && /^(主人|店主|おやじ|オーナー)$/.test(n.head) && /(屋|店|宿|カフェ|食堂|喫茶店|酒場)$/.test(inner)) { en = 'the owner'; back.push(`of ${x}`); continue }
      if (x && person && matchMotifs(inner).some((k) => k.motif.kind === 'place')) { back.push(`from ${x}`); continue }
      // 「運び屋の女」は運び屋であって女。「魔女の弟子」は、魔女の、弟子
      if (x && person) {
        en = /^(女|男|女性|男性|少女|少年|青年|老人|老婆|女の子|男の子|子|若者)$/.test(n.head) ? en.replace(/^the /, `${x} `) : en.replace(/^the /, `${x}${x.endsWith('s') ? '’' : '’s'} `)
        continue
      }
      if (x && en.startsWith('how to')) { en = `${en.replace(/ it$/, '')} ${x}`; continue }
      // 「庭の花」「公園のブランコ」。場所の持ち物ではなく、そこにあるもの
      if (x && /^(種|花|木|芽|草|桜|ひまわり|ブランコ|ベンチ|滑り台|すべり台|花びん|花瓶)$/.test(n.head) && matchMotifs(inner).some((k) => k.motif.kind === 'place' && k.word === inner)) { back.push(`in ${x}`); continue }
      if (x && m.endsWith('までの')) { back.push(`to ${x}`); continue }
      back.push(x ? `${m.endsWith('からの') ? 'from' : /^(inside|on top of|under|in front of|beside|beyond|deep in|at the edge)/.test(x) ? '' : 'of'} ${x}`.trim() : `(“${m.replace(/の$/, '')}”)`)
    }
  }
  // 「一輪の花」
  return [`${prep}${en.replace(/\bsingle ([a-z]+[^s\W])s$/, 'single $1')}`, ...back].join(' ')
}

/** 画面に名前を何度も出すので、短い呼び名にする。「アンドロイドの少女」の「アンドロイドの」のように、だれかを決める言葉は残す */
function shortOf(n: Noun): string {
  if (/^(人|相手)$/.test(n.head) && n.text.length <= 8) return n.text
  const who = n.mods.filter((m) => m.endsWith('の') && matchMotifs(m).some((x) => x.motif.kind === 'who' && `${x.word}の` === m))
  const label = `${who.join('')}${n.head}`
  return label.length <= 10 ? label : n.head
}

/** 「〜と」で、心の中や話した中身を言う動詞 */
const THINKS = /^(hearit|want|believe|dream|realize|whisper|shout|decide|pray|worry|talk|miss|promise|confess)$/
const GONE_VERB = /^(亡くなる|死ぬ|いなくなる|この世を去る|消える)$/
/** 人の説明にしかならない動詞（「大人になった孫」） */
const GROWN = /^(助かる|大人になる|成長する|生まれる|年をとる|育つ|なる)$/
/** 前のできごとの物を、そのまま受けつぐ動詞（「パンを焼いて、動物に配る」） */
const CARRIES = new Set(['give', 'receive', 'open', 'read', 'throw', 'raise', 'putaway', 'carry', 'arrange', 'wrap', 'eat', 'hold', 'launch', 'fix', 'put', 'attach', 'close', 'peek'])
/** 相手が書いていなければ、すぐ前の文で出会った人や生きものにすること（「人魚を見つける。海まで抱えて走る」） */
const CARRIES_WHO = /^(抱える|抱き上げる|抱きあげる|抱く|抱きしめる|抱っこする|だっこする|おんぶする|背負う|かつぐ|包む|連れて帰る|連れ帰る|つれて帰る|送る|送り届ける|見送る|助ける|手当てする|看病する|なでる|撫でる|温める|あたためる)$/
/** その人が相手になる動詞（「別れた彼」「見かける人」） */
const MEANS_OTHER = new Set(['part', 'meet', 'reunite', 'love', 'promise', 'miss', 'talk', 'quarrel', 'makeup', 'call', 'pickup', 'watchover', 'passby', 'search', 'chase', 'protect', 'admire'])
/** 「命をかけて守る」。何かを賭けの品にしているのではない */
const STAKE_EN: Record<string, string> = { 命: ', risking everything', いのち: ', risking everything', すべて: ', risking everything', 全て: ', risking everything', 全部: ', risking everything', 人生: ', with their whole life at stake', 青春: ', pouring all their youth into it', 誇り: ', with their pride at stake', プライド: ', with their pride at stake', 意地: ', with their pride at stake' }
/** 「人間に戻る」。姿がもとにもどること */
const TURNS = /^(戻る|もどる)$/
const FEMALE = /(女|娘|母|姉|妹|妻|嫁|姫|OL|おばあ|おばさん|ヒロイン|バレリーナ|花嫁|新婦|舞妓|巫女|マーメイド|人魚)/
const MALE = /(男|少年|青年|王様|彼(?!女)|父|兄|弟|夫|旦那|王子|王様|祖父|おじい|おじさん|新郎|老人|息子)/
export const BLANK_MOTIF: Motif = { id: 'free', kind: 'who', ja: '', en: '', keys: [], cuts: [], acts: [], near: [] }

/** 「もう一人の自分」。主人公と同じ顔の、二人目 */
const DOUBLE = /^(もう一人|もうひとり|もう1人|別)の(自分|私|僕|俺)$|^(自分の)?(分身|影)$|^鏡に映/
/** his / her / its / their。書いてある言葉から分からないときは their */
export const possOf = (p: CastMember | undefined): string => (!p || p.plural || p.word === '主人公' ? 'their' : p.creature || /(ロボット|アンドロイド|AI|人形|雪だるま|怪獣|ドラゴン)/.test(p.word) ? 'its' : /少女|王女|女王|母|祖母|妃/.test(p.word) || FEMALE.test(p.word) ? 'her' : MALE.test(p.word) ? 'his' : 'their')

const BABY_LOOK = matchMotifs('赤ちゃん').find((x) => x.motif.kind === 'who')?.motif.look
/** 「女子高生の娘」「看護師の母」は、制服や白衣のほうを着る */
const lookOf = (n: Noun): CastMember['look'] => {
  const role = n.mods.find((m) => samePersonAs(m, n.head))
  // 「生まれたばかりの娘」は、カーディガンの娘ではなく赤ちゃん
  if (n.mods.some((m) => /^(生まれた|産まれた)(ばかり|て)の$/.test(m)) && /^(娘|息子|孫|孫娘|孫息子|子|子ども|子供|わが子|我が子|弟|妹|女の子|男の子)$/.test(n.head)) return BABY_LOOK
  return (role ? matchMotifs(role).find((x) => x.motif.kind === 'who' && x.motif.look)?.motif.look : undefined) ?? n.motif?.look
}
export function personOf(n: Noun): CastMember {
  const ja = n.text.length <= 18 ? n.text : `${n.mods[n.mods.length - 1] ?? ''}${n.head}`
  const plural = /^[^の]+と[^の]+$/.test(n.head) && /^the .+ and /.test(wordEn(n.head) ?? '') || /(たち|達|人|匹|ふたり|二人)$/.test(n.head) && !/(友達|老人|美人|恋人|友人|商人|詩人|大人|人)$/.test(n.head) || PAIR.test(n.head) || (n.motif?.plural ?? false)
  // 「ユキ」。名前は、読みをローマ字にして渡す
  const name = !n.motif && !has(PEOPLE_EN, n.head) && n.mods.length === 0 ? romaji(n.head.replace(/(さん|ちゃん|くん|さま|様)$/, '')) : null
  const single = DOUBLE.test(n.head) && !n.head.startsWith('鏡') ? `another self${n.mods.some((m) => m.startsWith('鏡')) ? ' in the mirror' : ''}` : name ?? nounEn(n)
  return {
    id: n.motif?.id ?? `free:${n.head}`, kind: 'who', ja, short: shortOf(n), en: PAIR.test(n.head) && n.mods.length > 0
      ? has(ADJECTIVES, n.mods[0]) && !ADJECTIVES[n.mods[0]].startsWith('who ') ? `the ${ADJECTIVES[n.mods[0]]} couple` : wordEn(n.mods[0].replace(/の$/, '')) ? `the pair of ${(wordEn(n.mods[0].replace(/の$/, '')) as string).replace(/^the /, '')}s` : 'the pair'
      // 「バンド仲間」。英語の動詞と合うように、1つのまとまりとして言う
      : /^the ((?:[\w-]+ )?(?:bandmates|companions|members|twins|brothers|sisters|toys))\b/.test(single) ? single.replace(/^the /, 'the group of ') : single,
    source: 'description', word: n.head, score: 3, motifs: [n.motif ?? BLANK_MOTIF],
    gone: false, plural, creature: n.motif?.creature ?? false, look: lookOf(n), ...(DOUBLE.test(n.head) ? { double: true } : {}),
  }
}

/** 車を運転する・働く・お酒を飲む。大人のことをしている人は、英語でも大人にする。小さな子どもの画になってしまうため */
const GROWN_UP = /^(車を走らせる|運転する|ドライブする|働く|働き続ける|残業する|出勤する|退勤する|結婚する|婚約する|離婚する|再婚する|就職する|退職する|入社する|酔う|酔っぱらう|酔っ払う|乾杯する|浮気する|出産する|産む)$/
const GROWN_THING = /(酒|ビール|ワイン|ウイスキー|ウィスキー|カクテル|シャンパン|日本酒|ハイボール|タバコ|たばこ|煙草|バイク|オートバイ|トラック|タクシー|婚姻届|履歴書|名刺)$/
const GROWN_PLACE = /^(バー|居酒屋|酒場|会社|オフィス|職場|キャバレー|カジノ|スナック|ホストクラブ|夜勤|残業)$/
const YOUNG = /^(女の子|少女|男の子|少年)$/
export function grownUps(parsed: Parsed): Set<string> {
  const out = new Set<string>()
  let last: Noun | undefined
  for (const c of parsed.clauses) {
    const doer = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop() ?? (c.head?.kind === 'who' ? c.head : undefined) ?? last
    if (c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)) || c.head?.kind === 'who') last = doer
    const heavy = c.args.some((a) => (GROWN_THING.test(a.head) && /^(を|で|に)$/.test(a.particle)) || (GROWN_PLACE.test(a.head) && /^(で|に|へ|から)$/.test(a.particle)))
      // 「高速道路を走る」のは、車やバイク。「車で走る」も運転
      || (/^(run|ride|goto|leave)$/.test(c.def?.id ?? '') && c.args.some((a) => a.head.endsWith('高速道路') || (a.head === '車' && a.particle === 'で')))
    if (doer && YOUNG.test(doer.head) && (GROWN_UP.test(c.plain) || (heavy && !c.reading.neg))) out.add(doer.head)
  }
  return out
}
export const grown = (en: string): string => en.replace(/\bgirl\b/, 'young woman').replace(/\bboy\b/, 'young man')

/** 目に見えない物。光を当てるカットに使わない */
const SHAPELESS = /^(歌声|笑い声|声|歓声|拍手|鼻歌|メロディー?|旋律|音色|音|音楽|魔法|呪い|一気|自己ベスト|新記録|記録|鼓動|.*の鼓動|合図|気持ち|準備|約束|速さ|目標|優勝|勝利|自分|時間|返事|全力|本気)$/

/** 「未来の自分」「敵の兵士」。うしろの言葉が同じでも、別の人 */
const DISTINCT = /の自分$|^(敵|別|もう一人|もうひとり|隣|となり|ほか|他)の/

/** 「女の人」と「女」は、同じ話の中では同じ人。別々に並べると、1人が2人に増えてしまう */
const SAME_WORD = [/^(女|女の人|女性)$/, /^(男|男の人|男性)$/]
export const samePerson = (a: CastMember, head: string) => a.word === head || a.short === head
  || SAME_WORD.some((re) => re.test(a.word) && re.test(head))
  // 「未来の自分」は、歌う人とは別の人
  // 「うさぎとかめ」が競走して「かめ」が待つ。ふたりで1組の名前と、そのうちの1人は別
  || !/^[^の]+と[^の]+$/.test(a.word) && !DISTINCT.test(a.word) && !DISTINCT.test(head) && ((head.length >= 1 && a.word.endsWith(head)) || (a.word.length >= 1 && head.endsWith(a.word)))

// ---------------------------------------------------------------------------
// 節 → できごと
// ---------------------------------------------------------------------------

const CASE = /^(が|は|も)$/
/** 場所を言う助詞。「駅で」「石段で」 */
/** 「手話で」「サプライズで」。どうやって、を言っている。場所ではない */
const MANNER = /^(手話|サプライズ|自分|素手|本気|仕事|出張|無表情|泣き顔|涙声|鼻歌|アカペラ|弾き語り|早足|小走り|四つんばい|仲間割れ|事故|病気|不注意|勢い|ノリ|冗談|遊び|合図|.{0,4}(声|語|姿|足取り|理由|せい|おかげ|つもり))$/
const MANNER_EN: Record<string, string> = { 手話: 'in sign language', サプライズ: 'as a surprise', 素手: 'with bare hands', 無表情: 'with no expression', 泣き顔: 'with a tearful face', 涙声: 'in a tearful voice', アカペラ: 'a cappella', 弾き語り: 'while playing the guitar', 早足: 'at a quick pace', 小走り: 'at a trot' }
const isPlaceArg = (n: Noun) => (n.kind === 'place' || n.kind === 'prop' || n.kind === 'nature' || n.kind === 'time' || (n.kind === 'other' && !MANNER.test(n.head))) && /^(で|では|には|での)$/.test(n.particle)
/** 使う道具。「バイクで走る」「刀で戦う」は場所ではない */
const TOOL = new Set(['motorcycle', 'bicycle', 'car', 'smallboat', 'airplane'])
const PLACE_WORD = /(向こう|むこう|間|あいだ|すきま|隙間|はざま|狭間|玄関|廊下|縁側|枕元|台所|中|上|下|前|横|隣|そば|裏|底|奥|端|段|段上|ホーム|ベンチ|窓辺|屋根|道|坂|通り|岸|辺|先|フロア|ステージ|ライブ|試合|教室|店|駅|町|街|村|庭|山|海|川|森|空|席|荷台|マウンド|ボックス|グラウンド|グランド|コート|リング|ピッチ|スタジアム|体育館|オアシス|石段|階段|枕元|屋上|砂浜|河川敷|境内|広場|会場)$/

/** 「〜で」でも、場所ではないもの（手段・ようす） */
const NOT_PLACE = /(回転|ターン|ジャンプ|スピン|一声|合図|一言|ひとこと|拍手|内緒|秘密|ないしょ|一緒|平気|声|力|手|足|指|心|速さ|早さ|色|歌|言葉|音|姿|顔|名前|全部|みんな|ペン|筆|手拍子|手品|合唱|コーラス|アカペラ|口笛|鼻歌|冗談|ジェスチャー|身ぶり|気持ち|勢い|調子|リズム|テンポ|つもり|おかげ|せい|まま|本気|裸足|笑顔|涙|想い|思い|魔法|剣|拳|目|一瞬|途中|最後|最高|無言|満員|人数|[0-9０-９]+)$/

/** 目的語まで入れて1つの動きにしたとき、「〜ない」の言い方にも同じ言葉を付ける */
const withFront = (r: Reading, front: string): Reading => (r.nai === undefined ? r : { ...r, nai: `${front}${r.nai}` })

/** 「彼女の小さな手をにぎる」「彼の横顔を見る」。体の一部の持ち主として書かれた、彼・彼女 */
function ownersIn(c: Clause): Noun[] {
  return c.args.flatMap((n) => {
    const m = n.kind === 'who' ? undefined : n.mods.find((x) => /^(彼|彼女)の$/.test(x))
    return m ? [{ text: m.slice(0, -1), head: m.slice(0, -1), mods: [], kind: 'who' as const, motif: undefined, start: n.start, end: n.start + m.length, particle: 'の', comma: false, mates: [] }] : []
  })
}

export function clearWords(text: string): string {
  return text.replace(/[「」『』"“”]/g, '').trim()
}

/** 日本語の述語。「怪盗を追いかける」 */
/** 「早く・短く・薄く・赤く」。どんなふうに、を言う言葉。ここに無いと、書いたのにだまって消える */
const KU_SAID = /^((朝|夜|夕方|毎朝|毎晩)?(早く|遅く)(から|まで|に)?|.*(短|長|薄|濃|厚|太|細|細か|細長|赤|青|白|黒|青白|黄色|低|深|浅|固|硬|堅|鋭|鈍|丸|まる|甘|辛|熱|淡|強|弱|きつ|優し|やさし|激し|柔らか|やわらか|素早|手早|温か|暖か|あたたか|冷た)く)$/
function verbJa(c: Clause): string {
  const { plain, reading: r } = c
  if (r.neg) return negative(plain)
  if (r.trying) return attempt(plain)
  if (r.going || (c.def?.state && r.link === '' && r.form !== 'te' && r.going)) return `${teForm(plain)}いる`
  return plain
}

type Slots = Partial<Record<'o' | 't' | 'w' | 'f', { ja: string; en: string; short: string; bare?: boolean; upTo?: boolean }>>

/** 「the flowers bloom」。複数の名詞には、s の付かない動詞を合わせる */
/** 「the ball of the old days」の中心は ball。うしろの説明で、単数・複数を決めない */
const headOf = (subject: string): string => subject.replace(/ (of|in|on|from|around|under|at|with|that|who|inside|outside|beside) .*$/, '')
const agree = (subject: string, verb: string): string => (/^the [^,]+ & the /.test(subject) || /^(only )?(the )?([\w’-]+ )*?(people|children|\w*[^su’\W]s)$/.test(headOf(subject).replace(/ (carrying|that|where|left|whose) .*$/, '')) ? bareVerb(verb) : verb)
function fillEn(template: string, slots: Slots, b: string, each: boolean): string {
  // 「友達と出会う」。だれと、が書いてあるときは、「someone new」を続けない
  const wording = template.replace(/\{([wo])(?:\|[^}]*)?\}\{t\|[^}]+\}/, (all, first: 'w' | 'o') => (slots[first] ? `{${first}}` : all))
  return wording.replace(/\{([otwfB])(?::([^|}]*))?(?:\|([^}]*))?\}/g, (_, key: string, prefix: string | undefined, spare: string | undefined) => {
    if (key === 'B') return b
    const slot = slots[key as 'o' | 't' | 'w' | 'f']
    if (!slot) return each && spare && /someone|again|it$/.test(spare) ? 'each other' : spare ?? ''
    // 「inside the station」のように、もう場所の言い方になっているものに at を重ねない
    return PREPOSED.test(slot.en) && prefix !== undefined ? ` ${slot.en}` : `${slot.upTo && prefix && /^ (on|at|in|into|against|over) $/.test(prefix) ? ' to ' : prefix ?? ''}${slot.en}`
  }).replace(/\s+/g, ' ').trim()
}
const fillJa = (template: string, o: string, b: string, a = '') => template.replace(/\{o\}/g, o).replace(/\{B\}/g, b).replace(/\{A\}/g, a)

/** 話した言葉の英語。何と言ったか（言えなかったか）が分からないと、動画AIは口を動かすだけになる */
const SAID: [RegExp, string][] = [
  [/好き/, '“I love you”'], [/会いたい/, '“I want to see you”'], [/ありがとう/, '“thank you”'], [/ごめん/, '“I’m sorry”'], [/さよ(う)?なら|またね/, '“goodbye”'], [/ただいま/, '“I’m home”'], [/おかえり/, '“welcome home”'], [/(行|い)ってきます/, '“see you later”'], [/(行|い)ってらっしゃい/, '“have a good day”'], [/おめでとう/, '“congratulations”'], [/おはよう/, '“good morning”'], [/おやすみ/, '“good night”'], [/行かないで|いかないで/, '“don’t go”'], [/待って(い)?る/, '“I’ll be waiting”'], [/大丈夫/, '“it’s all right”'], [/がんばれ|頑張れ/, '“you can do it”'], [/愛して/, '“I love you”'], [/帰りたい/, '“I want to go home”'],
]
/** 最後に起きると、話の山になる変化 */
const CHANGES = /^(bloom|arch|rise|shine|delivered|wake|move|sound|light|streamin|stopping|melt|meet|reunite|shelter|give|return|come|appear|overflow|fallrain|befriend|makeup|fly|standup|transform|laughwith|brighten|applaud)$/
/** 「ギターに合わせて」「母の口笛に合わせて」の英語 */
const countOf = (s: string): number => { const n = Number(s.normalize('NFKC')); if (!Number.isNaN(n)) return n; let sum = 0; let d = 0; for (const c of s) { const x = '一二三四五六七八九'.indexOf(c) + 1; if (x > 0) d = x; else { sum += (d || 1) * ({ 十: 10, 百: 100, 千: 1000 }[c] ?? 1); d = 0 } } return sum + d }
const withEn = (ja: string): string => {
  const parts = ja.split('の')
  const head = parts.pop() as string
  return nounEn({ head, mods: parts.map((p) => `${p}の`), text: ja })
}

/** 1つの文だけを読む。読み取りを直したときに、直した文から場面を作るのに使う */
export const readText = (src: StorySource, text: string): Story | null => { const plain = uncleft(text); return build(src, parseStory(plain), plain, false) }

/**
 * 「最初に渡るのは、遠くから来た花嫁」を「遠くから来た花嫁が、最初に渡る」に直してから読む。
 * うしろに回した主役（または、相手の物）を見落とすと、渡るのが前の文の村人になってしまう。
 */
export function uncleft(text: string): string {
  return text.replace(/([^。！？!?\n「」『』]{2,40}?)(の|ん)は、?([^。、！？!?\n「」『』]{1,24}?)(だった|である|です|でした|だ)?(?=[。！？!?\n]|$)/g, (all, front: string, _no: string, who: string) => {
    // 「街を歩くのは」のように、動詞で終わっているときだけ。「君のは」「夏のは」は、ちがう言い方
    const lead = front.match(/^(.*、)?([^、]+)$/)
    if (!lead || !/[うくぐすつぬぶむるただい]$/.test(front) || /(もの|こと|とき|ところ|みたい|くらい|ため)$/.test(front)) return all
    if (/[るたうくすむぶつぐぬ]$/.test(who) || !/[一-龯々ァ-ヴーa-zA-Zぁ-ん]$/.test(who)) return all
    const head = who.split(/の|た|る|い|な/).pop() ?? who
    const person = [who, head].some((w) => w.length > 0 && (has(PEOPLE_EN, w) || personWord(w) !== null || matchMotifs(w).some((m) => m.motif.kind === 'who' && w.endsWith(m.word))))
    const inner = front.match(/^(.*?[^、]が、?)(.*)$/)
    if (person && !inner) return `${who}が、${front}`
    // 「少年が見つけたのは、古い地図」
    if (!person && inner && inner[2].length > 0 && !/を/.test(inner[2])) return `${inner[1]}${who}を${inner[2]}`
    return all
  })
}

export function readStory(src: StorySource): Story | null {
  const description = uncleft(src.description)
  const parsed = parseStory(description)
  const told = build(src, parsed, description, false)
  if (told) return told
  // 「お母さんへ。いつもありがとう」。だれに何を言う曲かは、書いてある
  const dear = dedication(src.description)
  if (dear) {
    const said = build(src, parseStory(dear), dear, false)
    if (said) return { ...said, quote: quoteOf(src.description, 0) }
  }
  // 説明に話が書いていない曲は、歌詞から読む。サビにあるものを核にする
  const lines = src.lyricLines.filter((l) => l.text.trim())
  if (lines.length === 0) return null
  const text = lines.map((l) => l.text.replace(/[\s\u3000]+/g, '、')).join('\n')
  const chorus: [number, number][] = []
  let at = 0
  for (const l of lines) { if (l.chorus) chorus.push([at, at + l.text.length]); at += l.text.length + 1 }
  const sung = parseStory(text)
  for (const c of sung.clauses) if (!c.marker && chorus.some(([s, e]) => c.verbAt >= s && c.verbAt < e)) c.marker = 'chorus'
  return build(src, sung, text, true)
}

function build(src: StorySource, parsed: Parsed, text: string, fromLyrics: boolean): Story | null {
  // 「花屋を開く」「花屋で花を買う」。店の人ではなく、店のこと
  for (const c of parsed.clauses) {
    for (const a of c.args) {
      if (a.kind !== 'who' || !/(屋|店)$/.test(a.head)) continue
      const runs = a.particle === 'を' && /^(開く|ひらく|始める|はじめる|開ける|たたむ|閉める|やめる|辞める|継ぐ|営む|のぞく|出る|探す|さがす)$/.test(c.plain)
      const at = a.particle === 'で' && c.args.some((x) => x !== a && x.kind === 'who' && /^(が|は|も)$/.test(x.particle))
      if (runs || at) { a.kind = at ? 'place' : 'prop'; a.motif = undefined }
    }
  }
  const people: CastMember[] = [...(src.known ?? [])]
  const adults = grownUps(parsed)
  const asPerson = (n: Noun): CastMember => { const p = personOf(n); return adults.has(n.head) ? { ...p, en: grown(p.en) } : p }
  // 「祖母のいた灯台」の祖母。説明の中だけに出てくる人は、主役にしない
  const hidden = markRelatives(parsed, text, nounEn)
  // 「妹とケンカしたまま、姉が町を出る」「泣きながら、母が手を振る」。「まま・ながら」の前と後は、同じ人
  parsed.clauses.forEach((c, i) => {
    const next = parsed.clauses[i + 1]
    if (!next || next.sentence !== c.sentence || !(c.reading.link === 'まま' || c.reading.form === 'while') || c.args.some((a) => a.kind === 'who' && CASE.test(a.particle))) return
    const doer = next.args.find((a) => a.kind === 'who' && CASE.test(a.particle) && a.start > c.verbAt)
    if (doer) c.args = [doer, ...c.args]
  })
  // 「人が集まってくる」。名前のない人たちで、登場人物のひとりではない
  for (const c of parsed.clauses) {
    // 「友だちから電話が来る」。来るのは電話機ではなく、電話の知らせ
    if (/^(来る|くる|かかってくる|届く)$/.test(c.plain)) c.args = c.args.map((a) => (a.head === '電話' && a.particle === 'が' ? { ...a, en: a.mods.length > 0 ? `a phone call (“${a.mods.join('')}”)` : 'a phone call' } : a))
    if (c.def?.id === 'gather') c.args = c.args.map((a) => (/^(人|人たち|人々|みんな)$/.test(a.head) && CASE.test(a.particle) ? { ...a, head: '人々', kind: 'nature', motif: undefined } : a))
  }
  const find = (head: string) => people.find((p) => samePerson(p, head))
  /** 「彼」「犯人」「主人公」が、だれのことか */
  const roles = new Map<string, CastMember>()
  /** 歌う人自身。「僕」「自分」はこの人にする */
  let self: CastMember | null = null
  let lastOther: CastMember | null = null

  const usablePerson = (n: Noun) => !/^(何者|別人|他人|ひと)$/.test(n.head) && (!n.motif || src.usable(n.motif.id))
  const resolve = (n: Noun, subject: CastMember | null): CastMember[] => {
    const own = [...n.mates.flatMap((m) => resolve(m, subject)), ...one(n, subject)]
    return [...new Set(own)]
  }
  /** 亡くなった・いなくなった人の名前。あとから出てきた人にも、同じ印をつける */
  const gonePeople = new Set<string>()
  /** 「亡くなった」「死んだ」。その人の持ち物や声のことを言うときに、書いてある言葉のまま付ける */
  const goneSaid = new Map<string, string>()
  const one = (given: Noun, subject: CastMember | null): CastMember[] => {
    if (!usablePerson(given)) return []
    if (given.only) return one({ ...given, only: false, text: given.text.replace(/だけ$/, '') }, subject)
    // 「未来の自分からメールが届く」。歌う人とは別の、もうひとり
    const twin = given.text.match(/(未来の|過去の|昔の|むかしの|もう一人の|もうひとりの|もう1人の|別の|(幼い|子どもの|小さい|若い|あの)ころの|幼い)自分$/)?.[0]
    const apart = given.mods.find((m) => /^(敵|別|もう一人|もうひとり|隣|となり|ほか|他)の$/.test(m))
    const n = twin ? { ...given, head: twin, mods: given.mods.filter((m) => m.startsWith('鏡')) } : apart && find(given.head) ? { ...given, head: `${apart}${given.head}`, mods: [] } : given
    const role = roles.get(n.head)
    if (role) return [role]
    if (SELF.test(n.head)) { self ??= subject ?? people.find((p) => !p.gone && !p.word.endsWith('の自分')) ?? mainCharacter(src); if (!people.includes(self)) people.push(self); return [self] }
    if (PAIR.test(n.head) && n.mods.length === 0) {
      const both = people.filter((p) => !p.gone).slice(0, 2)
      if (both.length > 0) return both
      // 「映画を見る二人」。名前の無い2人が、そのまま主役
      const pair: CastMember = { ...asPerson(n), en: 'the pair', plural: true }
      people.push(pair)
      return [pair]
    }
    if (PRONOUN.test(n.head) && !/^(君|きみ|あなた)$/.test(n.head)) {
      // 「男の人が、彼女の手をにぎる」。彼女は、する人（男の人）ではない。男の人を「彼女」と読むこともない
      const wrong = n.head === '彼' ? FEMALE : n.head === '彼女' ? MALE : null
      const fits = (p: CastMember) => p !== subject && !wrong?.test(p.word)
      const back = lastOther && fits(lastOther) ? lastOther : people.find((p) => fits(p) && !(wrong && p === people[0] && p.source === 'fallback'))
      if (back) return [back]
    }
    const known = find(n.head)
    if (known) {
      // 「母」のあとで「故郷の母」と出てきたら、くわしいほうの呼び名にする
      return [known]
    }
    const fresh = { ...asPerson(n), gone: gonePeople.has(n.head) }
    people.push(fresh)
    return [fresh]
  }

  // --- 人を先に集める（「二人」「彼」が、だれのことかを決めるため） ---
  const becomes = new Set<CastMember>()
  // 「亡き妻」
  for (const n of parsed.clauses.flatMap((c) => c.args)) if (n.kind === 'who' && n.mods.includes('亡き')) { gonePeople.add(n.head); goneSaid.set(n.head, '亡き') }
  for (const c of parsed.clauses) {
    if (GONE_VERB.test(c.plain)) {
      // 「亡くなった博士の声」。亡くなったのは博士で、文の主語ではない
      const owner = c.aside && c.head && c.head.kind !== 'who' ? c.head.mods.map((m) => m.replace(/の$/, '')).find((m) => has(PEOPLE_EN, m) || matchMotifs(m).some((x) => x.motif.kind === 'who' && x.word === m)) : undefined
      if (owner) { gonePeople.add(owner); goneSaid.set(owner, text.slice(c.verbAt, c.reading.end)); continue }
      const who = c.args.find((a) => a.kind === 'who' && CASE.test(a.particle)) ?? (c.head?.kind === 'who' ? c.head : undefined)
      const dead = c.aside && c.head?.kind === 'who' && !c.args.some((a) => a.kind === 'who' && a.particle === 'が' && !a.comma) ? c.head : who
      // 「蛍が、消えかけた街灯のまわりを飛ぶ」。消えかけたのは街灯で、蛍ではない
      if (c.aside && c.head && c.head.kind !== 'who' && who?.comma) continue
      if (dead && c.reading.form !== 'plain') { gonePeople.add(dead.head); if (c.aside) goneSaid.set(dead.head, text.slice(c.verbAt, c.reading.end)) }
    }
  }
  for (const n of [...parsed.clauses.flatMap((c) => [...c.args, ...(c.owner ? [c.owner] : []), ...ownersIn(c), ...(c.head ? [c.head] : [])]), ...parsed.loose].sort((a, b) => a.start - b.start)) {
    if (ROLE.test(n.head) && parsed.same.some((x) => x.from.head === n.head)) continue
    // 「彼が猫のまねをする」。前に当てはまる人が出ていなければ、彼も登場人物のひとり
    // 「彼女の手をにぎる」。手の持ち主も、画面にいる人。ここで数えないと、にぎる人自身の手になってしまう
    if (/^(彼|彼女)$/.test(n.head) && n.kind === 'who' && !roles.has(n.head)) {
      const clause = parsed.clauses.find((c) => c.args.includes(n) || c.head === n || c.owner === n || c.args.some((a) => a.start === n.start))
      const inClause = new Set(clause ? [...clause.args, ...(clause.head ? [clause.head] : [])].filter((a) => a !== n).map((a) => a.head) : [])
      const wrong = n.head === '彼' ? FEMALE : MALE
      if (!people.some((p) => !wrong.test(p.word) && !inClause.has(p.word) && !/^(彼|彼女)$/.test(p.word)) && usablePerson(n)) {
        const fresh = asPerson(n)
        people.push(fresh)
        roles.set(n.head, fresh)
      }
    }
    // 「ピアニストとバイオリニスト」。書いてある順に並べる
    if (n.kind === 'who') n.mates.forEach((m) => { if (m.kind === 'who' && !PAIR.test(m.head) && !SELF.test(m.head)) one(m, null) })
    // 「ヒーローになりたかった」。ヒーローは、なりたい姿。もうひとりの登場人物ではない
    const image = n.kind === 'who' && n.particle === 'に' && parsed.clauses.some((c) => c.plain === 'なる' && c.reading.form === 'wish' && c.args.includes(n))
    if (image) continue
    if (n.kind === 'who' && !PAIR.test(n.head) && !SELF.test(n.head) && !PRONOUN.test(n.head)) one(n, null).forEach((p) => { if (gonePeople.has(n.head)) p.gone = true })
    else if (n.kind === 'who' && PAIR.test(n.head) && n.mods.length > 0) one(n, null)
    // 「別れた恋人との冬の思い出」の恋人
    for (const m of n.mods) {
      const inner = m.replace(/(からの|への|での|との|の)$/, '')
      // 「眠る娘の枕元」「母の手」の娘や母。「…来る女性の物語」の女性
      const near = /^(枕元|そば|まわり|周り|もと|隣|となり|手|肩|背中|髪|帰り|もと|胸|頭|頬|ほほ|涙|寝顔|笑顔|横顔|首飾り|髪飾り|ネックレス|指輪|宝石|王冠|ティアラ|物語|話|お話|ストーリー)$/.test(n.head)
      if ((/(との|への|からの)$/.test(m) || near) && (has(PEOPLE_EN, inner) || matchMotifs(inner).some((x) => x.motif.kind === 'who' && x.word === inner))) {
        one({ ...n, text: inner, head: inner, mods: [], mates: [], kind: 'who', motif: matchMotifs(inner).filter((x) => x.motif.kind === 'who').pop()?.motif }, null)
      }
    }
  }

  // 「二人で黙っている」。名前がどこにも無ければ、「二人」がそのまま主役
  if (people.length === 0 && !fromLyrics && parsed.clauses.some((c) => c.adverbs.some((a) => /^(ふたり|二人|2人|２人)/.test(a.text)))) {
    people.push({ ...personOf({ text: '二人', head: '二人', mods: [], kind: 'who', start: 0, end: 0, particle: '', comma: false, mates: [] }), en: 'the pair', plural: true })
  }
  if (people.length === 0) parsed.clauses.flatMap((c) => [...c.args, ...(c.head ? [c.head] : [])]).filter((n) => n.kind === 'who' && PAIR.test(n.head)).slice(0, 1).forEach((n) => one(n, null))

  // 「主人公は怪盗。」「犯人は少女。」。これから先、その呼び名はこの人のこと
  for (const x of parsed.same) {
    const who = one(x.to, null)[0]
    if (who) roles.set(x.from.head, who)
  }

  // --- 主役を決める ---
  const lead = chooseHero(src, parsed, people, find, fromLyrics, roles, hidden, gonePeople)
  if (!people.includes(lead)) people.unshift(lead)
  if (adults.has(lead.word)) lead.en = grown(lead.en)
  // 「主人公は…」と書いてあって、だれのことかも書いてある
  const alias = [...roles].find(([k]) => SELF.test(k))?.[1]
  if (alias) self = alias
  // 「彼女は本を読んでいる。ぼくは会いに行く」。前の文の主語（彼女）を、ぼくのことと読まない
  else if (tellerApart(parsed) || (fromLyrics && lead.source === 'fallback')) self = tellerApart(parsed) && lead.word !== '主人公' && !src.typed ? mainCharacter(src) : lead

  const events: StoryEvent[] = []
  const unused: string[] = []
  /** 「港町から都会へ」のような旅の話か */
  const trip = journeyOf(parsed, placeFound) !== null
  let subject: CastMember[] = [lead]
  let lastPlace: Found | null = null
  let lastSentence = -1
  let trigger: StoryEvent | null = null
  /** つぎの節に引きつぐ主語。受け身のときは、画面でする人ではなく、書いてある主語 */
  let carry: CastMember[] = []
  /** 「泣きながら」。つぎの動きといっしょに見せる */
  let whilst: Line | null = null
  /** 「恋人に名前を呼ばれて」の恋人。つぎの動きと同じ画にいる */
  let whilstBy: CastMember | null = null
  /** 「〜と知っている」の、知っている中身の始まり */
  let thoughtFrom = -1
  /** 「王子を助けに」「弟を助けるために」。まだしていないことなので、できごとにせず、つぎの動きの目的として持つ */
  let aim = ''
  /** 「彼が猫のまねをすると、はじめて笑う」。「〜と」の節の前の主語。笑うのは彼ではなく、こちら */
  let back: CastMember[] | null = null
  /** だれのことか分からない理由の節（「凍ってしまうので」） */
  const reasons = new Set<Clause>()
  /** 「〜は」で出てきた、文ぜんたいの主語 */
  /** 節の前の「〜が、」を、あとの節の主語として持っておく */
  let held: CastMember[] | null = null
  /** 名前を言っている節で、動きだけが読めなかったとき。使った言葉まで「使えていない」に出さない */
  const apart = (c: Clause): 'skip' => { unused.push(`「${clearWords(text.slice(c.verbAt, c.reading.end))}」という言葉`); return 'skip' }
  const topicOf = (c: Clause) => c.args.find((a) => a.kind === 'who' && a.particle === 'は')
  /** 相手が、もう書いてあるか */
  const given0 = (args: Noun[], subj: Noun | undefined) => args.some((a) => a !== subj && a.kind === 'who' && /^(と|に|を|から)$/.test(a.particle))

  for (const c of parsed.clauses) {
    if (c.sentence !== lastSentence) { aim = ''; if (fromLyrics) subject = [lead]; trigger = null; whilst = null; lastSentence = c.sentence }
    held = null
    if (c.inside) {
      // 説明の節は、昔の姿として1枚だけ見せる。いま動いている人や場所は、変えない
      const now: { subject: CastMember[]; carry: CastMember[]; back: CastMember[] | null; lastPlace: Found | null; lastOther: CastMember | null } = { subject, carry, back, lastPlace, lastOther }
      const e = insideEvent(c)
      ;({ subject, carry, back, lastPlace, lastOther } = now)
      if (e) events.push({ ...e, inside: true })
      else if (!c.labeled) unused.push(clearWords(text.slice(c.start, c.reading.end)).replace(/^[、。\s]+/, ''))
      continue
    }
    const e = eventOf(c)
    if (e === 'skip') continue
    // 泣いている女性のできごとは入れて、主語は「タクシー運転手」にもどす
    if (held && e) { events.push(e); subject = held; continue }
    if (!e) { unused.push(clearWords(text.slice(c.start, c.end)).replace(/^[、。\s]+|[、。\s]+$/g, '')); continue }
    events.push(e)
    // 「鐘の音が響くと、眠っていた人形たちが目を覚ます」。きっかけは、説明の節をこえて効く
    if (!e.aside) trigger = e.trigger ? e : null
    if (!e.def?.sight && carry.length > 0 && !c.aside) subject = carry
    if (back && e.trigger) subject = back
    back = null
    // 「父が娘に教える。何度も転んで」。教わったほうが、つぎにする人
    if (e.def?.id === 'teach' && e.to && !e.to.gone && /^(教える|導く|励ます|応援する)$/.test(e.plain)) subject = [e.to]
    if (c.aside && subject.length === 1 && e.cast.length > 1 && e.cast.includes(subject[0]) && c.head?.kind === 'who') subject = e.cast
  }

  function placeOf(c: Clause, isObject: (n: Noun) => boolean): Found | null {
    // 「都会に疲れた」。疲れた相手であって、いまいる場所ではない
    if (/^(疲れる|つかれる|飽きる|あきる|憧れる|あこがれる)/.test(c.plain)) return null
    if (c.args.some((a) => a.head === '背中' && a.particle === 'に')) return null
    if (/^(絵|写真|地図|似顔絵)を/.test(c.plain) && c.args.some((a) => a.particle === 'の' && a.end === c.verbAt)) c = { ...c, args: c.args.filter((a) => !(a.particle === 'の' && a.end === c.verbAt)) }
    // 「雪の山にたどり着く」「故郷の海へ帰る」。着いたあとの場所。旅の話（journey）は、行きと帰りを別に組む
    // 「海まで歩いて、星を見る」。歩いた先が、このあとの場所になる。「港町から都会へ」の旅は、行きと帰りを別に組む
    const walks = /^(arrive|return)$/.test(c.def?.id ?? '') || (!trip && /^(walk|run|goto|ride|climb|drive)$/.test(c.def?.id ?? '')) || (!trip && /^(歩く|走る|向かう|行く|駆ける|登る)$/.test(c.plain))
    const goal = walks ? c.args.find((a) => a.kind === 'place' && /^(に|へ|まで)$/.test(a.particle)) : undefined
    // 「港町から始まり、砂漠を越えて」。画面に映るのは、越えている砂漠
    const through = c.def?.id === 'cross' ? c.args.find((a) => a.kind === 'place' && a.particle === 'を') : undefined
    // 「空に向けて歌う」「月に手紙を出す」。空や月に立っているのではない
    const up = (a: Noun) => /^(空|夜空|青空|星空|大空|月|星|太陽|天)$/.test(a.head) && /^(に|へ)$/.test(a.particle) && !/^(飛ぶ|とぶ|昇る|のぼる|登る|舞い上がる|飛び立つ|飛び上がる|旅立つ|行く|浮かぶ|消える|吸いこまれる|住む|暮らす|降り立つ|立つ|着く|たどり着く|咲く|光る|輝く|かかる|広がる|上がる)$/.test(c.plain)
    const n = goal ?? through ?? c.args.find((a) => !isObject(a) && !up(a) && (isPlaceArg(a) || ((a.kind === 'place' || (PLACE_WORD.test(a.head) && a.kind !== 'who' && a.particle === 'に')) && /^(に|へ|を|から|の)$/.test(a.particle) && !(c.def?.travel && /^(に|へ)$/.test(a.particle)))))
      ?? (c.head?.kind === 'place' && !isObject(c.head) ? c.head : undefined)
    if (!n || (n.motif && (!src.usable(n.motif.id) || TOOL.has(n.motif.id)))) return null
    return placeFound(n)
  }
  function placeFound(n: Noun): Found | null {
    if (/の(ふもと|麓)$/.test(n.head)) {
      const near = matchMotifs('小さな村').find((m) => m.motif.kind === 'place')?.motif
      if (near) return { id: near.id, kind: 'place', ja: n.text, short: n.head, en: 'the foot of the mountain', source: 'description', word: n.head, score: 2, motifs: [near] }
    }
    const known = src.places.find((p) => p.ja === n.text) ?? src.places.find((p) => p.motifs.some((m) => m.id === n.motif?.id) || p.ja.includes(n.head) || n.head.includes(p.ja))
    // 「祖母のいた灯台」。だれの場所だったかは、呼び名に残す
    if (known && n.en && known.source !== 'input') return { ...known, ja: n.text, short: n.head, en: n.en }
    // 「凍った湖の上で踊る」。凍っていることが消えると、ただの湖の画になる
    if (known) return n.kind === 'place' && (n.mods.length > 0 || /.た.+の(上|中|下|前|奥|そば)$/.test(n.text)) && known.source !== 'input' && !known.ja.includes(n.text) && n.text.length <= 14 ? { ...known, ja: n.text, short: n.head, en: nounEn(n) } : known
    // 「神社の石段」は、神社の中の石段。景色は神社のものを使い、名前は書かれたまま
    const around = src.places.find((p) => n.text.includes(p.ja))
    if (around && (n.kind === 'place' || PLACE_WORD.test(n.head))) return { ...around, id: `${around.id}:${n.head}`, ja: n.text, short: n.head, en: nounEn(n), word: n.head }
    // 辞書に無い言葉でも、「アトラクションで笑う」の形なら場所として読む（読んだことは画面で知らせる）
    const guessed = n.kind === 'other' && n.particle === 'で' && n.head.length >= 2 && !NOT_PLACE.test(n.head)
    if (n.kind !== 'place' && !PLACE_WORD.test(n.head) && !guessed) return null
    // 「そっと隣に立つ」。だれかのそばで、場所の名前ではない
    if (/^(隣|となり|そば|横|前|後ろ|うしろ|近く)$/.test(n.text)) return null
    // 「屋根の上」「スノードームの中」。場所の欄に無くても、画面の場所になる
    const inner = matchMotifs(n.text).filter((m) => m.motif.kind === 'place').pop()?.motif
    const en = nounEn(n)
    return {
      id: inner?.id ?? `free:${n.text}`, kind: 'place', ja: n.text, short: n.head, en, source: 'description', word: n.head, score: 2,
      motifs: [inner ?? { ...BLANK_MOTIF, id: `free:${n.text}`, kind: 'place', ja: n.text, en, cuts: [{ ja: `${n.text}に、光がゆっくり差していく`, en: `light slowly moves across ${en.replace(PREPOSED, '')}` }] }],
    }
  }

  /**
   * 「港町から都会へ」の旅と、それがだれの旅か。
   * 見せ場の人が見送る側なら、その人は旅をしない。都会へ着くのは、見送られた人だけ。
   */
  function tripOf(list: StoryEvent[], main: StoryEvent): Pick<Story, 'journey' | 'away'> {
    const found = journeyOf(parsed, placeFound)
    const gone = parsed.clauses.filter((c) => c.def?.travel || /^(出ていく|出て行く|旅立つ|引っ越す|向かう|行く)$/.test(c.plain)).flatMap((c) => {
      const e = list.find((x) => x.start === c.verbAt)
      const who = e?.cast ?? (c.head?.kind === 'who' ? resolve(c.head, null) : [])
      return who.length > 0 && main.cast.length > 0 && !main.cast.some((x) => who.includes(x)) ? c.args.filter((a) => a.kind === 'place' && /^(に|へ|まで)$/.test(a.particle)).map((a) => a.head) : []
    })
    return { journey: found && !gone.some((w) => found.to.ja.includes(w) || found.to.word === w) ? found : null, away: gone }
  }

  /** その節で動いている人。「彼女の手をにぎる」の彼女を、にぎる人自身と取りちがえないために使う */
  function doerOf(c: Clause): CastMember | null {
    const n = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop() ?? (c.head?.kind === 'who' && !c.owner ? c.head : undefined)
    return (n ? resolve(n, subject[0] ?? null)[0] : undefined) ?? subject[0] ?? lead
  }

  /** 「シュートを決める」「お別れを言う」。目的語まで入れて1つの動きになる言葉があれば、それで読む */
  function joined(c: Clause): Clause {
    if (c.owner) {
      const who = one(c.owner, doerOf(c))[0]
      // 「彼女の手をはなさない」。打ち消しの言い方にも、だれの手かを残す
      return who ? { ...c, plain: `${who.short}の${c.plain}`, reading: withFront(c.reading, `${who.short}の`), owner: personNoun(who) } : { ...c, owner: undefined }
    }
    const o = c.args.find((a) => a.particle === 'を')
    const plain = o ? `${o.head}を${c.plain}` : ''
    const def = o && verbOf(plain)
    if (!def || !o) return c
    // 「彼がくれた傘をさす」。1つの言い方にまとめると、だれの傘だったかが消える
    if (o.en && c.def) return c
    // 「同じ夢を見る」。目を閉じるだけの画にすると、同じ夢だったことが消える
    if (plain === '夢を見る' && o.mods.length > 0) return c
    // 「母の名前を呼ぶ」「父の手をにぎる」。だれの、が落ちると、だれに呼びかけているのか分からなくなる
    const who = o.mods.map((m) => m.replace(/の$/, '')).map((m) => people.find((x) => x.word === m || x.short === m) ?? (has(PEOPLE_EN, m) && !SELF.test(m) ? one({ ...o, text: m, head: m, mods: [], mates: [], kind: 'who', motif: matchMotifs(m).filter((x) => x.motif.kind === 'who').pop()?.motif }, doerOf(c))[0] : undefined)).find(Boolean)
    return { ...c, plain: who ? `${who.short}の${plain}` : plain, reading: withFront(c.reading, `${who ? `${who.short}の` : ''}${o.head}を`), def, ...(!who && o.mods.length > 0 ? { front: o.mods.join('') } : {}), ...(c.reading.form === 'while' ? { raw: `${o.text}を${c.raw}` } : {}), args: c.args.filter((a) => a !== o), verbAt: o.start, ...(who ? { owner: personNoun(who) } : {}) }
  }

  /** 説明の中のできごと（「祖母が口ずさんだメロディ」の、口ずさむ祖母）。画にならないものは、呼び名に入れるだけにする */
  function insideEvent(c: Clause): StoryEvent | null {
    const { def, reading: r } = c
    if (!def || c.still || def.sight || def.inner || c.args.some((a) => /^(だれか|誰か)$/.test(a.head)) || LABEL_ONLY.test(c.plain) || r.neg || r.passive) return null
    if (c.head?.kind === 'time' && !def.travel && !def.rel && !def.big) return null
    // 「祖父が作ったブランコ」。場所の名前でも、作った物は「何を」に入れる
    const made = c.head?.kind === 'place' && /^(作る|つくる|建てる|植える|掘る|見つける|守る|育てる|直す)$/.test(c.plain) && !c.args.some((a) => a.particle === 'を') ? c.head : undefined
    // 「彼女が乗った飛行機」。飛行機「に」乗る
    const onto = c.head && /^(prop|place)$/.test(c.head.kind) && /^(乗る|座る|入る|登る|隠れる|住む|泊まる|ふれる|触れる)$/.test(c.plain) && !c.args.some((a) => a.particle === 'に') ? c.head : undefined
    const e = toEvent(onto ? { ...c, args: [...c.args, { ...onto, particle: 'に' }], head: undefined } : c.plain === 'くれる' ? { ...c, plain: '渡す' } : made ? { ...c, args: [...c.args, { ...made, particle: 'を' }], head: undefined } : c, def)
    if (!e) return null
    // 「少女が落とした手紙」は、ついさっきのこと。ほかの「〜した・〜していた」は、昔のこととして金色の光で見せる
    const recent = /^(拾う|見つける|忘れる|落とす|なくす|買う|追いかける|追う|狙う|盗む|隠す)$/.test(c.plain) || c.head?.kind === 'time'
    return { ...e, trigger: false, aside: c.head?.kind !== 'time', past: e.past || (r.form === 'past' && !recent), score: e.score - 2 }
  }

  /**
   * 「直ったラジオから、祖母の歌声が流れる」。音は映らないので、音の出どころと、聞く人を見せる。
   * 出どころも、だれの声かも、響く場所も書いていない音は、曲の音の説明として別に扱う。
   */
  function heardEvent(c: Clause): StoryEvent | null {
    const voice = c.args.find((a) => CASE.test(a.particle) && (VOICE.test(a.head) || a.kind === 'sound' || a.kind === 'song'))
    if (!voice || c.reading.neg || c.aside) return null
    const from = c.args.find((a) => /^(から|からは)$/.test(a.particle) && a.kind !== 'time' && a.kind !== 'who')
    const into = c.args.find((a) => /^(に|で|には|では)$/.test(a.particle) && (a.kind === 'place' || PLACE_WORD.test(a.head)) && !/^(心|胸|耳|頭|心臓|中)$/.test(a.head))
    const whose = voice.mods.map((m) => m.replace(/の$/, '')).find((m) => has(PEOPLE_EN, m) || matchMotifs(m).some((x) => x.motif.kind === 'who' && x.word === m))
    if (!from && !(into && (whose || VOICE.test(voice.head)) && voice.kind !== 'sound') && !(whose && voice.kind !== 'sound')) return null
    const at = parsed.sounds.indexOf(voice.head)
    if (at >= 0) parsed.sounds.splice(at, 1)
    const v = c.reading.going ? `${teForm(c.plain)}いる` : c.plain
    const where = from ? `${from.text}から、` : into ? `${into.text}に、` : ''
    const spot = from ?? into
    if (src.isAvoided(`${where}${voice.text}が${v}`)) return null
    const owner = whose ? one({ ...voice, text: whose, head: whose, mods: [], mates: [], kind: 'who', motif: matchMotifs(whose).filter((x) => x.motif.kind === 'who').pop()?.motif }, null)[0] : undefined
    const late = (x: string) => (owner?.gone ? x.replace(owner.en, owner.en.replace(/^the /, 'the late ')) : x)
    const sound = late((voice.kind === 'sound' || /.の音$/.test(voice.head)) && !voice.en ? soundEn(voice) : nounEn(voice))
    const spotEn = spot ? nounEn(spot) : ''
    const named = `${voice.text}が`
    // 書いてある順番のまま。「歌声がホールに響く」「ラジオから、歌声が流れる」
    const ja = spot && spot.start > voice.start ? `${named}${where.replace(/、$/, '')}${v}` : `${where}${named}${v}`
    const many = sound.split(/ (?:of|that|from|where|left) /)[0].endsWith('s') && !sound.endsWith('chorus')
    const en = from ? `${sound} ${many ? 'drift' : 'drifts'} out of ${spotEn}` : into ? `${sound} ${many ? 'fill' : 'fills'} ${spotEn.replace(PREPOSED, '')}` : `${sound} ${many ? 'drift' : 'drifts'} through the air`
    const listener = c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)) ? resolve(c.args.find((a) => a.kind === 'who' && CASE.test(a.particle)) as Noun, null) : subject
    const ears = listener.filter((p) => p !== owner && !p.gone)
    const toward = spot ? `${spot.head}のほう` : '音のするほう'
    const place = placeOf(c, () => false) ?? (from ? placeFound(from) : null) ?? lastPlace
    lastPlace = place
    return {
      id: `${c.plain}@${c.verbAt}`, plain: c.plain, def: c.def, said: ja, ja, en, cast: [], to: null,
      thing: from && from.kind !== 'place' ? { ja: from.text, short: from.head, en: spotEn, motifs: from.motif ? [from.motif] : [] } : null,
      place, marker: c.marker, past: false, trigger: c.reading.form === 'cond', aside: false, where: '', when: laterOf(text, c),
      before: ears.length > 0 ? [{ ja: `はっとして、${toward}を見る`, en: `gives a start and turns toward ${spot ? spotEn.replace(PREPOSED, '') : 'the sound'}`, cast: ears }] : [],
      alts: [
        ...(from && from.kind !== 'place' ? [{ ja: `${from.text}に、光がゆっくり当たる`, en: `light slowly falls on ${spotEn}`, cast: [] }] : []),
        ...(ears.length > 0 ? [{ ja: '目を閉じて、じっと耳をすます', en: 'closes the eyes and listens closely', cast: ears }] : []),
        ...(owner?.gone && /(歌|声|鼻歌|メロディ)/.test(voice.head) ? [{ ja: '金色の光の中で、口ずさんでいる', en: 'hums softly in golden light, like a memory', cast: [owner] }] : []),
      ],
      after: ears.length > 0 ? [{ ja: '目を開けて、少しだけ笑う', en: 'opens the eyes with a small smile', cast: ears }] : [],
      score: (c.marker === 'chorus' ? 6 : 0) - (c.marker === 'end' ? 3 : 0) + (owner ? 2.5 : 0.8) + (owner?.gone ? 1.5 : 0) + (trigger ? 3 : 0) - events.length * 0.15, start: c.start, end: c.end,
    }
  }
  /** 「父のギターの音」。曲の音と同じ言い方でも、画面の中で鳴っているもの */
  function soundEn(n: Noun): string {
    const source = n.head.replace(/(の|が|と)?(歪み|音色|音|響き|メロディー?|旋律|伴奏|ソロ|リフ|フレーズ)$/, '')
    const x = wordEn(source)
    if (!x) return `“${n.text}”`
    const owner = n.mods.map((m) => wordEn(m.replace(/の$/, ''))).find(Boolean)
    return `the sound of ${owner ? `${owner}’s ${x.replace(/^the /, '')}` : x}`
  }

  /** 「人間になりたい」「空を飛ぶこと」。願いの中身を、英語でも残す */
  function contentEn(ja: string, form: 'to' | 'ing'): string {
    const inner = parseStory(ja.replace(/[「」]/g, ''))
    const c = inner.clauses[inner.clauses.length - 1]
    const target = c?.args.find((a) => a.particle === 'に')
    const say = (bare: string) => (form === 'to' ? `to ${bare}` : `${bare.replace(/^(\w+)/, (w) => (w === 'be' ? 'being' : /[^e]e$/.test(w) ? `${w.slice(0, -1)}ing` : /^(run|swim|sit|get|put|let|cut|win|stop)$/.test(w) ? `${w}${w.slice(-1)}ing` : `${w}ing`))}`)
    if (c && c.plain === 'なる' && target) return say(`become ${nounEn(target).replace(/^the (?=[aeiou])/, 'an ').replace(/^the /, 'a ')}`)
    const en = c && verbEn(c.plain, c.def)
    if (!c || !en) return `“${ja}”`
    const slots: Slots = {}
    for (const a of c.args) {
      const key = a.particle === 'を' ? 'o' : /^(に|へ|まで)$/.test(a.particle) ? 't' : a.particle === 'と' ? 'w' : a.particle === 'から' ? 'f' : null
      if (key) slots[key] = { ja: a.text, en: SELF.test(a.head) ? 'them' : nounEn(a), short: a.head }
    }
    return say(bareVerb(fillEn(en, slots, 'someone', false)).replace(/^are /, 'be '))
  }

  function eventOf(raw: Clause): StoryEvent | 'skip' | null {
    if (reasons.has(raw)) return 'skip'
    // 「彼女に渡すはずだった指輪」。渡してはいない。だれのための物かは、呼び名に残す
    const next0 = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
    if (raw.aside && raw.head && text.slice(raw.reading.end).startsWith('はずだった')) {
      const forWho = raw.args.find((a) => a.kind === 'who' && /^(に|と)$/.test(a.particle))
      const who = forWho && resolve(forWho, subject[0] ?? null)[0]
      if (who) lastOther = who
      if (!who || !next0?.args.includes(raw.head)) { unused.push(clearWords(text.slice(raw.start, raw.reading.end))); return 'skip' }
      const named: Noun = { ...raw.head, text: `${text.slice(forWho.start, raw.reading.end)}はずだった${raw.head.text}`, en: `${nounEn(raw.head)} meant for ${who.en}` }
      next0.args = next0.args.map((a) => (a === raw.head ? named : a))
      return 'skip'
    }
    // 「髪を結んでもらった日を思い出す」。どんな日かを、呼び名に残す
    if (raw.aside && raw.head && /^(日|夜|朝|夏|冬|春|秋|日々|頃|ころ)$/.test(raw.head.head) && next0?.args.includes(raw.head) && next0.def?.id === 'miss') {
      const from = Math.min(raw.verbAt, ...raw.args.filter((a) => !(a.kind === 'who' && CASE.test(a.particle))).map((a) => a.start))
      const ja = `${text.slice(from, raw.reading.end)}${raw.head.text}`
      if (ja.length <= 22) { next0.args = next0.args.map((a) => (a === raw.head ? { ...a, text: ja, en: `that ${{ 日: 'day', 夜: 'night', 朝: 'morning', 夏: 'summer', 冬: 'winter', 春: 'spring', 秋: 'autumn' }[a.head] ?? 'time'}` } : a)); return 'skip' }
    }
    let c = joined(raw)
    if (/^鳴り(や|止)む$/.test(c.plain) && c.args.some((a) => a.kind === 'who' && CASE.test(a.particle))) c = { ...c, plain: '演奏を終える', def: verbOf('演奏を終える') }
    // 「解散したバンドのボーカル」。解散したのはバンドで、ボーカルではない
    const band = c.aside && c.plain === '解散する' && c.head?.kind === 'who' && c.head.mods.includes('バンドの') ? resolve(c.head, null)[0] : undefined
    if (band && c.head) { band.ja = `解散した${c.head.text}`; band.en = `${band.en.replace(/^the band’s /, 'the ')} of a disbanded band`; return 'skip' }
    // 「だれも信じてくれない未来」。だれのことでもないので、画にできない
    if (c.aside && c.reading.neg && /(誰|だれ)(も|にも)/.test(text.slice(c.start, c.verbAt))) { unused.push(clearWords(text.slice(c.adverbs[0]?.at ?? c.start, c.reading.end))); return 'skip' }
    // 「夢の中でしか会えない」は、そこでなら会える
    if (c.reading.neg && /しか/.test(text.slice(c.start, c.verbAt))) c = { ...c, reading: { ...c.reading, neg: false }, raw: c.plain }
    // 「働く青年と、毎晩来る女性の物語」。来るのは女性だけで、青年といっしょに来るのではない
    const told = c.head && /(物語|話|ストーリー)$/.test(c.head.head) ? people.find((p) => c.head?.mods.some((m) => m === `${p.word}の`)) : undefined
    if (told) c = { ...c, args: c.args.filter((a) => !(a.kind === 'who' && a.particle === 'と' && a.comma)), head: { ...personNoun(told), start: c.head?.start ?? 0, end: c.head?.end ?? 0 } }
    // 「日記が出てきた」。出ていくのではなく、見つかる
    if (c.plain === '出る' && /^出て[きく]/.test(text.slice(c.verbAt))) c = { ...c, plain: '出てくる', def: verbOf('出てくる') }
    const things0 = c.args.find((a) => CASE.test(a.particle) && a.kind !== 'who')
    // 「雨が上がる」はやむこと、「幕が上がる」は上へあがること。人が登るのとは別の画
    if (/^(上がる|あがる)$/.test(c.plain) && things0) c = { ...c, def: verbOf(/^(雨|雪|嵐|夕立|吹雪)$/.test(things0.head) ? 'やむ' : '昇る') }
    // 「柵を越える」だけは、飛び越える。砂漠や海は、渡っていく
    if (/^(越える|こえる)$/.test(c.plain) && c.args.some((a) => /(柵|塀|壁|フェンス|垣根|水たまり|ハードル)$/.test(a.head))) c = { ...c, plain: '飛び越える', def: verbOf('飛び越える') }
    const like = c.plain.match(/^(.+)の(まね|真似)をする$/)?.[1]
    if (like && c.def) c = { ...c, def: { ...c.def, en: `imitates ${(wordEn(like) ?? `“${like}”`).replace(/^the (?=[aeiou])/, 'an ').replace(/^the /, 'a ')}` } }
    if (/^目(が|の)合う$/.test(c.plain)) c = { ...c, plain: '目を合わせる', raw: '目を合わせる', def: verbOf('目を合わせる') }
    // 「歯ブラシを取りに来る」「星を返しに行く」。取るだけでなく、そのために来ている
    const go = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
    if (c.def && c.reading.form === 'purpose' && c.reading.link === 'に' && go && go.verbAt === c.end && /^(行く|いく|来る|くる)$/.test(go.plain)) {
      const base = verbEn(c.plain, c.def) ?? c.def.en
      if (base) c = { ...c, plain: text.slice(c.verbAt, c.end) + go.plain, raw: text.slice(c.verbAt, c.end) + go.plain, def: { ...c.def, show: undefined, en: `${/来|く/.test(go.plain[0]) ? 'comes' : 'goes'} to ${bareVerb(base)}` } }
    }
    // 「ピアノを売る前の夜」。まだしていないこと
    if (/^前(の|に|、)/.test(text.slice(c.reading.end)) && c.reading.form === 'plain') { unused.push(`${clearWords(text.slice(Math.min(c.verbAt, ...c.args.filter((a) => a.kind !== 'who').map((a) => a.start)), c.reading.end))}前`); return 'skip' }
    // 「だれかに追いかけられる夢を、毎晩見る」。追いかけられているのは、夢の中
    const seen0 = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
    if (c.aside && c.head?.head === '夢' && seen0?.args.includes(c.head) && /^(見る|みる)$|夢を/.test(seen0.plain)) {
      const from = Math.min(c.verbAt, ...c.args.filter((a) => !(a.kind === 'who' && a.comma)).map((a) => a.start), ...c.adverbs.map((a) => a.at))
      const o = c.args.find((a) => a.particle === 'を')
      const unknown = c.args.find((a) => a.kind === 'who' && /^(に|から)$/.test(a.particle))
      const bad = c.reading.passive ? undergone(c.plain, verbEn(c.plain, c.def), { poss: 'their', by: unknown ? nounEn(unknown) : undefined, owned: o ? { en: nounEn(o) } : undefined, rest: () => '', react: false }) : null
      const named: Noun = { ...c.head, text: `${text.slice(from, c.reading.end)}夢`, en: `a dream of ${bad ? ingOf(bad.en) : contentEn(text.slice(from, c.reading.end), 'ing')}` }
      seen0.args = seen0.args.map((a) => (a === c.head ? named : a))
      return 'skip'
    }
    const { def, reading: r } = c
    // 「タクシー運転手が、街で泣いている女性を乗せる」。泣いているのは女性で、読点の前の人は、あとの動きの主語
    const outer = c.aside && c.head?.kind === 'who' && (!def?.rel || (/を/.test(c.plain) && /^(に|と|を)$/.test(c.head.particle))) ? c.args.find((a) => a.kind === 'who' && a.particle === 'が' && (a.comma
      // 「ライバルが倒れた少年に手を差し伸べる」。読点が無くても、倒れたのは少年
      || (!r.passive && !!def && !(verbEn(c.plain, def) ?? '{o').includes('{o') && c.head?.particle !== 'が' && c.head?.particle !== 'は' && !(parsed.clauses[parsed.clauses.indexOf(raw) + 1]?.args ?? []).some((x) => x.kind === 'who' && x !== c.head && CASE.test(x.particle))))) : undefined
    if (outer && !c.args.some((a) => a.particle === 'を')) {
      const kept0 = subject
      const e = eventOf({ ...raw, args: raw.args.filter((a) => a !== outer) })
      subject = resolve(outer, kept0[0] ?? null)
      held = subject
      if (e === null) return apart(raw)
      return e
    }
    // 「だれも来ないと思っていたのに、」。思っていただけで、そうなったとは書いていない
    const guessed = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
    if (r.neg && r.link === 'と' && guessed?.verbAt === c.end && /^(思う|思い込む|思いこむ|考える|信じる|信じ込む|あきらめる|覚悟する)$/.test(guessed.plain)) {
      const who = c.args.find((a) => a.kind === 'who' && CASE.test(a.particle))
      if (who && who.comma) subject = resolve(who, subject[0] ?? null)
      unused.push(clearWords(text.slice(Math.min(...c.args.filter((a) => a !== who || !who.comma).map((a) => a.start), ...c.adverbs.map((a) => a.at), c.verbAt), guessed.reading.end)))
      reasons.add(guessed)
      return 'skip'
    }
    // 「彼女はもう帰ってこない」。来ない人は、画面にいない。その人を待つ場所を見せる
    const away = r.neg && /^(来る|くる|帰る|戻る|もどる|帰ってくる|戻ってくる)$/.test(c.plain) && /(こない|来ない)$/.test(r.nai ?? '') ? c.args.find((a) => a.kind === 'who' && CASE.test(a.particle) && !SELF.test(a.head)) : undefined
    const gone0 = away ? resolve(away, null)[0] : undefined
    if (gone0) { lastOther = gone0; return bareEvent({ ...c, marker: c.marker }, `${gone0.short}は、${r.nai}`, `the place where ${gone0.en} would stand stays empty`, `${gone0.short}が${r.nai}`) }
    // 「だれも出ない」。主役がしないのではなく、だれもいない
    if (r.neg && !/^(いる|居る)$/.test(c.plain) && /(誰|だれ|ひとり|一人)も/.test(text.slice(c.start, c.verbAt)) && !c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)) && !c.aside) {
      const phone = /^(出る|答える)$/.test(c.plain) && events.slice(-2).some((e) => /電話/.test(e.plain + e.said))
      const v = verbEn(c.plain, def)?.replace(/\{[^}]*\}/g, '').trim()
      if (phone) return bareEvent(c, '電話に、だれも出ない', 'the phone keeps ringing and no one answers')
      return v ? bareEvent(c, `だれも${r.nai ?? c.raw}`, `no one ${v}`) : null
    }
    const heard0 = def?.id === 'sound' ? heardEvent(c) : null
    if (heard0) return heard0
    // 「空を飛ぶことを忘れた少女」「歌うことをあきらめた男」。飛んではいない。その人のことを言っているだけ
    const noted = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
    if (/^こと(を|が|に)$/.test(r.link) && noted?.verbAt === c.end) {
      if (noted.def && THINKS.test(noted.def.id) && !noted.aside) { thoughtFrom = c.args.filter((a) => a.kind !== 'who')[0]?.start ?? c.verbAt; const who = c.args.find((a) => a.kind === 'who' && CASE.test(a.particle) && !(noted.def?.id === 'pray' && a.particle === 'が' && !a.comma && subject.length > 0)); if (who) subject = resolve(who, subject[0] ?? null); return 'skip' }
      unused.push(clearWords(text.slice(Math.min(...c.args.filter((a) => !(a.kind === 'who' && a.comma)).map((a) => a.start), c.verbAt), noted.reading.end)))
      reasons.add(noted)
      return 'skip'
    }
    // 「ベースのうなりが心臓に響く」。音が主語の文は、音のこととして残す
    const heard = c.args.find((a) => a.kind === 'sound' && CASE.test(a.particle))
    if (heard && (!def || def.id === 'sound' || def.id === 'overflow')) {
      const at = parsed.sounds.indexOf(heard.head)
      const whole = clearWords(text.slice(heard.start, c.end))
      if (at >= 0) parsed.sounds[at] = whole
      else parsed.sounds.push(whole)
      return 'skip'
    }
    // 「助けに塔へ登る」「助けるために忍び込む」
    if (r.form === 'purpose' && /^(に|ため|ために)$/.test(r.link)) {
      const next = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
      const bareGo = next && /^(行く|いく|来る|くる)$/.test(next.plain) && !next.args.some((a) => a.start > c.verbAt)
      if (next && next.sentence === c.sentence && !bareGo) {
        const doer = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop()
        if (doer) subject = resolve(doer, subject[0] ?? null)
        const goal = c.args.filter((a) => a !== doer && !(topicOf(c) === a))
        const met = goal.find((a) => a.kind === 'who' && /^(を|に|と)$/.test(a.particle))
        if (met) lastOther = resolve(met, subject[0] ?? null)[0] ?? lastOther
        aim = `${goal.map((a) => `${a.text}${a.particle}`).join('')}${text.slice(c.verbAt, r.end)}、`
        return 'skip'
      }
    }
    // 「雨がやむように、てるてる坊主を作る」。やんでほしいだけで、まだやんでいない。できごとにすると、話が逆になる
    if (r.form === 'purpose' && r.link === 'ように' && !c.aside) {
      const next = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
      if (next && next.sentence === c.sentence && c.args.some((a) => a.particle === 'が') && next.args.some((a) => a.particle === 'が' && a.start > c.verbAt)) {
        aim = `${text.slice(Math.min(...c.args.map((a) => a.start)), r.end)}、`
        return 'skip'
      }
    }
    // 「触れると凍ってしまうので」。だれが触れて、だれが凍るのかは書いていない。取りちがえるより、使わない
    const then = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
    const nobody = (x: Clause) => !x.args.some((a) => CASE.test(a.particle))
    if (r.form === 'cond' && r.link === 'と' && then && then.sentence === c.sentence && /^(ので|から)$/.test(then.reading.link) && nobody(c) && nobody(then)) {
      reasons.add(then)
      unused.push(clearWords(text.slice(c.start, then.end)).replace(/^[、。\s]+|[、。\s]+$/g, ''))
      return 'skip'
    }
    if (reasons.has(raw)) return 'skip'
    // 「魔法が使えない魔女」。その人のことを言っているだけで、できごとではない
    const told0 = (): 'skip' => { if (!fromLyrics) unused.push(clearWords(text.slice(Math.min(c.verbAt, ...c.args.filter((a) => !(a.kind === 'who' && a.comma)).map((a) => a.start)), c.reading.end))); return 'skip' }
    if (c.aside && r.neg && c.head?.kind === 'who' && c.args.some((a) => a.kind !== 'who' && CASE.test(a.particle))) return told0()
    if (c.aside && /^(離婚する|再婚する|就職する|入院する|退院する)$/.test(c.plain)) return told0()
    // 「耳の聞こえない少女」
    if (c.aside && r.neg && !def?.rel && c.head?.kind === 'who') return told0()
    // 「歌詞は別れ、曲調は明るい」。曲のことを言っている文
    if (c.args.some((a) => /^(歌詞|曲調|メロディー?|テンポ|リズム|サウンド|アレンジ)$/.test(a.head) && /^(は|が|も)$/.test(a.particle))) return 'skip'
    // 「自分を覚えている少年」。その人の説明で、画面のできごとではない
    if (c.aside && (c.head?.kind === 'who' || /.からのもの/.test(c.head?.text ?? '')) && c.args.some((a) => SELF.test(a.head) && /^(を|の|に)$/.test(a.particle))) {
      // 「自分をいじめていた子」。だれのことかが分かるように、呼び名に残す
      const who = c.head?.kind === 'who' ? resolve(c.head, null)[0] : undefined
      if (who && c.head?.head === '子') { const from = c.args.find((a) => SELF.test(a.head))?.start ?? c.start; who.ja = text.slice(from, c.head.start + 1).slice(-14); who.short = 'その子' }
      return 'skip'
    }
    // 「夜が明けると、相手はもういない」。つぎのできごとの「いつ」として読む（laterOf）
    if (r.form === 'cond' && c.plain === '夜が明ける') return 'skip'
    // 「星が落ちてきそうな夜」。落ちてはいない
    if (/^(き|いき)?そうな/.test(text.slice(c.reading.end)) || (c.aside && text.slice(c.verbAt, c.reading.end).endsWith('そうな'))) return 'skip'
    // 「地球に残した娘の写真」。だれの物かの説明で、いま起きていることではない
    if (c.aside && /^(残す|宛てる|あてる)$/.test(c.plain) && c.head && c.head.kind !== 'who') return 'skip'
    // 「飛ぶように泳ぐ」。つぎの動きの、ようす
    if (r.link === 'ように' && parsed.clauses[parsed.clauses.indexOf(raw) + 1]?.verbAt === c.end) { whilst = { ja: `${c.args.filter((a) => a.kind !== 'who').map((a) => `${a.text}${a.particle}`).join('')}${c.plain}ように`, en: '' }; return 'skip' }
    // 「もう帰れないと知っている」。知っている中身なので、つぎの節といっしょに読む
    const after = parsed.clauses[parsed.clauses.indexOf(raw) + 1]
    if (r.form === 'cond' && r.link === 'と' && after?.verbAt === c.end && after.def && THINKS.test(after.def.id)) {
      // 「親友が夢をあきらめたと打ち明ける」。打ち明けているのも親友
      const teller = c.args.find((a) => a.kind === 'who' && CASE.test(a.particle) && (a.comma || a.particle === 'は' || /^(confess|say|shout|whisper|promise|talk|decide)$/.test(after.def?.id ?? '')))
      thoughtFrom = c.start
      if (teller) { subject = resolve(teller, subject[0] ?? null); thoughtFrom = Math.min(...c.args.filter((a) => a !== teller && a.start > teller.start).map((a) => a.start), c.verbAt) }
      return 'skip'
    }
    // 「助手席には、誰もいない」。人ではなく、空いている場所を見せる
    const seat = c.args.find((a) => (a.kind === 'place' || a.kind === 'prop' || a.kind === 'other') && /^(に|には|は)$/.test(a.particle))
    if (r.neg && c.plain === 'いる' && seat && /(誰|だれ|ひとり|一人)も/.test(text.slice(c.start, c.end))) {
      const en = nounEn(seat)
      return bareEvent(c, `${seat.text}には、誰もいない`, `${en.replace(PREPOSED, '')} is empty`)
    }
    // 「相手はもういない」。その人のいない場所を見せる
    const missing = r.neg && c.plain === 'いる' ? c.args.find((a) => a.kind === 'who' && /^(は|が|も)$/.test(a.particle) && !SELF.test(a.head)) : undefined
    const lostOne = missing ? resolve(missing, null)[0] : undefined
    if (lostOne) return bareEvent({ ...c, marker: c.marker ?? (c === parsed.clauses[parsed.clauses.length - 1] ? 'end' : null) }, `${lostOne.short}の姿は、もうない`, `the place where ${lostOne.en} was is empty`)
    // 「…歩いているのを見てしまう」。見ているのは、前の節のできごと
    if (def && /^(見る|見つける|見かける|目撃する|見つめる|眺める)$/.test(c.plain) && text.slice(0, c.verbAt).endsWith('のを') && !c.args.some((a) => a.particle === 'を')) {
      const seen = events[events.length - 1]
      const eye = seen && seen.cast.includes(lead) ? src.hero.source === 'fallback' ? src.hero : people.find((p) => !p.gone && !seen.cast.includes(p)) ?? src.hero : lead
      return seen ? plainEvent(c, def, 'それを見てしまう', { ja: 'その姿を、離れた所から見てしまう', en: 'sees them from a distance and stops' }, [eye]) : null
    }
    // 「大人になった子ども」。いつからそうなったかは映せないので、使っていないことを見せる
    if (c.aside && GROWN.test(c.plain)) {
      if (!c.args.some((a) => a.kind === 'who')) unused.push(clearWords(text.slice(c.start, c.reading.end)).replace(/^[、。\s]+/, ''))
      return 'skip'
    }
    // 「瓶に入った手紙」「海の底に沈んだ街」は、物のようすを言っているだけ
    const busy = c.head?.kind === 'time' && def && (def.rel || def.big || def.travel) && c.args.some((a) => a.kind === 'who' && CASE.test(a.particle))
    // 「会えない夜、」「眠れない夜、」。どんな夜かを言っていて、会えないことが見せ場の話ではない
    if (!fromLyrics && r.neg && c.head && /^(夜|日|朝|日々|夜中|季節|冬|夏|春|秋)$/.test(c.head.head) && c.args.length === 0 && text[c.head.end] === '、') return told0()
    if (c.aside && !busy && c.head && r.neg && c.head.kind !== 'who' && c.head.kind !== 'time' && !c.args.some((a) => a.kind === 'who')) return told0()
    if (c.aside && !busy && c.head && /^(prop|place|nature)$/.test(c.head.kind) && !/^(ある|いる|なる)$/.test(c.plain) && !(verbEn(c.plain, def) ?? '{o').includes('{o') && c.args.every((a) => a.kind !== 'who')) return told0()
    if (c.aside && !busy && c.head && c.head.kind !== 'who' && (!(verbEn(c.plain, def) ?? '').includes('{o') || c.head.kind === 'abstract' || c.head.kind === 'time' || /^(enter|hide|fall|climb|godown|swim|stop|move|vanish)$/.test(def?.id ?? ''))) return 'skip'
    if (c.aside && !c.head) return 'skip'
    // 「傘を持たずに走る」。走っているときの、ようす。「渡せずに帰る」は、できなかったことが見せ場なので入れない
    if (r.neg && def && !c.aside && r.nai === negative(c.plain) && /(ずに|ず|ないで)$/.test(c.raw) && after && after.sentence === c.sentence && !/、/.test(text.slice(c.verbAt, after.verbAt)) && !def.inner && !after.args.some((a) => CASE.test(a.particle) && a.start > c.verbAt)) {
      const doer = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop()
      if (doer) subject = resolve(doer, subject[0] ?? null)
      const o = c.args.find((a) => a.particle === 'を' || (a.particle === 'も' && a.kind !== 'who'))
      const without = ingOf(fillEn(verbEn(c.plain, def) ?? '', o ? { o: { ja: o.text, en: nounEn(o), short: o.head } } : {}, '', false))
      const wet = c.adverbs.map((a) => a.text).filter((a) => /^(雨|雪)の中$/.test(a)).map((a) => `${a}、`).join('')
      whilst = { ja: `${wet}${o ? `${o.text}${o.particle}` : ''}${c.raw}`, en: without ? `, without ${without}` : '' }
      return 'skip'
    }
    // 「約束を信じて駅で待つ」。信じているのは、待っているあいだのようす
    if (def && /^(believe|want)$/.test(def.id) && r.form === 'te' && !r.neg && !c.aside && after && after.sentence === c.sentence && after.def && !after.args.some((a) => CASE.test(a.particle) && a.start > c.verbAt)) {
      const doer = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop()
      if (doer) subject = resolve(doer, subject[0] ?? null)
      const o = c.args.find((a) => a.particle === 'を')
      whilst = { ja: `${o ? `${o.text}を` : ''}${c.raw}`, en: fillEn(verbEn(c.plain, def) ?? '', o ? { o: { ja: o.text, en: nounEn(o), short: o.head } } : {}, '', false) }
      return 'skip'
    }
    // 「名前を呼ばれて目を覚ます」。呼ばれたあとの動きが、すぐうしろに書いてある
    if (r.passive && r.form === 'te' && !r.neg && !/もら/.test(c.raw) && after && after.sentence === c.sentence && !c.aside && !after.args.some((a) => CASE.test(a.particle) && a.start > c.verbAt) && !/、/.test(text.slice(c.verbAt, after.verbAt))
      && !c.args.some((a) => a.kind === 'who' && /^(に|から)$/.test(a.particle) && !NOBODY.test(a.head)) && c.args.every((a) => a.kind === 'who' || a.kind === 'place' || a.kind === 'time' || a.particle === 'で')) {
      const doer = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop()
      if (doer) subject = resolve(doer, subject[0] ?? null)
      const caller = callerOf(c.plain, subject)
      const behind = c.adverbs.filter((a) => a.text.endsWith('から'))
      const unknown = c.args.find((a) => NOBODY.test(a.head))
      const line = undergone(c.plain, verbEn(c.plain, def), { poss: possOf(subject[0]), by: caller?.en ?? (unknown ? 'someone' : undefined), from: behind.length > 0 ? 'from behind' : '', rest: () => '', react: false })
      if (line && line.after && subject.length > 0) {
        lastPlace = placeOf(c, () => false) ?? lastPlace
        if (caller) lastOther = caller
        whilst = { ja: `${behind.map((a) => a.text).join('')}${unknown ? `${unknown.head}に` : caller ? `${caller.short}に` : ''}${teForm(passive(c.plain))}`, en: line.en }
        whilstBy = caller
        return 'skip'
      }
    }
    if (r.form === 'while' && def) {
      // 「ファンが泣きながら手を振る」。振るのもファン
      const doer = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop()
      if (doer) subject = resolve(doer, subject[0] ?? null)
      const o = c.args.find((a) => a.particle === 'を')
      // 「深夜のコンビニで、店員が鼻歌を歌いながら…」。場所は、つぎの動きにもかかる
      lastPlace = placeOf(c, (n) => n === o) ?? lastPlace
      whilst = { ja: `${c.args.filter((a) => a.particle === 'を').map((a) => `${a.text}を`).join('')}${c.raw}`, en: fillEn(verbEn(c.plain, def) ?? '', o ? { o: { ja: o.text, en: nounEn(o), short: o.head } } : {}, '', false) }
      return 'skip'
    }
    // 「ボーカルがいなくなったバンド」。いなくなったのは別の人
    if (GONE_VERB.test(c.plain) && c.head && c.head.kind === 'who' && c.args.some((a) => a.kind === 'who' && a.particle === 'が' && !a.comma)) return told0()
    if (GONE_VERB.test(c.plain) && c.head) return 'skip'
    // 「…を思う歌」「元気が出る応援歌」。曲を言っているだけのもの
    if (c.head?.kind === 'song' && !(def && /(話|物語|ストーリー)$/.test(c.head.head)) && !c.args.some((a) => a.kind === 'who' || a.kind === 'prop' || a.kind === 'place' || a.kind === 'nature')) return 'skip'
    if (c.plain === 'なる' && !c.args.some((a) => a.particle === 'に' && a.kind !== 'time' && a.kind !== 'place')) return 'skip'
    // 「お別れを言いに行く」の「行く」は、前の動きに入っている
    if (/^(行く|いく|来る|くる)$/.test(c.plain) && c.args.every((a) => a.kind === 'who' && CASE.test(a.particle)) && parsed.clauses[parsed.clauses.indexOf(raw) - 1]?.reading.form === 'purpose' && events.length > 0) return 'skip'
    // 「歌手になりたかった」「もう一度会いたい」。まだ起きていないので、願っている姿で見せる
    if (r.form === 'wish' && !fromLyrics) return wishEvent(c)
    if (/^(なる|する|ある|いる)$/.test(c.plain) && !(def && c.args.some((a) => a.particle === 'が' && a.kind !== 'abstract' && a.kind !== 'other'))) {
      return c.plain === 'なる' && c.args.some((a) => a.particle === 'に' && (a.kind === 'who' || (a.motif && a.kind !== 'time' && a.kind !== 'place'))) ? toEvent(c, def) : c.args.length === 0 ? 'skip' : null
    }
    // 「友達ができる」は、出会うこと
    if (c.plain === 'できる') {
      const met = c.args.find((a) => a.kind === 'who' && CASE.test(a.particle))
      if (!met || r.neg) return null
      return toEvent({ ...c, plain: '出会う', args: [...c.args.filter((a) => a !== met), { ...met, mods: met.mods.filter((m) => !/^(はじめて|初めて)の$/.test(m)), particle: 'と' }], adverbs: met.mods.some((m) => /^(はじめて|初めて)の$/.test(m)) ? [...c.adverbs, { text: 'はじめて', at: met.start }] : c.adverbs }, verbOf('出会う'))
    }
    if (r.form === 'wish' || (r.form === 'order' && !fromLyrics)) return null
    // 「何も起きない」。だれの何のことか書いていない否定は、画にできない
    if (r.neg && /^(起きる|ある|いる|変わる|なる|始まる|終わる)$/.test(c.plain) && !c.args.some((a) => a.kind === 'who')) return null
    // 「追われる運び屋」。だれに、が無い受け身は、その人の身の上
    // 「財布を盗まれた青年」。何をされたかまで書いてあれば、その場面として見せる
    if (r.passive && c.aside && !c.args.some((a) => a.kind === 'who' && /^(に|から)$/.test(a.particle)) && !(c.head?.kind === 'who' && def && c.args.some((a) => a.particle === 'を'))) return told0()
    // 「バンドをやる」だけでは、どんな画か決められない。「弟にお菓子をやる」は、あげること
    if (c.plain === 'やる') return c.args.some((a) => a.kind === 'who' && a.particle === 'に') ? toEvent({ ...c, plain: 'あげる' }, verbOf('あげる')) : null
    if (!def && c.plain.length <= 1) return null
    return toEvent(c, def)
  }

  /** 「少年は、ヒーローになりたかった」。だれの願いかが書いてあるときだけ、画にする */
  function wishEvent(c: Clause): StoryEvent | null {
    const who = c.args.find((a) => a.kind === 'who' && CASE.test(a.particle))
    // 「猫になりたい」。だれの願いか書いていなければ、歌う人の願い。「会いたい」だけのときは、相手も分からないので使わない
    const first = c.args[0]
    // 「カフェで流したい曲」「みんなで歌いたい」。曲をどう使いたいか、という作る人の希望
    if (!who && (c.head?.kind === 'song' || /^(流す|かける|聴く|聞く|聞かせる|作る|歌う|踊る|届ける|贈る|使う|合う)$/.test(c.plain))) return null
    if (!(who ?? first) || c.aside || !/(たい|たかった|たくて)$/.test(c.raw)) return null
    const cast = who ? resolve(who, subject[0] ?? null) : subject
    subject = cast
    const what = text.slice(who ? who.end : (first as Noun).start, c.reading.end).replace(/^[、\s]+/, '').replace(/(たかった|たくて)$/, 'たい')
    if (what.length > 22 || /、/.test(what)) return null
    const old = c.raw.endsWith('たかった')
    const en = `closes the eyes, wishing ${contentEn(what, 'to')}`
    const e = plainEvent(c, verbOf('願う') as VerbDef, `${what}と願う`, { ja: `「${what}」と願って、目を閉じる`, en }, cast)
    return e ? { ...e, past: old } : null
  }

  /** 呼ばれたあと。そこにだれがいたのかを見せる */
  function afterCall(caller: CastMember | null, cast: CastMember[]): StoryCut[] {
    if (!caller || cast.length === 0) return []
    return [{ ja: `${cast[0].short}のすぐうしろに立っている`, en: `stands right behind ${cast[0].en}, looking back at ${cast[0].plural ? 'them' : possOf(cast[0]) === 'his' ? 'him' : possOf(cast[0]) === 'her' ? 'her' : 'them'}`, cast: [caller], also: [cast[0]] }]
  }

  /** 名前を呼ぶ・肩をたたくなど、あたたかい動きをした人。ほかに出てくる人が1人だけのときに限る */
  function callerOf(plain: string, actors: CastMember[]): CastMember | null {
    const near = new Set([lastOther, ...people].filter((x): x is CastMember => x !== null && !x.gone && !x.plural && !x.double && !actors.includes(x)))
    return WARM.test(plain) && near.size === 1 ? [...near][0] : null
  }

  /** 節のうしろについた人（「気づく少女」） */
  function head0(c: Clause): CastMember[] | null {
    return c.head?.kind === 'who' ? resolve(c.head, subject[0] ?? null) : null
  }

  /** 人の出てこない、景色だけのできごと */
  function bareEvent(c: Clause, ja: string, en: string, said = ja): StoryEvent | null {
    if (src.isAvoided(ja)) return null
    return {
      id: `${c.plain}@${c.verbAt}`, plain: c.plain, said, ja, en, cast: [], to: null, thing: null, place: lastPlace, marker: c.marker, past: false, trigger: false,
      aside: c.aside, where: '', when: laterOf(text, c), before: [], alts: [], after: [], score: -1 - events.length * 0.15, start: c.start, end: c.end,
    }
  }

  /** 助詞ごとの読み分けがいらない、心の中のできごと */
  function plainEvent(c: Clause, def: VerbDef, said: string, show: Line, cast: CastMember[]): StoryEvent | null {
    if (cast.length === 0 || src.isAvoided(said)) return null
    const own = (list: VerbCut[]): StoryCut[] => list.filter((x) => x.role === 'A' && !/\{/.test(x.ja)).map((x) => ({ ja: x.ja, en: x.en, cast }))
    return {
      id: `${c.plain}@${c.verbAt}`, plain: c.plain, def, said, ja: show.ja, en: show.en, cast, to: null, thing: null, place: lastPlace, marker: c.marker,
      past: false, trigger: false, aside: c.aside, where: '', when: '', before: own(def.before), alts: own(def.alts), after: own(def.after),
      score: (c.marker === 'chorus' ? 6 : 0) - (c.marker === 'end' ? 3 : 0) - 3 - events.length * 0.15, start: c.verbAt, end: c.end,
    }
  }

  /** 同じ動詞でも、相手が物か、形の無いものかで、画が変わるもの */
  function fitting(c: Clause, def: VerbDef | undefined): VerbDef | undefined {
    const o = c.args.find((a) => a.particle === 'を')
    const thing = c.args.find((a) => CASE.test(a.particle) && a.kind !== 'who')
    // 「名前を忘れる」「君を忘れる」。物をなくしたのではなく、思い出せない
    if (/^(なくす|失う|失くす|無くす|うしなう)$/.test(c.plain) && o && /^(記憶|言葉)$/.test(o.head)) return verbOf('思い出せない')
    if (c.plain === '覚える' && c.reading.going) return verbOf('覚えている')
    // 「嘘に気づいていた」。いま気づいたのではなく、もう知っている
    if (/^(気づく|気付く|知る)$/.test(c.plain) && c.reading.going) { const known = def; return known && { ...known, id: 'know', en: c.args.some((a) => a.kind !== 'who' && a.particle === 'に') ? 'already knows about {t}' : 'already knows {o|the truth}', show: undefined, inner: false, state: true } }
    if (/^(忘れる|忘れてしまう)$/.test(c.plain) && !c.reading.neg && o && (o.kind === 'who' || /^(名前|顔|言葉|約束|記憶|思い出|想い出|夢|歌|曲|メロディー?|声|こと|味|匂い|におい|香り|日々|笑い方|泣き方|歌い方|弾き方|飛び方|踊り方|道|帰り道|誕生日|理由|意味)$/.test(o.head))) return verbOf('思い出せない')
    // 「迷子を家まで送る」。物をわたすのではなく、いっしょに歩いて連れていく
    const lastMet = events.slice(-2).reverse().find((e) => e.to && !e.to.gone && !e.aside)?.to
    if (/^(送る|届ける|とどける)$/.test(c.plain) && !c.reading.passive && (o?.kind === 'who' || (!o && lastMet && c.args.some((a) => a.particle === 'まで')))) return verbOf('送り届ける')
    // 「犬は、消防士の家族になる」。姿が変わるのではなく、いっしょに暮らしはじめる
    if (c.plain === 'なる' && !c.reading.neg && c.args.some((a) => a.particle === 'に' && /(家族|一員|仲間)$/.test(a.text))) return verbOf('仲間になる')
    if (/^(かかる|掛かる)$/.test(c.plain) && c.args.some((a) => a.particle === 'に' && /(わな|罠)$/.test(a.head))) return verbOf('わなにかかる')
    // 「朝日が差す」。傘をさすのではない
    if (/^(差す|さす)$/.test(c.plain) && thing && /(日|光|陽|明かり|夕日|朝日|月)$/.test(thing.head)) return verbOf('差しこむ')
    // 「雪が降りはじめる」。階段を降りるのではなく、空から降ってくる
    if (/^(降りる|おりる)$/.test(c.plain) && thing && /(雨|雪|あられ|ひょう|みぞれ|雹|灰|花びら|桜|星|羽|羽根|光|霧雨)$/.test(thing.head)) { c.plain = '降る'; return verbOf('降る') }
    // 「二人のあいだで揺れる少年」。体ではなく、心が決まらずにいる
    if (/^(揺れる|ゆれる)$/.test(c.plain) && !thing && (c.head?.kind === 'who' || c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)))) { c.plain = '心が揺れる'; return verbOf('心が揺れる') }
    // 「妹をさらわれた兄」。波がさらうのとは別の画
    if (/^(さらう|攫う)$/.test(c.plain) && (o?.kind === 'who' || c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)))) { c.plain = '連れ去る'; return verbOf('連れ去る') }
    // 「湖がとける」「雪がとける」。消えてなくなるのではなく、とけて春になる
    if (/^(溶ける|とける)$/.test(c.plain) && thing && /(雪|氷|湖|川|つらら)$/.test(thing.head)) return verbOf('解ける')
    return def
  }

  function toEvent(c0: Clause, def0: VerbDef | undefined): StoryEvent | null {
    const c = { ...c0 }
    const def = fitting(c, def0)
    const { reading: r } = c
    let args = [...c.args]
    // 「少女が下駄を落とす。それを拾った少年と…」。拾われたのは下駄で、少年ではない
    const itAt = text.slice(0, c.verbAt).match(/(それ|これ)を[^。、！？!?\n「」を]{0,12}$/)?.index
    const itWas = c.head?.kind === 'who' && itAt !== undefined && !/を/.test(c.plain) && !args.some((a) => a.particle === 'を') && !parsed.clauses.some((x) => x.verbAt > itAt && x.verbAt < c.verbAt)
      ? events.slice().reverse().find((e) => e.thing && !e.def?.sight)?.thing : undefined
    if (itWas && itAt !== undefined) args = args.filter((a) => !(a.kind === 'who' && CASE.test(a.particle)))
    if (itWas && itAt !== undefined) args.push({ text: itWas.short, head: itWas.short, mods: [], kind: 'prop', motif: itWas.motifs[0], start: itAt, end: itAt + 3, particle: 'を', comma: false, mates: [], en: itWas.en })
    const whoArgs = args.filter((a) => a.kind === 'who')
    let subj = itWas && c.head ? c.head : whoArgs.filter((a) => CASE.test(a.particle)).pop()
    const things = args.find((a) => CASE.test(a.particle) && ['prop', 'nature', 'place', 'time', 'sound', 'other'].includes(a.kind) && !(a.kind === 'time' && a.particle === 'は'))
    // 「自分のおうちがいちばんだと気づく」。気づいた中身が、まるごと入っている文
    const from = thoughtFrom >= 0 ? thoughtFrom : things && def && THINKS.test(def.id) ? things.start : -1
    thoughtFrom = -1
    const own0 = subj && from >= 0 && from > subj.start && /こと[をがに]$/.test(text.slice(from, c.verbAt)) ? resolve(subj, subject[0] ?? null) : null
    if (own0) subject = own0
    const thought = from >= 0 && (!subj || own0) ? text.slice(from, c.verbAt).replace(/[、\s]+$/, '') : ''
    if (thought && def) {
      const doers = own0 ?? head0(c) ?? subject
      const v = verbJa(c)
      const say = `${thought}${v}`
      // 「空を飛ぶことを夢見る」。何を夢見ているのかを、英語でも残す
      // 「流れ星に、妹が元気になることを願う」。願う人と、願いの中の人は別
      const wish = def.id === 'pray' ? thought.match(/^(?:([^、]{1,8})に、)?([^、]{1,10}?)が(.+?)(?:こと|よう)[をに]$/) : null
      const whose = wish ? wordEn(wish[2]) ?? (() => { const n = parseStory(`${wish[2]}が歩く`).clauses[0]?.args.find((a) => a.kind === 'who'); return n ? nounEn(n) : undefined })() : undefined
      if (wish && whose) {
        const on = wish[1] ? ` on ${wordEn(wish[1]) ?? `“${wish[1]}”`}` : ''
        const hope = /元気に(なる|なり)|治る|なおる|よくなる|良くなる/.test(wish[3]) ? 'to get well' : contentEn(wish[3], 'to')
        const asker = parsed.clauses.flatMap((x) => x.args).find((a) => a.kind === 'who' && CASE.test(a.particle) && a.start < from && a.start >= (text.lastIndexOf('。', from) + 1))
        const who = asker ? resolve(asker, subject[0] ?? null) : subject
        subject = who
        return plainEvent(c, def, say, { ja: `${thought}${teForm(c.plain)}、目を閉じる`, en: `closes the eyes and makes a wish${on} for ${whose} ${hope}` }, who)
      }
      const about = /こと[をがに]$/.test(thought) ? contentEn(thought.replace(/こと[をがに]$/, ''), 'ing') : ''
      const show = about && def.id === 'realize' ? { ja: `${thought}${teForm(c.plain)}、動きを止める`, en: `goes still, suddenly aware of ${about}` } : about ? { ja: `${thought}${teForm(c.plain)}、遠くを見る`, en: `gazes into the distance, ${def.id === 'dream' ? 'dreaming of' : def.id === 'want' ? 'longing for the chance of' : 'thinking of'} ${about}` } : def.show && !def.show.ja.includes('{') ? def.show : { ja: say, en: fillEn(verbEn(c.plain, def) ?? 'stops and thinks', {}, '', false) }
      return plainEvent(c, def, say, show, doers)
    }
    // 「男性が、…のぞくと、街が見える」。見えるのは街
    if (things && def?.sight) subj = undefined
    const thingSubj = subj ? undefined : things
    // 「初雪を見上げる女性」の女性は、する人。「拾ったスノードーム」は、される物
    let head = c.head
    // 「別れた恋人との冬の思い出」。別れたのは恋人
    const inner = head && head.kind !== 'who' ? people.find((x) => head?.mods.some((m) => m.replace(/(との|への|の)$/, '') === x.word)) : undefined
    if (head && inner && def?.rel) head = { ...personNoun(inner), particle: 'と' }
    // 「歌っていたミュージシャンのまわりに」。歌っていたのは、まわりではなくミュージシャン
    else if (head && inner && /^(まわり|周り|そば|もと|隣|となり)$/.test(head.head)) head = { ...personNoun(inner), particle: '' }
    const other = head?.kind === 'who' && def && MEANS_OTHER.has(def.id) && !COMES_FOR.test(c.plain) && !whoArgs.some((a) => /^(を|に|と)$/.test(a.particle)) && (!(c.head === head && CASE.test(head.particle || 'が')) || (def.id === 'part' && c.aside && resolve(head, null)[0] !== lead))
    if (head?.kind === 'who' && other) args.push({ ...head, particle: /^(part|meet|reunite|promise|talk|quarrel|makeup|passby)$/.test(def?.id ?? '') ? 'と' : /^(call)$/.test(def?.id ?? '') ? 'に' : 'を' })
    else if (head?.kind === 'who' && !subj && !thingSubj) subj = head
    else if (head?.kind === 'who' && subj && !args.some((a) => a.particle === 'を')) args.push({ ...head, particle: 'を' })
    else if (head && head.kind !== 'who' && head.kind !== 'song' && head.kind !== 'place' && head.kind !== 'time' && head.kind !== 'abstract' && !args.some((a) => a.particle === 'を') && !def?.sight) args.push({ ...head, particle: 'を' })
    if (thingSubj?.kind === 'sound') return null

    const adverbs = c.adverbs.map((a) => a.text)
    let actors: CastMember[] = subj ? resolve(subj, subject[0] ?? null) : []
    const together = (c.plain.endsWith('合う') && !whoArgs.some((a) => /^(と|を|に)$/.test(a.particle))) || adverbs.some((a) => /^(二人|ふたり|2人|２人)|^(いっしょに|一緒に|互いに|お互いに|向かい合って)$/.test(a)) || (subj ? PAIR.test(subj.head) : false)
    if (actors.length === 0 && !thingSubj) actors = subject
    // 「三人で空を飛ぶ」。前に出てきた人を、その人数だけ入れる
    const crowd = adverbs.map((a) => a.match(/^([三四五六七八九3-9３-９])人/)?.[1]).find(Boolean)
    if (crowd && !thingSubj) {
      const size = '三四五六七八九'.includes(crowd) ? '三四五六七八九'.indexOf(crowd) + 3 : Number(crowd.normalize('NFKC'))
      const alive = people.filter((p) => !p.gone && !p.plural && !becomes.has(p))
      if (alive.length === size) actors = alive
    }
    // 「傘を差し出して仲直りする」。ひとりではできないことなので、すぐ前の相手を入れる
    if (def && /^(makeup|kiss|befriend|backtoback)$/.test(def.id) && actors.length === 1 && !actors[0].plural && !given0(args, subj)) {
      const prev = events[events.length - 1]
      const mate = prev && (prev.cast[0] === actors[0] ? prev.to ?? prev.cast[1] : prev.to === actors[0] ? prev.cast[0] : undefined) || (people.filter((p) => !p.gone).length === 2 ? people.find((p) => !p.gone && p !== actors[0]) : undefined)
      if (mate && !mate.gone) actors = [actors[0], mate]
    }
    // 「彼が…すると、はじめて笑う」
    if (r.form === 'cond' && subj && subj.particle === 'が' && !c.aside && subject.length > 0 && !subject.includes(actors[0]) && events.some((e) => e.cast.includes(subject[0]))) back = subject
    if (together && actors.length < 2 && !actors.some((a) => a.plural)) {
      const mates = people.filter((p) => !p.gone && p !== actors[0])
      // 「昔の恋人が現れて、二人で踊る」。いま現れた人と踊る
      const recent = events[events.length - 1]
      const came = recent && /^(現れる|あらわれる|来る|くる|やってくる|帰る|戻る|もどる|出会う|再会する|見つける)$/.test(recent.plain) ? [...recent.cast, ...(recent.to ? [recent.to] : [])].find((p) => mates.includes(p)) : undefined
      if (mates.length > 0) actors = [actors[0] ?? lead, came ?? mates[0]]
    }
    if (adverbs.some((a) => /^(ひとり|一人)/.test(a)) && actors.length > 1) actors = actors.slice(0, 1)
    if (def?.id === 'gather' && actors.length === 1 && !actors[0].plural && !actors[0].gone && !args.some((a) => a.particle === 'と')) { actors[0].plural = true; actors[0].en = actors[0].en.startsWith('the group of') ? actors[0].en : `the group of ${plural(actors[0].en)}` }
    carry = actors

    // --- 受け身。「怪盗が、探偵に追われる」は「探偵が、怪盗を追う」 ---
    let given = args.filter((a) => a !== subj && !(subj && a.start === subj.start && a.end === subj.end))
    // 「友達に背中を押される」。押すのは友達、押される背中はその人のもの
    if (c.plain === '背中を押す' && r.passive && actors[0]) { const pusher = given.find((a) => a.kind === 'who' && /^(に|から)$/.test(a.particle)); if (pusher) { const who = resolve(pusher, actors[0])[0]; const e = plainEvent(c, def as VerbDef, `${actors[0].short}の背中を押す`, { ja: `${actors[0].short}の背中を、そっと押す`, en: `gives ${actors[0].en} a gentle push on the back` }, [who]); carry = actors; return e && { ...e, to: actors[0], also: [actors[0]], score: e.score + 3 } } }
    const by = r.passive && !r.neg && (!/を/.test(c.plain) || c.plain.endsWith('をかける')) ? given.find((a) => a.kind === 'who' && /^(に|から)$/.test(a.particle) && !NOBODY.test(a.head)) : undefined
    // だれがしたかを書いていない受け身。されたほうの人を、そのまま画面に出す
    const suffered = r.passive && !r.neg && !by && !c.plain.endsWith('れる') && !(CAN_DO.test(c.plain) && !/もら/.test(c.raw))
    if (by) {
      const done = actors
      actors = resolve(by, done[0] ?? null)
      given = given.filter((a) => a !== by)
      if (done[0]) {
        const taken = given.findIndex((a) => a.particle === 'を' && a.kind !== 'who')
        const handed = /^(渡す|手渡す|差し出す|さし出す|差し伸べる|贈る|届ける|教える|見せる|聞かせる|返す|送る|貸す|告げる|伝える)$/.test(c.plain)
        // 「財布を盗まれる」は、その人から盗む。「頭をなでられる」は、その人の頭をなでる
        if (taken >= 0 && def?.id !== 'steal' && !handed) given[taken] = { ...given[taken], text: `${done[0].short}の${given[taken].text}`, mods: [`${done[0].short}の`, ...given[taken].mods] }
        else given.push({ ...personNoun(done[0]), start: c.verbAt - 0.5, particle: handed ? 'に' : taken >= 0 ? 'から' : /(つく|かける|会う|なる|キスする|キスをする|触れる|ふれる)$/.test(c.plain) && !/追いかける|見かける/.test(c.plain) ? 'に' : 'を' })
      }
    }

    // --- 助詞ごとに分ける ---
    const slots: Slots = {}
    const phrase: { at: number; text: string }[] = []
    let to: CastMember | null = null
    let thing: Thing | null = null
    /** 「日々を抱きしめる」のように、形の無いものを相手にしていて、そのままでは撮れない */
    let vague = false
    /** 「〜で」の、使う物 */
    const withs: Noun[] = []
    let role = ''
    let sake = ''
    let instead = ''
    let secret = false
    let shape = ''
    let until = ''
    let onDay = ''
    let how = ''
    /** 「思いを風にのせて」の思い。助詞のほうに入れ終わった物 */
    let loaded: Noun | undefined
    let extra: Thing | null = null
    /** 文に入れ終わった「〜で」。場所のほうには、もう出さない */
    const withs0: Noun[] = []
    /** 「夜の高速道路を、車を走らせる」。「を」が2つあるときの、場所のほう。通っていく道 */
    const passing = given.find((n) => n.kind === 'place' && n.particle === 'を' && (/を/.test(c.plain) || given.some((x) => x !== n && x.particle === 'を' && x.start > n.start)))
    const isObject = (n: Noun) => /^を$/.test(n.particle) && n !== passing && !((def?.path || /^(flee|run|walk|fly|ride|climb|cross|journey|swim|godown)$/.test(def?.id ?? '')) && n.kind === 'place')
    const setSlot = (n: Noun) => {
      const p = n.particle
      const key = p === 'を' || p === 'だけを' || (p === 'も' && !def?.sight) ? 'o' : /^(に|へ|まで)$/.test(p) ? 't' : p === 'と' ? 'w' : p === 'から' ? 'f' : null
      if (!key) return
      let ja = n.text
      let en = nounEn(n)
      // 「祖母から届いた手紙」。だれから来た物かは、話のいちばん大事なところ。落とさない
      const came = n.kind === 'prop' ? parsed.clauses.find((x) => x.aside && x.head?.start === n.start && /^(届く|もらう|くれる|残す|のこす|遺す|書く|編む|送る|預かる|借りる)$/.test(x.plain) && x.reading.form === 'past') : undefined
      const giver = came?.args.find((a) => a.kind === 'who' && /^(が|の|から|に)$/.test(a.particle))
      const from = giver && !SELF.test(giver.head) ? one(giver, null)[0] : undefined
      if (came && giver && from && !actors.includes(from) && !ja.includes(from.short)) {
        ja = `${from.short}${giver.particle === 'の' ? 'が' : giver.particle}${came.raw}${ja}`
        en = `${en} from ${from.en}`
      }
      if (n.kind === 'who') {
        const whos = resolve(n, actors[0] ?? null).filter((x) => !actors.includes(x))
        if (whos.length === 0 && SELF.test(n.head)) { ja = n.text; en = /鏡/.test(n.text) ? 'their own reflection' : 'themselves' } else if (whos.length === 0) return
        else {
          ja = def?.id === 'want' || def?.id === 'joinin' ? n.text : whos.map((w) => w.short).join('と')
          en = whos.map((w) => w.en).join(' and ')
          // 「青虫が蝶になる」の蝶は、同じ者のあとの姿。相手ではない
          if (def?.id === 'transform' || TURNS.test(c.plain)) { becomes.add(whos[0]); en = en.replace(/^the (?=[aeiou])/, 'an ').replace(/^the /, 'a ') }
          else { to ??= whos[0]; lastOther = whos[0] }
        }
      } else {
        // 「飼い主の帰りを待つ」「母の手をにぎる」の、飼い主や母
        const owner = n.mods.map((m) => m.replace(/の$/, '')).map((m) => people.find((x) => x.short === m || x.word === m)).find(Boolean)
        if (owner && !actors.includes(owner)) to ??= owner
        if (n.head === '帰り' && owner) en = `${owner.en} to come home`
        if ((key === 'o' || (key === 't' && !thing)) && n.kind !== 'abstract' && n.kind !== 'time' && n.kind !== 'sound' && !SHAPELESS.test(n.head) && (n.kind !== 'place' || key === 'o')) {
          thing = { ja, short: n.head, en, motifs: n.motif ? [n.motif] : [] }
        }
        const pro = n.mods.find((m) => /^(彼|彼女|相手)の$/.test(m))
        if (pro) to ??= lastOther
      }
      // 「締め切りの朝に」「最後の日に」。どんな日だったかは、落とさない
      if (n.kind === 'time' && key === 't') { if (p === 'に' && n.mods.length > 0 && !n.comma) { phrase.push({ at: n.start, text: `${n.text}に` }); if (!/[ぁ-んァ-ヶ一-龯]/.test(en)) onDay = en } return }
      if (p === 'まで' && /^(始発|朝|夜明け|最後|閉店|終電)$/.test(n.head)) { until = nounEn(n).replace(/^the morning$/, 'morning'); phrase.push({ at: n.start, text: `${n.text}まで` }); return }
      // 「帰り道に手をつなぐ」の帰り道は、いる場所
      if (n.kind === 'place' && p === 'に' && def?.rel) return
      if (n.kind === 'abstract' && key === 'o' && !def?.inner && def?.id !== 'teach' && c.plain !== 'ぶつける') vague = true
      slots[key] ??= { ja, en, short: n.kind === 'who' ? ja : n.head, ...(p === 'まで' ? { upTo: true } : {}) }
      phrase.push({ at: n.start, text: `${ja}${n.toward ? 'に向かって' : p}` })
      if (n.toward && !def?.en.includes('{t')) how = `${how}, facing ${en}`
    }
    // 「母の名前を呼ぶ」「父の手をにぎる」の相手
    const owned = c.owner ? one(c.owner, actors[0] ?? null)[0] : undefined
    if (owned && !actors.includes(owned)) { to = owned; lastOther = owned; slots.t = { ja: owned.short, en: owned.en, short: owned.short } }
    for (const n of given) {
      // 「祖父のカメラで、町を撮る」。読点があっても、使う道具
      const gear = n.kind === 'prop' && /(カメラ|ギター|ピアノ|刀|剣|ペン|筆|クレヨン|電話|望遠鏡|ほうき|マイク|フィルム|糸|鍵)$/.test(n.head)
      if (n.comma && /^(で|では)$/.test(n.particle) && !gear) continue
      if (n === passing) { phrase.push({ at: n.start, text: `${n.text}を${n.comma ? '、' : ''}` }); how = `${how} ${/(道|道路|通り|坂|街道|並木|岸|線路|廊下)$/.test(n.head) ? 'along' : /(海|砂漠|橋|空|草原|雪原)$/.test(n.head) ? 'across' : 'through'} ${nounEn(n).replace(PREPOSED, '')}`; continue }
      // 「宝石をめぐって」「花束を手に」。動きに付く、2つ以上の言葉でできた助詞
      if (n.bond) {
        const whos = n.kind === 'who' ? resolve(n, actors[0] ?? null).filter((x) => !actors.includes(x)) : []
        const carried = /のせて|乗せて|載せて/.test(n.particle) ? given.find((x) => x !== n && x.particle === 'を' && x.end === n.start) : undefined
        if (carried) loaded = carried
        phrase.push({ at: n.start, text: `${carried ? `${carried.text}を` : ''}${whos.map((w) => w.short).join('と') || n.text}${n.particle}` })
        const x = whos.length > 0 ? whos.map((w) => w.en).join(' and ') : nounEn(n)
        const risk = n.particle === 'をかけて' && STAKE_EN[n.head]
        const sent = carried && !slots.o && (verbEn(c.plain, def) ?? '').includes('{o') && !(n.kind === 'prop' && FLUNG.test(c.plain))
        if (sent && carried) slots.o = { ja: carried.text, en: nounEn(carried).replace(/^the /, 'their '), short: carried.head }
        how = `${how}${risk ? risk : sent ? `, carried on ${x}` : carried ? `, ${slots.o?.en === x || (n.kind === 'prop' && FLUNG.test(c.plain)) ? 'carrying' : `letting ${x} carry`} ${nounEn(carried).replace(/^the /, 'their ')}` : n.bond.replace('{x}', x)}`
        if (whos[0]) { to ??= whos[0]; lastOther = whos[0] }
        else if (n.kind === 'prop' && !SHAPELESS.test(n.head)) extra ??= { ja: n.text, short: n.head, en: nounEn(n), motifs: n.motif ? [n.motif] : [] }
        // 「思いを紙飛行機にのせて飛ばす」。飛んでいくのは紙飛行機
        if (carried && n.kind === 'prop' && FLUNG.test(c.plain)) slots.o = { ja: n.text, en: nounEn(n), short: n.head }
        continue
      }
      if (n === loaded || (n.particle === 'を' && given.some((x) => x.bond && /のせて|乗せて|載せて/.test(x.particle) && x.start === n.end))) continue
      // 「だれかに肩をたたかれる」。だれかは分からないまま
      if (r.passive && /^(だれか|誰か|何者か|見知らぬ人|知らない人)$/.test(n.head) && /^(に|から)$/.test(n.particle)) { phrase.push({ at: n.start, text: `${n.head}に` }); continue }
      // 「敵同士として再会する」。どんな立場で、を言う言葉
      if (n.particle === 'として') { phrase.push({ at: n.start, text: `${n.text}として` }); role = nounEn(n); continue }
      // 「星を頼りに」「思い出を胸に」
      if (/^を(頼りに|たよりに|手がかりに|胸に)$/.test(n.particle)) { phrase.push({ at: n.start, text: `${n.text}${n.particle}` }); how = `${how}, ${n.particle === 'を胸に' ? `holding on to ${nounEn(n)}` : `guided by ${nounEn(n)}`}`; continue }
      if (/^の(代|か)わりに$/.test(n.particle)) { phrase.push({ at: n.start, text: `${n.text}${n.particle}` }); instead = nounEn(n); continue }
      if (n.particle.startsWith('のため')) {
        const whos = n.kind === 'who' ? resolve(n, actors[0] ?? null).filter((x) => !actors.includes(x)) : []
        phrase.push({ at: n.start, text: `${whos[0]?.short ?? n.text}のために` })
        sake = whos[0]?.en ?? nounEn(n)
        if (whos[0]) { to ??= whos[0]; lastOther = whos[0] }
        continue
      }
      if (thingSubj === n) continue
      if (CASE.test(n.particle) && n.kind === 'who' && !(n.particle === 'も')) continue
      // 「若い姿で踊り出す」。どんな姿か
      if (n.head === '姿' && n.particle === 'で') { withs0.push(n); phrase.push({ at: n.start, text: `${n.text}で` }); shape = n.mods.some((m) => /^(若い|昔の|若いころの)$/.test(m)) ? ', young again' : n.mods.length > 0 ? `, as ${(wordEn(n.mods[n.mods.length - 1].replace(/の$/, '')) ?? 'a different self').replace(/^the /, 'a ')}` : ''; continue }
      // 「妻に内緒で花束を買う」
      if (/^(内緒|ないしょ|秘密)$/.test(n.head) && n.particle === 'で') { phrase.push({ at: n.start, text: `${n.head}で` }); secret = true; continue }
      if (/^(で|では)$/.test(n.particle)) {
        // 「バイクで走る」「新しい靴で歩き出す」「花でいっぱいになる」。場所ではなく、使う物
        if (n.kind === 'time' && /[秒分]$/.test(n.head)) { phrase.push({ at: n.start, text: `${n.text}で` }); continue }
        if (MANNER.test(n.head)) { phrase.push({ at: n.start, text: `${n.text}で` }); withs0.push(n); const way = MANNER_EN[n.head]; if (way) how = `${how} ${way}`; continue }
        const used = (n.motif && TOOL.has(n.motif.id)) || (n.kind === 'prop' && !PLACE_WORD.test(n.head)) || (thingSubj && n.kind !== 'place' && n.kind !== 'time' && !PLACE_WORD.test(n.head))
        if (used) { phrase.push({ at: n.start, text: `${n.text}で` }); withs.push(n) }
        continue
      }
      setSlot(n)
    }
    // 「海の絵を描く」。何の絵かを落とさない
    const about0 = /^(絵|写真|地図|似顔絵)を/.test(c.plain) ? given.find((n) => n.particle === 'の' && n.end === c.verbAt && n.kind !== 'who') : undefined
    if (about0) { phrase.push({ at: about0.start, text: `${about0.text}の` }); how = `${how} of ${nounEn(about0)}` }
    // 「手袋を片方だけなくした」の「片方だけ」
    for (const n of given) if (n.particle.endsWith('だけ')) phrase.push({ at: n.start, text: `${n.text}${n.particle}` })
    // 「少年だけが動いている」。ほかの人は止まっている、という話の中心
    if (subj?.only && actors.length === 1) phrase.push({ at: c.verbAt - 0.5, text: 'ひとりだけ' })
    for (const a of c.adverbs) if (KU_SAID.test(a.text) || /(のように|みたいに|前に|まえに)$|^「.+」と$|^[何数].*も$|^[三四五六七八九3-9３-９]人|^(ふたり|二人|2人|２人|ひとり|一人)|^(遠くから|(後ろ|うしろ|背後|後方|真後ろ)から|[^、]+かけて$|裸足で|はだしで|だまって|黙って|無言で|何も言わずに|だれにも|誰にも|だれとも|誰とも|.*まで$|自分らしく|大声で|大きな声で|小声で|雨の中|雪の中|ゆっくり|そっと|じっと|もう一度|もういちど|まっすぐ|ぎゅっと|全力で|必死に|夢中で|はじめて|初めて|こっそり|静かに|激しく|力いっぱい|ひとりでに|一度だけ|[^、]+のふりをして|半分|久しぶりに|[^、]+ぶりに|少しずつ|いっしょに|一緒に|ひたすら|毎日|毎晩|毎朝|最後に|昼休みに|休み時間に|放課後に|遠くへ|高く|大きく|小さく|代わりに|かわりに|[^、]{1,3}いっぱいに$|最初に|いちばんに|一番に|真っ先に|まっさきに|順番に|交互に|交代で|かわるがわる|代わる代わる|次々(と|に)|また$|[^、]{1,3}(越|ご)しに$|(年|月|週|日)に.+(度|回)|[^、]+ずつ$|[一二三四五六七八九十百千何数0-9０-９]+(年|日|か月|ヶ月|時間)間?$|あの日$)|に(合|あ)わせて$|を(ふりしぼって|振りしぼって|振り絞って)$/.test(a.text)) phrase.push({ at: a.at, text: a.text.endsWith('中') ? `${a.text}、` : a.text })
    // 「二人が、二人で黙っている」とくり返さない
    if (actors.length === 1 && PAIR.test(actors[0].word)) phrase.splice(0, phrase.length, ...phrase.filter((x) => !/^(ふたり|二人|2人|２人)/.test(x.text)))
    // 「恋をする。遠くから見ている」。見ているのは、すぐ前の相手
    const eyed = def?.id === 'watchover' && !slots.o && !slots.w && !to && !thingSubj ? events[events.length - 1] : undefined
    if (eyed?.to && !eyed.to.gone && eyed.cast[0] === actors[0] && actors.length === 1) {
      to = eyed.to
      slots.o = { ja: to.short, en: to.en, short: to.short }
      phrase.push({ at: c.verbAt - 0.5, text: `${to.short}を` })
    }
    phrase.sort((a, b) => a.at - b.at)
    if (vague) return null
    let kept = ''
    /** 前のできごとから引きついだ、渡す相手 */
    let b0 = null as CastMember | null
    /** 「父が娘に贈る歌」。贈るのは歌 */
    const songGift = c.head?.kind === 'song' && def?.id === 'give' && /^(贈る|届ける|送る|捧げる)$/.test(c.plain)
    // 「花束を買って帰る。玄関で渡す」。渡すのは、前に出てきた花束
    const last = events.slice(-3).reverse().find((e) => e.cast[0] === actors[0] && e.thing)
    // 「老人が倒れる。みんなが駆けよる」。駆けよる先は、いま倒れた人
    const fallen = events[events.length - 1]?.cast[0]
    if (/^(駆けよる|駆け寄る|かけよる|歩みよる|歩み寄る)$/.test(c.plain) && !slots.t && !to && fallen && !fallen.gone && !actors.includes(fallen) && actors.length > 0) { to = fallen; slots.t = { ja: fallen.short, en: fallen.en, short: fallen.short } }
    if (def?.id === 'give' && !slots.t && !to && last?.to && !actors.includes(last.to)) { to = last.to; b0 = last.to; slots.t = { ja: last.to.short, en: last.to.en, short: last.to.short } }
    else if (def?.id === 'give' && !slots.t && !to && actors[0] !== lead && lead.source === 'fallback' && leaving(parsed)) {
      to = lead
      slots.t = { ja: lead.short, en: lead.en, short: lead.short }
      phrase.unshift({ at: 0, text: `${lead.short}に` })
    }
    // 「君がくれたギター」。もらったのは、この話の主役
    if (def?.id === 'give' && c.inside && !slots.t && actors[0] !== lead) {
      to = lead
      slots.t = { ja: lead.short, en: lead.en, short: lead.short }
      phrase.unshift({ at: 0, text: `${lead.short}に` })
    }
    if (def && CARRIES.has(def.id) && !slots.o && !/を/.test(c.plain) && last?.thing && !last.def?.sight && !songGift && last.cast[0] === actors[0]) {
      kept = `${given.some((n) => n.kind === 'who') || !slots.t || slots.t.ja !== b0?.short ? '' : `${b0.short}に`}${last.thing.short}を`
      slots.o = { ja: last.thing.short, en: last.thing.en, short: last.thing.short }
      thing = last.thing
    }
    if (songGift && !slots.o) kept = '歌を'
    const over = /^(渡る|わたる)$/.test(c.plain) && !slots.o && !thingSubj ? events.slice().reverse().find((e) => e.thing && /(橋|川|道|海|砂漠|線路|綱|横断歩道|湖)$/.test(e.thing.short))?.thing : undefined
    if (over) {
      kept = `${over.short}を`
      slots.o = { ja: over.short, en: over.en, short: over.short }
      thing = over
    }
    const met0 = !slots.o && !to && !thingSubj && !r.neg && !r.passive && actors.length === 1 && !given.some((n) => n.particle === 'を') && !/を/.test(c.plain) && CARRIES_WHO.test(c.plain)
      ? events.slice(-2).reverse().find((e) => e.cast[0] === actors[0] && !e.aside && e.to && !e.to.gone && /^(pickup|protect|meet|search|receive|cover)$/.test(e.def?.id ?? ''))?.to : undefined
    if (met0) {
      to = met0
      slots.o = { ja: met0.short, en: met0.en, short: met0.short }
      kept = `${met0.short}を`
    }
    // 「少女が傘を持たずに走る。青年が傘を差し出す」。相手が書いていなくても、出てくる人が2人だけなら、もうひとりへ
    let guessed = false
    const past1 = events[events.length - 1]
    const pairs = people.filter((p) => !p.gone && !p.plural)
    if (def && /^(give|thank|cover|shelter|teach|applaud)$/.test(def.id) && !slots.t && !to && !c.aside && !thingSubj && !r.neg && actors.length === 1 && !actors[0].plural && (pairs.length === 2 && people.length === 2 || def.id === 'shelter') && past1?.cast.length === 1 && past1.cast[0] !== actors[0] && !past1.cast[0].gone) {
      to = past1.cast[0]
      b0 = to
      guessed = true
      slots.t = { ja: to.short, en: to.en, short: to.short }
      const o = phrase.findIndex((x) => x.text.endsWith('を'))
      phrase.splice(o < 0 ? phrase.length : o, 0, { at: (phrase[o]?.at ?? c.verbAt) - 0.5, text: `${to.short}に` })
    }
    // 「孫がそれを巻いて走る」。それ、は前に出てきた物
    const it0 = text.slice(0, c.verbAt).match(/(それ|これ)を[^。、！？!?\n「」を]{0,12}$/)?.index
    // 「孫がそれを巻いて走っていく」。「それを」は、すぐあとの動き（巻く）のもの
    const before0 = !slots.o && !/を/.test(c.plain) && it0 !== undefined && !parsed.clauses.some((x) => x !== c0 && x.verbAt > it0 && x.verbAt < c.verbAt) ? events.slice().reverse().find((e) => e.thing && !e.def?.sight)?.thing : undefined
    if (before0) {
      kept = `${before0.short}を`
      slots.o = { ja: before0.short, en: before0.en, short: before0.short }
      thing = before0
    }
    const idiom = c.plain.match(/^(.+?)を/)?.[1]
    if (!thing && idiom && has(THINGS_EN, idiom) && !/^(手|夢|涙|歌)$/.test(idiom)) thing = { ja: idiom, short: idiom, en: THINGS_EN[idiom], motifs: matchMotifs(idiom).slice(0, 1).map((m) => m.motif) }

    const written = placeOf(c, (n) => isObject(n) || n === thingSubj)
    const place = written ?? (c.marker !== 'end' || events.length > 0 ? lastPlace : null)
    if (place && !(c.aside && def && /^(practice|live|ride|walk)$/.test(def.id))) lastPlace = place
    const each = actors.length > 1 || (actors[0]?.plural ?? false)
    const b = to as CastMember | null
    const t = (def?.id === 'escort' ? null : thing ?? extra) as Thing | null

    // --- 文にする ---
    const v = c.plain === '目が覚める' || c.plain === '目がさめる' ? '目を覚ます' : verbJa(c)
    const p = `${kept}${phrase.map((x) => x.text).join('')}${c.front ?? ''}`
    let said = `${p}${v}`
    let ja = said
    // 「海へ出る」は、出ていく先のあること。「部屋を出る」とは英語が変わる
    const own = c.plain === '出る' && slots.t && !/(上|外|地上|水面|海面|光|頂上|青空)$/.test(slots.t.ja) ? 'heads out{t: to }{w: with }' : c.plain === 'なる' && slots.t?.ja === 'いっぱい' ? 'fills up'
      // 「人間に戻る」。家に帰るのではなく、もとの姿になる
      : TURNS.test(c.plain) && given.some((a) => a.kind === 'who' && a.particle === 'に') ? 'turns back into {t|}'
      : c.plain.endsWith('の名前を呼ぶ') ? 'calls out the name of {t|someone}'
      : def?.id === 'escort' && /^(家|おうち|お家|自宅|わが家|うち)$/.test(slots.t?.short ?? '') ? 'walks {o|someone} home'
      : def?.id === 'escort' ? 'walks {o|someone}{t: to }'
      : def?.id === 'joinin' ? `becomes part of ${(slots.t?.en ?? 'the group').replace(/^an? (?=.*’s )/, 'the ')}`
      // 「砂浜に倒れている」。いま倒れるところではなく、もう横になっている。「床に落ちる」は、床の上
      : c.plain === '倒れる' && r.going ? 'lies{t: on }{f: from }'
      : def?.id === 'fall' && slots.t && !/(海|川|湖|池|水|水たまり|穴|闇|谷|井戸|プール|滝|溝|わな|罠|眠り|恋|夢|渦|炎|火)$/.test(slots.t.ja) ? 'falls{t: on }{f: from }'
      : def?.id === 'throw' && !/^(埋める|捨てる|投げ捨てる)$/.test(c.plain) && /(海|川|湖|池|空|火|炎|水|井戸|闇|谷|滝|噴水)$/.test(slots.t?.ja ?? '') ? 'throws {o|it}{t: into }'
      : /^(作る|つくる)$/.test(c.plain) && slots.t && given.some((n) => n.particle === 'に' && (n.kind === 'place' || HOUSE.test(n.head) || WIDE.test(n.head))) ? `${slots.o && (HOUSE.test(slots.o.short) || BIG.test(slots.o.short)) ? 'builds' : 'makes'} {o|something}{t: in }`
      : /^(作る|つくる)$/.test(c.plain) && slots.o && HOUSE.test(slots.o.short) ? 'builds {o}{w: with }{t: for }'
      : c.plain === '抜く' && /(剣|刀|ナイフ)$/.test(slots.o?.ja ?? '') ? 'draws {o}'
      // 「父の背中を追いかける」。追いかけているのは、前を行く父
      : def?.id === 'chase' && (slots.o?.ja ?? '').endsWith('背中') && b ? 'runs after {B}, who is walking ahead'
      // 「紙飛行機を飛ばす」。乗り物なら運転すること、ほかの物なら空へ放すこと
      : c.plain === '飛ばす' && slots.o && !/(車|バイク|自転車|オートバイ|トラック|馬)$/.test(slots.o.ja) ? `sends {o} flying{t: ${b ? 'to' : 'into'} }`
      : c.plain === '乗せる' && !slots.t ? 'picks up {o|someone}'
      // 「自分の写真を撮る」「母の写真を撮る」。撮っているのは写真ではなく、写る人や物
      : def?.id === 'take' && (c.plain.includes('写真を') || c.args.some((a) => a.particle === 'を' && a.head.endsWith('写真'))) ? photoEn(c.args.find((a) => a.particle === 'を' && a.head.endsWith('写真')), c.plain.match(/^(.+?)の写真を/)?.[1] ?? c.front)
      // 「彼の背中を見送る」。背中を送り出すのではなく、遠ざかる背中を見ている
      : def?.id === 'seeoff' && (slots.o?.ja ?? '').endsWith('背中') ? 'watches {o} grow smaller in the distance'
      // 「少女を背中に乗せる」。前の人の背中ではなく、乗せる者の背中
      : /^(乗せる|のせる)$/.test(c.plain) && slots.t?.short === '背中' ? `lifts {o|someone} onto ${actors[0]?.creature ? 'its' : 'their'} back`
      : c.plain === 'かかる' && (thingSubj?.head ?? '').endsWith('電話') ? 'rings'
      : /^(飲む|のむ)$/.test(c.plain) && /^お?酒$/.test(slots.o?.ja ?? '') ? 'has a drink{w: with }'
      // 「嵐を抜けて雲の上に出る」
      : /^(抜ける|ぬける)$/.test(c.plain) && /(嵐|雲|霧|闇|吹雪|雨|炎|煙|人ごみ|人混み|森|トンネル|雷雲)$/.test(slots.o?.ja ?? '') ? 'makes it through {o}'
      : c.plain === '出る' && /^(外|おもて)$/.test(slots.t?.ja ?? '') ? 'goes outside'
      : c.plain === '出る' && /(上|外|地上|水面|海面|光|頂上|青空)$/.test(slots.t?.ja ?? '') ? 'comes out{t: into }'
      : c.plain === '見る' && slots.o?.short === '夢' ? (slots.o.en.startsWith('a dream') ? 'has {o}' : 'dreams {o}')
      : /^(上がる|あがる|のぼる|登る)$/.test(c.plain) && /(舞台|ステージ|リング|マウンド|土俵|壇|台)$/.test(slots.t?.ja ?? '') ? 'steps onto {t}'
      : /^(泳ぎ|走り|飛び|はい|這い|歩き|流れ|転がり|逃げ)(出す|だす|出る|でる)$/.test(c.plain) && slots.f ? `${{ 泳ぎ: 'swims', 走り: 'runs', 飛び: 'jumps', はい: 'crawls', 這い: 'crawls', 歩き: 'walks', 流れ: 'flows', 転がり: 'rolls', 逃げ: 'runs away and' }[c.plain.replace(/(出す|だす|出る|でる)$/, '')]} out{f: of }`.replace('runs away and out{f: of }', 'runs away{f: from }')
      // 「窓から出ていく」。窓を置いて去るのではなく、窓を通って出る
      : /(窓|ドア|扉|裏口|勝手口|門|煙突|穴|すき間|隙間)$/.test(slots.f?.short ?? '') && /^(出ていく|出て行く|出る|飛び出す|飛びだす|抜け出す|抜けだす|逃げ出す|逃げる)$/.test(c.plain) ? `${/逃げ/.test(c.plain) ? 'escapes' : /飛/.test(c.plain) ? 'jumps out' : 'slips out'} through {f}`
      : /(窓|ドア|扉|裏口|勝手口|門|煙突|穴|すき間|隙間)$/.test(slots.f?.short ?? '') && /^(入る|入ってくる|忍びこむ|忍び込む|飛びこむ|飛び込む)$/.test(c.plain) ? `${/忍/.test(c.plain) ? 'sneaks in' : /飛/.test(c.plain) ? 'dives in' : 'comes in'} through {f}`
      // 「手紙の中に写真が入っていた」。写真が歩いて入ってくるのではない
      : c.plain === '入る' && r.going && thingSubj ? 'lies inside{t: |}'
      : c.plain === '切れる' && /(電池|バッテリー|充電|燃料|ガソリン)$/.test(thingSubj?.head ?? '') ? 'runs out'
      : c.plain === '切れる' && /(電話|通話|電波)$/.test(thingSubj?.head ?? '') ? 'cuts off'
      // 「タクシーに乗せる。海まで走る」。走っているのは車
      : c.plain === '走る' && !slots.w && events.slice(-2).some((e) => /^(giveride|drive)$/.test(e.def?.id ?? '') && e.cast[0] === actors[0]) ? 'drives{t: to }'
      // 「ラーメンに煮たまごをのせる」「青年に煮たまごをのせる」。人の上ではなく、その人の器に
      : /^(のせる|載せる|乗せる)$/.test(c.plain) && /(たまご|卵|玉|チャーシュー|肉|唐揚げ|からあげ|天ぷら|おかず|餃子|コロッケ|いちご|イチゴ|さくらんぼ)$/.test(slots.o?.short ?? '') && b ? `adds {o} to ${b.en}’s bowl`
      : def?.id === 'passby' && each && !slots.w && !slots.t ? 'passes by each other'
      : c.plain === '折る' && !/(紙|鶴|指)$/.test(slots.o?.short ?? '') ? 'breaks {o|it}'
      : c.plain === '回す' && /^(レコード|皿|ターンテーブル)$/.test(slots.o?.short ?? '') ? 'spins {o}'
      : /(針)$/.test(slots.o?.short ?? '') && def?.id === 'drop' ? 'lowers the needle{t: onto }'
      : c.plain === '書く' && /^(手紙|日記|ノート|黒板|壁|紙|便せん|砂|窓)$/.test(slots.t?.short ?? '') ? `writes {o|}{t: ${/黒板|壁|砂|窓/.test(slots.t?.short ?? '') ? 'on' : 'in'} }`
      : slots.o?.short === '音' && /^(鳴らす|奏でる|出す|重ねる)$/.test(c.plain) ? 'plays music{w: with }'
      : /^(鳴らす|つく|突く)$/.test(c.plain) && /(鐘|鈴|ベル|チャイム|風鈴|ハンドベル)$/.test(slots.o?.short ?? '') ? 'rings {o}'
      : /^(口ずさむ|呼ぶ)$/.test(c.plain) && slots.o?.short === '名前' ? 'says {o} softly, almost singing'
      // 「名前を教える」。勉強を教えるのではなく、言って聞かせる
      : c.plain === '教える' && /^(名前|秘密|本当のこと|真実|道|場所|答え|約束)$/.test(slots.o?.short ?? '') ? 'gently tells {t|them}{o: }'
      : /^(笑う|わらう|からかう|ばかにする)$/.test(c.plain) && b && c.args.some((a) => a.kind === 'who' && /^(を|に)$/.test(a.particle)) ? (c.args.some((a) => a.kind === 'who' && a.particle === 'を') || c.reading.passive ? `laughs at ${b.en}` : `smiles at ${b.en}`)
      : /^(叫ぶ|さけぶ)$/.test(c.plain) && slots.o ? 'shouts out {o}{t: at }'
      : def?.id === 'quarrel' && each && !slots.w && !slots.t ? 'argue with each other'
      : /^(開ける|あける)$/.test(c.plain) && slots.o?.short === '鍵' ? 'unlocks the door'
      : def?.id === 'melt' ? 'melts in the sunlight' : c.plain === '差す' || c.plain === 'さす' ? verbEn(def?.plains[0] ?? c.plain, def)
      : c.plain === '入れる' && /(茶|コーヒー|紅茶|ココア)$/.test(slots.o?.ja ?? '') ? 'makes {o}{t: for }' : verbEn(c.plain, def)
    if (aim && !thingSubj) { said = `${aim}${said}`; aim = '' }
    let en = own !== undefined ? fillEn(own, slots, b?.en ?? 'someone', each && (def?.rel ?? false)) : `does exactly this: “${ja}”`
    if (kept === '歌を') en = `sings${slots.t ? ` to ${slots.t.en}` : ''}`
    if (def?.id === 'answercall') said = b ? `${b.short}からの電話に出る` : '電話に出る'
    if (def?.show && !r.neg && !(def.id === 'shout' && slots.o)) {
      ja = def.id === 'love' && !b ? '胸に手を当てて、そっと笑う' : def.show.ja.replace('{p}', p).replace('{vte}', teForm(c.plain)).replace(/\{o\}/g, slots.o?.ja ?? slots.t?.ja ?? b?.short ?? 'あの日').replace(/\{B\}/g, b?.short ?? '遠く')
      en = def.id === 'love' && !b ? 'puts a hand to the chest and smiles softly, newly in love' : fillEn(def.show.en, slots.o ? slots : { ...slots, o: slots.t }, b?.en ?? 'the distance', each && def.rel)
    }
    // 「さよならと言う」「好きだと言えない」。何と言うのかが、いちばん大事なところ
    const words = adverbs.map((a) => SAID.find(([re]) => re.test(a) && /(と|って)$/.test(a))?.[1]).find(Boolean)
    const saying = (x: string) => (words ? x.replace(/\ba few words\b|\btheir feelings\b|\bthe feelings\b/, words) : x)
    en = saying(en)
    // 「都会にあこがれる」。人ではなく、場所や空にあこがれている
    if (def?.id === 'admire' && slots.t && !b) { ja = `${slots.t.ja}のほうを、まぶしそうに見つめる`; en = `gazes toward ${slots.t.en} with longing` }
    else if (def?.id === 'admire') ja = `${b?.short ?? '遠く'}を、まぶしそうに見つめる`
    if (def?.id === 'admire' && actors.length === 1) said = `${p}${v}`
    // 「平和を願う」「人間になりたいと願う」。手を合わせる形にすると、何を願ったのかも、手の無い生きものにも合わない
    if (def?.id === 'pray' && !r.neg) {
      const wish = c.adverbs.map((a) => a.text.match(/^「(.+)」と$/)?.[1]).find(Boolean)
      const what = wish ? contentEn(wish, 'to') : slots.o ? `for ${slots.o.en}` : slots.t ? `to ${slots.t.en}` : ''
      if (what) { ja = `${p}${teForm(c.plain)}、目を閉じる`; en = `closes the eyes, ${/祈|いの/.test(c.plain) ? 'praying' : 'wishing'} ${what}` }
      else if (actors[0]?.creature) { ja = 'そっと目を閉じて、願う'; en = 'closes the eyes and makes a wish' }
    }
    // 「AIと人間が恋をする」。相手は、おたがい
    if (def?.id === 'love' && actors.length > 1 && !b) { ja = 'たがいを、そっと見つめる'; en = 'gazes softly at each other' }
    if (r.neg) {
      // 「声をかけられない」。しないことは映せないので、できずにいる姿で見せる
      // 「渡せずに」「渡せなくて」は「渡せない」にそろえる。書かれた形のままつなぐと「渡せずにまま」になる
      const v0 = r.nai ?? c.raw
      said = `${p}${v0}`
      ja = v0.endsWith('ない') || v0.endsWith('なかった') ? `${said}まま、立ちつくす` : `${p}${teForm(v0)}、立ちつくす`
      // 何をしない（できない）のかを、英語でも残す
      const bare = own !== undefined ? saying(bareVerb(fillEn(own, slots, b?.en ?? 'someone', false))) : ''
      // 「嵐に負けずに」。できなかったことではなく、つづけていること
      const firm = /^(負ける|まける|くじける|あきらめる|諦める|ひるむ|止まる|立ち止まる|恐れる|おそれる)$/.test(c.plain) && r.nai === negative(c.plain)
      if (firm) ja = `${p}${v0.replace(/ない$/, '')}ず、前へ進む`
      en = firm ? `keeps moving forward without ${/^(恐れる|おそれる|ひるむ)$/.test(c.plain) ? 'fear' : 'giving up'}${slots.t ? `, against ${slots.t.en}` : ''}` : bare && !def?.show?.ja.startsWith('{B}') ? `stands still, ${r.nai === negative(c.plain) ? 'and does not' : 'unable to'} ${bare.replace(/^are /, 'be ')}` : 'stands still, unable to do anything'
    }
    let caller: CastMember | null = null
    const got = /もら/.test(c.raw)
    if (suffered && !thingSubj && actors.length > 0) {
      const behind = adverbs.some((a) => /^(後ろ|うしろ|背後|後方|真後ろ)から$/.test(a)) ? 'from behind' : ''
      const unknown = given.some((a) => NOBODY.test(a.head))
      // 「待ち続ける。後ろから名前を呼ばれる」。ほかに出てくる人が1人だけなら、呼んだのはその人
      // 「幼なじみに手を握られる」。書いてあれば、その人
      const agent = given.find((a) => a.kind === 'who' && /^(に|から)$/.test(a.particle) && !NOBODY.test(a.head) && !a.bond)
      const thingBy = given.find((a) => a.kind !== 'who' && a.kind !== 'place' && a.kind !== 'time' && /^(に|から)$/.test(a.particle))
      caller = agent ? resolve(agent, actors[0])[0] ?? null : unknown || got ? null : callerOf(c.plain, actors)
      const owned = slots.o && c.args.some((a) => a.particle === 'を') ? { en: slots.o.en } : undefined
      const line = undergone(c.plain, verbEn(c.plain, def), { poss: possOf(actors[0]), by: caller?.en ?? (unknown ? 'someone' : thingBy ? nounEn(thingBy) : undefined), owned, from: behind, got, rest: (x) => fillEn(x, { ...slots, o: undefined, ...(agent || thingBy ? { t: undefined, f: undefined } : {}) }, '', false).trim(), react: true })
      if (line) {
        const front = `${p}${caller && !agent ? `${caller.short}に` : ''}`
        said = `${front}${line.ja}`
        ja = said
        en = line.en
        if (caller) { to = caller; lastOther = caller }
      } else caller = null
    }
    // 「声に救われる」。する側が人ではない受け身は、書いてあるまま見せる
    else if (r.passive && !by && !r.neg && given.some((a) => a.kind !== 'who' && a.particle === 'に') && !c.plain.endsWith('れる')) {
      said = `${p}${passive(c.plain)}`
      ja = said
      const left = verbEn(passive(c.plain), undefined)
      en = left ? fillEn(left, slots, '', false) : `does exactly this: “${said}”`
    }
    // 「降りはじめる」「叫びつづける」。はじまりや続きを言う言葉も、落とさない
    const helper = c.raw.startsWith(continuative(c.plain)) ? c.raw.slice(continuative(c.plain).length).match(/^(始め|はじめ|だし|出し|続け|つづけ|終え|終わ)/)?.[0] : undefined
    const aspect = !helper ? '' : /始|は|だ|出/.test(helper) ? 'begin' : /続|つ/.test(helper) ? 'keep' : 'finish'
    const out = helper && /出|だ/.test(helper) && slots.f && /^(swims|runs|walks|flies|crawls|jumps|dances|flows|spills|climbs|rolls)\b/.test(en) ? `${en.replace(/ (from|out of) .*$/, '').replace(/^(\w+)/, '$1 out')} of ${slots.f.en}` : ''
    const longer = (x: string): string => out || (!aspect || /^(begins|starts|keeps|finishes)\b/.test(x) || !/^(\w+ly )?\w+s\b/.test(x) ? x : aspect === 'begin' ? `begins to ${bareVerb(x).replace(/^are /, 'be ')}` : `${aspect === 'keep' ? 'keeps' : 'finishes'} ${ingOf(x)}`)
    const vLong = aspect && !r.neg && !r.passive && !r.going ? `${continuative(c.plain)}${{ begin: 'はじめる', keep: '続ける', finish: '終える' }[aspect]}` : v
    if (vLong !== v && said.endsWith(v)) {
      if (ja === said) { ja = `${p}${vLong}`; en = longer(en) }
      said = `${said.slice(0, -v.length)}${vLong}`
    }
    const like = adverbs.find((a) => /(のように|みたいに)$/.test(a))?.replace(/(のように|みたいに)$/, '')
    if (like) en = `${en}, like ${(wordEn(like) ?? `“${like}”`).replace(/^the /, 'a ')}`
    if (each && adverbs.some((a) => /^(ふたり|二人|2人|２人|いっしょに|一緒に|[三四五六七八九3-9３-９]人)/.test(a))) en = `${en} together`
    if (adverbs.some((a) => /^(だれ|誰)(に|と)も$/.test(a))) en = `${en} to anyone`
    if (subj?.only && actors.length === 1) en = `${en}, the only one who does`
    for (const a of adverbs) {
      const span = a.match(/^([一二三四五六七八九十百千0-9０-９]+)(年|日|か月|ヶ月|時間)間?$/)
      if (span) { const n = countOf(span[1]); en = `${en} for ${n} ${{ 年: 'year', 日: 'day', 時間: 'hour' }[span[2]] ?? 'month'}${n === 1 ? '' : 's'}` }
      else if (/^(年|月|週|日)に.+(度|回)/.test(a)) en = `${en}, only once a ${{ 年: 'year', 月: 'month', 週: 'week', 日: 'day' }[a[0]]}`
      else if (a.endsWith('ずつ') && !/少し/.test(a)) en = `${en}, one by one`
      else if (/(越|ご)しに$/.test(a)) en = `${en} through ${{ 画: 'a screen', 窓: 'the window', ガ: 'the glass', 電: 'the phone', フ: 'the fence', 壁: 'the wall' }[a[0]]}`
      else if (/^(朝|夜明け)まで$|^(夜通し|一晩中)$/.test(a)) en = `${en} until morning`
      else if (a === 'あの日') en = `${en} that day`
      else if (a.endsWith('のふりをして')) { const as0 = wordEn(a.replace(/のふりをして$/, '')); en = as0 ? `${en}, pretending to be ${as0.replace(/^the (?=[aeiou])/, 'an ').replace(/^the /, 'a ')}` : `${en} (“${a}”)` }
      else if (a === '一度だけ') en = `${en} just once`
      else if (a.endsWith('ぶりに')) { const m = a.match(/^([一二三四五六七八九十百千0-9０-９]+)(年|日|か月|ヶ月|時間|週間)/); en = m ? `${en} for the first time in ${countOf(m[1])} ${{ 年: 'years', 日: 'days', 時間: 'hours', 週間: 'weeks' }[m[2]] ?? 'months'}` : `${en} for the first time in a long while` }
      else if (/^(ひとり|一人)だけ$/.test(a)) en = `${en}, only one of them`
      else if (a === '最後に') en = `${en} one last time`
      else if (/^(昼休み|休み時間|放課後)に$/.test(a)) en = `${en} ${a === '放課後に' ? 'after school' : 'during the break'}`
      else if (/^(毎日|毎朝|毎晩)$/.test(a)) en = `${en} every ${{ 日: 'day', 朝: 'morning', 晩: 'night' }[a[1]]}`
      else if (/^(初めて|はじめて)$/.test(a) && !/first/.test(en)) en = `${en} for the first time`
      else if (a === 'また' && !/again/.test(en)) en = `${en} again`
      const with0 = a.match(/^(.+)に(合|あ)わせて$/)?.[1]
      if (with0) en = `${en}, in time with ${withEn(with0)}`
      else if (/^(代|か)わりに$/.test(a)) en = `${en} in their place`
      else if (/^(最後の)?(力|声)を(ふりしぼ|振りしぼ|振り絞)/.test(a)) en = `${en} with the last of their strength`
      else if (a.startsWith('勇気を')) en = `${en}, gathering all their courage`
      else if (/^(もう一度|もういちど)$/.test(a) && !/again|once more/.test(en)) en = `${en} once more`
      else if (/^(ひとり|一人)(で|きりで)?$/.test(a) && !/alone/.test(en)) en = `${en}${/ that | where /.test(en) ? ',' : ''} alone`
    }
    for (const n of withs) en = /^(足|ほうき|箒)$/.test(n.head) ? `${en} on ${nounEn(n)}` : /^(膝|ひざ|腕|腕の中|胸)$/.test(n.head) ? `${en} ${/^(膝|ひざ)$/.test(n.head) ? 'on' : 'in'} ${nounEn(n)}` : /(旅行|旅|練習|合宿|遠足|放送|授業|試合|休み時間|番組)$/.test(n.head) ? `${en} during ${nounEn(n)}` : n.head === '耳元' ? `${en} close to ${nounEn(n)}` : /(机|ソファ|ベンチ|いす|椅子|ベッド|こたつ|テーブル|カウンター)$/.test(n.head) ? `${en} at ${nounEn(n)}` : n.motif && TOOL.has(n.motif.id) ? /^(runs|heads)\b/.test(en) ? en.replace(/^heads for/, 'heads to').replace(/^\w+/, `${/^(車|自動車|トラック|オープンカー)$/.test(n.head) ? 'drives' : 'rides'} ${nounEn(n)}`) : `${en}, riding ${nounEn(n)}` : `${en} ${/(靴|くつ|服|ドレス|着物|制服|衣装|帽子|スーツ|ユニフォーム|浴衣|タキシード)$/.test(n.head) ? 'in' : 'with'} ${nounEn(n)}`
    if (adverbs.some((a) => /^(裸足|はだし)で$/.test(a))) en = `${en} barefoot`
    for (const a of adverbs) { const how0 = HOW_EN.find(([re]) => re.test(a)); if (how0 && !how0[2].test(en)) en = /^\w+ly$/.test(how0[1]) && !/^(is|are|\w+ly) /.test(en) ? `${how0[1]} ${en}` : `${en} ${how0[1]}` }
    if (adverbs.includes('遠くから')) en = `${en} from far away`
    if (instead) en = `${en} instead of ${instead}`
    if (sake) en = `${en} for ${sake}`
    if (secret) en = `${en} in secret`
    if (shape) en = `${en}${shape}`
    if (how) en = `${en}${how}`
    if (onDay) en = `${en} on ${onDay}`
    if (until) en = `${en} until ${/最後|end/.test(until) ? 'the very end' : until}`
    // 「流れ星を数える」「写真を一枚ずつ」。ひとつではないもの
    if (slots.o && /^the [\w-]+( [\w-]+)?$/.test(slots.o.en) && !/ (of|from|in) /.test(slots.o.en) && (/^(数える|集める|あつめる|並べる|ならべる)$/.test(c.plain) || adverbs.some((a) => /^[^少].*ずつ$/.test(a)))) en = en.replace(slots.o.en, `the ${plural(slots.o.en)}`)
    if (role) en = `${en} as ${role}`
    en = en.replace(/\bat the (stage|rooftop|stairs|swing|hill|top|grass)\b/, 'on the $1').replace(/\bin the moon\b/, 'on the moon').replace(/^((?:builds|makes) .*)\bin the (hill|hilltop|rooftop|cliff|headland|mountaintop|island|roof|beach|shore|riverbank|sandy beach|mountain)\b/, '$1on the $2').replace(/\bon the (nest|middle|box|pocket|bag|drawer)\b/, 'in the $1').replace(/\bthat (the [\w -]*s) is gone/, 'that $1 are gone')
    // 「自分の名前」。だれのものかを、主語に合わせる
    if (actors.length === 1 && !thingSubj) en = en.replace(/\btheir (own )?(?=\w)/g, (_all, mine: string | undefined) => `${possOf(actors[0])} ${mine ?? ''}`)
      .replace(/\bthemselves\b/g, { his: 'himself', her: 'herself', its: 'itself' }[possOf(actors[0])] ?? 'themselves')
    // 「バイクにまたがる少女が、道を走り抜ける」。走っているのはバイク
    const mount = events[events.length - 1]
    if (def?.id === 'run' && mount?.def?.id === 'ride' && mount.aside && mount.cast[0] === actors[0]) en = en.replace(/^runs/, 'rides')
    en = en.replace(/\balong (the (?:[\w-]+ )?(?:town|city|forest|village|desert|crowd|market|woods|park)\b)/, 'through $1')
    if (r.trying) en = `tries to ${bareVerb(en)}`
    en = en.replace(/\bthrough (?=the [^,]*?\b(slope|road|street|riverside|riverbank|path|railway tracks|way home)\b)/, 'along ')
    if (whilst && !thingSubj) {
      said = `${whilst.ja}${said}`
      ja = `${whilst.ja}${ja}`
      // 「傘をささずに歩く」。していないことは、動きのうしろに添える
      if (whilst.en) en = whilst.en.startsWith(', without ') ? `${en}${whilst.en}` : `${whilst.en} and ${en}`
      if (whilstBy) to ??= whilstBy
      whilst = null
      whilstBy = null
    }

    let cast = actors
    let sharing: CastMember | null = null
    if (thingSubj) {
      // 物や景色が主語。人は入れない
      // 「客席が立ち上がる」。立ち上がるのは、いすではなくお客さん
      const s = { ja: thingSubj.text, en: /^(客席|観客席|会場|スタンド|フロア|満員の客席)$/.test(thingSubj.head) && /^(立ち上がる|立つ|総立ちになる|わく|沸く|どよめく|拍手する|泣く|笑う|歌う|踊る|手をふる|手を振る|叫ぶ|息をのむ|息を飲む)$/.test(c.plain) ? 'the whole audience' : nounEn(thingSubj) }
      if (thingSubj.kind === 'abstract' || (thingSubj.kind === 'other' && !def)) return null
      const seen = trigger?.def?.id === 'peek' && trigger.thing ? trigger.thing : null
      // 「封印が解かれる」。物が主語の受け身
      const undone = suffered ? undergone(c.plain, verbEn(c.plain, def), { poss: 'its', got: false, rest: (x) => fillEn(x, { ...slots, o: undefined }, '', false).trim(), react: false }) : null
      const vJa = undone?.ja ?? vLong
      const verb = undone ? agree(s.en, undone.en) : def ? agree(s.en, longer(fillEn(own ?? '', slots, '', false))) : own ? agree(s.en, fillEn(own, slots, '', false)) : `moves as “${v}” describes`
      // 「庭に花が咲く」。書いてある順番のまま
      const placed = !seen && phrase.length > 0 && phrase.every((x) => x.at < thingSubj.start)
      ja = placed ? `${p}${s.ja}が${vJa}` : `${seen ? `${seen.short}の中に、` : ''}${s.ja}が${/^.{0,5}$/.test(s.ja) || seen ? '' : '、'}${p}${vJa}`
      en = `${seen ? `inside ${seen.en}, ` : ''}${s.en} ${verb}${withs.map((n) => ` with ${nounEn(n)}`).join('')}${how}`
      said = ja
      thing = { ja: thingSubj.text, short: thingSubj.head, en: s.en, motifs: thingSubj.motif ? [thingSubj.motif] : [] }
      cast = []
      // 「影が少年を飲みこむ」。少年も、同じ画に映る
      // 「少年の影」「歌う人のまわりに」も、その人がいないと画にならない
      sharing = people.find((x) => !x.gone && new RegExp(`${x.short}(を|に|の(影|まわり|周り|そば|上|前|目の前|背中|手|髪|涙|頬|頭|肩|横|隣|となり))`).test(ja)) ?? null
    } else if (def?.sight && !(/^(現れる|あらわれる)$/.test(c.plain) && subj)) {
      // 「見える」だけで、何が見えるのか書いていない
      return null
    }
    if (src.isAvoided(ja) || (t && src.isAvoided(t.ja)) || cast.some((x) => src.isAvoided(x.ja))) return null
    if (t?.motifs.some((m) => !src.usable(m.id))) return null

    // 「言えない」「渡せない」。できなかったことが、この話の中心
    const could = r.neg && cast.length > 0 && !c.aside && r.nai !== undefined && r.nai !== negative(c.plain) && def !== undefined && /^(say|confess|give|thank|call|shout|sing|voice|meet|reunite|talk|stretch|answer|makeup|hug|part|return)$/.test(def.id)
    const past = cast.some((x) => x.gone) || (b?.gone ?? false) && !def?.inner
      // 「倒したはずの魔王」。もう終わったこと
      || (c.aside && text.slice(r.end).startsWith('はずの'))
      || (c.aside && text.slice(c.verbAt, r.end).endsWith('はずの'))
      || (def?.id === 'part' && c.aside) || (def?.id === 'part' && r.form === 'past' && c.head !== undefined)
    const A = cast[0] ?? null
    const B = (to as CastMember | null) ?? cast[1] ?? null
    const objJa = t?.short ?? slots.o?.short ?? ''
    const objEn = t?.en ?? slots.o?.en ?? ''
    // 「母が娘と踊る」。踊り終わったときも、娘はとなりにいる
    const mate = B && !B.gone && cast.length === 1 && B !== A && /^(踊る|歌う|走る|歩く|笑う|泣く|飛ぶ|遊ぶ|旅をする|演奏する|食べる)$/.test(c.plain) && given.some((n) => n.kind === 'who' && n.particle === 'と') ? B : null
    const expand = (list: VerbCut[] | undefined): StoryCut[] => (list ?? []).flatMap((x): StoryCut[] => {
      if (!A) return []
      if ((x.role === 'B' || x.role === 'AB' || /\{B\}/.test(x.ja)) && (!B || B.gone)) return []
      if (/\{o\}/.test(x.ja) && !objJa) return []
      const who = x.role === '-' ? [] : x.role === 'B' ? (B ? [B] : []) : x.role === 'AB' ? [A, B as CastMember] : cast.length > 1 && def?.rel ? [A] : mate && x.role === 'A' ? [A, mate] : cast
      const line = { ja: fillJa(x.ja, objJa, B?.short ?? '', A.short), en: (x.role === '-' && x.en.startsWith('{o} ') ? `{o} ${agree(objEn, x.en.slice(4))}` : x.en).replace(/\bthe finished \{o\}/g, `the finished ${objEn.replace(/^(the|a|an) /, '')}`).replace(/\{o\}/g, objEn).replace(/\{B\}/g, B?.en ?? '').replace(/\{A\}/g, A.en) }
      const also = [/\{B\}/.test(x.ja) && B ? B : null, /\{A\}/.test(x.ja) ? A : null].filter((p): p is CastMember => p !== null && who.length > 0 && !who.includes(p))
      return src.isAvoided(line.ja) ? [] : [{ ...line, cast: who, many: x.role === 'AB' || who.length > cast.length, ...(also.length > 0 ? { also } : {}) }]
    })
    /** 手に持てない相手なら、持つ・包むカットを使わない */
    const size = t && slots.o && t.short === slots.o.short && !/^(拾う|拾い上げる|ひろう|集める|あつめる|数える)$/.test(c.plain) ? bulkOf(t) : null
    // 「拾った星を、空に返す」。わたす・受け取る・置くと書いてあれば、星も月も手の中にある
    const whom = !t && slots.o && given.some((n) => n.kind === 'who' && /^(を|も|だけを)$/.test(n.particle)) && def?.id === 'pickup'
    const bulk = whom ? 'who' : size === 'sky' && /^(give|receive|steal|buy|hold|put|putin|putaway|carry|arrange|wrap|throw|swing)$/.test(def?.id ?? '') ? null : size
    const instead0 = bulk && def ? AROUND[def.id]?.[bulk] : undefined
    const fit = (key: 'before' | 'alts' | 'after'): VerbCut[] | undefined => instead0?.[key] ?? (bulk ? def?.[key].filter((x) => !IN_HAND.test(x.ja)) : def?.[key])
    // 「王女の首飾りを奪う」。奪われる王女も、その場にいる
    const robbed = def?.id === 'steal' && A && !B ? given.filter((n) => n.particle === 'を').flatMap((n) => n.mods.map((m) => find(m.replace(/の$/, '')))).find((p) => p && p !== A && !p.gone) ?? null : null
    // 手紙を書く・思い出す・遠くへ送る。相手の名前は出ても、その場にはいない
    const absent = /^(want|believe|forget|wait|miss|write|dream|pray|worry|quit|search|answercall|delivered)$/.test(def?.id ?? '') || (c.plain === '送る' && def?.id !== 'escort') || /電話/.test(c.plain)
    const order = events.length
    const isCond = r.form === 'cond'
    const score = (c.marker === 'chorus' ? 6 : 0) + (def?.rel && B && !guessed ? 3 : guessed ? 1.5 : 0) + (trigger ? 4.5 : 0) + (t ? 1.5 : 0) + (def?.big ? 1 : 0)
      + (c.head && !c.aside && c.head.kind === 'who' ? 1 : 0) + (def?.travel ? 1.2 : 0) - (def?.inner ? 0.8 : 0) - (c.aside ? 2.5 : 0) - (c.aside && def?.state ? 1.5 : 0) + (/[^、](出す|だす|始める|はじめる)$/.test(c.plain) && !c.aside && c.verbAt === parsed.clauses[parsed.clauses.length - 1].verbAt ? 1 : 0)
      + (could ? 3.5 : 0) + (/[てで]くれ/.test(c.raw) && !c.aside && !r.neg && cast.length > 0 && !cast.includes(lead) ? 2.5 : 0) - (past ? 2.5 : 0) - (c.marker === 'end' ? 3 : 0) - (def ? 0 : 1) - (isCond ? 1 : 0) - (def?.id === 'hold' || def?.id === 'know' || def?.id === 'live' || def?.id === 'wear' || def?.id === 'carryback' || def?.id === 'practice' ? 1.5 : 0)
      + ((r.passive || (def?.id.startsWith('plain:') && c.plain.endsWith('れる'))) && !by && slots.t && !c.aside ? 2 : 0) - (def?.id === 'dumped' ? 3 : 0) - (def?.id === 'compete' || /^(張り替える|締める|準備する|支度する)$/.test(c.plain) ? 0.5 : 0) - (r.passive && c.aside ? 1 : 0) - (def?.id === 'getlost' ? 3 : def?.id === 'fall' ? 2 : 0) + (/切る|きる|続ける$/.test(c.plain) && def?.id === 'sing' ? 1.5 : 0) - (def?.id === 'begin' || def?.id === 'be' || def?.id === 'calm' ? 3 : 0) - (/^(大人になる|年をとる|年を取る|成長する)$/.test(c.plain) && r.form === 'te' ? 4 : 0) + (/^(出る|抜け出す|飛び出す)$/.test(c.plain) && /(上|外|地上|水面|海面|光|頂上|青空)$/.test(slots.t?.ja ?? '') ? 1.5 : 0) - order * 0.15
    return {
      id: `${c.plain}@${c.verbAt}`, plain: c.plain, def, said, ja, en, cast, to: B, thing,
      ...(B && !B.gone && !cast.includes(B) && cast.length > 0 && !r.neg && !absent && ja.includes(B.short) ? { also: [B] } : sharing ? { also: [sharing] } : robbed ? { also: [robbed] } : {}),
      place: place ?? null, ...(written ? {} : { held: true }), marker: c.marker, past, trigger: isCond, aside: c.aside, when: laterOf(text, c), where: given.filter((n) => /^(で|では)$/.test(n.particle) && !withs.includes(n) && !withs0.includes(n) && n.kind !== 'time').map((n) => `${n.text}で`).join(''),
      before: suffered ? [] : expand(fit('before')), alts: r.trying || r.neg || suffered ? [] : expand(fit('alts')), after: suffered ? afterCall(caller, cast) : r.neg && A ? [{ ja: '手をにぎって、下を向く', en: 'closes both hands and looks down', cast: [A] }, { ja: '小さく息をはいて、顔を上げる', en: 'lets out a small breath and lifts the face', cast: [A] }] : expand(fit('after')), score, start: c.verbAt, end: c.end,
    }
  }

  // 「亡くなった祖母のいた灯台」「死んだ友達の声」。もういない人のことだと、文でも英語でも分かるようにする
  for (const [name, how] of goneSaid) {
    if (!/^(亡くなった|死んだ|亡き)$/.test(how)) continue
    const en = wordEn(name)?.replace(/^the /, '')
    for (const e of events) {
      if (how === '亡き' ? !e.ja.includes(name) : e.cast.some((p) => p.word === name)) continue
      const at = (ja: string) => (ja.includes(`${how}${name}`) || ja.includes(`亡き${name}`) ? ja : ja.replace(name, `${how}${name}`))
      const late = (x: string) => (!en || new RegExp(`\\blate ${en}\\b`).test(x) ? x : x.replace(new RegExp(`\\bthe ${en}\\b`), `the late ${en}`))
      Object.assign(e, { ja: at(e.ja), said: at(e.said), en: late(e.en) })
      if (e.place && e.place.ja.includes(name)) e.place = { ...e.place, en: late(e.place.en) }
    }
  }
  // 同じことを2回書いてあっても、できごとは1つ。「彼女が笑って、男の子も笑う」は、する人が違うので2つ。
  // 「部屋で歌う。最後は、海で歌う」は、場所が違うので2つ。1つにすると「最後に何をするかは書いていない」と、事実と違うことを言う
  const moved = (x: StoryEvent, e: StoryEvent) => Boolean(e.marker === 'end' && x.place && e.place && x.place.ja !== e.place.ja)
  const unique = events.filter((e, i) => events.findIndex((x) => x.ja === e.ja && (e.cast.length === 0 || e.cast.every((p) => x.cast.includes(p))) && !moved(x, e)) === i)
  // 「翌朝、手紙を書いて投函する」。時間がたつのは1回だけ
  unique.forEach((e, i) => { if (e.when && unique.slice(0, i).some((x) => x.when === e.when)) e.when = '' })
  // 「もらえずに、桜の下で立ちつくす」。立ちつくす画は、前のできごとに入っている
  for (let i = unique.length - 1; i > 0; i--) if (/^(立ちつくす|立ち尽くす)$/.test(unique[i].plain) && unique[i - 1].ja.endsWith('立ちつくす') && unique[i].cast[0] === unique[i - 1].cast[0]) { unique[i - 1].place = unique[i].place ?? unique[i - 1].place; unique[i - 1].where ||= unique[i].where; unique.splice(i, 1) }
  const usable = fromLyrics ? unique.filter((e) => e.def && !e.def.inner && (e.thing?.motifs.length || e.to || e.place || e.def.big)) : unique
  if (usable.length === 0) return null
  // 静かに・明るくなど、流れだけが書いてある曲は、話としては扱わない（終わり方は devices.ts が読む）
  if (usable.every((e) => e.def?.id === 'calm' || e.def?.id === 'brighten' || e.def?.id === 'swell' || e.def?.id === 'be')) return null

  // 「刀を鞘におさめて歩き去る」。終わりに続けて書いてある動きは、1つの画で見せる
  for (let i = usable.length - 1; i > 0; i--) {
    const [a, b] = [usable[i - 1], usable[i]]
    // 「ほうきに乗って飛ぶ」「涙をこらえて笑う」。前の動きが、うしろの動きのようすになっているもの
    const manner = a.marker === b.marker && /^(ride|holdback|hold|holdhands|close|carryback|wear|umbrella|drunk)$/.test(a.def?.id ?? '')
    if (!((b.marker === 'end' && a.marker === 'end') || manner) || a.trigger || a.aside || a.cast.length !== b.cast.length || a.cast[0] !== b.cast[0] || a.cast.length === 0 || a.def?.show || b.def?.show) continue
    if (`${a.ja}${b.ja}`.length > 24 || !text.slice(a.start, b.end).match(/[てで][^、。]*$/)) continue
    const lead = `${a.ja.slice(0, -a.plain.length)}${teForm(a.plain)}`
    usable.splice(i - 1, 2, { ...b, ja: `${lead}${b.ja}`, said: `${lead}${b.ja}`, en: `${a.en} and ${b.en}`, thing: a.thing ?? b.thing, before: a.before.length > 0 ? a.before : b.before, start: a.start, score: Math.max(a.score, b.score), to: b.to ?? a.to, also: b.also ?? a.also, place: b.place ?? a.place, where: a.where, when: a.when })
  }

  // 「毎朝、種に水をやる。ある朝、花が咲く」「雨が上がり、町に虹がかかる」。
  // 前が毎日のこと・待っていること・景色だけなら、いちばんの山は、最後に起きた変化のほう
  const turn = usable[usable.length - 1]
  // 「同じ本を読んでいることに気づく」「頂上で花火が上がる」。前のできごとは、ここへ来るまでの道のり
  const found0 = turn && (/[てで](いる|いた)ことに気(づ|付)/.test(turn.ja) || (turn.cast.length === 0 && /花火が/.test(turn.ja)))
  if (usable.length > 1 && found0 && !turn.marker && !turn.aside && !turn.past && usable.slice(0, -1).every((e) => !e.marker)) turn.score = Math.max(...usable.map((e) => e.score)) + 1
  if (usable.length > 1 && !turn.marker && !turn.aside && !turn.past && CHANGES.test(turn.def?.id ?? '')) {
    const first = usable.slice(0, -1)
    const from = Math.max(...first.map((e) => e.end - 1))
    const sudden = /(ある(朝|日|夜|晩)|やがて|ついに|とうとう|いつしか|翌朝|次の朝)/.test(text.slice(from, turn.start + 1)) || turn.when !== '' || parsed.marks.some((m) => m.start >= from - 1 && m.end <= turn.start + 1)
    const daily = first.every((e) => !(e.def?.rel && e.to && !e.def.state && !e.to.creature) && !(e.def?.big && e.cast.length > 0) && !e.marker)
    const scenery = first.every((e) => e.cast.length === 0) && turn.cast.length === 0
    if ((sudden && daily) || scenery) turn.score = Math.max(turn.score, ...first.map((e) => e.score)) + 1
  }
  // 「ケンカして解散する。一年後、また音を鳴らす」。別れたあとに時間がたって、また始まる所が山
  if (usable.length > 1 && turn.when !== '' && (turn.cast.length > 0 || turn.def?.id === 'delivered') && !turn.marker && usable.slice(0, -1).some((e) => /^(quarrel|quit|part|fail|losegame|mute|astray)$/.test(e.def?.id ?? ''))
    && /^(delivered|playmusic|sing|meet|reunite|makeup|hug|holdhands|return|band|dance|run|fly|standup|stand|win)$/.test(turn.def?.id ?? '') && !usable.some((e) => /ない(まま)?/.test(e.said))) turn.score = Math.max(...usable.map((e) => e.score)) + 1
  // 「対決する。鐘が鳴ると怪人は消える」。消える・去るで終わる話は、それが終わり方。見せ場は、その前にある
  const lastOne = usable[usable.length - 1]
  if (usable.length > 1 && /^(vanish|leave|passaway|part)$/.test(lastOne.def?.id ?? '') && lastOne.marker !== 'chorus') lastOne.score -= 5
  const core = [...usable].sort((a, b) => b.score - a.score || a.start - b.start)[0]
  const marked = usable.filter((e) => e.marker === 'end')
  const tail = usable[usable.length - 1]
  // 「目が覚めると、枕元に本が置いてある」のように、きっかけのあとに見えるものも、終わりになる
  const shown = tail.cast.length === 0 && (usable[usable.length - 2]?.trigger === true || tail.when !== '' || (!/^(begin|calm|brighten|swell|be)$/.test(tail.def?.id ?? '') && /[。\n]/.test(text.slice(core.start, tail.start))))
  const end = marked[marked.length - 1] ?? (tail !== core && !tail.past && tail.start > core.start && (shown || (tail.cast.length > 0 && (!tail.def?.state || tail.when !== ''))) ? tail : null)
  const other = pickOther(usable, core, lead, people.filter((p) => !becomes.has(p)))
  const cast = [lead, ...(other ? [other] : []), ...people.filter((p) => p !== lead && p !== other && !becomes.has(p))]
  return {
    hero: lead, other, cast, events: usable, core, end: end === core ? null : end,
    ...tripOf(usable, core), nouns: nounsOf(parsed), settled: [...parsed.denied.map((n) => n.head), ...parsed.same.map((x) => x.from.head)], gist: gistOf(usable, core, end === core ? null : end), quote: quoteOf(text, core.start),
    sounds: parsed.sounds, unused: fromLyrics ? [] : [...new Set([...unused, ...parsed.missed, ...unreadParts(text, parsed)])].filter((u) => u.length >= 3), fromLyrics,
  }
}

/** 使えなかった言葉を見せるときに使う、文の中の名詞。曲のことや、時を言う言葉は入れない */
function nounsOf(parsed: Parsed): Story['nouns'] {
  const all = [...parsed.clauses.flatMap((c) => [...c.args, ...(c.head ? [c.head] : [])]), ...parsed.loose].flatMap((n) => [n, ...n.mates])
  return all.filter((n) => /^(who|prop|place|nature|other)$/.test(n.kind) && !SELF.test(n.head) && !PRONOUN.test(n.head) && !PAIR.test(n.head) && !ROLE.test(n.head) && !/^([0-9０-９一二三四五六七八九十]{1,2}|何)人(組)?$/.test(n.head))
    .filter((n) => !/^(音|声|曲|歌|人々|思い出|想い出|記憶|物語|日々)$/.test(n.head))
    .map((n) => ({ head: n.head, text: n.text }))
}

/** 「花に水をやる」のように「〜を」まで書いてあるのに、動きが読めなかった所。だまって落とさず、画面で見せる */
function unreadParts(text: string, parsed: Parsed): string[] {
  // 動詞が1つも読めなかった文。言い切りの形で終わっていれば、なにかのできごとを書いている
  const whole = [...text.matchAll(/[^。\n！？!?]+/g)]
    .filter((m) => !parsed.clauses.some((c) => c.verbAt >= m.index && c.verbAt < m.index + m[0].length))
    .map((m) => m[0].trim())
    .filter((s) => /[をがにで].*[うくすつぬむぶるぐただ]$/.test(s) && !/(曲|歌|ソング|サウンド|ロック|バラード|イメージ|雰囲気|テンポ|リズム)/.test(s))
  const part = parsed.loose.filter((n) => n.particle === 'を' && !parsed.clauses.some((c) => c.head?.start === n.start)).map((n) => {
    const from = Math.max(...['。', '、', '\n', '！', '？', '!', '?'].map((x) => text.lastIndexOf(x, n.start - 1))) + 1
    const rest = text.slice(n.end).search(/[。、\n！？!?]/)
    return clearWords(text.slice(from, rest < 0 ? text.length : n.end + rest)).trim()
  }).filter((p) => !whole.some((w) => w.includes(p)))
  return [...whole.map((w) => clearWords(w)), ...part]
}

/** 「お母さんへ。いつもありがとう」を、「お母さんに感謝を伝える」と読む */
function dedication(text: string): string | null {
  const m = text.match(/([一-龯ぁ-んァ-ヴー]{1,8})(へ|に)(の|[。、！!\s]|$)/)
  if (!m) return null
  const who = Object.keys(PEOPLE_EN).filter((w) => m[1].endsWith(w)).sort((a, b) => b.length - a.length)[0]
    ?? matchMotifs(m[1]).filter((x) => x.motif.kind === 'who' && m[1].endsWith(x.word)).pop()?.word
  const words = text.match(/ありがとう|感謝|ごめん|おめでとう|さよなら|さようなら/)?.[0]
  if (!who || !words) return null
  return `${who}に${/ごめん/.test(words) ? '謝る' : /おめでとう/.test(words) ? 'お祝いを言う' : /さ[よう]/.test(words) ? 'お別れを言う' : '感謝を伝える'}`
}

/** できごとが書いてある1文。長いときは、できごとのある所で切る */
function quoteOf(text: string, at: number): string {
  const from = Math.max(...['。', '！', '!', '？', '?', '\n'].map((x) => text.lastIndexOf(x, at - 1))) + 1
  const rest = text.slice(from)
  const s = (rest.match(/^[^。！!？?\n]+/)?.[0] ?? rest).trim()
  if (s.length <= 40) return s
  // できごとの動詞が入る所まで、読点の区切りで前を落とす
  const parts = s.split('、')
  let upto = 0
  const tail = parts.filter((p) => { upto += p.length + 1; return from + upto > at - 24 }).join('、')
  return tail.length <= 40 ? `…${tail}` : `${tail.slice(0, 38)}…`
}

const personNoun = (p: CastMember): Noun => ({ text: p.ja, head: p.word, mods: [], kind: 'who', motif: p.motifs[0], start: 0, end: 0, particle: '', comma: false, mates: [] })

/** 名前の書いていない、歌う人自身 */
export const mainCharacter = (src: StorySource): CastMember => ({ ...src.hero, id: 'hero', ja: '主人公', short: '主人公', en: 'the main character', source: 'fallback', word: '主人公', motifs: [BLANK_MOTIF], gone: false, plural: false, creature: false, look: undefined })

/**
 * 「彼女は図書館で本を読んでいる。ぼくは自転車で彼女に会いに行く」。語る人（ぼく）が、名前のある人とは別に動いている話か。
 * 「ぼくは探偵。」のように、同じ人だと書いてあるとき・人の説明だけの文があるときは、別の人とは決めない。
 */
function tellerApart(parsed: Parsed): boolean {
  if (parsed.same.some((x) => SELF.test(x.from.head) || SELF.test(x.to.head)) || parsed.loose.some((a) => a.kind === 'who')) return false
  const actors = parsed.clauses.filter((c) => !c.inside && !c.aside).map((c) => c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)))
  const teller = (a: Noun) => /^(私|僕|俺|わたし|あたし|ぼく|おれ)$/.test(a.head)
  return actors.some((who) => who.length === 1 && teller(who[0]) && who[0].mates.length === 0)
    && actors.some((who) => who.length > 0 && !who.some((a) => SELF.test(a.head) || PAIR.test(a.head) || /^(だれか|誰か|みんな|全員|一同)$/.test(a.head) || a.mates.some((m) => SELF.test(m.head))))
}

/** 「故郷を離れる朝、母がお弁当を手渡す」。離れるのは母ではなく、歌う人 */
function leaving(parsed: Parsed): boolean {
  const i = parsed.clauses.findIndex((c) => c.head?.kind === 'time' && /^(part|leave|goto)$/.test(c.def?.id ?? '') && !c.args.some((a) => a.kind === 'who'))
  return i >= 0 && parsed.clauses.slice(i + 1).some((c) => c.sentence === parsed.clauses[i].sentence && /^(give|seeoff|wave|hug|watchover|say|silent|cry)$/.test(c.def?.id ?? '') && c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)))
}

function chooseHero(src: StorySource, parsed: Parsed, people: CastMember[], find: (head: string) => CastMember | undefined, fromLyrics: boolean, roles: ReadonlyMap<string, CastMember>, hidden: ReadonlySet<string>, gonePeople: ReadonlySet<string>): CastMember {
  if (src.lead) return src.lead
  // 「主人公は探偵ではなく怪盗」。だれが主役かが、そのまま書いてある
  const named = src.typed ? undefined : [...roles].find(([k]) => SELF.test(k) || k === '主役')?.[1]
  if (named) return named
  // 「君がくれたギターを弾く」「ぼくが、祖母のいた灯台にあかりをともす」。
  // 名前が出てくるのが説明の中だけ・もういない人だけなら、動いているのは歌う人自身
  if (!src.typed) {
    const doing = parsed.clauses.filter((c) => !c.inside)
    const nouns = [...doing.flatMap((c) => [...c.args.filter((a) => CASE.test(a.particle)), ...(c.head ? [c.head] : [])]), ...parsed.loose].flatMap((n) => [n, ...n.mates]).filter((n) => n.kind === 'who' && !SELF.test(n.head) && !gonePeople.has(n.head) && !/^(だれか|誰か|みんな|全員|一同)$/.test(n.head) && !hidden.has(n.head))
    const me = doing.some((c) => c.args.some((a) => CASE.test(a.particle) && /^(私|僕|俺|わたし|あたし|ぼく|おれ)$/.test(a.head)))
    // 「子どもたちの笑い声が流れてくる」。声だけの人は、そこにはいない
    const heard = doing.length > 0 && doing.every((c) => c.def?.id === 'sound' || c.args.every((a) => a.kind !== 'who')) && doing.some((c) => c.def?.id === 'sound' && c.args.some((a) => VOICE.test(a.head) && a.mods.some((m) => src.hero.word === m.replace(/の$/, '') || src.hero.ja === m.replace(/の$/, '') || m.startsWith(src.hero.word))))
    if (heard && nouns.length === 0) return mainCharacter(src)
    const asked = doing.some((c) => c.args.some((a) => a.kind === 'who' && !CASE.test(a.particle)))
    if (tellerApart(parsed)) return mainCharacter(src)
    // 「彼女の手を引いて、海まで走る」。引いているのは、書いていない歌う人自身
    if (nouns.length === 0 && doing.some((c) => c.owner || ownersIn(c).length > 0)) return mainCharacter(src)
    if (nouns.length === 0 && (hidden.size > 0 || gonePeople.size > 0) && (me || !asked || hidden.size > 0)) return mainCharacter(src)
    const known = parsed.loose.some((a) => a.kind === 'who') || nouns.some((n) => parsed.clauses.some((c) => c.args.some((a) => a.start === n.start) && c.args.some((a) => a.kind === 'who' && SELF.test(a.head))))
    if (me && !known && nouns.length === 0) return mainCharacter(src)
  }
  // 「彼が主人公を待っている」。主人公と書いてあれば、彼は相手
  if (!src.typed && src.hero.source === 'fallback' && [...parsed.clauses.flatMap((c) => c.args), ...parsed.loose].some((a) => a.head === '主人公')) return mainCharacter(src)
  // 「親友とのけんかのあと、二人が笑い合う」。二人は、歌う人と親友
  const mate = !src.typed && people.length === 1 && !PAIR.test(people[0].word) && parsed.clauses[0]?.args.some((a) => a.kind === 'who' && a.particle === 'と' && find(a.head) === people[0])
    && !parsed.clauses.some((c) => c.args.some((a) => a.kind === 'who' && CASE.test(a.particle) && !PAIR.test(a.head))) && parsed.clauses.some((c) => c.args.some((a) => PAIR.test(a.head) && a.mods.length === 0))
  if (mate) return mainCharacter(src)
  // 「二人で黙っている」。ほかに名前が無ければ、二人が主役
  if (!src.typed && people.length === 1 && PAIR.test(people[0].word)) return people[0]
  // 「…歩いているのを見てしまう」。見ているのは、名前の書いていない、歌う人
  if (!src.typed && src.hero.source === 'fallback' && parsed.clauses.some((c, i) => /^(見る|見つける|見かける|目撃する)$/.test(c.plain) && parsed.clauses[i - 1]?.reading.link === 'のを' && !c.args.some((a) => a.kind === 'who' && a.particle === 'は'))) return src.hero
  // 「友達ができる」。できるのは友達でも、話の主役は歌う人
  // 「コンビニで働く青年と、毎晩来る女性の物語」。先に書いてある人が主役
  if (!src.typed && people.filter((p) => !p.gone).length >= 2 && parsed.clauses.some((c) => /(物語|話|ストーリー)$/.test(c.head?.head ?? '') && people.some((p) => c.head?.mods.some((m) => m === `${p.word}の`)))) return people.find((p) => !p.gone) as CastMember
  const main = parsed.clauses.filter((c) => !c.aside && !c.inside && c.plain !== 'できる')
  // 「彼女が乗った飛行機を見送る」。見送っているのは、彼女ではなく、歌う人
  const sent = main.length === 1 && /^(seeoff|wait|chase|miss|search)$/.test(main[0].def?.id ?? '') && !main[0].args.some((a) => a.kind === 'who' && CASE.test(a.particle))
    && parsed.clauses.some((c) => c.aside && c.head && c.head.kind !== 'who' && main[0].args.some((a) => a.start === c.head?.start) && c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)))
  if (!src.typed && (sent || leaving(parsed))) return mainCharacter(src)
  if (!src.typed && main.length < parsed.clauses.filter((c) => !c.aside).length && !main.some((c) => c.args.some((a) => a.kind === 'who' && CASE.test(a.particle)))) return mainCharacter(src)
  const subjects = main.flatMap((c) => {
    const s = c.args.filter((a) => a.kind === 'who' && CASE.test(a.particle)).pop() ?? (c.head?.kind === 'who' ? c.head : undefined)
    // 「老犬と少年が」は、人のほうを主役にする
    return s ? [[...s.mates, s].find((x) => !x.motif?.creature) ?? s.mates[0] ?? s] : []
  }).map((n) => find(n.head)).filter((p): p is CastMember => p !== undefined && !p.gone)
  // 「レコードに針を落とすと、祖母が踊り出す」。針を落とすのは祖母ではなく、歌う人
  const at0 = main.findIndex((c) => c.reading.link === 'と')
  const alone = at0 >= 0 && main.slice(0, at0 + 1).every((c) => c.sentence === main[at0].sentence && !c.args.some((a) => CASE.test(a.particle)) && c.head?.kind !== 'who')
  const when = main[alone ? at0 : 0]
  const second = main[(alone ? at0 : 0) + 1]
  if (!src.typed && !fromLyrics && when && second && second.sentence === when.sentence && when.reading.link === 'と' && !when.args.some((a) => CASE.test(a.particle)) && when.head?.kind !== 'who' && when.def && !when.def.sight && !THINKS.test(second.def?.id ?? '')
    && second.args.some((a) => a.kind === 'who' && a.particle === 'が' && a.start > when.verbAt)) return mainCharacter(src)
  // 「ギタリストの弦が切れる。観客が歌う」。はじめに困っているのはギタリストで、観客の話ではない
  const broken = main[0]?.args.find((a) => CASE.test(a.particle) && a.kind !== 'who' && /(弦|ギター|靴|ひも|翼|剣|車|バイク|自転車|傘|マイク|声|指|手|足)$/.test(a.head))
  const holder = broken?.mods.map((m) => m.replace(/の$/, '')).find((m) => has(PEOPLE_EN, m) && !SELF.test(m) && !gonePeople.has(m))
  if (!src.typed && !fromLyrics && holder && main[0]?.def?.id !== 'sound') {
    const same = find(holder)
    if (same) return same
    const m = matchMotifs(holder).filter((x) => x.motif.kind === 'who' && x.word === holder).pop()?.motif
    const fresh = personOf({ text: holder, head: holder, mods: [], kind: 'who', motif: m, start: 0, end: 0, particle: '', comma: false, mates: [] })
    people.unshift(fresh)
    return fresh
  }
  // 「オーケストラが鳴りやむと、バイオリニストが…」。まとまりよりも、名前のあるひとり
  const crowds = /^(オーケストラ|楽団|観客|聴衆|群衆|みんな|全員|人々|客)$/
  if (subjects.length > 1 && crowds.test(subjects[0].word)) subjects.sort((a, b) => Number(crowds.test(a.word)) - Number(crowds.test(b.word)))
  // 歌詞で名前の出てくる人（母さん・君）は、たいてい歌う人の相手
  if (fromLyrics && !src.typed) return src.hero
  // 「砂漠を旅するキツネと少年。」のように、人の説明だけで始まるもの
  const told = parsed.clauses.find((c) => c.aside && c.head?.kind === 'who' && !/^(と|に|を|から|へ)$/.test(c.head.particle))?.head
  // 「歌っていたミュージシャンのまわりに、人が集まる」。まん中にいる人が主役
  const around = parsed.clauses.find((c) => c.aside && /^(まわり|周り|そば|もと)$/.test(c.head?.head ?? ''))?.head?.mods.map((m) => m.replace(/の$/, '')).find((m) => find(m))
  // 「犯人は少女。鏡を割って逃げる」。あとの文に主語が無ければ、その少女の話
  let first = subjects[0] ?? (around ? find(around) : undefined) ?? [...roles.values()].find((p) => parsed.same.length > 0 && !p.gone) ?? (told ? find([...told.mates, told].find((x) => !x.motif?.creature)?.head ?? told.head) : undefined)
  // 「母に、手紙を書く」。書く人が書いていなければ、それは歌う人自身
  const open = main[0]
  if (first && open && !open.def?.sight && !open.args.some((a) => CASE.test(a.particle)) && open.head?.kind !== 'who' && open.args.some((a) => a.kind === 'who')) first = undefined as unknown as CastMember
  if (!first && main.length > 0 && !src.typed && src.hero.source !== 'fallback' && open?.args.some((a) => a.kind === 'who' && src.hero.ja.includes(a.head))) {
    return mainCharacter(src)
  }
  if (src.typed) {
    // 登場人物の欄に書いた人が、説明の中のだれのことかを合わせる
    const same = people.find((p) => !p.gone && p.motifs.some((m) => m.id !== 'free' && src.hero.motifs.some((h) => h.id === m.id))) ?? first
    if (!same) return src.hero
    return Object.assign(same, { ...src.hero, word: same.word, short: src.hero.short, gone: false })
  }
  // 「もう一人の自分が、鏡の向こうで笑う」。見ているのは、主人公のほう
  if (first?.double) return mainCharacter(src)
  if (first && !(src.hero.source === 'description' && src.hero.score >= 15)) {
    if (first.word === src.hero.word) first.look ??= src.hero.look
    return first
  }
  if (src.hero.source !== 'fallback' && !/と/.test(src.hero.ja)) {
    // もう1人と区別がつく英語にしたいので、名前の英語はこちらのものを使う
    const same = people.find((p) => !p.gone && (p.word === src.hero.word || p.ja === src.hero.ja || (src.hero.ja.endsWith(p.word) && p.word.length >= 2)))
    if (same) { same.look ??= src.hero.look; return same }
    // 「東京で働く女の人に、連絡が来る」。登場人物の「女」は、話の中の「女の人」のこと。2人に分けない
    const alike = people.find((p) => !p.gone && samePerson(p, src.hero.word))
    if (alike) { alike.look ??= src.hero.look; return alike }
  }
  return first ?? (people.some((p) => !p.gone) && parsed.clauses.length === 0 ? people.find((p) => !p.gone) as CastMember : src.hero)
}

export function pickOther(events: StoryEvent[], core: StoryEvent, lead: CastMember, people: CastMember[]): CastMember | null {
  const count = new Map<CastMember, number>()
  const add = (p: CastMember | null | undefined, n: number) => { if (p && p !== lead) count.set(p, (count.get(p) ?? 0) + n) }
  for (const e of events) {
    const rate = e === core ? 3 : 1
    add(e.to, rate * 0.9)
    e.cast.forEach((c) => add(c, rate))
  }
  for (const p of people) add(p, 0.2)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

function journeyOf(parsed: Parsed, placeFound: (n: Noun) => Found | null): Story['journey'] {
  const turned = parsed.clauses.find((c) => /^(変える|作り変える|作りかえる|つくり変える|生まれ変わらせる)$/.test(c.plain) && !c.reading.neg)
  const was = turned?.args.find((n) => n.particle === 'を' && n.kind === 'place')
  const now = turned?.args.find((n) => n.particle === 'に' && n.kind === 'place')
  if (was && now) {
    const [a, b] = [placeFound(was), placeFound(now)]
    if (a && b && a.id !== b.id) return { from: a, to: b }
  }
  const nouns = [...parsed.clauses.flatMap((c) => c.args), ...parsed.loose]
  const from = nouns.find((n) => /^(から|からは)$/.test(n.particle) && (n.kind === 'place' || n.kind === 'time' || n.kind === 'nature'))
  const to = nouns.find((n) => n.kind === 'place' && /^(に|へ|まで|を)$/.test(n.particle) && (!from || n.start > from.start)
    && parsed.clauses.some((c) => c.args.includes(n) && c.def?.travel && (n.particle !== 'を' || c.plain === '目指す')))
  if (!from || !to) return null
  // 「山の夜明けから」の場所は、山
  const inner = from.kind === 'place' ? from : (() => {
    const m = matchMotifs(from.text).find((x) => x.motif.kind === 'place')
    return m ? { ...from, text: m.word, head: m.word, mods: [], motif: m.motif, kind: 'place' as const } : null
  })()
  const a = inner && placeFound(inner)
  const b = placeFound(to)
  return a && b && a.id !== b.id ? { from: a, to: b } : null
}

/** できごとを、主語と読点でつないで1文にする。同じ人が続くときは、主語をくり返さない */
export function gistOf(events: StoryEvent[], core: StoryEvent, end: StoryEvent | null): string {
  const main = events.filter((e) => e === core || e === end || (e.trigger && [core, end].includes(events[events.indexOf(e) + 1])))
  // 「小さなオルゴールを持っている」は、できごとではなく、その人のようす。人の前に付ける
  const carried = main.length === 1 ? events.find((e) => e !== core && !e.past && !e.marker && /^(持つ|もつ|手に持つ)$/.test(e.plain) && e.thing && e.cast[0] === core.cast[0]) : undefined
  if (carried?.thing) return `${carried.thing.ja}を持った${joinEvents(main, core, end, `${carried.thing.ja}${core.said}`.length <= 40)}`
  // 1つしか無いときは、前のできごとも入れて話にする
  if (main.length === 1) {
    const extra = events.find((e) => e !== core && !e.inside && !e.past && e.def?.id !== 'begin' && e.def?.id !== 'be' && !(e.aside && e.def?.state && e.cast[0] === core.cast[0]))
    if (extra && `${extra.said}${core.said}`.length <= 34) main.push(extra)
  }
  main.sort((a, b) => a.start - b.start)
  // ほかのできごとも、読みやすい長さに収まるうちは入れる。書いた人の話を、短くしすぎない
  for (const e of events) {
    if (main.includes(e) || e.inside || e.past || e.aside || /^(live|hold|have|wear)$/.test(e.def?.id ?? '') || e.def?.id === 'begin' || e.def?.id === 'be' || main.length >= 4) continue
    const longer = [...main, e].sort((a, b) => a.start - b.start)
    if (joinEvents(longer, core, end, true).length <= 46) main.splice(0, main.length, ...longer)
  }
  // 場所も書いてあれば入れる。長くなりすぎるときは、できごとだけにする
  const full = joinEvents(main, core, end, true)
  return full.length <= 46 ? full : joinEvents(main, core, end, false)
}

/** 「翌朝、」「10年後に」。そのできごとの前に書いてある、時間がたったことを言う言葉 */
function laterOf(text: string, c: Clause): string {
  const from = Math.max(...['。', '\n', '！', '？'].map((x) => text.lastIndexOf(x, c.verbAt - 1))) + 1
  const m = text.slice(Math.max(from, c.start - 12), c.verbAt).match(/(夜が明けると|朝が来ると|朝になると|ある(?:朝|日|夜|晩)|翌朝|翌日|次の日|つぎの日|次の朝|数年後|数日後|何年後か|何年か後|[0-9０-９一二三四五六七八九十百]+(年|日|か月|ヶ月|時間)後|[一-龯]{1,3}式の日)/)
  return m ? m[0] : ''
}

function joinEvents(main: StoryEvent[], core: StoryEvent, end: StoryEvent | null, places: boolean): string {
  let who = ''
  return main.map((e, i) => {
    const last = i === main.length - 1
    // 「眠る娘が眠り」とくり返さない
    const name = e.cast.map((c) => (i === 0 && !(c.ja !== c.short && c.ja.startsWith(e.plain)) ? c.ja : c.short)).join('と')
    const both = e.cast.length > 1 && i > 0
    const already = /(ふたり|二人|2人|２人|[三四五六七八九3-9３-９]人)(で|とも)/.test(e.said)
    // 「主人公が、君がくれたギターを弾く」。「が」が続くときは、読点で区切る
    const pause = /^(?:(?![をにでへは、])[^、]){1,8}(?<!な)が/.test(`${places && (e === core || e === end) ? e.where : ''}${e.said}`) ? '、' : ''
    const subject = !name || name === who || (i > 0 && e.cast[0] && who.endsWith(e.cast[0].short) && !who.endsWith(`と${e.cast[0].short}`)) || already ? '' : both ? `${'二三四五六七八九'[e.cast.length - 2] ?? '全'}${e.cast.length > 9 ? '員' : '人'}が` : `${name}が${pause}`
    // 「猫と一緒に泣く」。ずっと同じふたりの話なら「二人で」のまま
    const joined = name !== who && e.cast.length === 2 && e.cast.some((x) => x.creature)
    who = name || who
    const lead = `${e === end && i > 0 && e.marker === 'end' && !e.when ? '最後は' : ''}${i > 0 && e.when ? `${e.when}、` : ''}`
    const at = places && (e === core || e === end) ? e.where : ''
    const body = at + (both && !already && subject === '' && e.def?.rel === false ? `${joined ? `${e.cast.slice(1).map((x) => x.short).join('と')}と` : '二人で'}${e.said}` : e.said)
    // 「スノードームをのぞくと、スノードームの中に」とくり返さない
    const prev = main[i - 1]
    if (prev?.trigger && prev.thing && body.startsWith(`${prev.thing.short}の中に、`)) return `${lead}${body.slice(prev.thing.short.length + 1)}`
    const tail = last ? body : e.trigger ? `${body}と` : joinForm(body)
    return `${lead}${subject}${tail}`
  }).join('、')
}

/** 「追いかける」→「追いかけ」。文を次へつなぐ形 */
function joinForm(body: string): string {
  // 「海へ出、」「夢を見、」は読みにくいので、1文字になる動詞は「出て、」とつなぐ
  if (/(^|[^一-龯])[出見寝着得来]る$/.test(body)) return body.replace(/る$/, 'て')
  // 「毎朝来、」とは言わない
  if (body.endsWith('来る') && !body.endsWith('出来る')) return body.replace(/る$/, 'て')
  if (body.endsWith('ちゃう')) return body.replace(/う$/, 'って')
  if (body.endsWith('てくる')) return body.replace(/くる$/, 'きて')
  if (body.endsWith('いる')) return body.replace(/いる$/, 'いて')
  // 打ち消しは、どの形で残っていても「〜ず」でつなぐ
  if (/(ずに|ないで|なくて)$/.test(body)) return body.replace(/(ずに|ないで|なくて)$/, 'ず')
  if (body.endsWith('ていない')) return body.replace(/いない$/, 'おらず')
  if (body.endsWith('しない')) return body.replace(/しない$/, 'せず')
  if (body.endsWith('ない')) return body.replace(/ない$/, 'ず')
  return continuative(body)
}

/** そのできごとを、主語まで入れた1文にする */
export const sentenceOf = (c: StoryCut): string => (c.cast.length === 0 ? c.ja : `${c.cast.map((x) => x.short).join('と')}が、${c.ja}`)
