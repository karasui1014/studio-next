import { matchMotifs, type Motif, type MotifKind, type MotifMatch } from '../motifs'
import { classOf, continuative, guessVerb, readConjugation, type Reading } from './inflect'
import { GATHERING, VOICE, ABSTRACT_NOUN, ADJECTIVES, ADJ_WORD, EXTRA_NOUNS, PEOPLE_EN, PLACE_OF, SONG_NOUN, SOUND_OF, SOUND_SOURCE, THINGS_EN } from './lexicon'
import { EVENT_NOUNS, KNOWN_VERBS, bareVerb, verbEn, verbOf, type VerbDef } from './verbs'

/**
 * 日本語の説明を「だれが・だれ（何）を・どこで・どうする」の節に分ける。
 *
 * 前から順に、名詞のまとまり（「子どものころの街」＋「が」）と、動詞（「のぞくと」）に切り、
 * 動詞が出てくるたびに、そこまでにたまった名詞を結びつけて1つのできごとにする。
 * 「初雪を見上げる女性」のように、動詞のすぐあとに名詞が来たら、その名詞を主語や目的語に当てはめる。
 * 読めなかった所は、読めなかったと分かるように、文字の位置を必ず残す。
 */

export type NounKind = MotifKind | 'sound' | 'song' | 'abstract' | 'other'

export interface Noun {
  /** 「灯火の港町」のように、前につく言葉まで入れた呼び名 */
  text: string
  /** 「港町」 */
  head: string
  /** 「灯火の」「小さな」 */
  mods: string[]
  kind: NounKind
  motif?: Motif
  start: number
  end: number
  particle: string
  comma: boolean
  /** 「探偵と怪盗が」の、いっしょに書かれた人や物 */
  mates: Noun[]
  /** 「足跡だけが残る」の「だけ」 */
  only?: boolean
  /** 「海に向かって」。「海に」だけにすると、何をしているのか分からなくなる */
  toward?: boolean
  /** 「君がくれたギター」のように、説明まで入れた呼び名にしたときの英語（relative.ts） */
  en?: string
  /** 「宝石をめぐって」「花束を手に」。2つ以上の言葉でできた助詞の英語。{x} に名詞が入る */
  bond?: string
}

export type Marker = 'start' | 'chorus' | 'end' | null

/** 読み取ったままの節 */
export interface Clause {
  plain: string
  def?: VerbDef
  reading: Reading
  args: Noun[]
  adverbs: { text: string; at: number }[]
  /** 「見上げる女性」の女性。関係のある名詞 */
  head?: Noun
  /** 「帰郷した女が、汽車を待つ」の「帰郷した」。人や物の説明で、いま起きていることではない */
  aside: boolean
  /** 「祖母のいた灯台」の「いた」。中の人は、この話の主役ではない（relative.ts） */
  inside?: boolean
  /** その説明を、物や場所の呼び名に入れたか */
  labeled?: boolean
  /** 呼び名に入れただけで、1枚の画にはしない説明（「燃える家」） */
  still?: boolean
  /** 「母の名前を呼ぶ」の母。動きの言葉の中に入っていて、助詞では受けていない人 */
  owner?: Noun
  /** 書かれたままの動詞（「声をかけられない」） */
  raw: string
  /** 「最後の花火を上げる」の「最後の」。物の名前まで動詞に入れたとき、前の言葉を残す */
  front?: string
  marker: Marker
  sentence: number
  start: number
  end: number
  verbAt: number
}

export interface Parsed {
  clauses: Clause[]
  /** 動詞につながらなかった名詞（「ミラーボールの光とギターの歪み。」） */
  loose: Noun[]
  /** 音のこととして読んだ言葉（「ギターの歪み」） */
  sounds: string[]
  /** 「最初は」「サビで」などの、流れの言葉の位置 */
  marks: { start: number; end: number }[]
  /** 「ドラゴンは優しくて」。動きではないので映せないが、だまって捨てずに見せる */
  missed: string[]
  /** 「探偵ではなく怪盗」の探偵。ちがうと言っているだけなので、登場人物にしない */
  denied: Noun[]
  /** 「主人公は怪盗。」。左の呼び名は、右の人のこと */
  same: { from: Noun; to: Noun }[]
}

/**
 * 「〜をめぐって」「〜に沿って」のように、動詞の形をしていても助詞の仲間であるもの。
 * 動詞として読むと、そこで節が切れて、ほんとうの動きがどこかへ行ってしまう。
 * 動詞として書くこともある言葉（かける・のせる・向かう）は、前の名詞とうしろの動きを見て決める。
 */
const BONDS: { re: RegExp; en: string; when?: (head: string, rest: string, before: string) => boolean }[] = [
  { re: /^を(めぐって|めぐり(?=[、一-龯])|巡って|巡り(?=[、一-龯]))/, en: ' over {x}', when: (h, rest) => /^、?.{0,16}?(争|戦|闘|競|対立|対決|勝負|かけひき|駆け引き|けんか|ケンカ|喧嘩|もめ|揉め|奪い合|火花|にらみ合|睨み合|ぶつか|言い合|言い争|だまし合|騙し合|決闘|張り合|騒|賭)/.test(rest) && !/(街|町|世界|島|国|海|店|寺|神社|季節|公園|名所)$/.test(h) },
  { re: /^をかけて/, en: ', with {x} at stake', when: (h, rest) => STAKE.test(h) || (/^、?.{0,16}?(戦|闘|争|競|勝負|対決|挑|腕を振|歌|うた|踊|走|投げ|打|決闘|バトル|試合|レース|ぶつか|たたか)/.test(rest) && !/(めがね|メガネ|眼鏡|サングラス|布団|ふとん|毛布|エプロン|マフラー|鍵|カギ|魔法|呪い|術|音楽|曲|レコード|橋|声|電話|水|塩|時間|年|月|手|足|縄|ロープ|はしご|マスク|アイロン|ブレーキ|エンジン|迷惑|情け)$/.test(h)) },
  { re: /^(に|へ)向かって(?!い[るたてまっ]|る|た)/, en: '', when: (_h, rest) => !/^[。\n]?$/.test(rest) && (/^[一-龯]/.test(rest) || /^、?.{0,14}?(走|はし|歩|ある|叫|さけ|歌|うた|投げ|飛|とぶ|とび|とん|手を|泳|およ|進|すす|吠|ほえ|駆|かけ|祈|いの|吹|弾|話|語|笑|わら|漕|こぐ|こぎ|こい|伸ば|のば|落ち|昇|のぼ|登|旅|向け|放|射|撃|怒鳴|どな|つぶや|ささや|敬礼|礼をす)/.test(rest)) },
  { re: /^に(のせて|乗せて|載せて)/, en: ', letting {x} carry it', when: (h, rest, before) => /(風|歌|メロディー?|旋律|リズム|ビート|音楽|曲|電波|紙飛行機|風船|シャボン玉|ピアノ|ギター|音|音色|声|歌声|口笛|手紙|言葉|花びら|流れ星|灯籠|ランタン|小瓶|笹舟)$/.test(h) && !/^、?(い[るた])/.test(rest) && (/(思い|想い|願い|祈り|気持ち|心|言葉|夢|希望|愛|感謝|メッセージ|悲しみ|涙|声|歌|歌声|メロディー?|恋|さよなら|ありがとう|記憶|思い出|笑い声)を$/.test(before) || /^(風|リズム|メロディー?|旋律|ビート|電波|音楽)$/.test(h)) },
  { re: /^に(のって|乗って)/, en: ', carried on {x}', when: (h) => /^(風|夜風|春風|潮風|そよ風|リズム|メロディー?|ビート|電波|音楽)$/.test(h) },
  { re: /^に照らされ(て|ながら)/, en: ', lit by {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(包まれて|つつまれて|包まれながら)/, en: ', wrapped in {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(打たれて|打たれながら)/, en: ', drenched by {x}', when: (h, rest) => /(雨|滝|夕立|嵐)$/.test(h) && /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(まぎれて|紛れて)/, en: ', blending into {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(かき消されて|かきけされて)/, en: ', drowned out by {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(濡れて|ぬれて|濡れながら|ぬれながら)/, en: ', soaked by {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(吹かれて|吹かれながら)/, en: ', with {x} blowing', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(揺られて|ゆられて|揺られながら|ゆられながら)/, en: ', rocked by {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(囲まれて|かこまれて)/, en: ', surrounded by {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(見守られて|見守られながら)/, en: ', watched over by {x}', when: (_h, rest) => /[一-龯ぁ-ん]/.test(rest) },
  { re: /^に(導かれて|誘われて|さそわれて|引き寄せられて)/, en: ', drawn by {x}', when: (h, rest) => !/(人|母|父|友達|恋人|彼|彼女|少年|少女|男|女)$/.test(h) && /[一-龯ぁ-ん]/.test(rest) },
  { re: /^を(手に|片手に)(?!し|す|と[るっり]|入)/, en: ' with {x} in hand' },
  { re: /^を背に(?!し|す)/, en: ', with {x} behind them' },
  { re: /^を背中に(?=[、一-龯]?(立|走|歩|歌|踊|弾|去|手|笑))/, en: ', with {x} behind them', when: (h) => /(日|空|海|月|街|町|山|光|炎|花火)$/.test(h) },
  { re: /^を(バックに|背景に)(?!し|す)/, en: ', with {x} in the background' },
  { re: /^を横目に(?!し|す)/, en: ', glancing at {x} in passing' },
  { re: /^を(前に|目の前に)(?!し(?!て)|す)(して)?/, en: ' in front of {x}' },
  { re: /^をよそに/, en: ', paying no attention to {x}' },
  { re: /^をきっかけに(して)?/, en: ', set off by {x}' },
  { re: /^を(はさんで|挟んで|隔てて|へだてて)/, en: ', with {x} between them' },
  { re: /^を(通して|とおして|通じて)/, en: ' through {x}' },
  { re: /^に(沿って|そって)/, en: ' along {x}' },
  { re: /^(について(?!い|行|来|く[るれ])|に関して|にまつわる(?=.))/, en: ' about {x}' },
  { re: /^に(対して|たいして)/, en: ' toward {x}' },
  { re: /^(とともに|と共に)/, en: ' along with {x}' },
  { re: /^(なしで|抜きで|無しで)/, en: ' without {x}' },
  { re: /^のおかげで/, en: ' thanks to {x}' },
  { re: /^のせいで/, en: ' because of {x}' },
]
/** かけて争うもの。これが前にあれば、うしろを見なくても「〜をかけて」は助詞 */
const STAKE = /^(命|いのち|人生|青春|最後の夏|夏|大会|決勝|甲子園|誇り|プライド|意地|運命|未来|世界の運命|王座|名誉|存亡|優勝|解散|存続|引退|進退|昇格|すべて|全て|全部)$/

/** 「夢と現実のあいだ」「光と影のはざま」。2つの名詞の間を言う、ひとかたまりの場所 */
export const BETWEEN = /^([一-龯々ァ-ヴーA-Za-z0-9０-９][^、。「」\nをがはにでと\s]{0,7}?|こども|ゆめ|ひかり|うそ)と([^、。「」\nをがはにでと\s]{1,8}?)の(間|あいだ|はざま|狭間|境目|さかいめ|境界|すきま|隙間)(?=(の|で|に|を|へ|から|は|が|も)|[、。]|$)/

const PARTICLES = /^(を頼りに|をたよりに|を手がかりに|を胸に(?=、|[一-龯])|のために|のため(?=[、。])|の代わりに|のかわりに|として|からの|までの|への|での|との|とは|には|では(?!ぐれ|じめて)|じゃ(?=な[くい])|へは|からは|まで|から|だけを|だけが|だけの|だけ|しか|より|って|が|は|を|に|で|と|へ|も|の|や)/
const SPACE = /[\s\u3000]/
const STOP = /[、。,.!！?？「」『』()（）\n・…―—〜~]/

/** 名詞の前後の「〜が」「〜と」ではなく、動詞の送りがなの一部であるもの */
const VERB_KANA = /^([上下曲転広繋拡挙塞仕]が[らりるれろっ]|落と[さしすせそ]|積も[らりるれっ]|[逃剥焦脱騒泳仰]が[さしすせそ]|[燃冷増癒費絶]や[さしすせそ]|[奏撫愛茹]で[るて]|[動乾明]か[さしすせそ]|向か[わいうえおっ])/

const MARKERS: [RegExp, Marker][] = [
  [/^(最初|はじめ(?!て)|始め|冒頭|出だし|イントロ|序盤)(は|に|では|で|には|から)?(?=[、\s一-龯ァ-ヴぁ-ん])/, 'start'],
  [/^(大サビ|ラスサビ|最後のサビ|サビ)(では|で|は|に|には|から)(?=[、\s一-龯ァ-ヴぁ-ん])/, 'chorus'],
  [/^(いちばん最後|最後の最後|最後|ラスト|結末|エンディング|終わり|終盤|クライマックス)(には|に|は|では|で)(?=[、\s一-龯ァ-ヴぁ-ん])/, 'end'],
  [/^(やがて|ついに|とうとう|いつしか)、?/, null],
]

const ADVERBS = /^((ちゃん|きちん)と(?!した)|(しっかり|のんびり|ぼんやり|にっこり|ばったり|きっちり|さっぱり|あっさり|ひっそり|うっとり|ぐっすり)(と)?(?!し[てた]|す)|いきなり|うっかり|やっぱり|[0-9０-９一二三四五六七八九十百千何数]+(年|日|か月|ヶ月|時間|週間)(が)?(たって|経って|たつと|経つと|たったら|経ったら|後|ののち)、?(?![のにで])|(だれ|誰)にも(言わ|告げ|話さ|伝え|知らせ|見つから|気づかれ|気付かれ|見られ|かけ)ずに|([一-龯ァ-ヴー]{1,6}が)?(見えなくなる|いなくなる|聞こえなくなる|夜が明ける|朝が来る|日が暮れる|声がかれる|力つきる|力尽きる)まで|(だれ|誰)(にも|とも|も)(?!いな|居な)|(だまって|黙って)(?!い|る|た)|無言で|何も言わずに|ひとり(?=もう一度|静かに|だまって|黙って)|[0-9０-９一二三四五六七八九十百千何数]+(年|日|か月|ヶ月|時間|週間)(ぶりに|ぶりの|後に|後の)|裸足で|はだしで|久しぶりに|ひさしぶりに|ゆっくり(と)?|そっと|ずっと|きっと|もっと|やっと|ふと|じっと|そして|それから|自分らしく|らしく|大声で|大きな声で|小声で|雨の中|雪の中|けれど|けど|でも|だけど|しかし|まるで|いつも|いつまでも|どこまでも|何度も|なんども|もう一度|もういちど|一度だけ|一度|また(?!が[らりるれろっ])|(後ろ|うしろ|背後|後方|真後ろ)から(?=[^、。]{0,14}?(れ|呼|抱|声|押|追|襲|目隠))|もう(?!一人の|ひとりの|1人の|１人の|一つの|ひとつの|片方の)|[一二三四五六七八九十百千何数0-9０-９]+(年|か月|ヶ月|日|時間)かけて|まだ|すぐ(に)?|突然|急に|静かに|激しく|強く|優しく|やさしく|高く|遠く(?!の)(へ|に|まで|から)?|近く(で|に)?|大きく|小さく|楽しく|元気に(?!な[るりっれ])|ちょっと(?=元気に)|(?:少し|すこし)(?=元気に)|少しずつ|だんだん(と)?|どんどん|少しだけ|少し|ひとりでに|一度だけ|いちどだけ|[一-龯ァ-ヴー]{1,6}のふりをして|(結局、?)?(自分|じぶん)で(?=[一-龯])|結局|けっきょく|(ひとり|一人)だけ(?=[一-龯ァ-ヴ])|ひとりで(?!に)|一人で|ひとり(?=[一-龯々])(?!暮|旅|親|娘|息子|言|っ子|占|芝居|歩)|代わりに|かわりに|((最後|ありったけ|残り|残った)の?)?(力|勇気|声)を(ふりしぼって|振りしぼって|振り絞って)|ひとりきりで|一人きりで|ふたりで|二人で|二人とも|ふたりとも|２人で|2人で|ふたりきりで|二人きりで|みんなで|全員で|いっしょに|一緒に|互いに|お互いに|向かい合って|毎晩|毎日|毎朝|毎年|今日(も|は)?|今夜(も|は|だけは)?|明日(は|も)?|昨日|いつか|今も|いまも|今は|いまは|昔(は|から)?|むかし(は)?|とても|すごく|ただ|ひたすら|全力で|必死に|夢中で|こっそり(と)?|はじめて(?!の)|初めて(?!の)|(年|月|週|日)に[一二三四五0-9０-９]+(度|回)(だけ)?|[一二三四五六七八九十百千何数0-9０-９]+(枚|本|個|輪|冊|匹|つ|粒|口)ずつ|(画面|窓|ガラス|電話|フェンス|壁)(越|ご)しに|あの日(?=[一-龯])|半分(?=[一-龯])|最後に(?=[一二三四五六七八九十]?[一-龯])(?!最後に.{0,8}(が|は))|(壁|空|夜空|青空|画面|部屋|街|町|床|教室|会場|ページ|紙|窓|天井)いっぱいに|最初に|いちばんに|一番に(?!な)|真っ先に|まっさきに|順番に|交互に|交代で|かわるがわる|代わる代わる|次々(と|に)|昼休みに|休み時間に|放課後に|[一二三四五六七八九十百千何数0-9０-９]+(年|日|か月|ヶ月|時間)間?(?=[、一-龯])(?![一二三四五六七八九十百千何数0-9０-９]*(年|日)?(生|目|後|前|越|組|記))|片手に|両手に|まっすぐ(に)?|ぎゅっと|ぽつんと|ひとつずつ|一つずつ|一人ずつ(に)?|一歩ずつ|力いっぱい|思いきり|思い切り|最後まで|朝まで|夜明けまで|夜通し|一晩中|一日中|どこかで|どこかへ|どこか|誰かに|なぜか|本当は|ほんとうは|自分で|自ら|その(?=とき|後|あと)|それでも|だから|実は|じつは|[何数]+(年|日|か月|ヶ月|時間|週間)も|ある(日|朝|夜|晩)|[三四五六七八九3-9３-９]人(全員)?で(?!は))/

/** 「早い・短い・赤い」の、「い」の前。動きのようす（早く・短く）と、動詞ではない言い切り（楽しかった）の両方で使う */
const ADJ_STEM = '(?:素早|細長|青白|手早|冷た|細か|小さ|大き|明る|暖か|温か|あたたか|あったか|柔らか|軟らか|やわらか|重た|眠た|幅広|力強|奥深|早|速|遅|短|長|薄|濃|厚|細|太|赤|青|白|黒|黄色|茶色|低|高|深|浅|固|硬|堅|軽|重|鋭|鈍|丸|まる|甘|辛|苦|渋|熱|暑|寒|暗|淡|広|狭|若|古|荒|痛|強|弱|近|遠|眠|怖|こわ|つら|辛|つめた|かた|ふか|はや|なが|みじか|うす|せつな|切な|儚|はかな|可愛|かわい|仲良|しつこ|すご|いち早|[一-龯々]{1,2}し|うれし|たのし|さびし|さみし|かなし|くやし|やさし|はずかし|なつかし|まぶし|おいし|いとし|やかまし|いそがし|くるし|すばらし|たくまし|つつまし|ひさし|みずみずし|はげし|むなし|まぶし)'
/** 「早く起きる」「髪を短く切る」「白く光る」。表に無いと「早く」という動詞と読んで、「朝早き、起き」という話になってしまう */
const KU_ADVERB = new RegExp(`^${ADJ_STEM}く(?!な[いるっりれら]|す[るれ]|し[てたなま、。]|さ[れせ]|て|は|$|[、。])(から|まで|に)?`)
/** 「朝早く」「夜遅くまで」。時間帯が書いてあるので、いつのことかも残す */
const CLOCK_ADVERB = /^((朝|あさ|早朝|夜|よる|夕方|午後|毎朝|毎晩)?(早く|遅く)|夜遅|早朝)(から|まで|に)(?=[、。\s一-龯々ァ-ヴーぁ-ん])|^(朝|あさ|夜|よる|夕方|毎朝|毎晩)(早く|遅く)(?=[、。\s一-龯々ァ-ヴーぁ-ん])/
/** 「とても楽しかった」「うれしくて」。気持ちを言い切っている所。動きではないので画にはできないが、だまって捨てない */
const FELT = new RegExp(`^(?:とても|すごく|すっごく|めちゃくちゃ|本当に|ほんとうに|ほんとに|なんだか|ちょっと|少し)?${ADJ_STEM}(?:かった|くなかった|くない|い|くて)(?=(?:です|けど|けれど|から|ので|のに|し|な[あぁ]?|よ|ね|ん(?:だ|です))*(?:[、。\\s]|$))`)
/** 「海はきれいだった」「すごく幸せでした」 */
const FELT_NA = /^(?:とても|すごく|本当に|ほんとに)?(きれい|綺麗|にぎやか|賑やか|しあわせ|幸せ|残念|大変|楽しみ|すてき|素敵|最高|最悪|ひま|暇|退屈|無事|平和|不安|夢みたい|大好き)(だった|でした|です|だ)(?=(?:けど|けれど|から|ので|のに|し|な[あぁ]?|よ|ね)*(?:[、。\s]|$))/
/** 「行くって話す」「閉めるって連絡が来る」。話し言葉の「と」 */
const SAY_NOUN = /^(連絡|電話|手紙|メール|知らせ|うわさ|噂|話|メッセージ|返事|LINE)(?=[がをはもに])/

const GREETING = /^[「『]?((?:大好き|好き)(?:だよ|です|だ)?(?=[」』]?(?:と|って))|行ってきます|いってきます|行ってらっしゃい|いってらっしゃい|ただいま|おかえり(なさい)?|さよなら|さようなら|またね|ありがとう|ごめんね?|おめでとう|おはよう|おやすみ)[」』]?(と|って)(?=[、一-龯ァ-ヴぁ-ん])/

/** かなだけで書かれた、人や物の名前になりやすい言葉。うしろに助詞が来る形のときだけ使う */
const KANA_NOUN = /^([ぁ-んー]{2,8}?)(?=(が|は|を|に|で|と|の|も|へ|から|まで)(?:[、一-龯ァ-ヴぁ-ん]|$))/
const NOT_NOUN = /^(何|それ|これ|あれ|どれ|そこ|ここ|あそこ|こと|もの|とき|よう|ため|まま|そう|こう|どう|なに|いつ|いま|まだ|もう|また|ずっと|そして|でも|けど|から|ので|のに|して|した|する|なり|なっ|いる|ある|ない|たち|だけ|ほど|くらい|ぐらい|など|ながら|つつ|たび|ところ|むこう|あいだ|うち|さき|あと|まえ|そば|となり|なか|うえ|した|ほう)$/

const PERSON_SUFFIX = /^(たち|達|さん|ちゃん|くん|君(?=[がはをにとの])|さま|様|同士|どうし)/
/** 辞書に無い名詞に付くと、人だと分かる言葉（「生徒たち」「店長さん」） */
const PERSON_MARK = /^(たち|達|さん|ちゃん|くん|さま|様)(?=[がはをにとのもへやで、。\s]|から|だけ|$)/
/** 「買いに来る」「会いに行く」。1つにまとめた、出かける動き */
export const COMES_FOR = /.に(来る|くる|行く|いく|帰る|戻る)$/
/** かなで書いた、組み合わせの動詞の前半（「はみ出る」「つまみ出す」） */
const HALF_VERB = /^(はみ|つまみ|もみ|ひき|おし|すり|つっ|ぶっ|ふみ|のり|かき|うち|つき|とび|なぐり|さし|より|だき|ひっ|たたき|にじみ|くり|えぐり|すくい|ほうり|わき|しぼり|すべり|ころがり|はがれ|とり|ひきずり|しのび|まぎれ|なげ|けり)$/
/** 送りがなやかなの混ざった、辞書に無い名詞（「落ちこぼれ」「たけのこ飯」）。途中から読まず、ひとまとまりのまま持つ */
const MIXED_NOUN = /^[一-龯々][一-龯々ぁ-んー]{1,8}?(?=(が|は|を|に|で|の|も|へ|から|まで)(?:[、一-龯々ァ-ヴA-Za-z]|$))/
const NOT_MIXED = /([をんっゃゅょ]|[らやか]か|しく|くて|って|んで|いて|ない|たい|ます|です|そう|よう|ながら|まま|ため|とき|こと|もの|たち|だけ|ほど|くらい|など|から|まで|[うくすつぬむるぐぶただにはがのへと])$|[いな][一-龯]|.(が|を|は).|^[一-龯々]+(の|に|と|で|へ)/
const COUNT = /^([0-9０-９]{1,2}人組|[0-9０-９一二三四五六七八九十]{1,2}人(?!暮)|[0-9０-９一二三四五六七八九十]{1,2}匹|ふたり|二人)/
/** 生きものにしかできない動き */
const ALIVE = /^(sleep|walk|run|eat|drink|cry|dance|sing|read|write|laugh|smile|wake|sit|kneel|hug|search|watchover|wait|swim|ride|climb|talk|call|pray|protect)$/
/** 体の一部や気持ちは、動いても登場人物ではない */
const NOT_ALIVE = /(声|手|足|目|指|心|胸|涙|体|頭|顔|気持ち|思い|想い|影|時間|時計|針|月日|名前|言葉|列|車|道)$/
const PERSON_TAIL = /(マン|ガール|ボーイ|弾き|員|士|師|者|手|家|屋さん|娘|兵|職人|選手|監督|さん|くん|ちゃん|さま|王|侍|姫|騎士|人|役|生)$/
const NOT_PERSON = /(上手|下手|両手|片手|右手|左手|拍手|相手方|我が家|家|部屋|人生|先生き|誕生|一生|人工|今人)$/
const PLACE_TAIL = /(都|町|村|市|県|駅|店|屋|館|室|場|園|島|湖|寺|城|塔|所|堂|街|国|区|港|谷|浜|前|裏|中|下|上|ランド|パーク|ホール|センター|タワー|ルーム|ハウス|スタジアム|アリーナ|ビル|フロア|カフェ|通り)$/

/** 送りがなの入った名詞（「思い出」「落ち葉」）。動詞と取り違えないように、先に当てる */
const WORD_NOUNS = [...new Set([...Object.keys(PEOPLE_EN), ...Object.keys(THINGS_EN), ...Object.keys(EVENT_NOUNS), ...EXTRA_NOUNS])]
  .filter((w) => w.length >= 2).sort((a, b) => b.length - a.length)
/** 「双子の姉妹」「もう一人の自分」。中に「の」があっても、これで1つの言葉 */
const NO_WORDS = Object.keys(PEOPLE_EN).filter((w) => /.の./.test(w))
/** 「子どものころの」「放課後の」。ひとかたまりで、うしろの名詞を説明する言葉 */
const WHOLE_MODS = [...Object.keys(PLACE_OF), ...Object.keys(ADJECTIVES)].filter((w) => w.endsWith('の') || w.length >= 5 || /^(もういない|飼って|口|夢見|不器|かす|亡き|枯れた|折れた|呪われた|解雇|いじめられ|通りが|通りか|帰らない|会えない|戻らない|好きな|大好きな|双子の|見習い$|動かない$|動かなくなった$)/.test(w)).sort((a, b) => b.length - a.length)
/** 物のようすを言う動詞。すぐ前の人ではなく、うしろの物のこと（「少女が凍った湖の上で踊る」） */
const STATE_VERB = /^(はみ出る|はみ出す|突き出る|落ちる|沈む|燃える|燃え上がる|光る|輝く|かがやく|閉まる|閉じる|止まる|凍る|凍りつく|荒れる|荒れ果てる|消える|散る|破れる|裂ける|崩れる|溶ける|とける|濡れる|ぬれる|汚れる|よごれる|腐る|焦げる|焼ける|焼け落ちる|歪む|ゆがむ|傾く|かたむく|倒れる|積もる|つもる|乾く|かわく|冷める|冷える|揺れる|ゆれる|回る|舞う|舞い散る|舞い落ちる|開く|空く|埋もれる|埋まる|隠れる|色づく|朽ちる|朽ち果てる|苔むす|錆びつく|さびつく|動く|鳴る|鳴り響く|降る|降り積もる|咲く|枯れる|枯れ果てる|実る|流れる|漂う|ただよう|浮かぶ|昇る|透き通る|すきとおる|澄む|澄みきる|晴れる|曇る|続く|つづく|広がる|響く|残る|壊れる|こわれる|割れる|折れる|ひび割れる|色あせる|さびれる|静まり返る|静まりかえる|つぶれる|しおれる|きらめく|またたく|ひらく|つながる|途切れる|とぎれる|よみがえる)$/
/** 人もすること。「少女が消えた町」は、少女が消えたのかもしれないので、場所の前では決めつけない */
const PERSON_TOO = /^(落ちる|消える|倒れる|隠れる|残る|動く|回る|舞う|濡れる|ぬれる)$/
/** 「来なかった恋人」。その人がどういう人かなので、人の前にあるときだけ呼び名に入れる */
const PERSON_ONLY = /^(もういない|今はもう|いまはもう|もうこの世|今はいない|飼って|離れて|離ればなれ|遠くで|遠くに)|^(来|帰|戻|会え)[^の]*(ない|なかった)$|^見習い$|^魔法[のが]使えない$/
const NOT_AFTER_NOUN = /^(す(?![ぐべみず])|した|して|し[、。]|さ[れせ])/
/** 「からくり師」「まじない師」「あめ細工職人」。かなで始まる仕事の名前を、「師」だけに切らない */
const KANA_JOB = /^(?![^師屋職使]{0,6}[をがはへも、])[ぁ-んー]{2,6}(?<![なのたるてにとでだく])(細工)?(師|屋|職人|使い)(?=が|は|を|に|と|の|も|へ|で|、|。|$)/
function wordNoun(text: string, at: number): string {
  const word = WORD_NOUNS.find((w) => text.startsWith(w, at)) ?? ''
  if (!word) return (at === 0 || /[、。\s！？の]/.test(text[at - 1])) ? text.slice(at).match(KANA_JOB)?.[0] ?? '' : ''
  // 「思い出す」「恋人する」のように、うしろがつながって動詞になるものは名詞ではない
  const rest = text.slice(at + word.length)
  if (NOT_AFTER_NOUN.test(rest)) return ''
  return /[ぁ-ん]/.test(word) || !/^[一-龯々ァ-ヴー]/.test(rest) ? word : ''
}

/**
 * 「首飾りを」「落書きを」「待ち合わせの」。動詞の「飾る・書く」が名詞になったもの。
 * うしろに「を・は・の・も・が」が来たら、動詞ではなく名詞。ここで読まないと、相手や物がだまって消える。
 */
const OKURI_NOUN = /^[一-龯々]{1,4}(?:[わらさかたなばまけげせてべめれきぎしちびみりえ]?[きぎしちびみりけげせてべめれえ](?=を)|[わらさかたなばまけげせてべめれきぎしちびみりえ]?[きぎしちびみりけげせべめれえ](?=[はもの](?!の))|[わらさかたなばまけげせべめれえ]?[きぎちびみりけげせべめれ](?=が(?![らりるれろっ]))|い(?=[をは]))/
function okuriNoun(text: string, at: number): string {
  const word = text.slice(at).match(OKURI_NOUN)?.[0] ?? ''
  // 「初めて」「美しい」のような、名詞ではないもの
  return /^(初めて|改めて|極めて|決して|全て|果たして|若し|但し|少し|美し|愛し|激し|優し|寂し|悲し|楽し|嬉し|苦し|正し|新し|珍し|懐かし|恋し)/.test(word) ? '' : word
}

/** 「私」「僕」。歌う人自身＝主役のこと */
export const SELF = /^(私|僕|俺|わたし|あたし|ぼく|おれ|自分|主人公|うち|我)$/
export const PRONOUN = /^(彼|彼女|相手|その人|あの人|君|きみ|あなた|お前|おまえ|あの子|その子)$/
export const PAIR = /^(二人|ふたり|2人|２人|両者|お互い)$/

/** 自分のことや、役の名前。うしろに「〜は◯◯。」とあれば、その人のこと */
export const ROLE = /^(私|僕|俺|わたし|あたし|ぼく|おれ|主人公|彼|彼女|あの人|その人|犯人|正体|黒幕|相手|語り手|主役)$/

/** この文の中だけで分かった、人の名前（「ユキはハルトに告白する」のユキとハルト） */
let names: ReadonlySet<string> = new Set()

/** かたかなの名前。「告白する」のような、人どうしのできごとの前後にある、辞書に無い言葉だけを人と読む */
function findNames(text: string, matches: MotifMatch[]): Set<string> {
  const out = new Set<string>()
  const known = (w: string, at: number) => matches.some((m) => m.index < at + w.length && at < m.index + m.word.length) || Object.hasOwn(THINGS_EN, w) || Object.hasOwn(PEOPLE_EN, w) || Object.hasOwn(EVENT_NOUNS, w) || SONG_NOUN.test(w) || SOUND_SOURCE.test(w)
  for (const s of text.matchAll(/[^。！!？?\n]+/g)) {
    // 人にしかできないことが書いてある文か
    const human = KNOWN_VERBS.some((v) => { const d = verbOf(v); return v.length >= 2 && d !== undefined && (d.rel || d.inner || /^(cry|laughwith|shout|whisper|sing|sleep|wake|sit)$/.test(d.id)) && s[0].includes(v.endsWith('する') ? v.slice(0, -2) : v.slice(0, -1)) })
    if (!human) continue
    const found = [...s[0].matchAll(/(?<![ァ-ヴー])([ァ-ヴー]{2,6})(は|が|と|に|を|も|の)/g)].filter((m) => !known(m[1], s.index + m.index))
    // 「サトシとミカが」。「と」でつながった名前は、うしろに付く助詞で見る
    if (!found.some((m) => /[はが]/.test(m[2]))) continue
    for (const m of found) if (/[はがと]/.test(m[2]) || (m[2] === 'に' && found.length > 1)) out.add(m[1])
  }
  return out
}

/** 「女探偵」「老ピアニスト」。人を言う言葉の前に、もう1つ付いたもの */
export const PERSON_FRONT = /^(女性|女子|男性|男子|女|男|少年|少女|美少女|老|元|新人|若手|天才|見習い|名物|名|敏腕|凄腕|新米|双子の|美人|イケメン|悪徳|伝説の)(?=[一-龯ァ-ヴA-Z])/
export const personWord = (word: string): { front: string; base: string } | null => {
  const front = word.match(PERSON_FRONT)?.[0]
  const base = front ? word.slice(front.length) : ''
  return front && (Object.hasOwn(PEOPLE_EN, base) || matchMotifs(base).some((m) => m.motif.kind === 'who' && m.word === base)) ? { front, base } : null
}

function nounKind(head: string, motif: Motif | undefined, particle: string): NounKind {
  if (names.has(head) || head.endsWith('DJ')) return 'who'
  // 「歌声」「笑い声」。曲のことではなく、だれかの声や、鳴っている音
  if (VOICE.test(head)) return 'other'
  // 「人形たちが目を覚ます」。「たち」と書いてあれば、動く登場人物
  if (/(たち|達)$/.test(head) && Object.hasOwn(PEOPLE_EN, head.replace(/(たち|達)$/, ''))) return 'who'
  // 「人形が、持ち主の涙をふく」。「〜が」で受けていれば、動く登場人物
  if (/^(人形|ぬいぐるみ|かかし)$/.test(head) && /^(が|は)$/.test(particle)) return 'who'
  // 「娘の結婚式で」。できごとの名前でも、「で」が付けば、いる場所
  if (/^(で|では|には)$/.test(particle) && GATHERING.test(head)) return 'place'
  // 「最後の1秒で」「3分で」。場所ではなく、時間
  if (/^[0-9０-９一二三四五六七八九十百千何数]+(秒|分|時|時間|年|日|週間|か月|ヶ月|回|周|歳|才)(間|目|前|後)?$/.test(head)) return 'time'
  // 「夏祭りの三人」はいても、「三人」という場所は無い
  if (/^([0-9０-９一二三四五六七八九十]{1,2}|何)人(組)?$/.test(head)) return 'who'
  // 「母の日に」。母ではなく、日にちのこと
  if (/(^|の)(日|前の日|次の日)$|記念日$|誕生日$/.test(head)) return 'time'
  if (/.(曲|歌|ソング|バラード|ポップス?|ロック|ナンバー|ワルツ|チューン)$/.test(head) || (SONG_NOUN.test(head) && !motif)) return 'song'
  // 「女子高生三人組」
  if (/^.{2,}[0-9０-９一二三四五六七八九十]人(組|兄弟|姉妹)?$/.test(head) && Object.hasOwn(PEOPLE_EN, head.replace(/[0-9０-９一二三四五六七八九十]人(組|兄弟|姉妹)?$/, ''))) return 'who'
  if (Object.hasOwn(PEOPLE_EN, head) || SELF.test(head) || PRONOUN.test(head) || PAIR.test(head) || personWord(head)) return 'who'
  if (motif && motif.kind !== 'act') return motif.kind
  if (ABSTRACT_NOUN.test(head)) return 'abstract'
  if (Object.hasOwn(THINGS_EN, head)) return (PLACE_TAIL.test(head) || /(ライブ|会|式)$/.test(head)) && /^(で|に|へ|から|まで)/.test(particle) ? 'place' : 'prop'
  if (SONG_NOUN.test(head)) return 'song'
  if (PERSON_TAIL.test(head) && !NOT_PERSON.test(head) && /^(が|は|も|を|と|に|の|$)/.test(particle)) return 'who'
  if (/の(間|あいだ|はざま|狭間|すきま|隙間|ふもと|外|ほとり|てっぺん|むこう|向こう)$/.test(head)) return 'place'
  if (PLACE_TAIL.test(head) && head.length >= 2) return 'place'
  return motif?.kind === 'act' ? 'act' : 'other'
}

type Token =
  | { type: 'noun'; noun: Noun }
  | { type: 'verb'; plain: string; def?: VerbDef; reading: Reading; at: number }
  | { type: 'adverb'; text: string; at: number }
  | { type: 'mark'; marker: Marker; at: number; end: number }
  | { type: 'break'; at: number }
  | { type: 'denied'; noun: Noun }

/** 「帰りたくないと君が言った」「待ってるよと叫ぶ」。話した中身は、ひとまとまりで読む */
const QUOTE = /^「?([^、。「」\n]{2,20}?(?:ない|たい|だ|よ|ね|ぞ|な|う|く|す|つ|む|る|た|て|ろ|え))」?と(?=[^、。\n]{0,8}?(?:言[うっいわ]|叫|つぶや|呟|ささや|囁|告げ|誓|決め|願|祈))/

/** 「お店を閉めるって連絡が来る」「東京に行くって話す」。話し言葉では「と」が「って」になる */
const QUOTE_TTE = /^「?([^、。「」\n]{2,20}?(?:ない|たい|だ|よ|ね|う|く|す|つ|む|る|ぶ|ぐ|た))」?って(?=、?(?:言[うっいわ]|叫|つぶや|呟|ささや|囁|告げ|願|祈|話[すしさせ]|聞|伝え|教え|決め|約束|笑|泣|思[うっいわ]|電話|連絡|手紙|メール|知らせ|うわさ|噂|話[がをはも]|メッセージ|返事))/

/** 「引っ越すって友だちから電話が来て」。だれからの連絡かが、話した中身のあとに書いてある。中身をしたのは、連絡してきた人 */
const QUOTE_FROM = /^「?([^、。「」\n]{2,20}?(?:ない|たい|だ|よ|ね|う|く|す|つ|む|る|ぶ|ぐ|た))」?って(?=、?[一-龯々ァ-ヴーぁ-ん]{1,8}から、?(?:急に|突然|とつぜん)?(?:電話|連絡|手紙|メール|知らせ|メッセージ|LINE|返事)[がを])/

/** 「最初は静かで」「最後は温かくなる」。動詞ではないが、画面のようすを言っている */
const STATES: [RegExp, string][] = [
  [/^(気づか|気付か|知ら|見|聞こえ)ないふりを(する|して|した|し)/, '気づかないふりをする'],
  [/^(静か|しずか|穏やか|おだやか)(に始まって|に始まり|に始まる|に入って|に入り|で|に|だ|$)(?=[、。\s]|$)/, '静かになる'],
  // 「たい焼きを食べて、元気になる」。「元気に」だけを切り取ると、終わりの場面がだまって消える
  [/^元気に(なる|なって|なり|なった|なっていく|なれる|なれた)(?=[、。\s]|$)/, '元気になる'],
  [/^(温か|暖か|あたたか|明る|あかる|やさし|優し|幸せ|しあわせ|前向き|ポジティブ|ハッピー)(く|い|に|な)*(気持ちに)?(なる|なって|なり|終わる|終わって|終わり|おわる|晴れる|包まれる)/, '笑顔になる'],
]

/** 1つの文を、名詞・動詞・副詞に切る */
function tokenize(text: string, from: number, to: number, matches: MotifMatch[], sounds: string[], missed: string[]): Token[] {
  const out: Token[] = []
  const nouns = new Map<number, MotifMatch>()
  for (const m of matches) if (m.motif.kind !== 'act') nouns.set(m.index, m)
  const src = text.slice(0, to)
  const between = (i: number) => (startsNoun(i) ? src.slice(i).match(BETWEEN)?.[0] ?? '' : '')
  const startsNoun = (i: number) => nouns.has(i) || wordNoun(src, i) !== '' || /[一-龯々ァ-ヴーA-Za-z0-9]/.test(src[i] ?? '') || /^(ふたり|ひとり|みんな|わたし|ぼく|きみ|あなた|もの|こと|ところ|おもちゃ|たち)/.test(src.slice(i))
  let i = from

  const readVerb = (at: number): { plain: string; def?: VerbDef; reading: Reading } | null => {
    const first = src[at]
    let best: { plain: string; def?: VerbDef; reading: Reading; stem: number } | null = null
    for (const plain of KNOWN_VERBS) {
      if (plain[0] !== first) continue
      // 「水をやる」のやる。「やってくる」「やがて」と取りちがえないよう、「を」のうしろだけ
      if ((plain === 'やる' || plain === 'かける') && src[at - 1] !== 'を') continue
      const stem = plain.length - (classOf(plain) === 'suru' ? 2 : 1)
      if (best && stem < best.stem) continue
      const cls = classOf(plain)
      if (!src.startsWith(cls === 'suru' ? plain.slice(0, -2) : plain.slice(0, -1), at)) continue
      const reading = readConjugation(src, at, plain, cls)
      if (!reading) continue
      const next = src[reading.end] ?? ''
      // うしろにひらがなが続くときは、別の言葉の一部（「みる」と「みるく」）かもしれない
      if (/[ぁ-ん]/.test(next) && !startsNoun(reading.end) && !['te', 'cond', 'while', 'purpose'].includes(reading.form) && reading.link === '' && !/^(はず|まま|ところ|こと|もの|の)/.test(src.slice(reading.end))) continue
      if (!best || stem > best.stem || reading.end > best.reading.end) best = { plain, def: verbOf(plain), reading, stem }
    }
    // 「元気出た」。画面には、書き言葉の「元気が出る」で見せる
    if (best && /^(元気|勇気|やる気)出る$/.test(best.plain)) best = { ...best, plain: best.plain.replace('出る', 'が出る') }
    if (best) return best
    // 「打ち上げる」「入れ替わる」。辞書に無い組み合わせを、うしろ半分だけで読まない
    const front = src.slice(at).match(/^[一-龯々][いきしちにひみりぎじびえけせてねめれげぜべ](?=[一-龯々][ぁ-ん])/)?.[0]
    if (front && !/[にてで]$/.test(front) && !nouns.has(at) && !nouns.has(at + 1)) {
      const back = readVerb(at + 2)
      if (back && back.plain !== 'する' && back.reading.form !== 'stem') {
        const plain = `${front}${back.plain}`
        // 「泳ぎ出す」「踊り始める」。前の動詞がする動きで、うしろは始まりや続きを言うだけ
        const base = /^(出す|始める|続ける|終える|きる|切る)$/.test(back.plain) ? KNOWN_VERBS.find((v) => v.length <= 4 && continuative(v) === front) : undefined
        const own = base ? verbOf(base) : undefined
        const say = own && base ? (verbEn(base, own) ?? own.en) : ''
        const begun = own ? { ...own, show: own.show && /\{p\}\{v\}/.test(own.show.ja) ? undefined : own.show, en: /^(出す|始める)$/.test(back.plain) ? `starts to ${bareVerb(say)}` : back.plain === '続ける' ? `keeps on: ${say}`.replace(/^keeps on: /, '') : say } : undefined
        return { plain, def: verbOf(plain) ?? begun, reading: back.reading }
      }
    }
    if (!/[一-龯々ァ-ヴ]/.test(first)) return null
    const g = guessVerb(src, at, startsNoun)
    // 「蝶になる」は、蝶という名詞と「なる」
    if (g && (/[にと]なる$/.test(g.plain) || src.startsWith('向け', at))) return null
    return g ? { plain: g.plain, def: verbOf(g.plain), reading: g.reading } : null
  }

  const personAt = (at: number) => nouns.get(at)?.motif.kind === 'who' || Object.hasOwn(PEOPLE_EN, wordNoun(src, at)) || /^(人|あの人|彼|君)/.test(src.slice(at))
  const readNoun = (at: number): Noun | null => {
    let p = at
    const mods: string[] = []
    let head = ''
    let headAt = at
    let motif: Motif | undefined
    let person = false
    for (let guard = 0; guard < 6; guard++) {
      // 「片思いの相手」は、これで1つの言葉。「片思いの」で切らない
      // 「夢と現実のあいだの白い部屋」。間にあるものの名前に、どこの間かを残す
      const gapWord = between(p)
      if (gapWord) {
        if (src[p + gapWord.length] === 'の' && (startsNoun(p + gapWord.length + 1) || ADJ_WORD.test(src.slice(p + gapWord.length + 1)))) { mods.push(`${gapWord}の`); p += gapWord.length + 1; continue }
        head = gapWord
        headAt = p
        p += gapWord.length
        break
      }
      // 「子ども用のいす」。座るのは子どもではなく、いすの種類
      const whole = !/^通り(がか|すが|か)/.test(src.slice(p)) && (EXTRA_NOUNS.some((w) => src.startsWith(w, p) && !src.startsWith('用の', p + w.length)) || (/[にへで]$/.test(src.slice(0, p)) && /^(取り残された|捨てられた|忘れられた)/.test(src.slice(p))) || NO_WORDS.some((w) => src.startsWith(w, p))) ? undefined : WHOLE_MODS.find((w) => src.startsWith(w, p) && (!PERSON_ONLY.test(w) || personAt(p + w.length)))
      if (whole && /[一-龯ァ-ヴぁ-んA-Za-z]/.test(src[p + whole.length] ?? '') && !(whole.endsWith('た') && (!startsNoun(p + whole.length) || /^(とき|時|あと|後|ところ|こと|の)/.test(src.slice(p + whole.length))))) { mods.push(whole); p += whole.length; continue }
      const adj = src.slice(p).match(ADJ_WORD)?.[0]
      if (adj && (startsNoun(p + adj.length) || KANA_NOUN.test(src.slice(p + adj.length)))) { mods.push(adj); p += adj.length; continue }
      headAt = p
      const hit = nouns.get(p)
      const count = src.slice(p).match(COUNT)?.[0]
      const run = src.slice(p).match(/^[一-龯々〆ヶァ-ヴーA-Za-z0-9０-９]+/)?.[0] ?? ''
      let word = hit && hit.word.length >= run.length ? hit.word : run
      if (count && count.length >= word.length) word = count
      if (hit && word === hit.word) {
        // 「駅前」「少年時代」のように、辞書の言葉のうしろに漢字が続くもの
        const more = src.slice(p + word.length).match(/^[一-龯々ァ-ヴー]+/)?.[0]
        if (more && !/[ぁ-ん]$/.test(word)) word += /^[0-9０-９一二三四五六七八九十]+人/.test(more) ? '' : more
      }
      if (/^お?[一-龯]/.test(src.slice(p)) && src[p] === 'お' && !hit) word = src.slice(p).match(/^お[一-龯]+/)?.[0] ?? word
      const known = src.slice(p).match(/^(バイオリン|ヴァイオリン|チェロ|三味線|琴|ベース|ハープ|ウクレレ|アコーディオン)弾き/)?.[0]
        // 「お風呂あがりにアイスを食べる」。「お風呂」で切ると、「あがりに」だけが残る
        ?? src.slice(p).match(/^(お?風呂|湯|仕事|バイト|部活|夜勤|徹夜|学校|会社|塾)(上がり|あがり|終わり|おわり|明け|帰り|がえり)(?=に)/)?.[0] ?? (wordNoun(src, p) || okuriNoun(src, p))
      if (known.length > word.length) word = known
      if (!word) {
        const kana = src.slice(p).match(KANA_NOUN)?.[1]
        if (!kana || NOT_NOUN.test(kana)) return null
        word = kana
      }
      if (!word || NOT_NOUN.test(word)) return null
      // 「子ども」「母さん」「女の子」の送りがな
      const kanaTail = src.slice(p + word.length).match(/^(ども(?!の?ころ)|ども|さん|ちゃん|くん)/)?.[0]
      // 「朝ごはんちゃんと食べる」。人の名前ではない言葉のうしろの「ちゃんと」は、「きちんと」のこと
      const properly = kanaTail === 'ちゃん' && src.startsWith('と', p + word.length + 3) && hit?.motif.kind !== 'who' && !Object.hasOwn(PEOPLE_EN, word) && (hit !== undefined || Object.hasOwn(THINGS_EN, word))
      if (kanaTail && !properly && !(hit && hit.word.length > word.length)) word += kanaTail
      motif = hit && word.startsWith(hit.word) && !(word === known && word.length > hit.word.length && hit.motif.kind === 'who' && Object.hasOwn(THINGS_EN, word)) && (hit.word === word || !/[一-龯ァ-ヴ]{2,}$/.test(word.slice(hit.word.length)))
        ? hit.motif : matchMotifs(word).filter((m) => m.motif.kind !== 'act' && word.endsWith(m.word)).pop()?.motif
      head = word
      p += word.length
      // 「生徒たち」。辞書に無くても、「たち・さん」が付けば人
      const mark = !motif && !Object.hasOwn(PEOPLE_EN, head) && !Object.hasOwn(THINGS_EN, head) && /[一-龯々ァ-ヴー]$/.test(head) ? src.slice(p).match(PERSON_MARK)?.[0] : undefined
      if (mark) { head += mark; p += mark.length; person = true }
      const suffix = src.slice(p).match(PERSON_SUFFIX)?.[0]
      if (suffix && (motif?.kind === 'who' || Object.hasOwn(PEOPLE_EN, head) || PERSON_TAIL.test(head))) { head += suffix; p += suffix.length }
      const many = src.slice(p).match(COUNT)?.[0]
      if (many && (motif?.kind === 'who' || Object.hasOwn(PEOPLE_EN, head))) { head += many; p += many.length }
      // 「ギターの歪み」は音のこと。物のギターとして探しに行かない
      const sound = SOUND_SOURCE.test(head) ? src.slice(p).match(SOUND_OF)?.[0] : undefined
      // 「太鼓が鳴ると」。ここは、ふつうの文として読む
      if (sound && !(/^[がは].*(鳴|響)/.test(sound) && /^(る|く)?(と[、一-龯ぁ-ん]|出[しすせ]|始[めま]|響[くいきけ]|渡[るりっ]|止[むみん]|や[むみん]|って、|り[、出]|いて、)/.test(src.slice(p + sound.length)))) {
        sounds.push(`${head}${sound}`.replace(/^と/, ''))
        p += sound.length
        const particle = src.slice(p).match(PARTICLES)?.[0] ?? ''
        return { text: src.slice(at, p), head: `${head}${sound}`, mods, kind: 'sound', start: at, end: p + particle.length, particle, comma: STOP.test(src[p + particle.length] ?? ''), mates: [] }
      }
      // 「別れた彼のことを思い出す」。思い出しているのは彼。「こと」のせいで、だれのことかまで消さない
      if (src.startsWith('のことを', p)) { p += 3; break }
      // 「灯火の」＋「港町」。うしろに名詞が続くときだけ、つなぐ
      const no = src.slice(p).match(/^(への|での|との|からの|までの|の)(?=.)/)?.[0]
      if (no && !/^の(ため|代わりに|かわりに)/.test(src.slice(p)) && !/^の(が|は|を|に|で|も)(?![一-龯])/.test(src.slice(p))) {
        const next = p + no.length
        const more = startsNoun(next) || ADJ_WORD.test(src.slice(next)) || KANA_NOUN.test(src.slice(next)) || /^お[一-龯]/.test(src.slice(next))
        // 「中」「上」のように場所を言うだけの字は、前の名詞とひとかたまりにする
        const inner = src.slice(p).match(/^の(中|上|下|前|横|隣|奥|端|すみ|隅|真ん中|むこう|向こう|そば|近く|裏|底|間)(?=(で|に|へ|を|から|は|が|まで|の|、|$))/)?.[0] ?? src.slice(p).match(/^の(後ろ|うしろ|あいだ|はざま|狭間|すきま|隙間|ふもと|まんなか|外|ほとり|てっぺん)(?=(で|に|へ|を|から|は|が|まで|の|、|$))/)?.[0]
        if (inner && motif?.kind !== 'who') { head += inner; p += inner.length; if (!src.startsWith('の', p)) break; mods.push(`${head}の`); p += 1; continue }
        if (more && !readVerbOnly(next)) { mods.push(`${head}${no}`); p = next; continue }
      }
      break
    }
    if (!head) return null
    // 助詞に見えて、動詞の送りがなのとき（「上がる」）は名詞ではない
    if (head.length === 1 && VERB_KANA.test(src.slice(headAt))) return null
    let particle = src.slice(p).match(PARTICLES)?.[0] ?? ''
    const bond = BONDS.map((b) => ({ ...b, m: src.slice(p).match(b.re)?.[0] })).find((b) => b.m && (!b.when || b.when(head, src.slice(p + b.m.length), src.slice(0, at))))
    if (bond?.m) particle = bond.m
    // 「夜にはぐれて」は「夜に・はぐれて」。「には」で切ると、動詞の頭がなくなる
    if (particle === 'には' && readVerb(p + 1)?.def) particle = 'に'
    const rest = src[p + particle.length] ?? ''
    if (!particle && rest && /[ぁ-ん]/.test(rest) && !SPACE.test(rest)) {
      // 助詞が無いのにひらがなが続く＝名詞ではなさそう。ただし辞書の言葉なら使う
      if (!motif && !Object.hasOwn(PEOPLE_EN, head)) return null
    }
    // 「足跡だけが残る」。残るのは足跡
    const only = particle === 'だけが' ? particle.length : 0
    if (only > 0) particle = 'が'
    // 「客に向かって歌う」
    const toward = /^(に|へ)向かって$/.test(particle) ? particle.length : 0
    if (toward > 0) particle = 'に'
    // 「子ども向けの歌」の子どもは、聞く人のこと
    const kind = BETWEEN.test(`${head}、`) ? 'place' : src.startsWith('向け', p) ? 'song' : particle === 'として' ? 'abstract' : person ? 'who' : nounKind(head, motif, particle)
    const text = `${mods.join('')}${head}${only > 0 ? 'だけ' : ''}`
    // 「クラス全員で歌う」「村人全員が集まる」。だれの全員なのかと、全員であることの、両方を残す
    const every = head.match(/^(.{1,8}?)(全員|一同|総出)$/)
    if (every) return { text, head: '全員', mods: [...mods, `${every[1]}の`], kind: 'who', start: at, end: p + (toward || only || particle.length), particle, comma: STOP.test(rest) || rest === '', mates: [] }
    return { text, head, mods, kind, motif: motif?.kind === 'act' ? undefined : motif, start: at, end: p + (toward || only || particle.length), ...(only > 0 ? { only: true } : {}), ...(toward > 0 && kind !== 'who' ? { toward: true } : {}), ...(bond?.en ? { bond: bond.en } : {}), particle, comma: STOP.test(rest) || rest === '', mates: [] }
  }
  /** 辞書にも活用にも当てはまらなかった、かなの混ざった言葉。英語にできない言葉として画面に出し、使う人に直してもらう */
  function mixed(at: number): Noun | null {
    const word = src.slice(at).match(MIXED_NOUN)?.[0] ?? ''
    if (!word || !/[ぁ-ん]/.test(word) || NOT_MIXED.test(word) || KNOWN_VERBS.some((v) => v.length >= 2 && word.startsWith(v.slice(0, -1)) && !/[一-龯]$/.test(v.slice(0, -1)))) return null
    const p = at + word.length
    const more = src[p] === 'の' ? readNoun(p + 1) : null
    if (more) return { ...more, text: `${word}の${more.text}`, mods: [`${word}の`, ...more.mods], start: at }
    const particle = src.slice(p).match(PARTICLES)?.[0] ?? ''
    return { text: word, head: word, mods: [], kind: nounKind(word, undefined, particle), start: at, end: p + particle.length, particle, comma: STOP.test(src[p + particle.length] ?? '') || p + particle.length >= src.length, mates: [] }
  }
  /** 助詞なしで、すぐうしろに知っている動詞が続く名詞 */
  function bareNoun(at: number): string {
    const word = WORD_NOUNS.find((w) => /[一-龯々ァ-ヴー]$/.test(w) && src.startsWith(w, at)) ?? ''
    const p = at + word.length
    return word && /^[一-龯々][ぁ-ん]/.test(src.slice(p)) && readVerb(p)?.def ? word : ''
  }
  /** 「の」のうしろが動詞なら、名詞をつながない */
  function readVerbOnly(at: number): boolean {
    if (nouns.has(at)) return false
    // 「猫のまねをする」「最後のキスをする」。「する」の前までが、ひとまとまりの名詞
    if (/^(まね|真似|キス|口づけ)を/.test(src.slice(at))) return false
    const v = readVerb(at)
    return v !== null && v.reading.form !== 'stem' && /[ぁ-ん]/.test(src[at + 1] ?? '')
  }

  /** 「母が好きだった花」。好きなのがだれかが、前に書いてある */
  const before0 = (list: Token[]): boolean => { const last = list[list.length - 1]; return last?.type === 'noun' && last.noun.kind === 'who' && /^(が|の)$/.test(last.noun.particle) }

  /** 読めずに飛ばした、直前の1文字の場所 */
  let skipped = -2
  /** 読み飛ばしている所の始まり。漢字やカタカナが入っていれば、だまって捨てずに「使えていない」に出す */
  let gap = -1
  const closeGap = (at: number) => {
    const lost = gap >= 0 ? src.slice(gap, at) : ''
    gap = -1
    if (/[一-龯ァ-ヴ]/.test(lost)) missed.push(src.slice(at - lost.length).match(/^[^、。\n「」『』()（）]+/)?.[0].slice(0, Math.max(lost.length, 1)) ?? lost)
  }
  while (i < to) {
    if (gap >= 0 && skipped !== i - 1) closeGap(skipped + 1)
    const c = src[i]
    if (STOP.test(c)) { out.push({ type: 'break', at: i }); i++; continue }
    if (SPACE.test(c)) { i++; continue }
    const rest = src.slice(i)
    const mark = MARKERS.map(([re, marker]) => ({ m: rest.match(re)?.[0], marker })).find((x) => x.m)
    if (mark?.m && (mark.marker === null || out.length === 0 || out[out.length - 1].type !== 'noun' || STOP.test(src[i - 1] ?? ''))) {
      out.push({ type: 'mark', marker: mark.marker, at: i, end: i + mark.m.length })
      i += mark.m.length
      continue
    }
    if (between(i)) { const n = readNoun(i); if (n) { out.push({ type: 'noun', noun: n }); i = n.end; continue } }
    // 「行ってきますと手を振る」。あいさつは、動きのようすとして読む
    const greet = rest.match(GREETING)?.[0]
    if (greet) {
      // 「好きだと言えずに」。言えなかった中身がこの話の中心なので、書かれた言葉のまま残す
      const love = greet.match(/^[「『]?(.*好き.*?)[」』]?(と|って)$/)?.[1]
      out.push({ type: 'adverb', text: love ? `「${love}」と` : greet, at: i })
      i += greet.length
      continue
    }
    const before = out[out.length - 1]
    const quoted = !before || before.type === 'break' || before.type === 'mark' || (before.type === 'verb' && /[てで]も$/.test(src.slice(0, i))) || (before.type === 'noun' && /^(が|は|も|に|で|から)$/.test(before.noun.particle)) ? rest.match(QUOTE) ?? rest.match(QUOTE_TTE) : null
    // 「お母さんから店を閉めるって連絡が来る」「電話が来てもあとでねって言う」。だれから・どんなときは、話した中身ではない
    const quote = quoted && /^.{1,12}(さん|ちゃん|くん|母|父|友達|先生|先輩|彼|彼女)から.|^.{2,}[てで]も[^、]/.test(quoted[1]) ? null : quoted
    const heard = !before || before.type === 'break' || before.type === 'mark' ? rest.match(QUOTE_FROM) : null
    const from = heard && !(startsNoun(i) && /^[一-龯ァ-ヴーぁ-ん]{1,6}(が|は|も)/.test(heard[1])) ? readNoun(i + heard[0].length + (src[i + heard[0].length] === '、' ? 1 : 0)) : null
    if (heard && from?.particle === 'から') {
      const at = from.end + (src[from.end] === '、' ? 1 : 0)
      const word = readNoun(at + (src.slice(at).match(/^(急に|突然|とつぜん)/)?.[0].length ?? 0))
      if (word) {
        out.push({ type: 'noun', noun: from }, { type: 'noun', noun: { ...word, text: `「${heard[1]}」という${word.text}`, mods: [`「${heard[1]}」という`, ...word.mods] } })
        i = word.end
        continue
      }
    }
    // 「少年が会いたいと言う」の「少年が」は、話した中身ではない
    if (quote && !(startsNoun(i) && /^[一-龯ァ-ヴーぁ-ん]{1,6}(が|は|も|で)/.test(quote[1]))) {
      // 「店を閉めるって連絡が来る」。何の連絡かは、連絡の説明
      const about = SAY_NOUN.test(src.slice(i + quote[0].length)) && !/^(電話|連絡|返事|話)[すしをに]/.test(src.slice(i + quote[0].length)) ? readNoun(i + quote[0].length) : null
      if (about) {
        out.push({ type: 'noun', noun: { ...about, text: `「${quote[1]}」という${about.text}`, mods: [`「${quote[1]}」という`, ...about.mods], start: i } })
        i = about.end
        continue
      }
      out.push({ type: 'adverb', text: `「${quote[1]}」と`, at: i })
      i += quote[0].length
      continue
    }
    // 「昔の日記」。「昔」だけで切らず、つぎの名詞につなぐ
    const front = WHOLE_MODS.find((w) => /^(もういない|今はもう|いまはもう|もうこの世|今はいない|飼って|離れて|離ればなれ|遠くで|遠くに|(昔|あの日|あのころ|あの頃)の|呪われた|解雇された|いじめられ|通りがかりの|通りすがりの|通りかかった|来なかった|帰らな|帰ってこな|戻らない|会えな|だれも知らな|誰も知らな|名前も知らな|だれにも言えな|誰にも言えな|魔法[のが]使えな|ひとり残された|取り残された|捨てられた|忘れられた|好きだった|大好き|好きな)/.test(w) && rest.startsWith(w) && !(/好き|^飼って/.test(w) && before0(out))  && startsNoun(i + w.length) && (!PERSON_ONLY.test(w) || personAt(i + w.length))
      // 「火星に取り残された宇宙飛行士」。どこに残されたかまで書いてあるなら、1つの文として読む
      && !(/^(取り残された|捨てられた|忘れられた)$/.test(w) && /[にへで]$/.test(src.slice(0, i))))
    const whole = front ? readNoun(i) : null
    if (whole) { out.push({ type: 'noun', noun: whole }); i = whole.end; continue }
    // 「実は優しくて、」「足が速くて、」。ようすだけを言っている所。「優しく」までで切らない
    // 「付き合って五年の二人」。何年目かは、1枚の画にできない。二人の名前の一部にもしない
    // 「上京して3年目の女の子」「入社2年目の会社員」も同じ。上京する場面にも、「3年目」という呼び名にもしない
    const since = rest.match(/^(付き合って|出会って|別れて|離れて|生まれて|[一-龯ァ-ヴー]{2,6}(?:し(?:て|始めて|はじめて))?)(から)?、?[一二三四五六七八九十百0-9０-９]+(年|か月|ヶ月|カ月|週間|日)(目|になる|がたつ|が経つ|たつ|経つ)?の?(?=[一-龯ぁ-んァ-ヴ])/)?.[0]
    if (since && /(の|になる|たつ|経つ)$/.test(since) && !/^(毎|第|約|昭和|平成|令和|西暦)/.test(since)) { missed.push(since); i += since.length; continue }
    const manner = rest.match(/^([一-龯々]{1,2}しくて|[一-龯々]くて|やさしくて|さびしくて|かわいくて)(?=[、。\s]|$)/)?.[0]
    if (manner) { missed.push(manner); i += manner.length; continue }
    // 「先に寝ちゃうのが好き」。何が好きかは、気持ちのこと。「好く」という動きにしない
    const liking = before?.type === 'verb' && before.reading.end === i && /^(の|こと)が$/.test(before.reading.link) ? rest.match(/^(大好き|好き|嫌い|苦手|得意|楽しみ|うれしい|嬉しい)(だった|です|でした|だ)?(?=[、。\s]|$)/)?.[0] : undefined
    if (liking) { missed.push(liking); i += liking.length; continue }
    // 「電話が来ても、あとでねって言う」
    if (before?.type === 'verb' && before.reading.end === i && before.reading.form === 'te' && src[i] === 'も' && !readVerb(i)) { i += 1; continue }
    // 「財布に300円しかない若者」。いくら持っているかは、画にならない
    const poor = rest.match(/^(?:給料日前で、?)?(?:(?:財布|手もと|手元|ポケット)[にの](?:中に)?は?)?[0-9０-９一二三四五六七八九十百千万]+円(?:しか|だけしか)(?:ない|持っていない|持ってない|残っていない)(?=[一-龯ぁ-んァ-ヴ、。]|$)/)?.[0]
    if (poor) { missed.push(poor); i += poor.length; continue }
    const felt = rest.match(FELT)?.[0] ?? rest.match(FELT_NA)?.[0]
    if (felt && !(before?.type === 'verb' && before.reading.end === i && before.reading.link === '')) { missed.push(felt); i += felt.length; continue }
    const adverb = rest.match(CLOCK_ADVERB)?.[0] ?? rest.match(ADVERBS)?.[0] ?? rest.match(KU_ADVERB)?.[0]
    if (adverb) { out.push({ type: 'adverb', text: adverb, at: i }); i += adverb.length; continue }
    const state = STATES.map(([re, plain]) => ({ m: rest.match(re)?.[0], plain })).find((x) => x.m)
    if (state?.m) {
      const reading: Reading = { end: i + state.m.length, form: 'te', link: '', neg: false, passive: false, going: false }
      out.push({ type: 'verb', plain: state.plain, def: verbOf(state.plain), reading, at: i })
      i = reading.end
      continue
    }
    // 「別人のように変身する」「子どもみたいに笑う」。どんなふうに、を言う言葉
    const like = rest.match(/^[一-龯々ァ-ヴーぁ-ん]{1,8}?(のように|みたいに)/)?.[0]
    if (like) { out.push({ type: 'adverb', text: like, at: i }); i += like.length; continue }
    // 「ギターに合わせて歌う」。歌うときの、ようす。「合わせる」というできごとではない
    const along = rest.match(/^(?:(?![がはをで])[一-龯々ァ-ヴーぁ-ん]){1,10}?に(?:合|あ)わせて(?=[、一-龯ぁ-ん])/)?.[0]
    if (along) { out.push({ type: 'adverb', text: along, at: i }); i += along.length; continue }
    const back = out[out.length - 1]
    // 「母が好きだった花」「君の好きな歌」。その物の説明。「好きだる」のような動詞にしない
    const fond = rest.match(/^(大好き|好き)(だった|な)/)?.[0]
    if (fond && back?.type === 'noun' && back.noun.kind === 'who' && /^(が|の)$/.test(back.noun.particle) && startsNoun(i + fond.length)) {
      out.push({ type: 'verb', plain: '好む', reading: { end: i + fond.length, form: fond.endsWith('な') ? 'plain' : 'past', link: '', neg: false, passive: false, going: false }, at: i })
      i += fond.length
      continue
    }
    // 「声がほしい」は「声をほしがる」と同じ
    const longing = back?.type === 'noun' && back.noun.particle === 'が' ? rest.match(/^(ほしかった|ほしくて|ほしい|欲しかった|欲しくて|欲しい)/)?.[0] : undefined
    if (longing && back?.type === 'noun') {
      back.noun = { ...back.noun, particle: 'を' }
      out.push({ type: 'verb', plain: 'ほしがる', def: verbOf('ほしがる'), reading: { end: i + longing.length, form: longing.endsWith('て') ? 'te' : 'plain', link: '', neg: false, passive: false, going: false }, at: i })
      i += longing.length
      continue
    }
    // 「誰もいない駅」。動詞の「いる」より、ようすの言葉として先に読む
    const adj = rest.match(ADJ_WORD)?.[0]
    if (adj && startsNoun(i + adj.length)) {
      const n = readNoun(i)
      if (n) { out.push({ type: 'noun', noun: n }); i = n.end; continue }
    }
    const stuck = rest.match(/^(動かない|動かなくなった)(?=[一-龯々ァ-ヴ])/)?.[0]
    if (stuck && !(back?.type === 'noun' && /^(が|も)$/.test(back.noun.particle) && back.noun.kind !== 'who')) {
      const n = readNoun(i)
      if (n && n.mods.includes(stuck)) { out.push({ type: 'noun', noun: n }); i = n.end; continue }
    }
    const noise = rest.match(/^(側(になる|に回る|へ回る|にまわる)|向けて|向けた|はずの|ままの|ような|ように|みたいな|みたいに|たびに|だった|である|です|だけど|だ(?!れか))/)?.[0]
    if (noise) { i += noise.length; continue }
    // 「一騎打ちをする」「再会を果たす」。名詞のできごとに「する」が付いたもの
    const event = wordNoun(src, i)
    if (event && Object.hasOwn(EVENT_NOUNS, event) && !readVerb(i)?.def) {
      const at = i + event.length
      const wo = src.startsWith('を', at) ? 1 : 0
      const doing = wo ? readConjugation(src, at + 1, 'する') ?? readConjugation(src, at + 1, '果たす') : null
      if (doing) {
        out.push({ type: 'verb', plain: EVENT_NOUNS[event], def: verbOf(EVENT_NOUNS[event]), reading: doing, at: i })
        i = doing.end
        continue
      }
    }
    // 「あふれる」が読めないとき、途中の「ふれる」から読みはじめない
    const last1 = out[out.length - 1]
    // 「彼がくれた傘をさして」。「傘をさす」を1つの動きと読む前に、傘を、くれた物として読む
    const told = last1?.type === 'verb' && last1.reading.end === i && last1.reading.link === '' && /^(plain|past)$/.test(last1.reading.form)
    // 「長い冬が終わり、」。「終わり」という名詞ではなく、終わったこと
    const over = last1?.type === 'noun' && /^(が|は|も)$/.test(last1.noun.particle) && /^(終わり|始まり)(?=[、。]|$)/.test(rest)
    // 「つまみ出す」「ひき裂く」。前半が読めなかったのに、「出す」だけを読むと、別の動きになる
    const half = gap >= 0 && skipped === i - 1 && HALF_VERB.test(src.slice(gap, i))
    const v = half ? null : skipped === i - 1 && /[ぁ-ん]/.test(c) && /[あ-こた-んさしすせそ]/.test(src[i - 1]) && !/[をでにがはもとだ]/.test(src[i - 1]) ? null : readVerb(i)
    const wo = v?.plain.indexOf('を') ?? -1
    if (v && told && wo > 0 && startsNoun(i)) {
      const n = readNoun(i)
      if (n?.particle === 'を') { out.push({ type: 'noun', noun: n }); i = n.end; continue }
    }
    const hit = nouns.get(i)
    const known = wordNoun(src, i)
    // 「思い出の駅」は名詞、「思い出す」は動詞。長く読めたほうを使う
    // 「風にのって」。「風にのる」という1つの動詞ではなく、風という名詞と「に」
    const glued = v !== null && !v.def && /^[一-龯々]{1,3}[にをがでと]/.test(v.plain) && (nouns.has(i) || wordNoun(src, i) !== '' || Object.hasOwn(THINGS_EN, c))
    if (v && !glued && !(known && !over && i + known.length >= v.reading.end - (v.reading.form === 'stem' ? 1 : 0) && !/^(て|で|た|だ)/.test(src.slice(i + known.length))) && !(hit && i + hit.word.length >= v.reading.end) && !(v.reading.form === 'stem' && Object.hasOwn(EVENT_NOUNS, src.slice(i, v.reading.end)))) {
      out.push({ type: 'verb', plain: v.plain, def: v.def, reading: v.reading, at: i })
      i = v.reading.end
      continue
    }
    // 「荷物持って走る」「宿題終わった」。助詞の落ちた、名詞と動詞。くっつけたまま読むと、途中の「物持って」から読みはじめてしまう
    const loose = v?.def || hit?.motif.kind === 'who' ? '' : bareNoun(i)
    if (loose) {
      const kind = nounKind(loose, hit?.word === loose ? hit.motif : undefined, 'を')
      out.push({ type: 'noun', noun: { text: loose, head: loose, mods: [], kind, motif: hit?.word === loose ? hit.motif : undefined, start: i, end: i + loose.length, particle: '', comma: false, mates: [] } })
      i += loose.length
      continue
    }
    // 読めずに1文字飛ばした、すぐあとのひらがな。「落ちこぼれ」の「ちこぼれ」を、名詞として読みはじめない
    const middle = skipped === i - 1 && gap >= 0 && /[ぁ-ん]/.test(c) && /[一-龯々ァ-ヴぁ-ん]/.test(src[i - 1]) && !/[をがはにでともへやだ]/.test(src[i - 1]) && !nouns.has(i) && !wordNoun(src, i)
    const n = middle ? null : readNoun(i) ?? mixed(i)
    // 「探偵ではなく怪盗」。「なく」を「泣く」と読むと、別の話になる
    const denied = n && /^(では|じゃ)$/.test(n.particle) ? src.slice(n.end).match(/^な(くて|く|かった|い)、?/)?.[0] : undefined
    if (n && denied) { out.push({ type: 'denied', noun: n }); i = n.end + denied.length; continue }
    // 「引っ越しの荷造りをしていたら」。前に説明が付いた、名詞のできごと
    const work = n && n.mods.length > 0 && n.particle === 'を' && n.head !== '練習' && Object.hasOwn(EVENT_NOUNS, n.head) ? readConjugation(src, n.end, 'する') : null
    if (n && work) {
      // 「最後のキスをする」「猫のまねをする」。前の言葉が無いと、何のことか分からなくなる
      const whole = /^(キス|口づけ|まね|真似)$/.test(n.head)
      out.push({ type: 'verb', plain: whole ? `${n.text}をする` : EVENT_NOUNS[n.head], def: verbOf(EVENT_NOUNS[n.head]), reading: work, at: n.start })
      i = work.end
      continue
    }
    if (n) {
      const prev = out[out.length - 1]
      // 「探偵と怪盗が」「父と娘の」。並べて書かれた名詞を1つにする
      if (prev?.type === 'noun' && /^(と|や)$/.test(prev.noun.particle) && !prev.noun.comma && prev.noun.end === n.start
        && (n.particle !== '' || n.end >= to) && !/^(と|や)$/.test(n.particle) && prev.noun.kind === n.kind && (n.kind === 'who' ? /^(が|は|も|の|を|に|で|)$/.test(n.particle) : true)) {
        out.pop()
        out.push({ type: 'noun', noun: { ...n, start: prev.noun.start, mates: [...prev.noun.mates, prev.noun] } })
      } else out.push({ type: 'noun', noun: n })
      i = n.end
      continue
    }
    // どれでもない1文字。だ・です・を などの残り
    if (gap < 0) gap = i
    skipped = i
    i++
  }
  closeGap(skipped + 1)
  return out
}

const isTimeNoun = (n: Noun) => n.kind === 'time' || /^(とき|時|日|夜|朝|昼|夕方|ころ|頃|春|夏|秋|冬|あと|後|前|まえ|今|昔)$/.test(n.head)

export function parseStory(text: string): Parsed {
  const matches = matchMotifs(text)
  const parsed: Parsed = { clauses: [], loose: [], sounds: [], marks: [], missed: [], denied: [], same: [] }
  names = findNames(text, matches)
  const ends = [...text.matchAll(/[。!！?？\n]+/g)]
  let from = 0
  let sentence = 0
  for (const stop of [...ends.map((m) => ({ at: m.index, next: m.index + m[0].length })), { at: text.length, next: text.length }]) {
    if (stop.at > from) readSentence(text, from, stop.at, sentence++, matches, parsed)
    from = stop.next
  }
  return parsed
}

function readSentence(text: string, from: number, to: number, sentence: number, matches: MotifMatch[], parsed: Parsed): void {
  const tokens = tokenize(text, from, to, matches, parsed.sounds, parsed.missed)
  let args: Noun[] = []
  let adverbs: { text: string; at: number }[] = []
  let marker: Marker = null
  let start = from
  /** いま話している人（「男性が、」）。あとの節にも引きつぐ */
  let topic: Noun | undefined

  const push = (t: { plain: string; def?: VerbDef; reading: Reading; at: number }, head?: Noun, own: Noun[] = args, keep: Noun[] = [], inside = false) => {
    // 「盲導犬が眠る」。辞書に無い言葉でも、眠ったり歩いたりするなら、動く登場人物
    if (ALIVE.test(t.def?.id ?? '') && !own.some((a) => a.kind === 'who' && /^(が|は|も)$/.test(a.particle))) {
      const doer = own.find((a) => a.kind === 'other' && !a.motif && /^(が|は)$/.test(a.particle) && !NOT_ALIVE.test(a.head))
      if (doer) { doer.kind = 'who'; if (!inside) topic = doer }
    }
    // 「おばあちゃんの作る味噌汁」の「の」は、「が」と同じ
    const by = own[own.length - 1]
    // 「父の手をにぎる」。父は手の持ち主で、にぎる人ではない
    const holder = by?.kind === 'who' && by.particle === 'の' && by.end === t.at && /^[^を]{1,4}を/.test(t.plain) ? by : undefined
    if (holder) own = own.slice(0, -1)
    else if (by?.kind === 'who' && by.particle === 'の' && by.end === t.at) own = [...own.slice(0, -1), { ...by, particle: 'が' }]
    const list = topic && !inside && !own.some((a) => /^(が|は|も)$/.test(a.particle) && a.kind === 'who') && !own.includes(topic) ? [topic, ...own] : own
    parsed.clauses.push({
      plain: t.plain, def: t.def, reading: t.reading, args: list, adverbs, head, marker, sentence,
      aside: false, raw: text.slice(t.at, t.reading.end - t.reading.link.length),
      ...(holder ? { owner: holder } : {}),
      start: Math.min(start, ...own.map((a) => a.start)), end: head ? Math.max(t.reading.end, head.end) : t.reading.end, verbAt: t.at,
    })
    args = keep
    adverbs = []
    start = t.reading.end
  }

  tokens.forEach((t, i) => {
    if (t.type === 'mark') { marker = t.marker ?? marker; parsed.marks.push({ start: t.at, end: t.end }); if (t.marker) topic = undefined; return }
    if (t.type === 'adverb') { adverbs.push(t); return }
    if (t.type === 'break') return
    if (t.type === 'denied') { parsed.denied.push(t.noun); return }
    if (t.type === 'noun') {
      const n = t.noun
      const prev = tokens[i - 1]
      const last = parsed.clauses[parsed.clauses.length - 1]
      // 「春になる前に」「泣いたとき、」。前の動詞が、いつのことかを言っているだけ
      if (prev?.type === 'verb' && /^(前|まえ|とき|時|あと|後|間|あいだ|うち|頃|ころ)$/.test(n.text) && /^(に|は|、|)$/.test(n.particle)) {
        // 「朝日が昇る前に、別れを告げる」。昇るのは、まだ先のこと。つぎの動きの「いつ」として持っていく
        if (/^(前|まえ)$/.test(n.text) && last && last.verbAt === prev.at && !last.args.some((a) => a.kind === 'who')) {
          parsed.clauses.pop()
          adverbs.push({ text: text.slice(last.start, n.end), at: last.start })
        }
        return
      }
      // すぐ前が動詞で、文が切れていない＝その動詞は、この名詞のことを言っている
      if (prev?.type === 'verb' && last && last.verbAt === prev.at && !last.head && (last.reading.form === 'plain' || last.reading.form === 'past') && last.reading.link === '') {
        last.head = n
        last.end = Math.max(last.end, n.end)
        // 文の終わりが名詞のもの（「初雪を見上げる女性。」）は、いま起きていること
        last.aside = n.particle !== '' && (n.kind !== 'song' || (last.def?.id === 'passaway' && n.mods.length > 0))
        // 「離れて暮らす母」の「離れて」も、母の説明
        if (last.aside) {
          for (let k = parsed.clauses.length - 2; k >= 0; k--) {
            const p = parsed.clauses[k]
            if (p.sentence !== sentence || p.reading.form !== 'te' || p.args.some((a) => a !== topic) || p.end !== last.verbAt) break
            p.aside = true
          }
        }
      }
      const eventNoun = Object.hasOwn(EVENT_NOUNS, n.head) && !/^(を|に|へ|で|では|には)$/.test(n.particle) ? EVENT_NOUNS[n.head] : undefined
      const next = tokens[i + 1]
      if (eventNoun && (next === undefined || next.type === 'break' || n.particle === 'の')) {
        // 「父と娘のキャッチボール」。前についている人を、する人にする
        const whoMod = n.mods.map((m) => m.replace(/(との|の)$/, '')).filter((m) => Object.hasOwn(PEOPLE_EN, m) || matchMotifs(m).some((x) => x.motif.kind === 'who' && m.endsWith(x.word)))
        const people = [...n.mates, ...whoMod.map((w): Noun => ({
          text: w, head: w, mods: [], kind: 'who', motif: matchMotifs(w).filter((x) => x.motif.kind === 'who').pop()?.motif, start: n.start, end: n.end, particle: n.mods.includes(`${w}との`) ? 'と' : 'が', comma: false, mates: [],
        }))].filter((p) => p.kind === 'who')
        const subject = people.length > 0 ? [{ ...people[people.length - 1], particle: people[people.length - 1].particle === 'と' ? 'と' : 'が', mates: people.slice(0, -1) }] : []
        const reading: Reading = { end: n.end, form: 'plain', link: '', neg: false, passive: false, going: false }
        push({ plain: eventNoun, def: verbOf(eventNoun), reading, at: n.start }, undefined, [...args, ...subject])
        return
      }
      args.push(n)
      if (n.kind === 'who' && (n.particle === 'は' || (/^(が|も)$/.test(n.particle) && n.comma)) && !topic) topic = n
      return
    }
    // --- 動詞 ---
    const next = tokens[i + 1]
    // 「空を飛ぶ練習をする」。飛ぶのではなく、練習をしている
    if (next?.type === 'verb' && next.def?.id === 'practice' && next.at === t.reading.end && t.reading.form === 'plain' && t.def) {
      const thing = text.slice(next.at, next.reading.end).startsWith('練習を') ? '練習をする' : '練習する'
      tokens[i + 1] = { ...next, plain: `${t.plain}${thing}`, def: { ...next.def, en: `practices how to ${bareVerb(verbEn(t.plain, t.def) ?? '')}` } }
      return
    }
    // 「パンを買いに来る女の子に、声をかけられない」。「買いに来る」で1つの説明。来るのは女の子で、話の主役ではない
    const after = tokens[i + 2]
    if (t.reading.form === 'purpose' && t.reading.link === 'に' && t.def && next?.type === 'verb' && next.at === t.reading.end && /^(来る|くる|行く|いく|帰る|戻る)$/.test(next.plain) && /^(plain|past)$/.test(next.reading.form) && next.reading.link === '' && after?.type === 'noun' && after.noun.start === next.reading.end) {
      const say = verbEn(t.plain, t.def) ?? t.def.en
      const go = /^(来|く)/.test(next.plain) ? 'comes' : /^(行|い)/.test(next.plain) ? 'goes' : 'comes back'
      tokens[i + 1] = { ...next, plain: `${text.slice(t.at, t.reading.end)}${next.plain}`, def: { ...t.def, show: undefined, en: `${go} to ${bareVerb(say)}` }, at: t.at }
      return
    }
    // 「たい焼き買って食べる」「元気出た」。話し言葉で落ちた「を」「が」を、おぎなって読む
    const bare = args[args.length - 1]
    if (bare && bare.particle === '' && !bare.comma && bare.end === t.at && t.def && !/^(who|time|place|song|sound)$/.test(bare.kind) && !isTimeNoun(bare)) {
      const takes = (verbEn(t.plain, t.def) ?? t.def.en).includes('{o')
      const slot = takes ? 'を' : args.some((a) => a !== bare && /^(が|は|も)$/.test(a.particle)) ? '' : 'が'
      if (slot && !args.some((a) => a.particle === slot)) args[args.length - 1] = { ...bare, particle: slot }
    }
    const relative = next?.type === 'noun' && (t.reading.form === 'plain' || t.reading.form === 'past') && t.reading.link === '' && next.noun.start === t.reading.end
    // 「少年が拾った手紙を読む」の少年は、あとの「読む」の主語でもある。
    // 「雨の駅で、少女が拾った手紙を…」の「雨の駅で、」は、外側の文のもの
    if (relative) {
      // 「少女が、ヴァイオリンを弾く少年と出会う」。弾くのは少年で、出会うのが少女
      const doer = args.find((a) => a.kind === 'who' && /^(が|は)$/.test(a.particle))
      // 「男の子が、会いに来る女の子に花を渡す」。会いに来るのは女の子
      const visits = COMES_FOR.test(t.plain) && next.type === 'noun' && /^(の|から)$/.test(next.noun.particle)
      if (next.type === 'noun' && next.noun.kind === 'who' && (visits || /^(と|に|を)$/.test(next.noun.particle)) && doer && (COMES_FOR.test(t.plain) || args.some((a) => a.particle === 'を' && a.kind !== 'who' && a.start > doer.start))) {
        topic = doer
        const before = args.slice(0, args.indexOf(doer))
        push(t, undefined, args.slice(args.indexOf(doer) + 1), before, true)
        return
      }
      // 「男が燃える家に飛びこむ」「漁師が沈んだ船を見つける」。燃えているのは家で、男ではない。
      // 「弟が消えた森へ兄が入る」のように、あとに別の主語があるときは、弟が消えた森
      if (next.type === 'noun' && doer && !doer.comma && !t.reading.passive && !args.some((a) => a.particle === 'を')) {
        const later = tokens.slice(i + 1)
        const until = later.slice(0, Math.max(0, later.findIndex((x) => x.type === 'verb')))
        const thing = next.noun.kind !== 'who' && STATE_VERB.test(t.plain) && !(PERSON_TOO.test(t.plain) && (next.noun.kind === 'place' || /(穴|川|海|谷|崖|溝|池|井戸|沼|湖|落とし穴|わな|罠)$/.test(next.noun.head)))
        const dead = t.def?.id === 'passaway' && (next.noun.kind === 'who' || next.noun.mods.length > 0)
        if ((thing || dead) && until.length > 0 && !until.some((x) => x.type === 'noun' && /^(が|は|も)$/.test(x.noun.particle))) {
          topic = doer
          const at = args.indexOf(doer)
          push(t, undefined, args.slice(at + 1), args.slice(0, at), true)
          return
        }
      }
      // 「少年が父の残した船で海へ出る」。船を残したのは父で、海へ出るのが少年
      const whos = args.filter((a) => a.kind === 'who' && /^(が|の)$/.test(a.particle))
      const near = whos[whos.length - 1]
      const far = whos.length > 1 && near.end === t.at || whos.length > 1 && whos[0].particle === 'が' && near.particle === 'が' ? whos[0] : undefined
      if (far?.particle === 'が' && !far.comma) {
        topic = far
        const before = args.slice(0, args.indexOf(far))
        push(t, undefined, args.slice(args.indexOf(far) + 1), before, true)
        return
      }
      // 「夜の高速道路を、ひとりで車を走らせる女の子。」。文が名詞で終わるなら、外側の文は無い
      const closes = next.type === 'noun' && (next.noun.particle === '' || next.noun.end >= to) && !tokens.slice(i + 2).some((x) => x.type === 'verb') && next.noun.kind !== 'song'
      const outer = closes ? [] : args.filter((a) => (a.comma && !(a.kind === 'who' && a.particle === 'と')) || /^は$/.test(a.particle))
      push(t, undefined, args.filter((a) => !outer.includes(a)), outer.filter((a) => a.kind !== 'who' || !/^(が|も)$/.test(a.particle)))
    } else push(t)
  })
  // 「走り出せ、夜明けの街を」。歌詞でよくある、うしろに回した「〜を」「〜へ」を、前の動詞にもどす
  const lastClause = parsed.clauses[parsed.clauses.length - 1]
  if (lastClause?.sentence === sentence && args.length === 1 && args[0].end >= to && /^(を|へ|に)$/.test(args[0].particle) && !lastClause.head && !lastClause.args.some((a) => a.particle === args[0].particle)) {
    lastClause.args = [...lastClause.args, args[0]]
    lastClause.end = Math.max(lastClause.end, args[0].end)
    args = []
  }
  // 「最後は、みんなで歌う」。だれがするのかが、ほかに書いていなければ、するのは「みんな」。
  // 書いてあるとき（「観客も全員で歌う」）と、曲の使い方の希望（「みんなで歌いたい曲」）は、そのまま
  for (const c of parsed.clauses) {
    if (c.sentence !== sentence || c.aside || c.head || /(たい|たかった|たくて|れる)$/.test(c.raw) || c.args.some((x) => x.kind === 'who' && /^(が|は|も)$/.test(x.particle))) continue
    const all = c.adverbs.find((a) => /^(みんな|全員)で$/.test(a.text))
    if (!all) continue
    const head = all.text.slice(0, -1)
    c.adverbs = c.adverbs.filter((a) => a !== all)
    c.args = [{ text: head, head, mods: [], kind: 'who', start: all.at, end: all.at + all.text.length, particle: 'が', comma: false, mates: [] }, ...c.args]
  }
  // 「クラスのみんなで歌う」。「で」でも、するのはその人たち。別に「〜が」があれば、いっしょにする人
  for (const c of parsed.clauses) {
    if (c.sentence !== sentence) continue
    c.args = c.args.map((a) => a.kind === 'who' && a.particle === 'で' && /^(全員|一同|総出|みんな|メンバー)$/.test(a.head) ? { ...a, particle: c.args.some((x) => x !== a && x.kind === 'who' && /^(が|は|も)$/.test(x.particle)) ? 'と' : 'が' } : a)
  }
  // 「主人公は怪盗。」「犯人は少女で、鏡を割って逃げる」。左の呼び名と右の人は、同じ人
  const mine = parsed.clauses.filter((c) => c.sentence === sentence)
  const role = [...args, ...mine.flatMap((c) => c.args)].find((a) => a.kind !== 'sound' && a.particle === 'は' && ROLE.test(a.head))
  const is = role && (mine.length === 0 ? args.find((a) => a.kind === 'who' && a !== role && a.particle === '' && a.start > role.start)
    : mine[0].args.find((a) => a.kind === 'who' && a !== role && a.particle === 'で' && a.start > role.start))
  if (role && is) {
    parsed.same.push({ from: role, to: is })
    args = args.filter((a) => a !== role)
    for (const c of mine) c.args = c.args.filter((a) => a !== is)
    if (!args.includes(is)) args.push(is)
  }
  parsed.loose.push(...args.filter((a) => !isTimeNoun(a)))
}
