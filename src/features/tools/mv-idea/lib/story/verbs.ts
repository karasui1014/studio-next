import type { Line } from '../motifs'

/**
 * できごとの辞書。
 * 名詞だけを拾うと「探偵・怪盗・ダンスフロア」は分かっても、「追いかける」話だと分からない。
 * ここでは動詞ごとに、
 *  - 英語の言い方（{o}=を、{t}=に・へ、{w}=と、{f}=から。「{o:at |the sky}」は、あれば at をつけ、無ければ the sky）
 *  - そのできごとの前・あいだ・あとに撮れるカット
 * を持つ。カットの頭の「A:」はする人、「B:」はされる人、「AB:」はふたり、「-:」は人のいない画。
 * 書いていない物を足さないように、カットには、そのできごとに必ずあるもの（人・影・手・その物）だけを使う。
 */

export type Role = 'A' | 'B' | 'AB' | '-'
export interface VerbCut extends Line { role: Role }

export interface VerbDef {
  id: string
  /** 書かれ方。1つ目が代表 */
  plains: string[]
  en: string
  /** 人と人の関係のできごとか */
  rel: boolean
  /** 大きい動きか */
  big: boolean
  /** 人ではないものが主語になる「見える」「降る」など。画面に人を入れない */
  sight: boolean
  /** 「〜ている」のまま見せる状態（持っている・待っている） */
  state: boolean
  /** ほかの場所へ移っていくできごと */
  travel: boolean
  /** 心の中のできごと。書いてあるままでは映らないので、しぐさで見せる */
  inner: boolean
  /** 「を」が通り道をあらわす動詞（夜の街を走る） */
  path: boolean
  /** 画面での見せ方を言いかえる（「なくす」→「なくしたことに気づく」）。{p} は「手袋を片方だけ」 */
  show?: Line
  before: VerbCut[]
  alts: VerbCut[]
  after: VerbCut[]
}

interface Options {
  rel?: boolean; big?: boolean; sight?: boolean; state?: boolean; travel?: boolean; inner?: boolean; path?: boolean
  show?: string; before?: string[]; alts?: string[]; after?: string[]
}

function cut(source: string): VerbCut {
  const role = source.match(/^(AB|A|B|-):/)?.[1] as Role
  const [ja, en] = source.slice(role.length + 1).split('|')
  return { role, ja, en }
}

function verb(id: string, plains: string, en: string, o: Options = {}): VerbDef {
  const [ja, showEn] = o.show ? [o.show.slice(0, o.show.indexOf('|')), o.show.slice(o.show.indexOf('|') + 1)] : ['', '']
  return {
    // 日本語は書かれたまま、英語だけを「撮れる言い方」に変えるもの
    id, plains: plains.split(' '), en: ja === '{p}{v}' ? showEn : en,
    rel: o.rel ?? false, big: o.big ?? false, sight: o.sight ?? false, state: o.state ?? false, travel: o.travel ?? false,
    inner: o.inner ?? false, path: o.path ?? false,
    show: ja && ja !== '{p}{v}' ? { ja, en: showEn } : undefined,
    before: (o.before ?? []).map(cut), alts: (o.alts ?? []).map(cut), after: (o.after ?? []).map(cut),
  }
}

/** ふたりで同じ画に入る、たいていのできごとの前後に使えるカット */
const NEAR = 'AB:少し離れて、向かい合って立つ|stand facing each other, a little apart'

/**
 * 相手が「手に持てないもの」のときのカット。
 * 「小さなライブハウスを見つける」で、ライブハウスを手のひらにのせてしまわないため。
 * house=入り口のある建物や乗り物、wide=広がっている場所、sky=空にあるもの、big=車やピアノのような大きな物、who=人や生きもの
 */
export type Bulk = 'house' | 'wide' | 'sky' | 'big' | 'who'
type Around = Pick<VerbDef, 'before' | 'alts' | 'after'>
const around = (before: string[], alts: string[], after: string[]): Around => ({ before: before.map(cut), alts: alts.map(cut), after: after.map(cut) })
const FIND: Record<Bulk, Around> = {
  house: around(['-:道の先に、{o}が見えてくる|{o} comes into view up ahead'], ['A:{o}の入り口で、立ち止まる|stops at the entrance of {o}', 'A:中のようすを、そっとのぞく|takes a careful look inside'], ['A:中へ、一歩ふみ入れる|takes one step inside']),
  wide: around(['-:目の前に、{o}が広がっていく|{o} opens out ahead'], ['A:足を止めて、{o}を見わたす|stops and looks out over {o}', 'A:深く、息をすいこむ|takes a deep breath'], ['A:{o}のほうへ、一歩ふみ出す|takes one step toward {o}']),
  big: around(['-:{o}が、ぽつんと置かれている|{o} stands there all alone'], ['A:{o}のまわりを、ゆっくりひと回りする|slowly walks all the way around {o}', 'A:{o}に、そっと片手をあてる|lays one hand on {o}'], ['A:一歩さがって、{o}をながめる|steps back and looks at {o}']),
  who: around(['A:何かに気づいて、足を止める|notices something and stops'], ['A:しゃがんで、{o}と目の高さを合わせる|crouches down to eye level with {o}', 'A:{o}に、そっと片手をのばす|gently reaches one hand out to {o}'], ['A:{o}のそばに、ひざをつく|kneels down beside {o}']),
  sky: around(['A:何かに気づいて、足を止める|notices something and stops'], ['A:{o}を、まっすぐ指さす|points straight up at {o}', '-:空に、{o}がはっきり見える|{o} stands out clearly in the sky'], ['A:見上げたまま、笑顔になる|breaks into a smile, still looking up']),
}
const GIVE_PLACE = around(['A:{o}の前に、立つ|stands in front of {o}'], ['-:手のひらに、鍵がひとつのっている|a single key rests on an open palm', 'B:{o}を、ゆっくり見わたす|slowly looks around {o}'], ['A:少し離れて、{o}をふり返る|looks back at {o} from a little way off'])
const TAKE_PLACE = around(['A:{o}を、遠くから見すえる|fixes the eyes on {o} from a distance'], ['-:{o}に、大きな影がかかる|a large shadow falls over {o}'], ['A:{o}の前で、胸を張って立つ|stands tall in front of {o}'])
const PEEK_PLACE = around(['A:{o}の前で、足を止める|stops in front of {o}'], ['A:すき間に、顔を近づける|leans in close to a narrow gap', '-:中から、細い光がもれている|a thin line of light leaks out from inside'], ['A:そっと、後ろへ下がる|quietly steps back'])
/** 動詞ごとの、手に持てない相手のとき。ここに無い動詞は、手で持つ・包むカットだけを抜く */
const KEEP_SHOP = around(['A:{o}の前に、出て立つ|comes out and stands in front of {o}'], ['-:{o}の明かりだけが、ついている|only the lights of {o} are on', 'A:中を、すみずみまで片づける|tidies up every corner inside'], ['A:{o}の中で、ひと息つく|takes a short rest inside {o}'])
export const AROUND: Record<string, Partial<Record<Bulk, Around>>> = {
  protect: { house: KEEP_SHOP, wide: around(['A:{o}の前に、立つ|stands in front of {o}'], ['-:{o}の上を、雲の影が流れる|cloud shadows drift over {o}'], ['A:{o}を、静かに見わたす|looks quietly out over {o}']), big: around(['A:{o}の前に、立つ|stands in front of {o}'], ['A:{o}に、そっと片手をあてる|lays one hand on {o}'], ['A:{o}のそばで、ひと息つく|takes a short rest beside {o}']) },
  pickup: FIND, hold: FIND, give: { house: GIVE_PLACE, wide: GIVE_PLACE }, receive: { house: GIVE_PLACE, wide: GIVE_PLACE },
  'plain:ゆずる': { house: GIVE_PLACE, wide: GIVE_PLACE }, steal: { house: TAKE_PLACE, wide: TAKE_PLACE }, peek: { house: PEEK_PLACE, wide: FIND.wide, sky: FIND.sky }, buy: { house: GIVE_PLACE, wide: GIVE_PLACE },
  lose: { house: around(['A:足を止めて、あたりを見まわす|stops and looks around'], ['-:何もない地面に、光だけが当たっている|only light falls on the bare ground'], ['A:その場に、立ちつくす|stands frozen on the spot']), wide: around(['A:足を止めて、あたりを見まわす|stops and looks around'], [], ['A:その場に、立ちつくす|stands frozen on the spot']) },
  open: { house: around(['A:{o}の前で、深く息をすう|takes a deep breath in front of {o}'], ['-:{o}の明かりが、ひとつずつつく|the lights of {o} come on one by one', 'A:扉を、内側から大きく開ける|swings the doors open from the inside'], ['A:明るくなった中を、見わたす|looks around the place, now full of light']), wide: around(['A:{o}の前で、深く息をすう|takes a deep breath in front of {o}'], ['A:門を、大きく開ける|swings the gate wide open'], ['A:{o}を、ゆっくり見わたす|slowly looks around {o}']) },
}
/** 手で持つ・包む・のせるカット */
export const IN_HAND = /手のひら|両手で|片手に|手の中|胸に当て|胸の近く|大事そうに包|手に取|手にと|手から手へ|足もとに、\{o\}|\{o\}に手をのば|目の高さ|\{o\}を持/

export const VERBS: VerbDef[] = [
  // ------------------------------------------------------------ 人と人
  verb('chase', '追いかける 追う 追いつづける 追い続ける 追いかけ続ける 追いつめる 追い詰める 追跡する おいかける', 'chases {o|the one ahead}', { rel: true, big: true,
    before: ['A:{B}の後ろ姿を見つけて、走りだす|spots {B} from behind and breaks into a run', 'B:{A}に気づいて、身をひるがえす|notices {A} and whirls around to flee'],
    alts: ['B:{A}の手をすりぬけて、走って逃げる|slips past {A}’s hand and runs away', '-:逃げる影と追う影が、続けて壁を横切る|a fleeing shadow and a chasing shadow cross the wall, one after the other',
      'AB:画面の端と端を、同じ速さで走りぬける|run at the same speed at opposite edges of the frame', 'B:一度だけふり返って、また走りだす|looks back once, then runs on',
      '-:走る足もとだけが、画面を横切っていく|only running feet cross the frame'],
    after: ['A:{B}の手首を、つかむ|catches {B} by the wrist'] }),
  verb('catchup', '追いつく 捕まえる 捕える つかまえる 逮捕する', 'catches {t|}{o|}', { rel: true, big: true,
    before: ['A:{B}の背中に、片手をのばす|stretches one hand toward {B}’s back'], alts: ['B:立ち止まって、ふり返る|stops and turns around'], after: ['AB:息を切らしたまま、顔を見合わせる|look at each other, out of breath'] }),
  verb('flee', '逃げる 逃げ出す 逃げだす 逃げ続ける 逃げまわる 逃げ回る にげる 逃避行する 逃亡する 振り切る 振りきる', 'runs away{f: from }{t: to }{w: with }', { rel: true, big: true,
    before: ['A:うしろをふり返り、息をのむ|glances back and catches a breath'], alts: ['A:角を曲がって、走りぬける|turns the corner and keeps running', '-:走り去ったあとに、足音の気配だけが残る|only a sense of running steps remains after they have gone'],
    after: ['A:足を止めて、息を整える|stops and steadies the breath'] }),
  verb('wait', '待つ 待ち続ける 待ちつづける 待ちわびる まつ', 'waits{o: for }{t: for }', { rel: true, state: true,
    before: ['A:立ち止まって、道の先を見る|stops and looks toward the far end of the way'], alts: ['A:立ったまま、同じほうを見つづける|keeps standing, looking the same way', '-:待つ人の影が、足もとでゆっくりのびる|the waiting figure’s shadow slowly grows longer', 'A:うつむいて、また顔を上げる|looks down, then lifts the face again'],
    after: ['A:はっとして、一歩前へ出る|gives a start and steps forward'] }),
  verb('meet', '出会う 出逢う めぐり会う 巡り会う 知り合う であう', 'meets {w}{t|someone new}', { rel: true,
    before: ['A:何かに気づいて、足を止める|notices something and stops', 'B:ひとりで立っている|stands alone'], alts: ['AB:目が合って、動きが止まる|go still as their eyes meet', 'B:少しおどろいて、笑う|looks a little surprised, then smiles', '-:ふたつの影が、少しずつ近づく|two shadows slowly draw closer'],
    after: ['AB:並んで、同じほうを見る|stand side by side, looking the same way'] }),
  verb('reunite', '再会する また会う 再び会う 会いに行く 会いにいく 会う 逢う 待ち合わせる 待ち合わせする', 'meets {w}{t|again}', { rel: true,
    before: ['A:足を速めて、近づいていく|walks faster, coming closer', 'B:こちらに気づいて、顔を上げる|notices and looks up'], alts: ['AB:少し離れたまま、見つめ合う|look at each other, still a little apart', 'AB:同時に、ふっと笑う|break into a smile at the same moment', '-:ふたつの影が、ひとつに重なる|two shadows become one'],
    after: ['AB:並んで、ゆっくり歩きだす|start walking slowly, side by side'] }),
  verb('part', '別れる 離れる 離ればなれになる 離れ離れになる さよならする お別れする 引き離される', 'parts{w: from }{t: from }{f: from }', { rel: true,
    show: '{p}{vte}、背を向ける|parts{w: from }{t: from }{f: from } and turns away',
    before: [NEAR], alts: ['B:背を向けて、歩いていく|turns away and walks off', 'A:のばしかけた手を、ゆっくり下ろす|slowly lowers a hand that had begun to reach out', '-:ふたつの影が、少しずつ離れていく|two shadows slowly move apart'],
    after: ['A:ひとりで、同じ場所に立っている|stands alone in the same place'] }),
  verb('seeoff', '見送る 送り出す', 'sees {o|someone} off', { rel: true,
    before: [NEAR], alts: ['B:一度だけふり返って、手をふる|looks back once and waves', 'A:見えなくなるまで、その場を動かない|does not move until they are out of sight', '-:遠ざかる影が、小さくなっていく|a departing shadow grows smaller'],
    after: ['A:小さく手をふって、その手を胸に当てる|gives a small wave, then rests the hand on the chest'] }),
  verb('leave', '去る 立ち去る 走り去る 歩き去る 旅立つ 巣立つ 出発する 出ていく 出て行く 出る 飛び出す 飛びだす 抜け出す 抜けだす 家出する 卒業する 引っ越す 上京する 転校する', 'leaves {o|}{f|}', { big: true, travel: true,
    before: ['A:ふり返って、もう一度だけ見わたす|turns back and looks around one last time'], alts: ['A:まっすぐ前を向いて、歩きだす|faces straight ahead and starts walking', '-:だれもいなくなった場所に、光だけが残る|only light remains where someone stood'],
    after: ['A:一度も止まらずに、遠ざかっていく|goes on into the distance without stopping'] }),
  verb('holdhands', '手をつなぐ 手を繋ぐ 手をとる 手を取る 手を取り合う 手をにぎる 手を握る 手を重ねる', 'takes {w|someone}{t|} by the hand', { rel: true,
    show: '{p}{v}|joins hands{w: with }{t: with }',
    before: ['A:そっと、片手をさし出す|quietly holds out one hand'], alts: ['-:つないだ手と手が、小さくゆれる|two joined hands sway a little', 'AB:手をつないだまま、並んで歩く|walk side by side, still holding hands'],
    after: ['AB:つないだ手を見て、笑う|look at their joined hands and smile'] }),
  verb('letgo', '手を離す 手を放す 手をはなす 手ばなす 手放す 離す 放す', 'lets go of {o|the hand}', { rel: true,
    alts: ['-:離れた手と手のあいだに、光が入る|light enters the space between two parted hands', 'A:開いた手のひらを、じっと見る|stares at an open palm'], after: ['A:手をにぎりしめて、顔を上げる|closes the hand and lifts the face'] }),
  verb('wave', '手をふる 手を振る 手を振り返す', 'waves{t: at }{w: with }', { rel: true,
    alts: ['A:大きく、何度も手をふる|waves wide, again and again', 'B:手をふり返す|waves back'], after: ['A:ふっていた手を、ゆっくり下ろす|slowly lowers the waving hand'] }),
  verb('hug', '抱きしめる 抱き締める 抱き合う だきしめる 抱き上げる 抱き寄せる 抱きつく 飛びつく 抱く', 'holds {o|}{w|} close', { rel: true, big: true,
    before: ['A:両腕を、ゆっくり開く|slowly opens both arms'], alts: ['-:ふたつの影が、ひとつになる|two shadows become one', 'A:目を閉じて、息をはく|closes the eyes and breathes out'], after: ['A:そっと、腕をほどく|gently loosens the arms'] }),
  verb('kiss', 'キスする キスをする キスを交わす 口づける 口づけする 口づけをする 口づけを交わす くちづけする', 'kisses {t|}{w|}{o|}', { rel: true,
    before: ['AB:顔を近づけて、止まる|lean close and pause'], alts: ['-:ふたつの影が、重なる|two shadows overlap'], after: ['AB:ひたいを合わせて、笑う|touch foreheads and smile'] }),
  verb('dance', '踊る 踊り続ける 踊りつづける 踊り明かす ダンスする 舞う おどる 舞い踊る', 'dances{w: with }{t: to }', { big: true,
    before: ['A:肩で、リズムを取りはじめる|begins to catch the rhythm in the shoulders', 'AB:手を取り合って、フロアの真ん中へ出る|take each other’s hands and step out to the middle'],
    alts: ['A:音の頭で大きくふみこみ、くるりと回る|steps in on the beat and spins', 'AB:手をつないだまま、くるりと回る|spin around, hands joined', '-:回る影が、床の上で重なる|turning shadows overlap on the floor', '-:ステップをふむ足もとに、光が流れる|light streams past dancing feet'],
    after: ['A:最後の形のまま、ぴたりと止まる|freezes in the final pose', 'AB:最後の形のまま、ぴたりと止まる|freeze together in the final pose'] }),
  verb('talk', '話す 話しかける 語り合う 語る 語りかける しゃべる おしゃべりする 話し合う 会話する 語り明かす', 'talks{w: with }{t: to }{o: about }', { rel: true,
    alts: ['AB:向かい合って、うなずき合う|face each other and nod', 'B:だまって、話を聞いている|listens without a word'], after: ['AB:同時に、ふっと笑う|smile at the same moment'] }),
  verb('come', '来る やって来る やってくる', 'comes{f: from }{t: to }{w: with }', { big: false,
    before: ['-:遠くから、足音が近づいてくる|footsteps draw closer from far away'], alts: ['A:少し先で足を止めて、こちらを見る|stops a few steps away and looks this way'], after: ['A:小さく、頭を下げる|gives a small bow of the head'] }),
  verb('call', '呼ぶ 呼びかける 声をかける 声を掛ける 名前を呼ぶ 電話する 電話をかける', 'calls out to {o|}{t|someone}', { rel: true,
    alts: ['A:口もとに手をそえて、もう一度呼ぶ|cups a hand to the mouth and calls again', 'B:呼ばれて、ふり返る|turns around at the call'], after: ['A:返事を待って、じっと耳をすます|listens closely for an answer'] }),
  verb('cheerup', '元気が出る 元気出る 元気になる 元気をもらう 元気を取り戻す 勇気が出る 勇気出る 勇気をもらう やる気が出る やる気出る', 'brightens up', {
    show: '顔を上げて、明るい目で笑う|lifts the face and smiles, eyes bright again', before: ['A:うつむいて、小さく息をはく|looks down and lets out a small breath'], alts: ['A:背すじを、すっとのばす|straightens up'], after: ['A:前を向いて、歩きだす|faces forward and starts walking'] }),
  verb('laughwith', '笑い合う 笑いあう 笑う わらう 微笑む ほほえむ ほほ笑む ふざけ合う', 'laughs{w: with }', { rel: false,
    alts: ['A:こらえきれずに、ふき出す|bursts out laughing', 'AB:顔を見合わせて、笑う|look at each other and laugh'], after: ['A:笑ったまま、空を見上げる|looks up at the sky, still smiling'] }),
  verb('quarrel', 'けんかする ケンカする 喧嘩する 言い争う ぶつかり合う ぶつかる すねる 怒る 怒鳴る', 'argues{w: with }{t: with }', { rel: true, big: true,
    before: [NEAR], alts: ['A:強い目で、まっすぐ前を見る|looks straight ahead with hard eyes', 'B:顔をそむけて、だまる|looks away and falls silent', 'AB:背中合わせに立つ|stand back to back'], after: ['A:うつむいて、くちびるを結ぶ|looks down and presses the lips together'] }),
  verb('makeup', '仲直りする 許し合う 許す 和解する 謝る', 'makes up{w: with }{t: with }', { rel: true,
    before: ['AB:背中合わせのまま、だまっている|stay silent, back to back'], alts: ['A:片手を、まっすぐさし出す|holds out one hand'], after: ['AB:照れたように、笑い合う|laugh together, a little shy'] }),
  verb('fight', '戦う 闘う 戦い続ける 対決する 決闘する 対戦する 刀を交える 剣を交える 立ち向かう 挑む 挑戦する 一騎打ちする たたかう 争う 倒す', 'fights{w: }{t: }', { rel: true, big: true,
    before: ['AB:間合いをとって、にらみ合う|keep their distance, eyes locked', 'A:足を開いて、構える|sets the feet and takes a stance'], alts: ['B:ひるまず、一歩ふみこんでくる|steps in without flinching', 'A:体ごと、前へふみこむ|drives forward with the whole body', '-:ふたつの影が、激しくぶつかる|two shadows clash hard'],
    after: ['A:肩で息をしながら、まだ立っている|still stands, breathing hard'] }),
  verb('protect', '守る 守り続ける 守りぬく かばう まもる 助ける 救う 救い出す 助け出す 支える たすける 看病する', 'protects {o|someone}', { rel: true, big: true,
    before: ['A:前に出て、両腕を広げる|steps in front and spreads both arms'], alts: ['B:その背中を、見上げる|looks up at that back', 'A:ふり返って、うなずく|turns and nods'], after: ['AB:並んで立ち、前を見る|stand side by side, looking ahead'] }),
  verb('watchover', '見守る 見つめる みつめる 見つめ合う 見つめあう 見つめ続ける ながめる 眺める 見る みる 見下ろす 見渡す 見わたす', 'watches {o|}{w|}', {
    show: '{p}{v}|looks at {o|what is ahead}{w: together with }',
    alts: ['A:まばたきもせずに、見ている|watches without blinking', '-:見つめる先で、光がゆっくり動く|light moves slowly in the direction of the gaze'], after: ['A:目を細めて、少しだけ笑う|narrows the eyes and smiles a little'] }),
  verb('passby', 'すれ違う すれちがう 行き違う', 'passes by {w|}{t|}', { rel: true,
    before: ['AB:反対の向きから、歩いてくる|walk toward each other from opposite directions'], alts: ['-:ふたつの影が、すれちがう|two shadows pass each other', 'B:気づかずに、通りすぎる|walks past without noticing'], after: ['A:足を止めて、ふり返る|stops and turns around'] }),
  verb('snuggle', '寄り添う 寄りそう よりそう 肩を並べる 肩を寄せる 肩を寄せ合う もたれる 並んで座る', 'leans close{t: to }{w: to }', { rel: true,
    alts: ['AB:並んで座り、同じほうを見る|sit side by side, looking the same way', '-:ふたつの影が、並んでのびる|two shadows stretch out side by side'], after: ['A:肩に頭をあずけて、目を閉じる|rests the head on a shoulder and closes the eyes'] }),
  verb('live', '暮らす 過ごす 住む くらす 生きる 生き続ける 飼う 育つ', 'spends the days{w: with }', { rel: false, state: true,
    alts: ['A:いつもの場所に座って、外を見る|sits in the usual spot and looks out', 'AB:並んで、同じことをして笑う|do the same thing side by side and laugh'], after: ['A:ゆっくり立ち上がり、背のびをする|slowly stands up and stretches'] }),
  verb('play', '遊ぶ 遊びまわる じゃれる じゃれ合う たわむれる かくれんぼする キャッチボールをする キャッチボールする 鬼ごっこをする 鬼ごっこする', 'plays{w: with }{o: at }', { big: true,
    alts: ['A:はずむように、走りまわる|runs around with a bounce', 'AB:追いかけ合って、笑う|chase each other, laughing'], after: ['A:息を切らして、笑う|laughs, out of breath'] }),
  verb('takehome', '連れて帰る 連れ帰る つれて帰る', 'brings {o|someone} home', { before: ['A:しゃがんで、目の高さを合わせる|crouches down to eye level'], alts: ['A:ならんで、ゆっくり歩く|walks slowly side by side'], after: ['A:となりを見て、少し笑う|looks to the side and smiles a little'] }),
  verb('escort', '送り届ける 送りとどける', 'walks {o|someone}{t: to }', { rel: true, before: ['A:となりに並んで、歩調を合わせる|falls into step right beside {B}'], alts: ['AB:ならんで、ゆっくり歩く|walk slowly side by side', 'B:となりを見上げて、少し笑う|looks up to the side and smiles a little'], after: ['A:手をふって、うしろ姿を見送る|waves and watches {B} go'] }),
  verb('joinin', '仲間になる 家族になる 一員になる 仲間に入る 仲間入りする 輪に入る', 'becomes part of {t|the group}', { rel: true, big: true, before: ['A:少し離れて、ようすを見ている|watches from a little way off'], alts: ['A:輪の中へ、そっと入っていく|quietly steps into the circle'], after: ['A:となりに座って、くつろぐ|sits down close by and relaxes'] }),
  verb('give', 'くれる 渡す 手渡す 贈る プレゼントする あげる 届ける 差し出す さし出す 送る 配る 配達する 分け合う 分ける わたす とどける くばる 返す 託す 残す', 'gives {o|it}{t: to }{w: with }', { rel: true,
    before: ['A:{o}を、両手で大事に持っている|holds {o} carefully in both hands'], alts: ['B:{o}を受け取って、顔を上げる|receives {o} and looks up', '-:手から手へ、{o}がわたる|{o} passes from hand to hand'], after: ['A:からになった手を、そっとにぎる|gently closes an empty hand'] }),
  verb('water', '水をやる 水をあげる 水やりをする 水やりする', 'waters {t|the flowers}', {
    before: ['A:じょうろに、水をためる|fills a watering can'], alts: ['-:葉っぱの上を、しずくがすべる|a drop of water slides down a leaf', 'A:しゃがんで、土の色を確かめる|crouches down and looks closely at the soil'], after: ['A:じょうろを置いて、芽をながめる|sets the watering can down and gazes at the little plant'] }),
  verb('feed', 'えさをやる えさをあげる 餌をやる 餌をあげる エサをやる エサをあげる ごはんをあげる ごはんをやる', 'feeds {t|the little one}', {
    before: ['A:器を持って、そっと近づく|comes closer with a bowl in both hands'], alts: ['A:食べるようすを、しゃがんで見守る|crouches down and watches the eating'], after: ['A:からになった器を、手に取る|picks up the empty bowl'] }),
  verb('receive', '受け取る もらう 受けとる 受け止める 受けとめる キャッチする 受け継ぐ 譲り受ける', 'receives {o|it}{f: from }{t: from }', { rel: true,
    alts: ['A:受け取った{o}を、じっと見る|looks closely at {o}', '-:手から手へ、{o}がわたる|{o} passes from hand to hand'], after: ['A:{o}を、胸に当てる|presses {o} to the chest'] }),
  verb('deceive', 'だます 騙す 裏切る うらぎる', 'betrays {o|someone}', { rel: true,
    show: '{B}に背を向けて、口もとだけで笑う|turns away from {B}, smiling with only the mouth',
    before: [NEAR], alts: ['B:その場に立ちつくす|stands frozen on the spot', 'A:目をそらして、だまる|looks away and says nothing'], after: ['B:こぶしをにぎって、顔を上げる|clenches a fist and lifts the face'] }),
  verb('steal', '盗む 盗み出す 奪う 奪い合う 奪い返す ぬすむ 取り返す 取り戻す とりもどす', 'steals {o|it}{f: from }', { big: true,
    show: '{p}{v}|takes {o|it}{f: from }', before: ['A:あたりを見まわして、音を立てずに近づく|looks around and creeps closer'], alts: ['-:のびてきた手が、{o}にふれる|a reaching hand touches {o}'], after: ['A:{o}を片手に、にやりと笑う|grins with {o} in one hand'] }),
  verb('confess', '告白する 想いを伝える 思いを伝える 気持ちを伝える 伝える 打ち明ける プロポーズする', 'confesses the feelings{t: to }', { rel: true,
    before: ['A:うつむいて、息をすう|looks down and breathes in'], alts: ['A:顔を上げて、まっすぐ見る|lifts the face and looks straight on', 'B:目を見開いて、動きを止める|goes still, eyes wide'], after: ['AB:照れたように、下を向いて笑う|look down and smile shyly'] }),
  verb('promise', '約束する 誓う 誓い合う 指切りする 結婚する 結ばれる ゆびきりする', 'makes a promise{w: with }{t: to }', { rel: true,
    alts: ['-:小指と小指が、からむ|two little fingers link', 'AB:向かい合って、うなずく|face each other and nod'], after: ['AB:同じほうを向いて、歩きだす|turn the same way and start walking'] }),
  verb('miss', '思い出す 思いだす 思い返す 思い続ける 想う 思う 偲ぶ 懐かしむ 回想する おもいだす 覚える', 'remembers {o|those days}{w: with }', { inner: true,
    show: '{o}を思い出して、目を閉じる|closes the eyes, remembering {o}',
    before: ['A:何かに気づいて、手を止める|notices something, the hands going still'], alts: ['-:金色の光の中に、{o}がぼんやり浮かぶ|{o} appears hazily in golden light', 'A:昔と同じほうを、じっと見る|gazes the same way as long ago'],
    after: ['A:目を開けて、少しだけ笑う|opens the eyes and smiles a little'] }),
  verb('love', '愛する 恋する 恋をする 好きになる 片思いする 恋に落ちる 愛し合う 慕う ときめく', 'falls for {o|}{t|}{w|}', { rel: true, inner: true,
    show: '{B}を、少し離れた所から見つめる|gazes at {B} from a little way off',
    alts: ['B:気づかずに、横を向いている|looks the other way, unaware', 'A:胸に手を当てて、うつむく|puts a hand to the chest and looks down'], after: ['A:思いきって、一歩前へ出る|gathers courage and takes a step forward'] }),
  verb('teach', '教える 教わる 習う 導く 連れていく 連れて行く 案内する 励ます 応援する 誘う つれていく 連れ出す 連れだす', 'leads {o|}{t|} on', { rel: true,
    show: '{p}{v}|guides {o|}{t|}{w|} by example', alts: ['A:ふり返って、手まねきする|turns back and beckons', 'B:うなずいて、あとに続く|nods and follows'], after: ['AB:並んで、前を見る|look ahead, side by side'] }),
  verb('age', '年をとる 年を取る 年老いる 老いる', 'grows old', { state: false, show: '{p}{v}|moves more slowly than before, grown old',
    before: ['A:前より、ゆっくり歩く|walks more slowly than before'], alts: ['A:日なたで、静かに目を細める|narrows the eyes quietly in the sun'], after: ['A:そばに寄って、体をあずける|comes close and leans in'] }),
  verb('raise', '育てる 世話をする 世話する 面倒を見る', 'takes care of {o|it}', { state: true,
    alts: ['A:{o}に、顔を近づける|brings the face close to {o}', '-:{o}に、やわらかい光が当たる|soft light falls on {o}'], after: ['A:{o}を見て、うれしそうに笑う|looks at {o} and smiles with joy'] }),
  verb('carryback', 'おんぶする 背負う おぶう 肩車する 抱える 抱っこする だっこする かつぐ', 'carries {o|it}{t: on }', { state: true,
    alts: ['A:背すじをのばして、しっかり立つ|straightens up and stands firm', '-:{o}の影が、いっしょにゆれる|the shadow of {o} sways along'], after: ['A:一歩ずつ、たしかめるように進む|moves on, one careful step at a time'] }),
  verb('welcome', '迎える 出迎える 迎えに行く 迎えに来る 迎えにいく むかえる', 'welcomes {o|someone}', { rel: true,
    alts: ['B:走って、近づいてくる|comes running closer', 'A:両手を広げて、待っている|waits with open arms'], after: ['AB:並んで、歩きだす|start walking side by side'] }),
  verb('beg', 'なつく 甘える おねだりする なでる 撫でる ふれる 触れる 触る さわる 頭をなでる', 'gently touches {o|}{t|}', { rel: false,
    alts: ['A:指先だけで、そっとふれる|touches with only the fingertips'], after: ['A:手をとめて、やわらかく笑う|pauses the hand and smiles softly'] }),
  // ------------------------------------------------------------ 動く・行く
  verb('journey', '旅をする 旅する 旅を続ける 冒険する 冒険をする 探検する 探険する たびをする 巡る めぐる 旅に出る 旅へ出る 冒険に出る さまよう 彷徨う 放浪する 旅立ちをする', 'travels{f: from }{t: toward }{o: through }{w: with }', { travel: true, path: true,
    before: ['A:行く先を見つめて、最初の一歩をふみ出す|looks toward the way ahead and takes the first step'],
    alts: ['A:道の先を見て、歩きつづける|keeps walking, eyes on the way ahead', '-:歩いてきた足跡が、うしろに長く続く|a long line of footprints trails behind', 'A:立ち止まって、来た道をふり返る|stops and looks back along the way they came'],
    after: ['A:足を止めて、目の前の景色を見わたす|stops and takes in the view ahead'] }),
  verb('goto', '向かう 行く 目指す めざす 通う むかう 前に進む 前へ進む 進む 進み続ける 近づく 駆けつける 急ぐ 出かける 出掛ける でかける', 'heads{t: for | off}{o: along }', { travel: true, path: true,
    before: ['A:顔を上げて、最初の一歩をふみ出す|lifts the face and takes the first step'], alts: ['A:前だけを見て、進みつづける|keeps going, eyes ahead', '-:進む影が、地面を流れていく|a moving shadow flows over the ground'],
    after: ['A:足を止めて、前を見る|stops and looks ahead'] }),
  verb('arrive', '着く 到着する たどり着く たどりつく 辿り着く つく 辿りつく 行き着く 降り立つ', 'arrives{t: at }', { travel: true,
    alts: ['A:足を止めて、まわりを見わたす|stops and looks around', 'A:深く、息をすいこむ|takes a deep breath'], after: ['A:ゆっくり、笑顔になる|slowly breaks into a smile'] }),
  verb('return', '帰る 戻る 帰ってくる 戻ってくる もどる 帰郷する 帰省する 里帰りする 帰宅する 引き返す', 'returns{t: to }{f: from }', { travel: true,
    before: ['A:立ち止まって、なつかしそうに見る|stops and looks, as if at something dear'], alts: ['A:ゆっくりした足どりで、歩いていく|walks on with slow steps'], after: ['A:足を止めて、小さく息をはく|stops and lets out a small breath'] }),
  verb('walk', '歩く 歩き続ける 歩きつづける 散歩する 歩きだす 歩き出す 歩きまわる 歩いていく 歩いて行く 遠回りする 寄り道する たどる 辿る 通る 通りぬける 通り抜ける', 'walks{o: along }{t: toward }{w: with }', { path: true, state: true,
    alts: ['-:歩く足もとだけが、画面を進む|only walking feet move across the frame', 'A:歩きながら、少しだけ顔を上げる|lifts the face a little while walking', 'AB:並んで、同じ歩幅で歩く|walk side by side in step'], after: ['A:足を止めて、ふり返る|stops and turns around'] }),
  verb('run', '走る 走りだす 走り出す 走り抜ける 走りぬける 走り続ける 走りつづける 駆ける 駆け抜ける 駆けぬける 駆け出す 駆けだす 駆け上がる 駆け下りる 疾走する はしる 突っ走る 駆け回る', 'runs{o: through }{t: toward }{w: with }', { big: true, path: true,
    before: ['A:息をすって、前を見すえる|breathes in and fixes the eyes ahead'], alts: ['A:前のめりになって、速さを上げる|leans forward and speeds up', '-:地面をける足もとが、流れていく|feet kick the ground and stream past', '-:まわりの光が、線になって流れる|the lights around blur into lines'],
    after: ['A:ひざに手をついて、息をはく|leans hands on knees and breathes out'] }),
  verb('ride', '乗る 乗りこむ 乗り込む 飛び乗る 運転する こぐ 漕ぐ 走らせる 飛ばす ドライブする 車を走らせる またがる のる', 'rides {t|}{o|}{w: with }', { path: true, state: true,
    alts: ['A:流れる景色のほうへ、顔を向ける|turns toward the passing scenery', '-:外の光が、手もとを流れていく|outside light flows over the hands'], after: ['A:少しだけ前のめりになって、先を見る|leans forward a little and looks ahead'] }),
  verb('fly', '飛ぶ 飛び立つ 飛びたつ 舞い上がる 羽ばたく はばたく 飛んでいく とぶ 飛び回る 空を飛ぶ', 'flies{o: across }{t: toward }{w: with }', { big: true, path: true,
    before: ['A:両腕を広げて、風を受ける|spreads both arms and catches the wind'], alts: ['A:地面から、ふわりとはなれる|lifts lightly off the ground', '-:小さくなった地上を、影がすべっていく|a shadow glides over the shrinking ground below'], after: ['A:風の中で、目を細める|narrows the eyes in the wind'] }),
  verb('jump', '跳ぶ 飛び越える 飛びこむ 飛び込む ジャンプする 飛び跳ねる はねる 飛び降りる ダイブする', 'leaps{o: over }{t: into }', { big: true,
    before: ['A:助走をつけて、ふみ切る|takes a run-up and pushes off'], alts: ['A:空中で、体をのばす|stretches out in midair'], after: ['A:着地して、顔を上げる|lands and lifts the face'] }),
  verb('swim', '泳ぐ もぐる 潜る およぐ 漂う ただよう 沈んでいく', 'swims{o: through }{t: down into }{w: with }', { path: true,
    alts: ['A:水の中で、大きくひとかきする|takes one long stroke underwater', '-:泡が、光のほうへのぼっていく|bubbles rise toward the light'], after: ['A:水面へ、ゆっくり上がっていく|slowly rises toward the surface'] }),
  verb('climb', '登る 上る のぼる 上がる 登りつめる 登り切る かけ上がる', 'climbs {o|}{t|}', { big: true, path: true,
    alts: ['A:上を見て、次の一歩を出す|looks up and takes the next step', '-:一歩ずつ、足もとが高くなっていく|step by step, the feet climb higher'], after: ['A:いちばん高い所で、息をはく|breathes out at the highest point'] }),
  verb('godown', '降りる 下りる 下る 降りていく おりる', 'goes down {o|}{f: from }{t: to }', { path: true, alts: ['A:一段ずつ、ゆっくり下りる|comes down slowly, step by step'], after: ['A:最後の一歩で、足を止める|stops on the last step'] }),
  verb('cross', '渡る 越える こえる 超える 乗り越える くぐる 横切る 抜ける 曲がる わたる ぬける 通りすぎる 通り過ぎる', 'crosses {o|}', { path: true, alts: ['A:足を止めずに、進む|moves on without stopping'], after: ['A:渡りきって、ふり返る|reaches the other side and looks back'] }),
  verb('enter', '入る 入りこむ 入り込む 忍びこむ 忍び込む 迷いこむ 迷い込む 遭難する 飛び入る', 'enters {t|}{o|}', { before: ['A:入り口で、足を止める|stops at the entrance'], alts: ['A:あたりを見まわしながら、奥へ進む|moves deeper in, looking around'], after: ['A:足を止めて、上を見上げる|stops and looks up'] }),
  verb('hide', '隠れる かくれる 身をひそめる 閉じこもる 引きこもる 忍ぶ', 'hides{t: in }{f: from }', { alts: ['A:物かげから、そっとのぞく|peeks out from the shadows'], after: ['A:そっと、顔を出す|quietly shows the face'] }),
  verb('fall', '落ちる 転ぶ ころぶ 倒れる たおれる 崩れ落ちる 転落する つまずく 落ちていく', 'falls{t: into }{f: from }', { big: true, alts: ['A:片手をついて、体を支える|props the body on one hand'], after: ['A:顔を上げて、立とうとする|lifts the face and tries to stand'] }),
  verb('standup', '立ち上がる 立ちあがる 起き上がる 起きあがる たちあがる', 'stands up{t: at }{w: with }', { state: true, before: ['A:ひざに手をついて、下を見る|leans on the knees and looks down'], alts: ['A:背すじを、ゆっくりのばす|slowly straightens the back'], after: ['A:前を向いて、動かない|faces forward and does not move'] }),
  verb('stand', '立つ 立ちつくす 立ち尽くす たつ', 'stands{t: at }', { state: true, before: ['A:ひざに手をついて、下を見る|leans on the knees and looks down'], alts: ['A:背すじを、ゆっくりのばす|slowly straightens the back'], after: ['A:前を向いて、動かない|faces forward and does not move'] }),
  verb('sit', '座る すわる 腰かける 腰を下ろす しゃがむ うずくまる 寝ころぶ 寝転ぶ 寝そべる ひざを抱える 膝を抱える', 'sits down{t: on }{w: with }', { state: true, alts: ['A:ひざの上に手を置いて、前を見る|rests the hands on the knees and looks ahead'], after: ['A:ゆっくり立ち上がる|slowly stands up'] }),
  verb('stop', '立ち止まる 立ちどまる 足を止める とどまる 止まる', 'stops{t: at }', { alts: ['A:その場で、息をひそめる|holds the breath on the spot'], after: ['A:また、ゆっくり歩きだす|slowly starts walking again'] }),
  verb('lookback', 'ふり返る 振り返る 振り向く ふり向く ふりかえる ふりむく', 'looks back{o: at }{t: at }', { alts: ['A:肩ごしに、目だけを向ける|glances over the shoulder'], after: ['A:また、前を向く|faces forward again'] }),
  verb('lookup', '見上げる 仰ぐ 空を仰ぐ みあげる 顔を上げる 上を向く', 'looks up{o: at }{t: at }{w: with }', { state: true,
    show: '{p}{v}|looks up{o: at |}', before: ['A:何かに気づいて、足を止める|notices something and stops'],
    alts: ['A:上を見たまま、白い息をはく|breathes out, still looking up', '-:見上げる先から、{o}がゆっくりおりてくる|{o} comes down slowly from above', 'A:片手を、上へのばす|reaches one hand upward'],
    after: ['A:見上げた顔を、ゆっくりもどす|slowly lowers the uplifted face'] }),
  // ------------------------------------------------------------ 物と人
  verb('peek', 'のぞく 覗く のぞきこむ のぞき込む 覗き込む 覗きこむ', 'peers into {o|}{t|}', {
    before: ['A:{o}を、目の高さまで持ち上げる|lifts {o} up to eye level'], alts: ['-:のぞく目に、{o}の光が映る|the light of {o} reflects in a watching eye', 'A:{o}に、もっと顔を近づける|brings the face even closer to {o}', '-:{o}の中で、小さな光がゆれる|a tiny light sways inside {o}'],
    after: ['A:{o}から、ゆっくり顔を上げる|slowly looks up from {o}'] }),
  verb('pickup', '拾う 拾い上げる 見つけ出す 見つける 見かける 発見する ひろう みつける 手に入れる 手にする 掘り出す', 'finds {o|something}', { big: false,
    show: '{p}{v}|finds {o|something} and picks it up', before: ['-:足もとに、{o}がある|{o} lies at someone’s feet'], alts: ['A:しゃがんで、{o}に手をのばす|crouches and reaches for {o}', 'A:{o}を、手のひらにのせる|rests {o} on an open palm'],
    after: ['A:{o}を、大事そうに包む|closes the hand around {o} with care'] }),
  verb('lose', 'なくす 失くす 無くす 失う 忘れる 置き忘れる 見失う うしなう 忘れてしまう', 'realizes that {o|something} is gone', {
    show: '{p}なくしたことに気づく|realizes that {o|something} is gone', before: ['A:ふと、自分の手もとを見る|suddenly looks down at the hands'], alts: ['-:{o}が、ぽつんと残っている|{o} is left there, all alone', 'A:足もとを、ゆっくり見まわす|slowly looks over the ground'],
    after: ['A:何もない手を、そっとにぎる|gently closes an empty hand'] }),
  verb('missed', '逃す のがす 乗り遅れる', 'misses {o|the train}{t|}', { show: '走り去る{o}を、立ったまま見送る|watches {o|it} leave without them', before: ['A:走ってきて、足を止める|comes running and stops short'], after: ['A:肩を落として、息をはく|lets the shoulders drop and breathes out'] }),
  verb('search', '探す 捜す さがす 探し続ける 探しつづける 探し回る 探しまわる 探し歩く 探しに行く さがし歩く 探し求める', 'searches for {o|something}', { rel: true,
    before: ['A:立ち止まって、あたりを見まわす|stops and looks around'], alts: ['A:しゃがんで、すみをのぞく|crouches and peers into a corner', 'A:顔を上げて、別のほうへ歩きだす|looks up and walks another way', '-:光が、すみからすみへ動いていく|a light moves from corner to corner'],
    after: ['A:はっと目を見開いて、足を止める|stops with widened eyes'] }),
  verb('hold', '持つ 握る にぎる 握りしめる にぎりしめる 握り締める 抱きかかえる 抱えて歩く 手に持つ つかむ 掴む 掴み取る もつ 身につける つけている 首にかける', 'holds {o|it}', { state: true,
    alts: ['A:手の中の{o}を、じっと見る|looks closely at {o} in the hand', '-:{o}に、光がすっと当たる|light falls across {o}', 'A:{o}を、胸の近くへ引き寄せる|draws {o} close to the chest'], after: ['A:{o}を持ったまま、顔を上げる|lifts the face, still holding {o}'] }),
  verb('open', '開ける 開く ひらく あける 開け放つ ほどく 解く こじ開ける', 'opens {o|it}', { before: ['A:{o}の前で、手を止める|pauses in front of {o}'], alts: ['-:開いた{o}から、光がもれる|light spills from {o} as it opens'], after: ['A:開いた先を見て、息をのむ|catches a breath at what lies beyond'] }),
  verb('close', '閉じる 閉める しめる とじる 閉ざす しまう たたむ', 'closes {o|it}', { alts: ['-:{o}が、静かに閉じる|{o} closes quietly'], after: ['A:手を置いたまま、しばらく動かない|keeps a hand there, not moving for a while'] }),
  verb('write', '書く 書き続ける 書き残す 綴る つづる 描く 描き続ける 書きとめる 手紙を書く 絵を描く', 'writes {o|}{t: to }', { state: true,
    show: '{p}{v}|writes {o|}{t: to }', alts: ['-:動く手もとに、光が落ちる|light falls on a moving hand', 'A:手を止めて、少し考える|pauses the hand and thinks for a moment'], after: ['A:手を置いて、顔を上げる|puts the hand down and looks up'] }),
  verb('read', '読む 読み返す 読みふける めくる よむ', 'reads {o|}', { state: true, alts: ['-:開いた{o}に、光が落ちている|light rests on {o}, lying open', 'A:読むのをやめて、遠くを見る|stops reading and looks into the distance'], after: ['A:そっと{o}を閉じて、目を閉じる|gently closes {o}, then the eyes'] }),
  verb('make', '作る 焼く 作り続ける つくる 編む 縫う 組み立てる 料理する 煮込む こねる 淹れる 仕上げる 咲かせる', 'makes {o|something}{w: with }{t: for }', { state: true,
    alts: ['-:{o}が、少しずつ形になっていく|{o} slowly takes shape', 'A:手もとを見つめて、ていねいに動かす|works with care, eyes on the hands'], after: ['A:できた{o}を見て、うなずく|looks at the finished {o} and nods'] }),
  verb('eat', '食べる 飲む 飲み干す 味わう ほおばる たべる のむ 食事する', 'has {o|a bite}{w: with }', { state: true, alts: ['-:{o}が、目の前に置かれている|{o} sits in front', 'A:ひと口味わって、目を細める|takes one taste and narrows the eyes'], after: ['A:ふうっと、満足そうに息をはく|lets out a satisfied breath'] }),
  verb('playmusic', '弾く 奏でる 鳴らす 吹く 演奏する 叩く たたく 弾き語る かき鳴らす 掻き鳴らす 爪弾く セッションする', 'plays {o|music}{w: with }{t: to }', { big: true, state: true,
    before: ['A:{o}の前で、息をととのえる|steadies the breath before {o}'], alts: ['-:{o}に、光が当たる|light strikes {o}', 'A:目を閉じて、音に体をあずける|closes the eyes and leans into the sound'], after: ['A:最後の音を聞きながら、顔を上げる|lifts the face, listening to the last note'] }),
  verb('light', 'ともす 灯す 灯りをともす 点ける 火をつける 照らす', 'lights {o|a small light}', { show: '{p}{v}|lights {o|a small light}', before: ['-:明かりのない暗い所に、手がのびる|a hand reaches out in the dark'], alts: ['-:{o}が、ひとつ灯る|{o} comes on', 'A:灯ったばかりの光に、顔を近づける|leans toward the light that has just come on'], after: ['A:光の中で、静かに目を細める|narrows the eyes quietly in the light'] }),
  verb('putout', '消す 吹き消す', 'puts out {o|the light}', { alts: ['-:{o}が、ふっと消える|{o} goes out in a breath'], after: ['A:暗い中で、じっと動かない|stays still in the dark'] }),
  verb('burn', '燃やす 焼き払う', 'burns {o|it}', { big: true, alts: ['-:{o}が、端から火に包まれる|{o} catches fire from the edge'], after: ['A:火を見つめたまま、動かない|does not move, watching the fire'] }),
  verb('break', '壊す こわす 破る 砕く 割る ぶち壊す 引き裂く 叩き割る 破り捨てる 打ち破る 突き破る 断ち切る', 'breaks {o|it}', { big: true, before: ['A:{o}を、強い目で見る|looks hard at {o}'], alts: ['-:{o}に、ひびが走る|a crack runs through {o}'], after: ['A:肩で息をして、立っている|stands there, breathing hard'] }),
  // 「手紙を破る」。breaks the letter では、固い物を割ることになる
  verb('tear', 'やぶる やぶく 破く ちぎる', 'tears up {o|it}', { before: ['A:{o}を、もう一度だけ見る|takes one last look at {o}'], alts: ['-:小さな紙のかけらが、手からこぼれる|small scraps of paper fall from the hands'], after: ['A:空になった手を、そっと下ろす|slowly lowers the empty hands'] }),
  verb('tearletter', '手紙を破る 手紙をやぶる 手紙を破く 手紙をやぶく 手紙をちぎる', 'tears up the letter', { before: ['A:手紙を、もう一度だけ読む|reads the letter one last time'], alts: ['-:小さな紙のかけらが、手からこぼれる|small scraps of paper fall from the hands'], after: ['A:空になった手を、そっと下ろす|slowly lowers the empty hands'] }),
  verb('fix', '直す なおす 修理する 磨く みがく 洗う 拭く 掃除する 片づける 片付ける 塗る 手入れする', 'mends {o|it}', { state: true, show: '{p}{v}|works carefully on {o|it}', alts: ['-:{o}が、少しずつきれいになる|{o} slowly comes clean'], after: ['A:手を止めて、出来をたしかめる|stops and checks the work'] }),
  verb('throw', '投げる 投げこむ 投げ込む 投げ捨てる 捨てる なげる 流す 放つ 飛ばしてやる 蹴る 打つ 埋める', 'throws {o|it}{t: to }', { big: true, show: '{p}{v}|throws {o|it}{t: to |}', before: ['A:{o}を、じっと見る|looks hard at {o}'], alts: ['-:{o}が、弧をえがいて遠ざかる|{o} arcs away into the distance'], after: ['A:投げたほうを、見つづける|keeps looking where it went'] }),
  verb('buy', '買う 選ぶ えらぶ', 'chooses {o|something}', { alts: ['A:{o}を手にとって、うれしそうに見る|picks up {o} and looks at it with joy'], after: ['A:{o}を大事に持って、歩きだす|walks off, holding {o} with care'] }),
  verb('putaway', 'おさめる 収める 納める 戻す', 'puts {o|it} away{t: into }', { alts: ['-:{o}に、最後の光が当たる|a last light falls on {o}'] }),
  verb('take', '撮る 写真を撮る とる 録る 写す カメラを向ける 撮り続ける', 'takes a photo of {o|the scene}', { alts: ['A:片目を閉じて、ねらいを定める|closes one eye and frames the shot'], after: ['A:カメラを下ろして、同じほうを見る|lowers the camera and looks the same way'] }),
  verb('wear', '着る 着替える かぶる はく 履く まとう 羽織る つける 脱ぐ ぬぐ 身にまとう 着飾る 結ぶ しめなおす', 'puts on {o|it}', { show: '{p}{v}|has {o|it} on', state: true, alts: ['-:{o}が、光の中でゆれる|{o} sways in the light', 'A:{o}に、そっと手をふれる|touches {o} lightly'], after: ['A:前を向いて、背すじをのばす|faces forward and straightens the back'] }),
  verb('umbrella', '傘をさす 差す さす 傘を差す 傘をひらく', 'holds up {o|an umbrella}', { state: true, alts: ['-:傘のふちから、しずくが落ちる|drops fall from the edge of the umbrella'], after: ['A:傘を少しかたむけて、上を見る|tilts the umbrella and looks up'] }),
  verb('wrap', '包む つつむ くるむ 包み直す', 'wraps {o|it}{t: in }', { before: ['A:包むものを、大きく広げる|spreads the wrapping out wide'], alts: ['A:はしを、ていねいに重ねる|folds one edge over with care'], after: ['A:{o}を、胸の近くで抱える|holds {o} close to the chest'] }),
  verb('arrange', '並べる ならべる 飾る 集める あつめる 積む 植える 埋めて植える', 'carries {o|it}{t: to }', { state: true, show: '{p}{v}|handles {o|it} with care{t: at }', alts: ['-:{o}が、少しずつふえていく|{o} slowly adds up', 'A:{o}を、ていねいに置く|sets {o} down with care'], after: ['A:一歩さがって、ながめる|steps back and looks'] }),
  verb('carry', '運ぶ はこぶ 引く 引きずる 押す', 'carries {o|it}{t: to }', { state: true, show: '{p}{v}|handles {o|it} with care{t: at }', alts: ['A:足もとを確かめて、一歩ずつ進む|moves on one careful step at a time', 'A:立ち止まって、息をととのえる|stops to catch a breath'], after: ['A:一歩さがって、ながめる|steps back and looks'] }),
  verb('stretch', '手をのばす 手を伸ばす 手を差し伸べる 手をさしのべる のばす 伸ばす つかもうとする', 'reaches out{t: toward }{o: }', { show: '{p}{v}|reaches a hand out{t: toward }', alts: ['-:のびた手の先に、光がある|there is light beyond an outstretched hand'], after: ['A:のばした手を、にぎりしめる|closes the outstretched hand'] }),
  // ------------------------------------------------------------ 表情・声・心
  verb('shout', '叫ぶ 叫び続ける 叫びつづける シャウトする ほえる 絶叫する 声を張り上げる さけぶ', 'shouts{t: at }{o: }', { big: true, show: '{p}{v}|shouts with everything they have{t: toward }', before: ['A:下を向いて、大きく息をすう|looks down and draws a deep breath'], alts: ['A:体を折るようにして、声を出しきる|bends forward, letting the voice out completely'], after: ['A:声を出しきって、息をはく|breathes out, the voice spent'] }),
  verb('sing', '歌う ラップする たたみかける まくしたてる 歌い続ける 歌いつづける うたう 口ずさむ 熱唱する 歌いきる 歌い切る 歌を届ける 鼻歌を歌う', 'sings{t: to }{w: with }{o: }', { show: '{p}{v}|sings{t: to }{w: with }', state: true, before: ['A:目を閉じて、息をすう|closes the eyes and breathes in'], alts: ['A:遠くへ届けるように、歌う|sings as if to someone far away'], after: ['A:歌い終えて、息をはく|finishes singing and breathes out'] }),
  verb('cry', '泣く 泣きだす 泣き出す 涙を流す 涙する 涙をこぼす 泣き続ける なく 泣きじゃくる 涙ぐむ', 'holds back tears', { show: '目をうるませて、顔を上げる|lifts the face with wet eyes', alts: ['A:袖で、一度だけ目もとをこする|rubs the eyes once with a sleeve', 'A:背中を向けて、肩をふるわせる|turns away, shoulders trembling'], after: ['A:顔を上げて、まっすぐ前を見る|lifts the face and looks straight ahead'] }),
  verb('holdback', 'こらえる 堪える 我慢する 涙をこらえる 涙を我慢する', 'holds back {o|the tears}', {
    before: ['A:くちびるを、きゅっと結ぶ|presses the lips tightly together'], alts: ['A:上を向いて、まばたきをする|looks up and blinks'], after: ['A:ゆっくり、息をはく|slowly breathes out'] }),
  verb('strikeout', '三振に取る 三振にとる 打ち取る 三振を奪う 抑える', 'strikes out {o|the batter}', { rel: true, big: true,
    before: ['A:胸の前で、ボールをにぎりなおす|resets the grip on the ball in front of the chest'], alts: ['A:大きく振りかぶって、腕を振りぬく|winds up and swings the arm through', '-:ボールが、まっすぐミットへ吸いこまれる|the ball flies straight into the mitt'],
    after: ['A:こぶしを、小さくにぎる|makes a small fist'] }),
  verb('makeup2', '化粧する 化粧をする メイクする メイクをする 紅をさす 口紅を塗る', 'puts on makeup', {
    before: ['A:自分の顔を、じっと見る|looks closely at their own face'], alts: ['A:目もとに、そっと色をのせる|gently adds color around the eyes'], after: ['A:顔を上げて、自分と目を合わせる|lifts the face and meets their own eyes'] }),
  verb('getlost', 'はぐれる 離れてしまう 見えなくなる', 'gets separated{w: from }', { rel: true,
    before: ['A:人のあいだで、足を止める|stops among the passing people'], alts: ['A:左右を見て、だれかを探す|looks left and right, searching for someone'], after: ['A:ひとりで、立ちつくす|stands there alone'] }),
  verb('sleep', '眠る 寝る ねむる 眠りにつく うたた寝する 昼寝する 眠りに落ちる 眠り続ける 居眠りする', 'sleeps{w: beside }{t: in }', { state: true, alts: ['-:寝息に合わせて、影がゆっくり動く|a shadow moves slowly with each sleeping breath', 'A:寝返りをうって、顔をこちらに向ける|turns over toward us'], after: ['A:ゆっくり、目を開ける|slowly opens the eyes'] }),
  verb('answercall', '電話がかかる 電話が鳴る 電話に出る 着信がある', 'answers a call{f: from }', { show: '{B}からの電話に出る|answers a call from {B}', before: ['A:光ったスマホに、手をのばす|reaches for a glowing phone', '-:伏せたスマホのふちが、光る|the edge of a face-down phone lights up'], alts: ['A:スマホを耳に当てて、うなずく|nods with the phone to one ear'], after: ['A:電話を切って、少しだけ笑う|ends the call with a small smile'] }),
  verb('wake', '目を覚ます 目覚める 目をさます 起きる 目がさめる 目が覚める めざめる 夢から覚める', 'wakes up{t: in }{f: from }', { before: ['A:目を閉じたまま、小さく動く|stirs with eyes still closed'], alts: ['A:体を起こして、まわりを見る|sits up and looks around'], after: ['A:まぶしそうに、目を細める|narrows the eyes at the light'] }),
  verb('dream', '夢を見る 夢見る ゆめみる 夢を追う 夢を追いかける 夢を描く', 'dreams{w: of }{t: of }', { inner: true, show: '目を閉じて、夢を見ている|closes the eyes and dreams', alts: ['-:まぶたの向こうのような、やわらかい光が広がる|a soft light spreads, as if behind closed eyelids'], after: ['A:ゆっくり、目を開ける|slowly opens the eyes'] }),
  verb('pray', '祈る 願う 願いをかける 祈り続ける いのる ねがう 手を合わせる 願い続ける', 'prays{t: to }{o: for }', { inner: true, show: '両手を合わせて、目を閉じる|joins both hands and closes the eyes', alts: ['A:目を閉じたまま、静かに息をはく|breathes out quietly with closed eyes'], after: ['A:目を開けて、上を見る|opens the eyes and looks up'] }),
  verb('realize', '気づく 気付く 知る わかる 分かる 悟る きづく 見抜く', 'realizes it', { inner: true, show: 'はっと顔を上げて、動きを止める|looks up with a start and goes still', alts: ['A:目を見開いて、少しだけ前に出る|eyes widen as they lean forward a little'], after: ['A:ゆっくり、やわらかい顔になる|slowly softens into a gentle expression'] }),
  verb('decide', '決める 決心する 決意する 覚悟する あきらめる 諦める 受け入れる 誓いを立てる', 'makes up their mind', { inner: true, show: '小さくうなずいて、まっすぐ前を見る|gives a small nod and looks straight ahead', alts: ['A:目を閉じて、ひとつ息をはく|closes the eyes and lets out one breath'], after: ['A:一歩、前へふみ出す|takes one step forward'] }),
  verb('worry', '悩む 迷い続ける 考える 苦しむ 落ち込む うつむく 後悔する 悔やむ ためらう 不安になる おびえる 失恋する 震える ふるえる 孤独になる', 'hangs their head in thought', { inner: true, show: 'うつむいて、手もとを見つめる|looks down at their hands', alts: ['A:目を閉じて、ひたいに手を当てる|closes the eyes, a hand on the forehead'], after: ['A:ゆっくり、顔を上げる|slowly lifts the face'] }),
  verb('whisper', 'つぶやく ささやく 囁く 呟く', 'whispers{t: to }{o: }', { show: '小さく口を動かして、つぶやく|moves the lips and whispers', alts: ['A:くちびるを結んで、目をふせる|closes the lips and lowers the eyes'] }),
  verb('hearit', '聞く 聴く 再生する 耳をすます 耳を澄ます 耳をかたむける きく', 'listens{o: to }{t: to }', { state: true, alts: ['A:目を閉じて、耳をすます|closes the eyes and listens closely'], after: ['A:目を開けて、音のするほうを見る|opens the eyes toward the sound'] }),
  // ------------------------------------------------------------ がんばる・変わる
  verb('glare', 'にらむ 睨む にらみ合う 睨み合う にらみつける', 'glares{t: at }{o: at }', { rel: true, big: true, show: '{p}目をそらさず、にらみ合う|lock eyes and hold the stare', before: ['A:ゆっくり、足を止める|slowly comes to a stop'], alts: ['A:目だけを、ぐっと細める|narrows the eyes', '-:2つの影が、向かい合って動かない|two shadows face each other without moving'], after: ['A:ふっと、肩の力を抜く|lets the shoulders drop'] }),
  verb('stopping', 'やむ 止む 降りやむ 鳴りやむ', 'stops', { sight: true }),
  verb('trap', '閉じこめる 閉じ込める とらえる 捕らえる とじこめる 閉ざす', 'traps {o|someone}{t: in }'),
  verb('put', '置く 供える 手向ける', 'sets down {o|it}{t: on }', { show: '{p}{v}|sets down {o|it}{t: on }', before: ['A:{o}を持って、そっと近づく|comes closer without a sound, holding {o}'], alts: ['-:置かれた{o}に、光がゆっくり当たる|light slowly falls on {o} where it was set down', 'A:音を立てないように、手をはなす|lets go without making a sound'], after: ['A:一歩さがって、ながめる|steps back and looks'] }),
  verb('giveride', '乗せる', 'puts {o|it}{t: on }', { alts: ['A:前を向いたまま、口もとだけで笑う|smiles with just the corners of the mouth, facing ahead', 'B:外の景色を、じっと見る|looks closely at the view outside'], after: ['A:一度だけ、となりを見る|glances to the side just once'] }),
  verb('putin', '入れる しのばせる', 'puts {o|it}{t: into }', { before: ['A:{o}を、手のひらにのせる|rests {o} on the palm'], after: ['A:手をはなして、小さくうなずく|lets go and gives a small nod'] }),
  verb('attach', '貼る はる 貼りつける', 'puts up {o|it}{t: on }', { before: ['A:{o}を、少しのあいだ見つめる|looks at {o} for a moment'], alts: ['-:貼られた{o}に、光がゆっくり当たる|light slowly falls on {o}'], after: ['A:一歩さがって、{o}をながめる|steps back and looks at {o}'] }),
  verb('befriend', '仲良くなる 仲よくなる なかよくなる 打ち解ける', 'makes friends{w: with }{t: with }', { rel: true, before: ['AB:少し離れて、たがいのようすを見る|watch each other from a little way off'], alts: ['AB:少しずつ、近づいていく|slowly move closer together'], after: ['AB:顔を見合わせて、笑う|look at each other and laugh'] }),
  verb('teaparty', 'お茶会をする お茶をする 乾杯をする', 'has tea{w: with }', { alts: ['-:湯気が、ゆっくりのぼる|steam slowly rises'], after: ['A:カップを置いて、小さく笑う|sets the cup down and smiles a little'] }),
  verb('packing', '荷造りする 荷造りをする 荷物をまとめる', 'packs up the things in the room', { alts: ['-:箱が、少しずつ増えていく|the boxes slowly pile up'], after: ['A:手を止めて、部屋を見わたす|stops and looks around the room'] }),
  verb('pretend', '気づかないふりをする', 'looks straight ahead, pretending not to notice', { alts: ['A:一瞬だけ、目がとまる|fixes the eyes on one spot for just a moment'], after: ['A:窓の外へ、目をそらす|looks away'] }),
  verb('bully', 'いじめる からかう', 'picks on {o|someone}', {}),
  verb('turnup', '出てくる でてくる', 'comes out{f: of }', {}),
  verb('cutoff', '途切れる 途絶える とぎれる', 'cuts out', { sight: true }),
  verb('silent', '黙る だまる 黙りこむ 黙り込む 押し黙る', 'says nothing', { state: true, alts: ['A:口を開きかけて、また閉じる|starts to speak, then closes the mouth'], after: ['A:小さく、息をはく|lets out a small breath'] }),
  verb('quit', '辞める やめる 退職する 解散する バンドを解散する', 'leaves {o|it} behind', { show: '荷物を持って、背を向ける|picks up a bag and turns away', before: ['A:机の上を、片づける|clears off the desk'], alts: ['A:一度だけ、ふり返る|looks back just once'], after: ['A:大きく、息をはく|lets out a deep breath'] }),
  verb('shoot', 'シュートを決める ゴールを決める 点を決める シュートする シュートを打つ シュートを放つ 得点する', 'takes the shot and scores', { big: true, before: ['A:相手をかわして、前を向く|slips past an opponent and faces the goal'], alts: ['-:ボールが、まっすぐ飛んでいく|the ball flies straight ahead', 'A:思いきり、足をふりぬく|swings the leg through with full force'], after: ['A:こぶしを、高く上げる|raises a fist high'] }),
  verb('thank', '感謝を伝える 感謝する お礼を言う ありがとうを言う ありがとうを伝える お祝いを言う 礼を言う', 'thanks {t|someone}{o|}', { rel: true,
    before: ['A:言葉をさがして、少しうつむく|looks down a little, searching for the words'], alts: ['A:相手の目を見て、ゆっくり話す|speaks slowly, eyes on the other', 'B:少しおどろいて、顔を上げる|looks up, a little surprised'], after: ['AB:照れたように、笑い合う|laugh together, a little shy'] }),
  verb('say', '言う 告げる 伝える 言い残す', 'says {o|a few words}{t: to }', { rel: true, show: '{p}{v}|says {o|a few words}{t: to }', before: ['A:口を開きかけて、また閉じる|starts to speak, then closes the mouth'], alts: ['A:相手の目を見て、ゆっくり話す|speaks slowly, eyes on the other'], after: ['A:言い終えて、小さくうなずく|finishes speaking and gives a small nod'] }),
  verb('band', 'バンドをやる バンドを組む バンドをする バンドを始める ライブをする ライブをやる', 'plays music{w: with }', { big: true,
    before: ['A:楽器をかまえて、目で合図をする|lifts the instrument and gives a cue with the eyes'], alts: ['A:指先を、すばやく動かす|moves quick fingers over the instrument', 'A:体をゆらして、音を重ねる|sways and plays on top of the others'], after: ['A:最後の音を聞きながら、笑い合う|laughs together as the last note fades'] }),
  verb('practice', '練習する 特訓する 鍛える 頑張る がんばる 努力する 働く はたらく 働き続ける 勉強する 残業する 練習を続ける', 'practices {o|}{w: with }', { state: true, show: '{p}{v}|keeps at {o|the work}{w: with }', alts: ['A:汗をぬぐって、もう一度構える|wipes the sweat and gets ready again', '-:くり返す動きの影が、床に落ちる|the shadow of a repeated movement falls on the floor'], after: ['A:手をひざについて、顔を上げる|leans on the knees and lifts the face'] }),
  verb('compete', '試合をする 試合する 試合に出る 大会に出る レースに出る 競う 競い合う 出場する 走りきる レースをする 投げ合う', 'competes{w: with }{t: with }', { big: true, before: ['A:目を閉じて、息をととのえる|closes the eyes and steadies the breath'], alts: ['A:歯をくいしばって、前へ出る|grits the teeth and pushes ahead', 'B:負けずに、前へ出る|pushes ahead, not giving in'], after: ['A:その場にひざをついて、息をはく|drops to the knees and breathes out'] }),
  verb('win', '勝つ 優勝する ゴールする 勝ち取る つかみ取る 夢をかなえる 夢を叶える ゴールテープを切る 成功する', 'wins', { big: true, show: '{p}{v}|crosses the last line and wins{t: at }', alts: ['A:両腕を、高くつき上げる|throws both arms high'], after: ['A:空を見上げて、大きく息をはく|looks up and breathes out deeply'] }),
  verb('losegame', '負ける 敗れる まける', 'loses', { show: '負けて、その場にひざをつく|loses and drops to the knees', alts: ['A:うつむいて、こぶしをにぎる|looks down and clenches a fist'], after: ['A:もう一度、顔を上げる|lifts the face once more'] }),
  // 「仕事で失敗する」。勝ち負けの話ではないので、ひざをつかせない
  verb('fail', '失敗する 挫折する しくじる ミスをする ミスする', 'makes a mistake', { show: '{p}{vte}、うつむく|makes a mistake and looks down', alts: ['A:くちびるをかんで、手もとを見る|bites the lip and looks down at the hands'], after: ['A:ひとつ息をして、顔を上げる|takes one breath and lifts the face'] }),
  verb('transform', '変身する 生まれ変わる 変わる なる 姿を変える 化ける 成長する 大人になる 羽化する 変わっていく うまれかわる', 'turns into {t|someone new}', { big: true, before: ['A:自分の手を、じっと見る|stares at their own hands'], alts: ['-:光が全身を包み、輪郭だけが見える|light wraps the whole body, leaving only an outline'], after: ['A:新しい姿で、ゆっくり顔を上げる|slowly lifts the face in the new form'] }),
  // ------------------------------------------------------------ 曲の山なりを、画面の動きに直すもの
  verb('swell', '爆発する 盛り上がる もりあがる はじける 弾ける 解き放つ 解放される 開放される 高まる', 'throws both arms wide as light bursts all around', { big: true, show: '顔を上げ、両腕を大きく広げる|lifts the face and throws both arms wide', before: ['A:目を閉じて、息をためる|closes the eyes and holds the breath'], alts: ['-:光が、いっせいにはじける|lights burst all at once'], after: ['A:腕を下ろして、大きく息をはく|lowers the arms and breathes out deeply'] }),
  verb('calm', '静かになる', 'stands still in the quiet', { show: '静かに立って、目を閉じている|stands quietly with eyes closed', alts: ['A:目を閉じたまま、ゆっくり息をする|breathes slowly with eyes closed'] }),
  verb('brighten', '笑顔になる', 'slowly breaks into a smile', { show: '顔をほころばせて、笑顔になる|slowly breaks into a smile', before: ['A:うつむいたまま、動かない|keeps looking down, not moving'], after: ['A:笑ったまま、前を見る|looks ahead, still smiling'] }),
  // ------------------------------------------------------------ 景色・物が主語
  verb('swing', '振る 振り回す 回す', 'waves {o|it} from side to side', { big: true, before: ['A:{o}を、ぎゅっとにぎる|grips {o} tightly'], alts: ['-:{o}が、光の中でゆれる|{o} sways in the light'], after: ['A:腕を下ろして、息をはく|lowers the arm and breathes out'] }),
  verb('overflow', 'あふれる 溢れる あふれ出す こぼれる 零れる こぼれ落ちる', 'spills over{f: from }', { sight: true }),
  verb('launch', '打ち上げる 花火を上げる 花火をあげる', 'launches {o|a firework}{t: into }', { big: true, before: ['A:空を見上げて、時を待つ|looks up at the sky and waits for the moment'],
    alts: ['A:顔が、上からの光に照らされる|has the face lit by the light from above'], after: ['A:消えていく光を、最後まで見ている|watches the light until it is gone'] }),
  verb('swap', '入れ替わる 入れかわる', 'trades places{t: with }{w: with }', { big: true, before: ['A:手をのばして、相手の手に重ねる|reaches out until the two hands meet'],
    alts: ['A:自分の手を、裏返して見る|turns the hands over and looks at them'], after: ['A:ゆっくり、まばたきをする|blinks slowly'] }),
  verb('appear', '見える 見えてくる 現れる あらわれる 浮かぶ 浮かび上がる 浮かびあがる 映る 映し出される みえる うかぶ 広がる ひろがる 映し出す よみがえる 蘇る 姿を現す 出てくる 顔を出す', 'comes into view', { sight: true }),
  verb('shine', '光る 輝く きらめく ひかる かがやく 灯る ともる 照らされる 光りだす 光り出す きらきら光る またたく 瞬く 点滅する', 'shines{t: on }', { sight: true }),
  verb('sway', '揺れる ゆれる なびく 揺らめく ゆらめく はためく', 'sways{t: in }', { sight: true }),
  verb('fallrain', '降る 降りだす 降り出す 降り続く 降りそそぐ 降り注ぐ 降り積もる ふる 積もる つもる 舞い落ちる 舞い降りる 散る ちる 舞い散る', 'falls{t: on }', { sight: true }),
  verb('bloom', '咲く さく 咲き誇る 咲き乱れる 芽吹く 芽を出す', 'blooms{t: in }', { sight: true }),
  verb('delivered', '届く とどく', 'arrives{f: from }', { sight: true }),
  verb('sound', '鳴る 響く 鳴り響く 聞こえる 聞こえてくる 流れる 鳴りつづける 鳴り続ける 響き渡る 響きわたる ひびく ながれる きこえる', 'drifts through the air', { sight: true }),
  verb('sink', '沈む しずむ 暮れる', 'sinks', { sight: true }),
  verb('rise', '昇る 明ける のぼってくる 夜が明ける', 'rises{f: from }', { sight: true }),
  verb('vanish', '消える 消えていく 消え去る 溶ける とける 溶けていく とけていく きえる 消えてしまう 燃え尽きる 崩れる 枯れる', 'fades away{t: into }', { sight: false,
    alts: ['-:いなくなった所に、光だけが残る|only light remains where it was'] }),
  verb('passaway', 'いなくなる 亡くなる 死ぬ この世を去る', 'slowly fades into the light', { show: 'ふり返ってから、光の中へ消えていく|looks back, then slowly fades into the light', alts: ['-:いなくなった所に、光だけが残る|only light remains where someone was'] }),
  verb('burnself', '燃える 燃え上がる もえる', 'burns', { sight: true }),
  verb('move', '動く 動きだす 動き出す 動きつづける 回る まわる 回り続ける', 'begins to move', { sight: false }),
  verb('be', 'ある いる 置いてある', 'is there{t: at }', { sight: true }),
  // ------------------------------------------------------------ 気持ち。書いてあるままでは映らないので、しぐさと目線で見せる
  verb('want', 'ほしがる 欲しがる 求める 望む 求め続ける', 'longs for {o|something}', { inner: true, show: '{p}{vte}、そっと手をのばす|slowly reaches out, longing for {o|something}',
    before: ['A:何かに気づいて、顔を上げる|notices something and looks up'], alts: ['A:のばした手を、とちゅうで止める|stops the reaching hand halfway', 'A:同じほうを、いつまでも見ている|keeps gazing the same way'], after: ['A:手を胸に当てて、目をふせる|puts the hand to the chest and lowers the eyes'] }),
  verb('believe', '信じる 信じ続ける しんじる', 'believes in {o|it}', { inner: true, show: '{p}{vte}、まっすぐ前を見る|looks straight ahead, believing in {o|it}',
    before: ['A:うつむいて、ひとつ息をする|looks down and takes one breath'], alts: ['A:くちびるを結んで、小さくうなずく|presses the lips together and gives a small nod'], after: ['A:顔を上げて、やわらかく笑う|lifts the face with a soft smile'] }),
  verb('admire', '憧れる あこがれる 憧れ続ける', 'gazes at {o|}{t|the distance} with longing', { rel: true, inner: true, show: '{t}を、まぶしそうに見つめる|gazes at {t|the distance} with longing',
    before: ['A:何かに気づいて、足を止める|notices something and stops'], alts: ['A:目をはなさずに、一歩だけ近づく|takes one step closer without looking away'], after: ['A:胸に手を当てて、息をすう|puts a hand to the chest and breathes in'] }),
  verb('forget', '思い出せない', 'cannot remember {o|it}', { inner: true, show: '{o}を思い出せずに、手を止める|goes still, unable to remember {o|it}',
    before: ['A:何かを言おうとして、口を開く|opens the mouth to say something'], alts: ['A:自分の手を、じっと見る|stares at their own hands', 'A:ひたいに手を当てて、目を閉じる|puts a hand to the forehead and closes the eyes'], after: ['A:困ったように、少しだけ笑う|gives a small, puzzled smile'] }),
  verb('astray', '迷う 迷子になる 道に迷う 道にまよう まよう', 'stops and looks around, unsure which way to go', { show: '{p}{vte}、あたりを見まわす|stops and looks around, unsure which way to go{t:, at }',
    before: ['A:歩みを、少しずつゆるめる|slows down little by little'], alts: ['A:来たほうを、ふり返る|looks back the way they came'], after: ['A:ひとつのほうを向いて、うなずく|faces one way and nods'] }),
  verb('drop', '落とす 取り落とす 落っことす', 'drops {o|it}{t: into }', { show: '{p}{v}|drops {o|it}{t: into }', before: ['A:{o}を持つ手が、小さくふるえる|holds {o} in a slightly trembling hand'], alts: ['-:落ちた{o}が、床の上で止まる|{o} comes to rest on the ground'], after: ['A:しゃがんで、{o}に手をのばす|crouches and reaches for {o}'] }),
  verb('mute', '声を失う 声が出なくなる 声が出ない 声をなくす', 'opens the mouth, but no voice comes out', { show: 'のどに手を当てて、声が出ないことに気づく|touches the throat, realizing that no voice comes out',
    before: ['A:歌おうとして、大きく息をすう|draws a deep breath to sing'], alts: ['A:口を動かしても、何も聞こえない|moves the lips without a sound'], after: ['A:くちびるを結んで、下を向く|presses the lips together and looks down'] }),
  verb('voice', '声を出す 声をあげる 声を上げる', 'makes a sound', { show: '{p}{v}|lets the voice out', before: ['A:大きく、息をすう|draws a deep breath'], after: ['A:小さく、息をはく|lets out a small breath'] }),
  verb('finish', '演奏を終える 弾き終える 歌い終える', 'finishes playing', { alts: ['-:最後の音が、しずかに消えていく|the last note quietly fades'], after: ['A:楽器を、ゆっくり下ろす|slowly lowers the instrument'] }),
  verb('applaud', '拍手をする 拍手する 拍手を送る 手をたたく 手を叩く', 'claps{t: for }', { alts: ['-:いくつもの手が、同じ拍で打ち合わされる|many hands clap to the same beat'], after: ['A:手を止めて、にっこりと笑う|stops clapping and smiles'] }),
  verb('raiseup', '振り上げる ふり上げる 掲げる 高く掲げる つき上げる 突き上げる 持ち上げる', 'raises {o|it} high', { big: true, before: ['A:{o}を、ぎゅっとにぎる|grips {o} tightly'], alts: ['-:上がった{o}に、光が当たる|light strikes {o} at its highest point'], after: ['A:ゆっくり、腕を下ろす|slowly lowers the arm'] }),
  verb('slump', '伏せる 突っ伏す つっぷす 顔を伏せる 顔をうずめる', 'lays the head down{t: on }', { state: true, alts: ['A:伏せたまま、指先だけを動かす|moves only the fingertips, head still down'], after: ['A:ゆっくり、顔を上げる|slowly lifts the face'] }),
  verb('shelter', '差しかける 差し掛ける さしかける 傘を差しかける', 'holds {o|an umbrella} over {t|someone}', { rel: true, before: ['A:足音をしのばせて、近づく|comes closer on quiet feet'], alts: ['-:傘のふちから、しずくが落ちる|drops fall from the edge of the umbrella', 'B:少しおどろいて、見上げる|looks up, a little surprised'], after: ['A:しゃがんで、目の高さを合わせる|crouches down to eye level'] }),
  verb('puton', 'かける', 'puts on {o|it}', { alts: ['-:{o}が、静かに流れだす|{o} quietly begins to play'], after: ['A:目を閉じて、耳をすます|closes the eyes and listens'] }),
  verb('rock', 'ゆられる 揺られる', 'sways gently{t: on }', { state: true, alts: ['-:ゆれる影が、地面をなでる|a swaying shadow brushes the ground'], after: ['A:足をついて、ゆれを止める|puts the feet down and comes to a stop'] }),
  verb('streamin', '差しこむ 差し込む 射しこむ 射し込む', 'streams in{t: through }{f: through }', { sight: true }),
  verb('melt', '雪どけする 解ける', 'melts', { sight: true }),
  // ------------------------------------------------------------ よくある見せ場
  verb('dumped', 'ふられる フラれる 振られる', 'gets turned down{t: by }', { rel: true, show: '{p}{v}|stands still after being turned down{t: by }',
    alts: ['A:笑おうとして、うまく笑えない|tries to smile and cannot'], after: ['A:上を向いて、息をはく|looks up and breathes out'] }),
  verb('curse', '呪いをかける のろいをかける 魔法をかける 術をかける', 'casts a spell on {t|someone}{o|}', { rel: true, big: true,
    before: ['A:指先を、まっすぐ向ける|points a finger straight ahead'], alts: ['-:光の粉が、うずを巻いて落ちてくる|glowing dust swirls down', 'B:動きが止まり、目を見開く|goes still with widened eyes'], after: ['A:指先を、ゆっくり下ろす|slowly lowers the hand'] }),
  verb('answer', '答える こたえる 返事をする 返事する', 'answers{t: }{o: }', { rel: true, show: '{p}{v}|answers{t: }', alts: ['A:少し考えてから、口を開く|thinks for a moment, then begins to speak'], after: ['A:小さく、うなずく|gives a small nod'] }),
  verb('backtoback', '背中合わせになる 背中合わせに立つ 背中を合わせる', 'stands back to back{w: with }', { rel: true, big: true,
    before: ['AB:少しずつ、うしろ向きに近づく|step backward toward each other'], alts: ['-:ふたつの背中が、ぴたりと合う|two backs meet', 'AB:背中を合わせたまま、同時に顔を上げる|lift their faces at the same moment, still back to back'], after: ['AB:背中をはなして、ふり向く|part and turn around to face each other'] }),
  verb('ash', '灰になる ちりになる 塵になる 光になる 泡になる 石になる', 'turns to ash', { big: true,
    before: ['A:光のほうへ、一歩ふみ出す|takes one step toward the light'], alts: ['A:指先から、少しずつくずれていく|slowly crumbles from the fingertips', '-:細かい粒が、風に流れていく|fine grains drift away on the wind'], after: ['-:立っていた所に、光だけが残る|only light remains where someone stood'] }),
  verb('chorus', '大合唱になる 合唱になる 大合唱する 合唱する 声を合わせる', 'turns into one big chorus', { big: true, show: '{p}みんなで声を合わせて歌う|sings together with everyone around, in one big chorus',
    before: ['A:となりの声に、耳をかたむける|listens to the voice alongside'], alts: ['-:重なる影が、同じ拍でゆれる|overlapping shadows sway to the same beat', 'A:両手を広げて、声を受けとめる|spreads both arms, taking in the voices'], after: ['A:歌い終えて、まわりを見わたす|finishes singing and looks around'] }),
  verb('gather', '集まる 集まってくる あつまる 寄ってくる 集合する', 'gathers{t: in }{w: with }', { before: ['-:いくつもの足音が、近づいてくる|many footsteps draw closer'], alts: ['-:影が、ひとつ、またひとつとふえていく|shadows join one after another'], after: ['A:まわりを見て、少しだけ笑う|looks around and smiles a little'] }),
  verb('lie', '嘘をつく うそをつく ウソをつく', 'tells a lie{t: to }', { show: '目をそらして、{p}嘘をつく|looks away and tells a lie{t: to }', before: ['A:口を開きかけて、目をふせる|starts to speak and lowers the eyes'], alts: ['A:笑顔のまま、目だけが笑っていない|keeps smiling, but not with the eyes'], after: ['A:ひとりになって、息をはく|breathes out once alone'] }),
  verb('funnyface', '変な顔をする へんな顔をする 変顔をする おかしな顔をする', 'makes a funny face{t: at }', { alts: ['A:ほっぺたを、両手でつぶす|squishes both cheeks with the hands'], after: ['A:手をはなして、相手の顔をうかがう|lets go and waits for a reaction'] }),
  verb('cover', '毛布をかける 毛布を掛ける 布団をかける 上着をかける', 'lays a cover gently over {t|someone}', { rel: true, before: ['A:足音をしのばせて、近づく|comes closer on quiet feet'], alts: ['A:肩まで、そっと引きあげる|pulls it gently up to the shoulders'], after: ['A:しばらく、寝顔を見ている|watches the sleeping face for a while'] }),
  verb('loseeachother', 'はぐれる 見失う', 'loses sight of {o|the other}{w|} in the crowd', { rel: true, alts: ['A:人ごみの中で、ふり返る|turns around in the crowd', 'A:背のびをして、まわりをさがす|stands on tiptoe, searching around'], after: ['A:足を止めて、名前を呼ぶ|stops and calls out the name'] }),
  verb('roll', '転がす ころがす', 'rolls {o|it}{t: toward }', { alts: ['-:転がった先で、ゆっくり止まる|it rolls and slowly comes to a stop'], after: ['A:止まった先を、じっと見る|stares at where it stopped'] }),
  verb('mimic', 'まねをする 真似をする まねする 真似する', 'does an imitation', { alts: ['A:おおげさに、体を動かす|moves with big, playful gestures'], after: ['A:手をとめて、反応をうかがう|stops and waits for a reaction'] }),
  verb('bow', '礼をする お辞儀をする おじぎをする 頭を下げる', 'bows deeply{t: to }', { before: ['A:背すじをのばして、前を見る|straightens up and looks ahead'], alts: ['A:頭を下げたまま、しばらく動かない|stays bowed for a while'], after: ['A:ゆっくり、顔を上げる|slowly lifts the face'] }),
  verb('drunk', '酔う 酔っぱらう 酔っ払う', 'gets tipsy', { show: '{p}{v}|is a little tipsy', alts: ['A:壁に手をついて、足をとめる|puts a hand on the wall and stops'] }),
  verb('freeze', '凍る 凍りつく 凍える こおる', 'freezes', { alts: ['-:白い霜が、少しずつ広がる|white frost slowly spreads'], after: ['A:動けないまま、目だけを動かす|moves only the eyes, unable to move'] }),
  verb('strand', '立ち往生する 足止めされる', 'is stranded{t: on }', { state: true, alts: ['A:行く先を見て、肩をすくめる|looks down the road and shrugs'], after: ['A:その場に、腰を下ろす|sits down right there'] }),
  verb('swallow', '飲みこむ 飲み込む のみこむ 包みこむ 包み込む', 'swallows {o|everything}', { big: true, alts: ['-:暗い色が、足もとから広がる|darkness spreads from the ground up'], after: ['-:あとには、何も残っていない|nothing is left behind'] }),
  verb('darken', '濃くなる 暗くなる 黒くなる', 'grows darker', { sight: true }),
  verb('snap', '切れる ちぎれる', 'snaps', { sight: true }),
  verb('flat', 'パンクする', 'goes flat', { sight: true }),
  verb('arch', 'かかる 架かる', 'stretches across{t: }', { sight: true }),
  verb('begin', '始まる はじまる 終わる おわる 続く つづく 残る のこる', 'goes on', { sight: true }),
]

/**
 * 前後のカットまでは決めていないが、書かれていれば英語にできる動詞。
 * 頭の印：R=相手のいること、B=大きい動き、S=人ではないものが主語、T=続いているようす、M=ほかの場所へ移ること
 */
const PLAIN_VERBS = `
T円陣を組む=huddles in a circle{w: with }; R見せる みせる=shows {o|it}{t: to }; わなにかかる 罠にかかる=is caught in {t|the trap}; S立ちのぼる 立ち上る 立ちのぼっていく=rises softly{f: from }{t: in }; S立ちこめる 立ち込める たちこめる=hangs in the air{t: in }; S総立ちになる=rises to its feet; T駆けよる かけよる=runs up to {t|someone}; B変える 作り変える 塗り替える=turns {o|it} into {t|something new}; 花火をする 花火する=lights hand-held fireworks{w: with }{t: at }; R手紙を出す ハガキを出す はがきを出す=mails a letter{t: to }; Rメールする メールを送る メッセージを送る=sends a text message{t: to }; R返信する 返事をする 返事を書く 返事を出す=writes back{t: to }; Rゆずる 譲る=hands {o|it} over{t: to }; 建てる たてる=builds {o|it}{t: in }; 焦る あせる=gets flustered; 驚く おどろく=is startled, eyes wide; 喜ぶ よろこぶ=is overjoyed; Bはしゃぐ=romps around in excitement{w: with }; 照れる=blushes and looks down; 恥ずかしがる=hides the face in shyness; 寂しがる さびしがる=looks lonely; 強がる=puts on a brave face
お弁当を作る 弁当を作る=makes a boxed lunch{t: for }; 洗濯する 洗濯をする=does the laundry; 干す=hangs {o|it} out to dry; 洗濯物を干す 洗濯ものを干す=hangs the laundry out to dry; 買い物する 買い物をする 買いものをする=goes shopping{w: with }; 宿題をする 宿題する=does homework; デビューする=makes a debut; 入学する=enters the school; 作り直す 作りなおす=makes {o|it} all over again; 鍵を開ける 鍵をあける=unlocks the door; 生まれる うまれる=is born{t: in }; R交換する 取り替えっこする=trades {o|things}{w: with }; B溺れる おぼれる=struggles in the water; キャンプをする キャンプする=camps out{w: with }{t: in }; 焚き火をする 焚き火する たき火をする=sits around a campfire{w: with }; T星を見る 星をながめる 星を眺める=looks up at the stars{w: with }; T月を見る 月をながめる 月を眺める=looks up at the moon{w: with }; 花見をする お花見をする 花見する=has a picnic under the cherry blossoms{w: with }; Rデートする デートをする=goes on a date{w: with }; R無視する=turns away, ignoring {o|someone}; 測る 計る=measures {o|it}; 謎を解く=solves the mystery{t: of }; 推理する=puts the clues together; B逃げ切る 逃げきる=gets away for good{f: from }; RB襲う おそう=attacks {o|someone}; 治る=gets well; 弔う=mourns {o|}; お墓参りをする お墓参りする 墓参りをする 墓参りする 墓参りに行く お墓参りに行く=visits the grave{t: of }; 封じる 封印する=seals {o|it} away{t: in }
さげる 提げる ぶら下げる ぶらさげる=carries {o|it} in one hand; すする=slurps {o|the soup}; こする=rubs {o|the eyes}; 染める 染め直す=dyes {o|the hair}; おまけする=adds {o|a little extra} for free{t: for }; つめる 詰める つめこむ 詰め込む 詰めこむ=packs {o|the bags}{t: into }; こぼす=spills {o|it}{t: on }; Sはみ出る はみ出す=sticks out{f: of }; 明るくする=brightens {o|the room}; S明るくなる=grows brighter; 息をすう 息を吸う=takes a deep breath; 緊張する=fidgets nervously; 取る=picks up {o|it}; R貸す=lends {o|it}{t: to }; R借りる=borrows {o|it}{f: from }; 浮かべる=floats {o|it}{t: on }; 種をまく 種を蒔く=sows the seeds{t: in }; まく=scatters {o|it}{t: over }; Sさらう=carries {o|it} away; T亡くす=has lost {o|someone}; ぶつける=pours {o|it} into {t|it}; 声変わりする=touches the throat as the voice changes; R音を重ねる=plays along{t: with }; ハモる=sings in harmony{w: with }; 傷つく=gets hurt; 角を曲がる=turns the corner; 売る=sells {o|it}{t: to }; 歌い終える=finishes singing; R涙をふく 涙を拭く 涙をぬぐう 涙を拭う=wipes away the tears{t: of }; 汗をふく 汗を拭う 汗をぬぐう=wipes the sweat off; ふく 拭く ぬぐう 拭う=wipes {o|it}; 閉じこめられる 閉じ込められる=is trapped{t: in }; 閉じこめる 閉じ込める=shuts {o|it} in{t: }; 締める=tightens {o|it}; 機械を止める=stops the machine; 弾き鳴らす かき鳴らす 掻き鳴らす=plays {o|} with all their heart; S静まりかえる 静まり返る=falls silent; ビールを注ぐ=pours the beer{t: for }; お酒を注ぐ 酒を注ぐ=pours the sake{t: for }; R付き合う=starts dating{t: }{w: with }; R別れ話をする=talks about breaking up{w: with }; 祝う お祝いする=celebrates {o|}; 火を入れる=lights a fire{t: in }; 力を使う 魔法を使う=uses their power; B雨を降らせる=makes it rain{t: over }; B雪を降らせる=makes it snow{t: over }; R身を寄せ合う 身を寄せあう 肩を寄せ合う=huddles together; 張り替える=replaces {o|it}; 手拍子を打つ 手拍子をする=claps along{t: to }; ワルツを踊る=dances a waltz{w: with }; ネタをやる 漫才をする 漫才をやる コントをする=performs a comedy act; やる=does {o|it}; 脱走する=slips away{f: from }; 生き返らせる=brings {o|someone} back to life; 絶交する=turns away for good{w: from }; 冬眠から覚める 眠りから覚める 目覚める=wakes from a long sleep; サンプリングする=records {o|a sound} with a small recorder; 質に入れる=pawns {o|it}; オーディションに落ちる=lowers the head after failing the audition; 試験に落ちる 受験に落ちる=lowers the head after failing the exam; オーディションを受ける=stands before the judges at the audition; オーディションに受かる 試験に受かる=pumps a fist after passing; 魚をとる 魚を捕る 魚を獲る 魚を釣る 釣りをする=catches a fish; 虫をとる 虫を捕る=catches an insect; 目指す=heads for {o|it}; 仲直りする=makes up{w: with }; しのばせる 忍ばせる=quietly tucks {o|it}{t: into }; 漁に出る=sets out to fish; 狩りに出る=sets out to hunt; 葬る=lays {o|someone} to rest; 看取る=stays beside {o|someone} to the very end; 見舞う お見舞いに行く=visits {o|someone} in the hospital; 手術を受ける=lies on the operating table; 産む=gives birth to {o|a child}; 名付ける=gives {o|it} a name; 養う=raises {o|someone}; 叱る=scolds {o|someone}; ほめる=praises {o|someone}; 慰める=comforts {o|someone}; 裏切る=betrays {o|someone}; 許す ゆるす=forgives {o|someone}; あやまる=apologizes{t: to }; 憎む=glares at {o|someone}; 疑う=looks at {o|someone} with doubt; 嫉妬する=watches{t: } with envy; 失恋する=looks down with a broken heart; 婚約する=gets engaged{w: to }; 浮気する=meets another lover in secret; 作詞する=writes the lyrics; 編曲する=arranges {o|the song}; 練習する=practices {o|}; 合奏する=plays together{w: with }; 弾き語りする 弾き語る=sings while playing the guitar; 口笛を吹く=whistles; 指揮する 指揮をする=conducts {o|}; 音程を外す 音をはずす 音を外す=hits a wrong note; 観客に手を振る=waves to the crowd; アンコールに応える=returns to the stage for the encore; 幕を開ける=opens the curtain; S幕が上がる=rises; S幕が下りる 幕が降りる=falls; S開演する=begins; S閉店する=closes its doors; S響きわたる=rings out; Sこだまする=echoes; S途切れる=cuts off; S沈黙する=falls silent; 呪いを解く=breaks the curse; 封印を解く=breaks the seal; 召喚する=summons {o|a spirit}; 変装する=puts on a disguise; 盗み聞きする=listens in secret; 旅をする=travels; 漂流する=drifts at sea; 餌をやる 餌をあげる=feeds {t|it}; 毛づくろいする=grooms the fur; じゃれる=plays{w: with }; なつく=nuzzles{t: up to }; ほえる 吠える=barks{t: at }; 鳴く=calls out; 巣を作る=builds a nest; 卵を温める=warms the eggs; 羽ばたく はばたく=flaps the wings; 冬眠する=curls up for the winter; 狩りをする=hunts; 行進する=marches; 動かす=sets {o|it} in motion; 吠える ほえる=barks{t: at }; 船を出す=sets out by boat; 自己ベストを出す=sets a new personal best; 記録を出す=sets a new record; 布団を敷く=lays out the futon{t: for }; 敷く=spreads out {o|it}{t: on }; 話をする=talks quietly{t: to }{w: with }; 引っぱり出す 引っ張り出す=pulls out {o|it}{f: from }; 皿を出す 一皿を出す=serves the dish; R会釈をする 会釈する お辞儀をする=bows the head politely{t: to }; R聞かせる=lets {t|someone} hear {o|it}; S発車する=departs; 羽を休める 翼を休める=rests the wings; 遠吠えする=howls{t: at }; 紛れこむ 紛れ込む=slips into {t|the crowd}; 足を踏み鳴らす=stomps the feet; 救われる=finds comfort in {t|it}; 励まされる=is cheered on{t: by }; 包まれる=is wrapped{t: in }; 照らされる=is lit{t: by }; 打たれる=is struck{t: by }; 呼ばれる=is called{t: by }; 導かれる=is led{t: by }; 起こされる=is woken up{t: by }; 飲みこまれる 飲み込まれる=is swallowed up{t: by }; 流される=is carried away{t: by }; R断られる=is turned down{t: by }; R乗り合わせる=ends up on {t|the same train} by chance; R目が合う 目を合わせる=meets the eyes of {w|the other}{t|}; 落ち合う=meets up{t: at }{w: with }; R見つめ返す=gazes back at {o|}{t|}
感じる=feels {o|it}; 当てる=presses {o|it} against {t|the chest}; 押し当てる=presses {o|it} against {t|the chest}; 添える=lays {o|it} beside {t|it}; 重ねる=lays {o|it} over {t|the other}; のせる 載せる=sets {o|it}{t: on }; かざす=holds {o|it} up{t: to }; 向ける=points {o|it}{t: toward }; なめる=licks {o|it}; かじる=bites into {o|it}; すする=sips {o|it}; 切り分ける=slices {o|it}; 盛りつける=arranges {o|the food} on a plate
R笑わせる=makes {o|someone} laugh; R泣かせる=makes {o|someone} cry; R驚かせる=surprises {o|someone}; R喜ばせる=makes {o|someone} happy; R慰める なぐさめる=comforts {o|someone}; Rほめる 褒める=praises {o|someone}; R叱る しかる=scolds {o|someone}; R起こす=wakes {o|someone} up; R眠らせる=lulls {o|someone} to sleep; R着せる=dresses {o|someone}; R引き止める=tries to hold {o|someone} back; R追い出す=drives {o|someone} out; R押しのける=pushes {o|someone} aside; R突き飛ばす=pushes {o|someone} away; R殴る=throws a punch at {o|}{t|the other}; R縛る=ties up {o|someone}; R導く=leads {o|someone}{t: to }; R治す=heals {o|someone}; R手伝う=helps {o|}{t|someone}; Rからかう=teases {o|someone}; R見返す=looks {o|someone} in the eye, proud
鍵をかける=locks the door; 電気を消す=turns off the light; 電気をつける=turns on the light; スイッチを入れる=flips the switch; ボタンを押す=presses the button; 電源を入れる=switches it on; 電話を切る=hangs up the phone; 目を閉じる 目をつぶる=closes the eyes; 目を開ける=opens the eyes; 目をそらす=looks away; 耳をふさぐ=covers the ears; 口を開く=begins to speak; 息をのむ=catches a breath; 息を吹きかける=breathes on {t|the glass}; 肩を落とす=lets the shoulders drop; 首をふる 首を振る=shakes the head; うなずく=nods; 背中を押す=gives {o|someone} a gentle push on the back; 背を向ける=turns away{t: from }; 指を鳴らす=snaps the fingers; 足を踏み入れる=sets foot{t: in }; 一歩ふみ出す 一歩踏み出す=takes one step forward; 胸を張る=stands tall
B飛び上がる=jumps up; Bよじ登る=climbs up {t|}{o|}; B滑る すべる=slides{o: along }{t: down }; B跳ね返す=strikes back {o|it}; B振りほどく=shakes {o|it} off; B突っ込む=charges{t: into }; B吹き飛ばす=blows {o|it} away; B切り裂く=slashes through {o|it}; B砕け散る=shatters; B暴れる あばれる=runs wild; Bよける 避ける=dodges {o|it}; B跳ねる=bounces; B駆け寄る 走り寄る=runs up{t: to }; M引き返す=turns back; M立ち寄る=stops by{t: at }; M通り過ぎる=passes by {o|}; M流れ着く=washes ashore{t: at }; Mたどり着く=finally reaches {t|it}; M抜け出す=slips out{f: of }
T見張る=keeps watch over {o|it}; T耐える=endures {o|it}; T続ける=keeps on with {o|it}; T隠す かくす=hides {o|it}{t: in }; T覚えている=still remembers {o|it}; Tにじむ=blurs with tears; Tこもる=stays shut in{t: }; T休む=rests{t: on }; Tもたれかかる=leans{t: against }; Tぶら下がる=hangs{f: from }; T信号を待つ=waits at the traffic light
数える=counts {o|them}; 比べる=compares {o|them}; 確かめる=checks {o|it}; 調べる=looks closely into {o|it}; 試す=tries {o|it}; 分解する=takes {o|it} apart; 組む=puts {o|it} together; つなぐ=connects {o|it}{t: to }; 外す はずす=takes off {o|it}; ほどく=unties {o|it}; 広げる=spreads out {o|it}; 折る=folds {o|it}; たたむ=folds {o|it}; 丸める=crumples {o|it}; ちぎる=tears off {o|a piece}; 抜き取る=pulls out {o|it}; 埋めもどす=buries {o|it} again; 掘る=digs {o|a hole}; 耕す=plows {o|the field}; 刈る=cuts {o|the grass}; 摘む=picks {o|the flowers}; 釣る=catches {o|a fish}; 狩る=hunts {o|it}; 沸かす=boils {o|the water}; 温める あたためる=warms {o|it}; 冷やす=cools {o|it}; 混ぜる=stirs {o|it}; 注ぐ そそぐ=pours {o|it}{t: into }; 残業する=works late; 残り=remains; 刻む=carves {o|it}{t: into }; 彫る=carves {o|it}{t: into }; 印をつける=marks {o|it}; 名づける 名前をつける=gives {t|it} a name; 録音する=records {o|the song}; 作曲する 曲を作る 曲を書く=writes a song; 歌詞を書く=writes the lyrics; 調律する=tunes {o|the piano}; 踏む ふむ=steps on {o|it}; 踊らせる=sets {o|it} dancing; 揺らす ゆらす=rocks {o|it}; 光らせる=makes {o|it} glow; 消し去る=erases {o|it}; 取り出す=takes out {o|it}{f: from }; 持ち帰る=brings {o|it} home; 持っていく=takes {o|it} along{t: to }; 持ってくる=brings {o|it}{t: to }; 引き出す=draws out {o|it}; 押し入る=forces a way{t: into }; 受かる 合格する=passes the exam; 落第する=fails the exam; 退院する=leaves the hospital; 入院する=is in a hospital bed; 就職する=starts a new job; 離婚する=parts ways; 再婚する=marries again; 出勤する=goes to work; 退勤する=leaves work; 遅刻する=runs late; 寝坊する=oversleeps; 居残る=stays behind; サボる=skips {o|class}; 着陸する=lands{t: on }; 離陸する=takes off; 墜落する=crashes{t: into }; 停電する=goes dark; 渋滞する=is stuck in traffic
S舞う=dances in the air; Sしぼむ=wilts; S濡れる=is soaked{t: in }; S乾く=dries; Sそびえる=towers; S広がっていく=spreads out; Sさびる 錆びる=rusts; S埋もれる=lies buried{t: in }; Sくもる 曇る=clouds over; S晴れる=clears up; S降りしきる=keeps falling; S吹く=blows; S吹き抜ける=blows through {o|}; S燃えつきる=burns out; S沸く=boils; S鳴りはじめる=begins to ring; S割れる=cracks; S壊れる こわれる=breaks; S直る なおる=works again; Sにじむ=blurs; S色づく=turns red and gold; S実る=bears fruit; S芽生える=sprouts; S染まる=turns {t|the color of the light}; S染める=colors {o|it}; S照る=shines; Sきしむ=creaks; S倒れかかる=leans over; S戻ってくる=comes back
笑いころげる 笑い転げる=rolls around laughing; 演奏を続ける 演奏をつづける=keeps playing; うめる うずめる=buries {o|it}{t: in }; 競走する かけっこする=races{w: with }{t: with }; かけおりる 駆けおりる 駆け降りる=runs down {o|}; かけあがる かけのぼる=runs up {o|}; ふくらませる 膨らませる=blows up {o|the balloon}; S回りだす 回り出す 回りはじめる=begins to turn; 駆け落ちする=runs away together{w: with }; R認める=gives {o|someone} a nod of respect; R連れ去る 連れさる=takes {o|someone} away; かき消す=drowns out {o|it}; けんかを止める ケンカを止める 喧嘩を止める=steps in and breaks up the fight; まぎれる 紛れる=blends into {t|the crowd}; 逆転シュートを決める 逆転ゴールを決める=takes the winning shot and scores; ホームランを打つ=hits a home run; 逆転する=turns the match around; R仲間に入れる=takes {o|someone} in; R友達になる 友だちになる ともだちになる 仲間になる=makes friends{w: with }{t: with }; R恋人になる=becomes a couple{w: with }; R家族になる=becomes a family{w: with }; 心が揺れる=stands torn, unable to choose; R置いていく 置き去りにする=walks away and leaves {o|someone} behind; R見捨てる=turns away from {o|someone} for good; R傷つける=hurts {o|someone}; 逃がす=sets {o|it} free; 転がす=rolls {o|it}; 剥がす はがす=peels off {o|it}; 終える=finishes {o|it}; 腕を振る 腕をふる=swings the arm with full force; 溶かす とかす=melts {o|it}; 乾かす=dries {o|it}; 照らし出す=lights up {o|it}; R降ろす=sets {o|someone} down; 引き受ける=takes on {o|the job}; 誤魔化す ごまかす=hides {o|the truth} with a smile; 落書きする=scribbles{t: on }; ノックする=knocks{t: on }; 乗り継ぐ=changes trains; R手玉に取る=plays {o|someone} for a fool; 横たわる=lies down{t: on }; 息を切らす=gasps for breath; 立ちふさがる 立ちはだかる=blocks the way; 抜け出る=slips out{f: of }; 名前を付ける=gives {t|it} a name; 封印する=seals {o|it} away; 封印を破る=breaks the seal; S目覚める=wakes; 歌い出す 歌いだす 歌いはじめる 歌い始める=begins to sing{t: to }; 泳ぎきる=swims all the way; 登りきる 登り切る=reaches the top{t: of }; 走りきる 走り切る=runs all the way to the end; やりきる=gives everything to the very end; 待ちわびる=waits eagerly{o: for }; 言いそびれる=misses the chance to say {o|it}; R追放する=drives {o|someone} out; Rクビにする=fires {o|someone}; Rかけひきする かけひきをする 駆け引きする 駆け引きをする だまし合いをする 化かし合いをする=plays a game of wits{w: with }; まぎれこむ まぎれ込む 紛れこむ 紛れ込む=slips into {t|the crowd}; R向き合う 向かい合う 向きあう 対面する 対峙する=stands face to face{w: with }{t: with }; 居眠りをする 居眠りする うとうとする=dozes off; R肩をたたく 肩を叩く=taps {t|someone} on the shoulder; R肩をつかむ 肩を掴む=grabs {t|someone} by the shoulder; R仕える=serves {t|the master}; R尾行する あとをつける=follows {o|someone} in secret; R見破る=sees through {o|the disguise}; 潜入する=sneaks into {t|the building}; 待ち伏せする=waits in ambush{o: for }; R誘惑する=tempts {o|someone}; R追い越す 追い抜く=overtakes {o|the one ahead}; すり替える=secretly swaps {o|it}; 暴く=exposes {o|the secret}; 解読する=decodes {o|the message}; 仕掛ける=sets up {o|it}; 賭ける=bets {o|everything}; 身を隠す 息をひそめる 息を潜める=hides and holds the breath; 手招きする=beckons{t: to }; ウインクする=winks{t: at }; 指さす 指をさす=points at {o|}{t|the distance}; 拾い集める=picks up {o|the pieces} one by one; 漕ぎ出す こぎ出す=rows out{t: into }; 駆け込む かけこむ 駆けこむ=runs into {t|the building}; 助け合う 支え合う=helps each other; R見送られる=is seen off{t: by }; 目を細める=narrows the eyes; 目を見開く=opens the eyes wide; 首をかしげる=tilts the head; 手を合わせる=puts both hands together; 腕を組む=folds the arms; 腰をかける=sits down{t: on }; 服を脱ぐ=takes off the clothes; 踏み出す ふみ出す=takes a step forward; 乗り換える=changes trains; 途中下車する=gets off the train halfway; 手を引く=leads {o|someone}{t|} by the hand; R手を貸す=lends a hand{t: to }; 空回りする=spins in vain; 出番を待つ=waits for the turn on stage; 名乗る=says {o|the name} out loud; 名札をつける=puts on a name tag; 名前をもらう=is given a name{f: by }{t: by }; R認め合う=nods to each other with respect; R見届ける=watches {o|it} to the very end; 旗を振る=waves a flag; 旗を立てる=plants a flag{t: on }; 灯台をともす=lights the lighthouse; 夜を明かす=stays up all night; 朝を迎える=greets the morning; 夜を越える=makes it through the night; R言い返す=talks back{t: to }; 耳を貸す=lends an ear{t: to }; S動かなくなる=stops moving; S鳴らなくなる=falls silent; S閉まる 閉じる=closes; S開く=opens; S落ちてくる=falls down{f: from }; S降りてくる=comes down{f: from }; S伸びる=stretches out; S近づいてくる=comes closer; S遠ざかる=moves away; Sすべり落ちる 滑り落ちる=slips down{f: from }; S止まる=stops; S満ちる=fills up; S欠ける=wanes; Sしみる 沁みる=sinks in; Sゆるむ 緩む=loosens; Sほどける=comes undone; S外れる=comes off; S破れる=tears; S折れる=breaks; S詰まる=gets stuck; S届かない=does not arrive`
for (const item of PLAIN_VERBS.split(/[;\n]/).map((x) => x.trim()).filter(Boolean)) {
  const flag = item.match(/^[RBSTM]+/)?.[0] ?? ''
  const [names, en] = item.slice(flag.length).split('=')
  VERBS.push(verb(`plain:${names.split(' ')[0]}`, names, en, { rel: flag.includes('R'), big: flag.includes('B'), sight: flag.includes('S'), state: flag.includes('T'), travel: flag.includes('M') }))
}

/**
 * 同じ仲間の動詞でも、英語では言い分けるもの。
 * 日本語の側は書かれたままなので、英語だけが「飲む→食べる」のようにずれないようにする。
 */
const OWN_EN: Record<string, string> = {
  通りすぎる: 'walks past {o|}', 通り過ぎる: 'walks past {o|}', 肩をたたく: 'taps {t|someone} on the shoulder', 肩を叩く: 'taps {t|someone} on the shoulder', 居眠りする: 'dozes off', 争う: 'fights{w: with }{t: with }', 引き離される: 'is torn away{w: from }{t: from }{f: from }',
  溶けていく: 'melts away{t: into }', とけていく: 'melts away{t: into }', 駆けつける: 'rushes over{t: to }', かけつける: 'rushes over{t: to }', 鼻歌を歌う: 'hums a tune', 動く: 'moves', キャッチボールをする: 'plays catch{w: with }', キャッチボールする: 'plays catch{w: with }', 耐える: 'endures {o|}{t|it}', 目指す: 'heads for {o|a far-off place}', めざす: 'heads for {o|a far-off place}', しのばせる: 'quietly tucks {o|it}{t: into }', 守る: 'protects {o|someone}{f: from }', 連れていく: 'takes {o|someone}{t: to }', 連れて行く: 'takes {o|someone}{t: to }', 手紙を書く: 'writes a letter{t: to }', 日記を書く: 'writes in the diary', 寝ころぶ: 'lies down on the back', 寝転ぶ: 'lies down on the back', 寝そべる: 'lies down', 曲がる: 'turns{o: at }', 燃える: 'burns', 沈む: 'sinks{t: to }', 花火を上げる: 'launches a firework into the sky', 花火をあげる: 'launches a firework into the sky', 試合に出る: 'plays in the match', 大会に出る: 'enters the tournament', レースに出る: 'enters the race', 追いつく: 'catches up with {t|}{o|}', 見守る: 'watches over {o|}{t|}', こねる: 'kneads {o|the dough}', 覚える: 'learns {o|it}', 上京する: 'leaves for Tokyo', 口ずさむ: 'hums {o|a tune}{w: with }{t: to }', 歌う: 'sings {o|}{w: with }{t: to }', 歌い続ける: 'keeps singing {o|}{w: with }{t: to }', 打ち明ける: 'confides {o|their feelings}{t: to }', またがる: 'climbs onto {t|}{o|}', みがく: 'polishes {o|it}', 望む: 'wishes for {o|it}',
  灰になる: 'turns to ash and scatters', ちりになる: 'turns to dust and scatters', 塵になる: 'turns to dust and scatters', 光になる: 'turns into light', 泡になる: 'turns into sea foam', 石になる: 'turns to stone',
  継ぐ: 'takes over {o|the family trade}', 始める: 'starts {o|something new}', 貸す: 'lends {o|it}{t: to }', 取り残される: 'is left behind{t: on }', 取り残す: 'leaves {o|someone} behind{t: on }', 故障する: 'breaks down', 巻く: 'wraps {o|it} around the neck', 座りこむ: 'sinks down and sits{t: at }', 座り込む: 'sinks down and sits{t: at }', 間違える: 'gets {o|it} wrong', 観覧車を回す: 'turns the Ferris wheel',
  忍び込む: 'sneaks into {t|the building}{o|}', 忍びこむ: 'sneaks into {t|the building}{o|}', 疲れる: 'looks worn out{t: by }', 疲れ果てる: 'looks worn out{t: by }', 抜く: 'pulls out {o|it}', 浴びる: 'is bathed in {o|the light}',
  送り出す: 'sends {o|someone} off{t: to }', 越える: 'crosses {o|}', こえる: 'crosses {o|}', 超える: 'goes beyond {o|}', 乗り越える: 'gets over {o|it}', 飛び降りる: 'jumps down{f: from }', 足止めされる: 'is held up{t: at }', 包みこむ: 'wraps around {o|everything}', 包み込む: 'wraps around {o|everything}',
  引退する: 'bows deeply to the crowd one last time', 乾杯する: 'raises a glass{w: with }', 船を出す: 'takes the boat out', 泣き笑いする: 'laughs and cries at once', 同じ夢を見る: 'dreams the same dream',
  描く: 'draws {o|a picture}', 描き続ける: 'keeps drawing {o|a picture}', 絵を描く: 'draws a picture', 飲む: 'drinks {o|from a glass}{w: with }', 飲み干す: 'drinks up {o|the glass}', のむ: 'drinks {o|}', 食べる: 'eats {o|a bite}{w: with }',
  読む: 'reads {o|}{t: to }', 電話する: 'calls {t|someone} on the phone', 電話をかける: 'calls {t|someone} on the phone', 演奏する: 'plays {o|music}{w: with }',
  髪を切る: 'cuts the hair short', 切る: 'cuts {o|it}', 囲む: 'sits around {o|the fire}', 倒す: 'defeats {o|the enemy}', 下ろす: 'lowers {o|it}', おろす: 'lowers {o|it}', 転校する: 'moves away to another school',
  お祝いを言う: 'congratulates {t|someone}',
  再生する: 'plays back {o|the recording}', 抱きつく: 'throws both arms around {o|}{t|someone}', 飛びつく: 'jumps into the arms of {o|}{t|someone}',
  めくる: 'turns the pages of {o|the book}', 投函する: 'mails {o|the letter}', 立つ: 'stands{t: at }', 振る: 'waves {o|it} from side to side', 回す: 'swings {o|it} around',
  焼く: 'bakes {o|}{t: for }', 編む: 'knits {o|}{t: for }', 縫う: 'sews {o|}{t: for }', 組み立てる: 'puts {o|it} together', 淹れる: 'brews {o|a cup}{t: for }', 料理する: 'cooks {o|a meal}{w: with }',
  捨てる: 'throws away {o|it}', 蹴る: 'kicks {o|the ball}', 打つ: 'hits {o|the ball}', 埋める: 'buries {o|it}{t: in }', 流す: 'sets {o|it} adrift{t: on }', 放つ: 'releases {o|it}{t: into }', シュートする: 'takes the shot', シュートを打つ: 'takes the shot',
  脱ぐ: 'takes off {o|it}', ぬぐ: 'takes off {o|it}', 結ぶ: 'ties {o|it}{t: to }', つける: 'puts on {o|it}', 押す: 'pushes {o|it}', 引く: 'pulls {o|it}', 並べる: 'lines up {o|them}{t: on }', ならべる: 'lines up {o|them}', 飾る: 'puts up {o|decorations}{t: on }', 集める: 'gathers {o|them}', あつめる: 'gathers {o|them}',
  植える: 'plants {o|a seedling}{t: in }', 包む: 'wraps {o|it}', 置く: 'sets down {o|it}{t: on }', 供える: 'offers {o|it}{t: at }', 運ぶ: 'carries {o|it}{t: to }', 積む: 'stacks {o|them}',
  落とす: 'drops {o|it}{t: into }', 忘れる: 'forgets {o|it}', 助ける: 'rescues {o|someone}{f: from }', 救う: 'rescues {o|someone}{f: from }', 救い出す: 'rescues {o|someone}{f: from }', 助け出す: 'rescues {o|someone}{f: from }', 支える: 'supports {o|someone}', 看病する: 'tends to {o|someone} by the bedside',
  配る: 'hands out {o|them}{t: to }', 配達する: 'delivers {o|it}{t: to }', 届ける: 'delivers {o|it}{t: to }', 送る: 'sends {o|it}{t: to }', 返す: 'gives {o|it} back{t: to }', 分け合う: 'shares {o|it}{w: with }', 分ける: 'shares {o|it}{w: with }{t: with }', 残す: 'leaves {o|it} behind',
  盗む: 'steals {o|it}{f: from }', 取り戻す: 'takes {o|it} back{f: from }', 取り返す: 'takes {o|it} back{f: from }', 運転する: 'drives {o|the car}', こぐ: 'pedals {o|}', 漕ぐ: 'rows {o|}', 走らせる: 'drives {o|}', ドライブする: 'drives{w: with }{o: along }', 車を走らせる: 'drives the car{t: to }{w: with }',
  卒業する: 'graduates{f: from }', 引っ越す: 'moves away{t: to }{f: from }', 旅立つ: 'sets off{t: for }{f: from }', 出る: 'leaves {o|}{f|}', 飛び出す: 'runs out {o:of |}{f: of }', 逮捕する: 'arrests {o|someone}', 捕まえる: 'catches {o|someone}', つかまえる: 'catches {o|someone}',
  カメラを向ける: 'points the camera{t: at }', 練習する: 'practices {o|over and over}{w: with }', 特訓する: 'trains hard{w: with }', 鍛える: 'trains hard{w: with }', 勉強する: 'studies {o|}{w: with }', 働く: 'works hard{w: with }', 泣く: 'cries', 笑う: 'laughs{w: with }', 微笑む: 'smiles{t: at }', 怒る: 'glares, angry{t: at }', 謝る: 'bows the head in apology{t: to }',
  大人になる: 'grows up', 成長する: 'grows', 生まれ変わる: 'is reborn{t: as }', 散る: 'scatters{t: over }', 舞い散る: 'scatters{t: over }', 積もる: 'piles up{t: on }', 溶ける: 'melts away{t: into }', 終わる: 'comes to an end', 残る: 'remains{t: on }', 始まる: 'begins{f: from }', 広がる: 'spreads out{t: across }',
  現れる: 'appears{t: in }', 映る: 'is reflected{t: in }', 浮かぶ: 'floats up{t: in }', 流れる: 'flows by{t: into }', 鳴る: 'rings out', 響く: 'echoes{t: through }', 見える: 'comes into view{f: from }', 眺める: 'gazes at {o|the view}{w: with }', ながめる: 'gazes at {o|the view}{w: with }',
  見下ろす: 'looks down at {o|below}', 見つめ合う: 'gazes into each other’s eyes{w: with }', さまよう: 'wanders{o: through }', 冒険する: 'goes on an adventure{w: with }', 通う: 'goes every day{t: to }', 飼う: 'lives with {o|a pet}', 暮らす: 'lives{w: with }', 住む: 'lives{w: with }{t: in }',
  磨く: 'polishes {o|it}', 洗う: 'washes {o|it}', 掃除する: 'sweeps {o|the floor}', 塗る: 'paints {o|it}', 登る: 'climbs {o|}{t: up }', 上る: 'climbs {o|}{t: up }', 乗る: 'rides {t|}{w: with }', 乗りこむ: 'gets on {t|}', 乗り込む: 'gets on {t|}', 潜る: 'dives{t: into }', 飛び込む: 'dives{t: into }', 飛びこむ: 'dives{t: into }',
  告白する: 'confesses the feelings{t: to }', 結婚する: 'marries {w|}{t|}', おんぶする: 'carries {o|} on the back', 背負う: 'carries {o|it} on the back', 肩車する: 'carries {o|} on the shoulders', 誘う: 'invites {o|}{t|}', 教える: 'teaches {t|}{o: }', 案内する: 'shows {o|}{t|} the way', 応援する: 'cheers for {o|}{t|}', 励ます: 'encourages {o|}{t|}',
  待つ: 'waits{o: for }', 探検する: 'explores {o|the place}', 探険する: 'explores {o|the place}', 前に進む: 'moves forward', 前へ進む: 'moves forward', 遭難する: 'is lost in the wild', 受け止める: 'catches {o|it}', 受けとめる: 'catches {o|it}', キャッチする: 'catches {o|it}', 見かける: 'catches sight of {o|someone}', 声をかける: 'speaks to {t|someone}', 声を掛ける: 'speaks to {t|someone}', 拾う: 'picks up {o|something}', 拾い上げる: 'picks up {o|something}', 見つける: 'finds {o|something}', 発見する: 'discovers {o|something}', 手に入れる: 'gets hold of {o|it}',
}
/** 三人称の s を外す */
export const bareVerb = (en: string): string => en.replace(/^((?:\w+ly )?)(\w+)/, (_, adverb: string, w: string) => adverb + (w === 'goes' ? 'go' : w === 'does' ? 'do' : w === 'has' ? 'have' : w === 'is' ? 'are' : /^(lies|ties|dies)$/.test(w) ? w.slice(0, -1) : w.endsWith('ies') ? w.replace(/ies$/, 'y') : /(ch|sh|ss|x|o)es$/.test(w) ? w.slice(0, -2) : w.replace(/s$/, '')))
/** 「leans forward and speeds up」→「lean forward and speed up」。2人が主語のとき、and でつないだ2つ目の動詞からも s を取る */
const HEADS = new Set([...VERBS.flatMap((d) => [d.en, ...d.before.map((x) => x.en), ...d.alts.map((x) => x.en), ...d.after.map((x) => x.en)]).map((x) => x.split(' ')[0]), 'speeds', 'smiles', 'laughs', 'nods', 'breathes', 'starts', 'keeps', 'goes', 'comes', 'holds', 'spins', 'claps', 'sways', 'waves', 'steps', 'stops', 'looks', 'turns'].filter((w) => w.endsWith('s')))
export const bareAll = (en: string): string => bareVerb(en).replace(/(\band |\bthen |, )(\w+s)\b/g, (all, joint: string, w: string) => (HEADS.has(w) ? `${joint}${bareVerb(w)}` : all))
/** walks → walking */
export function ingOf(say: string): string {
  return bareVerb(say).replace(/^are\b/, 'be').replace(/^((?:\w+ly )?)(\w+)/, (_, a: string, w: string) => a + (w === 'be' ? 'being' : w === 'lie' ? 'lying' : w === 'die' ? 'dying' : /[^e]e$/.test(w) ? `${w.slice(0, -1)}ing` : /^(run|swim|sit|get|put|let|cut|win|stop|hug|dig|spin|clap|nod|hit|set|begin|wrap|step|drop|slip|skip|grab|rub)$/.test(w) ? `${w}${w.slice(-1)}ing` : `${w}ing`))
}
/** 「踊りつづける」「走り出す」。続ける・はじめるも、英語に残す */
function lasting(plain: string, def: VerbDef | undefined): string | undefined {
  if (!def || /^(begins|starts|keeps|is|does) /.test(def.en)) return def?.en
  if (/.(続ける|つづける)$/.test(plain)) return `keeps ${ingOf(def.en)}`
  if (/.(出す|だす)$/.test(plain) && /^(run|walk|cry|dance|fly|fallrain|shine|swim)$/.test(def.id) && !/飛び|抜け/.test(plain)) return `starts ${ingOf(def.en)}`
  return def.en
}
export const verbEn = (plain: string, def: VerbDef | undefined): string | undefined => OWN_EN[plain] ?? lasting(plain, def)

const INDEX = new Map<string, VerbDef>()
for (const v of VERBS) for (const p of v.plains) if (!INDEX.has(p)) INDEX.set(p, v)

export const verbOf = (plain: string): VerbDef | undefined => INDEX.get(plain)
/** 長い書き方から先に当てる（「走り抜ける」を「走る」と読まない） */
export const KNOWN_VERBS: string[] = [...INDEX.keys(), 'できる', 'やる'].sort((a, b) => b.length - a.length)

/** 「再会」「逃避行」のように、名詞で書かれたできごと */
export const EVENT_NOUNS: Record<string, string> = {
  キス: 'キスする', 口づけ: 'キスする', まね: 'まねをする', 真似: 'まねをする', 爆発: '爆発する', 再会: '再会する', 別れ: '別れる', お別れ: '別れる', さよなら: '別れる', 出会い: '出会う', 旅: '旅をする', 旅立ち: '旅立つ', 門出: '旅立つ', 逃避行: '逃げる', 追いかけっこ: '追いかける',
  キャッチボール: 'キャッチボールをする', けんか: 'けんかする', ケンカ: 'けんかする', 喧嘩: 'けんかする', 仲直り: '仲直りする', デート: '歩く', 散歩: '散歩する', 約束: '約束する', 告白: '告白する',
  待ち合わせ: '待ち合わせる', 対決: '戦う', 決闘: '戦う', 戦い: '戦う', 一騎打ち: '戦う', 冒険: '冒険する', 練習: '練習する', 挑戦: '挑戦する', 帰省: '帰る', 里帰り: '帰る', 帰郷: '帰る', 見送り: '見送る',
  ドライブ: '車を走らせる', 荷造り: '荷造りする', お茶会: 'お茶会をする', 試合: '試合をする', 変身: '変身する', 引っ越し: '引っ越す', 卒業: '卒業する', ダンス: '踊る', 片思い: '片思いする', 片想い: '片思いする', 失恋: '別れる', 結婚式: '結婚する', かくれんぼ: 'かくれんぼする', おつかい: '歩く',
}
