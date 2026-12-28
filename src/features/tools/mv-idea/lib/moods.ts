import { parseLine, type CutLine, type Line } from './motifData/kit'

/**
 * 感情の辞書。
 * 日本語（企画書用）と英語（プロンプト用）を組で持つ。英語だけにすると、
 * 日本語の企画書に「muted cinematic color palette」が混ざって読めなくなるため。
 */
export interface Mood {
  id: string
  /** 企画の文に入れる呼び名（「切なさ」） */
  ja: string
  /** 全体を1文で書くときの英語（「bittersweet and restrained」） */
  en: string
  keys: string[]
  /** 「元気がない」のように打ち消されたときに読みかえる感情 */
  negated?: string
  color: Line
  light: Line
  /** 静かな所での人物の動き */
  acts: CutLine[]
  /** サビでの人物の動き */
  peaks: CutLine[]
  /** 演技のつけ方（表情・間・体の力） */
  plays: Line[]
  /** 感情を物や光で見せるカット */
  cuts: CutLine[]
  /** だれに届けるか */
  listener: string
}

const mood = (
  id: string, ja: string, en: string, keys: string, color: string, light: string,
  acts: string[], peaks: string[], plays: string[], cuts: string[], listener: string, negated?: string,
): Mood => ({
  id, ja, en, keys: keys.split(' '), color: parseLine(color), light: parseLine(light),
  acts: acts.map(parseLine), peaks: peaks.map(parseLine), plays: plays.map(parseLine),
  cuts: cuts.map(parseLine), listener, negated,
})

export const MOODS: Mood[] = [
  mood('sad', '切なさ', 'bittersweet and restrained', '胸が苦し 胸がしめつけ 胸が締めつけ 胸が締め付け 泣きたい しみじみ 切ない 切な せつな 哀し 哀愁 悲し かなし 哀 泣ける 失恋 儚 はかな sad',
    'くすんだ青に、琥珀色の灯りをひとつ|muted blue with a single amber light', '横からの弱い光、長い影|weak light from the side, long shadows',
    ['立ち止まって、少しだけ下を見る|stops and looks slightly down', '何か言いかけて、口を閉じる|starts to say something and closes the mouth'],
    ['こらえていた顔を、ゆっくり上げる|slowly lifts the face after holding back', '届かないほうへ、一歩だけふみ出す|takes one step toward what cannot be reached'],
    ['まばたきを一度。すぐには動かない|blinks once and waits before moving', '息を吸って、はくまでに間をおく|breathes in and pauses before letting it out'],
    ['開いたままの扉から、光が細く入る|a thin light enters through a door left open'],
    '言えなかった言葉が、まだ残っている人'),
  mood('nostalgic', '懐かしさ', 'nostalgic and warm', 'ノスタルジ 懐かし なつかし 郷愁 思い出 レトロ セピア 追憶 nostalgic',
    '色あせた黄色と、うすい緑|faded yellow and pale green', '夕方の低い光、やわらかいにじみ|low late-afternoon light with a soft bloom',
    ['古い木の柱に、そっと手をのせる|gently lays a hand on an old wooden post', '昔と同じ場所で、足を止める|stops in the same place as long ago'],
    ['昔の自分とすれちがうように、ふり返る|turns as if passing a younger self', '光の中で、思わず笑ってしまう|breaks into a smile in the light'],
    ['目もとだけ、少しゆるむ|only the eyes soften', '遠くを見る時間を、長めにとる|holds a long look into the distance'],
    ['壁に残った日焼けの跡に、光が当たる|light falls on a sun-faded mark on the wall'],
    '帰りたい場所をひとつ持っている人'),
  mood('lonely', '孤独', 'lonely and quiet', '孤独 寂し 淋し さみし さびし ひとりぼっち 独りぼっち 一人ぼっち 虚し むなし 空虚 lonely',
    '深い紺と灰色、遠くにだけ暖色|deep navy and gray with warmth only in the distance', '遠くの小さな光だけ、手前は暗い|small distant lights, dark foreground',
    ['広い場所で、ひとりだけ動かずに立つ|stands still, alone in a wide space', 'だれもいないとなりを、ちらっと見る|glances at the empty space beside'],
    ['人の流れの逆へ、ひとりで歩きだす|walks alone against the flow of people', '暗い中の、たったひとつの光へ向かう|moves toward the only light in the dark'],
    ['視線を合わせず、すぐにそらす|avoids eye contact and looks away', '肩を少しすぼめている|keeps the shoulders slightly drawn in'],
    ['広い床に、小さな光がひとつだけ落ちている|one small patch of light lies on a wide floor'],
    '夜に、ひとりで音楽を聴いている人'),
  mood('warm', 'あたたかさ', 'warm and tender', 'あたたか あったか あったけ 温か 暖か ぽかぽか ほんわか じんわり ぬくもり 優し やさし ほっこり 穏やか おだやか 癒 いやし warm gentle',
    '琥珀色と、生成りの白|amber and off-white', '窓からのやわらかい光|soft light from a window',
    ['だれかのために、花を一輪そっと置く|quietly sets down a single flower for someone', 'ふと顔を上げて、やわらかく笑う|looks up with a soft smile'],
    ['両腕を広げて、むかえ入れる|opens both arms in welcome', '光のほうへ、ゆっくりふり返る|slowly turns toward the light'],
    ['口もとがゆるむまで、少し待つ|waits a moment until the mouth softens', '動きは小さく、急がない|moves small and unhurried'],
    ['机の上で、湯気と光がまざる|steam and light mingle over a table'],
    '一日の終わりに、ほっとしたい人'),
  mood('calm', '静けさ', 'calm and mellow', 'しっとり 落ち着 落着 眠れる 寝る前 チル リラックス 静か しずか 癒し ゆったり のんびり ゆるい lofi lo-fi ローファイ ローファイな まったり chill calm',
    '茶色と、落ち着いた緑|brown and a subdued green', '机の灯りひとつ、まわりは暗め|one desk lamp, the rest kept dim',
    ['いすに深く座り、肩の力を抜く|sinks into the chair and lets the shoulders drop', '同じ姿勢のまま、ゆっくり首でリズムを取る|keeps the pose, nodding slowly to the rhythm'],
    ['外の空気を、ゆっくり吸いこむ|slowly breathes in the outside air', '目を閉じて、音に体をあずける|closes the eyes and leans into the sound'],
    ['ほとんど動かず、呼吸だけが見える|almost still, only the breathing visible', 'まばたきはゆっくり|blinks slowly'],
    ['棚の上の植物の影が、壁でゆれる|the shadow of a plant sways on the wall'],
    '作業や夜ふかしのそばに、音を置きたい人', 'restless'),
  mood('restless', '落ち着かなさ', 'restless and uneasy', '不安 焦り 焦燥 あせり そわそわ ざわざわ 迷い 葛藤 もどかし 混乱 苛立 いらだ anxious',
    '青緑と、にごった黄色|teal and a murky yellow', '点いたり消えたりする不安定な光|unsteady light that flickers',
    ['同じ場所を、行ったり来たりする|paces back and forth in the same spot', '指先で、そばの物を何度もたたく|taps whatever is nearby again and again with a fingertip'],
    ['すべてをふり切るように、走りだす|breaks into a run as if shaking everything off', '頭をふって、まっすぐ前を見る|shakes the head and looks straight ahead'],
    ['視線が定まらず、左右に動く|the eyes keep shifting left and right', '息が浅く、早い|breathes short and fast'],
    ['蛍光灯が、一度だけまたたく|a fluorescent tube flickers once'],
    '答えが出ないまま、夜をすごしている人'),
  mood('weary', 'しんどさ', 'weary and heavy', '疲れ つかれ しんど 無気力 だるい けだる 憂鬱 ゆううつ 鬱 絶望 どん底 tired',
    '灰色がかった青|grayish blue', '上からの冷たい光、目もとは影|cold light from above, eyes in shadow',
    ['その場に、ゆっくり座りこむ|slowly sinks down to sit on the spot', '重い足どりで、数歩だけ進む|takes only a few heavy steps'],
    ['座ったまま、ゆっくり顔を上げる|slowly lifts the face while still sitting', 'ふらつきながらも、立ち上がる|stands up unsteadily'],
    ['まぶたが重く、反応が遅れる|heavy eyelids, a delayed response', '肩で息をする|breathes with the shoulders'],
    ['床に置かれたかばんに、暗い光が落ちる|dim light falls on a bag left on the floor'],
    'がんばりすぎて、少し休みたい人'),
  mood('happy', '楽しさ', 'cheerful and bright', 'ノリノリ テンション高 アゲアゲ 元気 明る あかる ハッピー 楽し たのし 陽気 わくわく ワクワク うきうき ウキウキ 嬉し うれし happy fun',
    '黄色と空色、はっきりした白|yellow and sky blue with clean white', '正面からの明るい昼の光|bright midday light from the front',
    ['スキップするように、角を曲がってくる|comes skipping around the corner', '見つけた物を、得意げに見せる|proudly shows off a discovery'],
    ['思いきり跳ねて、両手を上げる|jumps high with both hands up', 'くるっと回って、こちらに笑いかける|spins around and grins this way'],
    ['目を大きく開けて、すぐ笑う|eyes wide, then a quick laugh', '動きは大きく、はずむように|big, bouncy movements'],
    ['色とりどりの紙ふぶきが、空から降る|colorful confetti falls from the sky'],
    '朝から気分を上げたい人', 'weary'),
  mood('cute', 'かわいさ', 'cute and playful', 'かわい 可愛 キュート ラブリー 甘い あまい ふわふわ キラキラ きらきら ゆめかわ kawaii cute',
    'うすいピンクと、ミントグリーン|pale pink and mint green', '影のうすい、やわらかい光|soft, nearly shadowless light',
    ['ほほに手を当てて、考えるふりをする|puts a hand to the cheek, pretending to think', '物かげから、ひょこっと顔を出す|pops the face out from behind something'],
    ['指でハートを作って、前に出す|makes a finger heart and holds it out', 'その場でぴょんと跳ねて、ポーズを決める|hops on the spot and strikes a pose'],
    ['首を少しかしげる|tilts the head a little', '口をとがらせてから、笑う|pouts, then smiles'],
    ['小さなリボンが、風でくるくる回る|a small ribbon twirls in the wind'],
    '好きな物に囲まれていたい人'),
  mood('love', '恋しさ', 'romantic and tender', 'キュンと きゅんと きゅんきゅん キュンキュン 胸キュン 恋し 恋の 恋を 恋は 恋に 恋心 初恋 ときめき ドキドキ どきどき 片想い 片思い 両想い ロマンチ 愛し 愛おし いとし ラブソング 恋愛 甘酸っぱ love romantic',
    'うすい桃色と、夕方の金色|soft peach and evening gold', '逆光で、髪のふちが光る|backlight glowing along the hair',
    ['気づかれないように、そっと横を見る|steals a careful sideways glance', '髪を直して、小さく息をはく|fixes the hair and lets out a small breath'],
    ['ためらいをふり切って、かけよる|shakes off the hesitation and runs over', '目が合った瞬間に、動きを止める|freezes the moment their eyes meet'],
    ['視線が合うと、少し遅れて笑う|smiles a beat after eye contact', '呼吸が一度、止まる|the breath catches once'],
    ['ふたつの影が、少しだけ重なる|two shadows overlap slightly'],
    'だれかを思って、眠れない人'),
  mood('hope', '希望', 'hopeful and uplifting', '希望 前向き 勇気 応援 未来へ 夢を追 明日 励ま はげま ポジティブ 立ち直 再出発 スタート hope',
    '朝の白と、すんだ青|morning white and clear blue', '低い太陽の、まっすぐな光|straight light from a low sun',
    ['くつひもを結び直して、立ち上がる|reties the shoelaces and stands up', '一度だけ来た道を見て、前を向く|looks back at the road once, then faces forward'],
    ['光へ向かって、まっすぐ走る|runs straight toward the light', '顔を上げて、大きく息を吸う|lifts the face and takes a deep breath'],
    ['目に力がもどるまでを、ゆっくり見せる|lets strength slowly return to the eyes', 'あごを少し上げる|raises the chin slightly'],
    ['雲が切れて、地面に光の道ができる|the clouds part and a path of light opens on the ground'],
    'もう一度、始めようとしている人'),
  mood('hot', '熱さ', 'intense and burning', '力強 激し 熱い 熱く 熱血 情熱 燃え エネルギ 魂 叫び パワフル アツい 闘志 passion',
    '赤と黒、するどい白い光|red and black with hard white light', '後ろからの強い光、深い影|strong backlight, deep shadows',
    ['こぶしを握り、下を向いて息を整える|clenches a fist, head down, steadying the breath', '上着をぬぎ捨てて、前に出る|throws off the jacket and steps forward'],
    ['全身を使って、前へ体をぶつける|throws the whole body forward', '顔を上げ、にらむように前を見る|lifts the face with a fierce stare'],
    ['首筋に力が入り、あごが上がる|tension in the neck, chin rising', '息が荒く、肩が上下する|breathes hard, shoulders heaving'],
    ['火花が、暗い空間に散る|sparks scatter in the dark'],
    '負けたくないものがある人'),
  mood('speed', '疾走感', 'fast and driving', '爽やか さわやか 疾走 スピード 駆け抜 突き抜け ドライブ感 爽快 アップテンポ ノリの良 speed fast',
    '青から白へのびる光|streaks from blue to white', '横に流れる光の筋|streaks of light sliding sideways',
    ['助走のように、歩く速さを上げていく|walks faster and faster like a run-up', '風を切って、髪を後ろへなびかせる|cuts through the wind, hair streaming back'],
    ['画面の左から右へ、一気にかけ抜ける|sprints across the frame from left to right', '前に体をたおして、さらに速くなる|leans forward and goes even faster'],
    ['前だけを見て、まばたきしない|eyes fixed ahead, unblinking', '体を低くして、勢いを残す|stays low and keeps the momentum'],
    ['道の白い線が、一直線に後ろへ飛ぶ|white road lines fly straight backward'],
    '走りだす前に、火をつけたい人'),
  mood('cool', 'かっこよさ', 'stylish and confident', 'かっこい カッコイ カッコよ クール スタイリッシュ おしゃれ オシャレ お洒落 都会的 洗練 cool stylish',
    '黒と銀、差し色に一色だけ|black and silver with one accent color', '片側だけを照らす、かたい光|hard light on one side only',
    ['ポケットに手を入れて、ゆっくり歩いてくる|walks up slowly with a hand in the pocket', 'えりを直して、横を向く|fixes the collar and turns to the side'],
    ['カメラの前で止まり、目だけを上げる|stops at the camera and raises only the eyes', '音に合わせて、するどく向きを変える|snaps around on the beat'],
    ['表情はほとんど変えない|keeps the face nearly unchanged', '止まるときは、ぴたりと止まる|stops dead when stopping'],
    ['金属の面を、光が一筋すべる|a line of light slides over polished metal'],
    '自分の歩き方を決めている人'),
  mood('dark', '暗さ', 'dark and ominous', 'ダーク 闇 暗い 暗く 不気味 怖 こわい ホラー 病み 毒 退廃 ゴシック 狂気 呪 残酷 dark horror',
    '黒と深い赤|black and deep red', '下からの弱い光、大きな影|weak light from below, large shadows',
    ['暗がりから、半分だけ顔を出す|shows only half the face from the dark', '背を向けたまま、動きを止める|freezes with the back turned'],
    ['ふり返って、強い光に顔をさらす|turns and hard light hits the face', '自分の影より少しおくれて、動きだす|starts to move a beat later than the shadow'],
    ['まばたきをしないで、少し笑う|smiles slightly without blinking', '首をゆっくりかたむける|slowly tilts the head'],
    ['廊下の奥の灯りが、ひとつずつ消える|lights at the end of the hall go out one by one'],
    '明るい歌では、片づかない夜がある人'),
  mood('angry', '怒り', 'furious and sharp', '怒り 怒 ムカつ むかつ 憎 恨 許せな 反抗 反骨 キレる 苛烈 angry rage',
    '赤と、冷たい白|red and a cold white', '点滅する強い光、つぶれた黒|hard flashing light and crushed blacks',
    ['ゆっくり立ち上がり、正面をにらむ|rises slowly and glares straight ahead', '歯をくいしばって、下を向く|clenches the jaw and looks down'],
    ['丸めた紙を、力いっぱい投げ捨てる|hurls away a crumpled sheet of paper', 'カメラへ向かって、まっすぐつめよる|walks right up to the camera'],
    ['声を出す前に、一度笑う|laughs once before speaking out', 'こぶしが小さくふるえる|the fist trembles slightly'],
    ['床のかけらが、足音に合わせてふるえる|shards on the floor tremble with each step'],
    'いい子でいるのを、やめたい人'),
  mood('jealous', '嫉妬', 'jealous and obsessive', '嫉妬 ジェラシー やきもち 独占 執着 束縛 未練 重い愛 ヤンデレ jealous',
    '深い緑と、紫|deep green and violet', '鏡にはね返った、ゆがんだ光|warped light thrown back by a mirror',
    ['すき間から、じっと向こうを見ている|watches the other side through a gap', '同じ物を、何度も並べ直す|keeps rearranging the same object'],
    ['笑った顔を、すっと真顔にもどす|smiles, then lets the smile vanish at once', 'つかんだ物を、はなさない|refuses to let go of what is held'],
    ['笑ったまま、目だけが動かない|smiles while the eyes stay still', '指先に、少しずつ力が入る|the fingertips slowly tighten'],
    ['二つ並んだグラスの、片方がたおれている|one of two glasses has fallen over'],
    '好きすぎて、苦しくなったことがある人'),
  mood('revenge', '復讐心', 'cold and vengeful', '復讐 リベンジ 仕返し ざまぁ 逆襲 下剋上 見返して 見返す revenge',
    '黒と、一点の赤|black with a single point of red', '横からの冷たい光、片目は影|cold side light, one eye in shadow',
    ['手袋をはめて、静かに立ち上がる|pulls on gloves and quietly stands', '名前のリストから、目を上げる|looks up from a list'],
    ['閉まる扉の前で、ふり返って笑う|turns and smiles before the closing door', '逆光の中を、ゆっくり歩いてくる|walks slowly out of the backlight'],
    ['声を荒げず、目だけで見せる|no raised voice, only the eyes', '動きは最小限、正確に|minimal, exact movements'],
    ['倒れたチェスの駒が、盤の上で止まる|a fallen chess piece comes to rest on the board'],
    '悔しさを、力に変えたい人'),
  mood('emo', 'エモさ', 'raw and emotional', 'エモい エモく エモーショナル 感動 胸が熱 胸に響 青春 emotional emo',
    '夕焼けのオレンジと、青い影|sunset orange with blue shadows', '低い夕日の逆光、レンズに入る光|low sunset backlight flaring into the lens',
    ['屋根のない場所で、空を見て立つ|stands under the open sky, looking up', '仲間の背中を、少し後ろから見る|watches a friend’s back from a little behind'],
    ['息が切れるまで走って、笑いだす|runs until out of breath and starts laughing', '空に向かって、思いきり声を出す|lets the voice go at the sky'],
    ['笑っているのに、目もとは真剣|smiling, but the eyes are serious', '髪が風で乱れたまま、直さない|leaves the wind-blown hair as it is'],
    ['校舎の窓が、いっせいに夕日で光る|every window of the building flares with the sunset'],
    'あの夏に、置いてきたものがある人'),
  mood('epic', '壮大さ', 'grand and epic', '壮大 雄大 荘厳 神聖 スケール 圧倒 ドラマチック 劇的 オーケストラ シンフォ 英雄的 epic',
    '金色と、深い青|gold and deep blue', '雲の切れ間からの、大きな光の柱|great shafts of light through the clouds',
    ['広い景色の中に、小さく立っている|stands tiny in a vast landscape', '風の中で、ゆっくり前へ進む|moves slowly forward in the wind'],
    ['光の柱の中へ、歩み出る|walks out into a shaft of light', '両腕を広げ、空を仰ぐ|spreads both arms and looks to the sky'],
    ['動きはゆっくり、大きく|slow, large movements', '視線は遠く、水平線の先へ|the gaze goes far, past the horizon'],
    ['大きな雲が割れて、光が地面に届く|a great cloud splits and light reaches the ground'],
    '大きな景色の前で、息をのみたい人'),
  mood('dreamy', '幻想', 'dreamy and ethereal', '幻想 夢のよう ファンタジ 神秘 不思議 浮遊感 ふわっと 透明感 透明 ミステリアス 謎めい 謎 dreamy mystic',
    'うすい紫と、水色の光|pale violet and light aqua', '霧の中に広がる、やわらかい光|soft light spreading through mist',
    ['宙に浮いた光の粒に、指を近づける|brings a finger close to a floating mote of light', '足音のない床を、ゆっくり歩く|walks slowly over a silent floor'],
    ['足を地面からはなし、光の中に浮かぶ|leaves the ground and floats in the light', '光の粒に囲まれて、ゆっくり目を開ける|slowly opens the eyes, circled by motes of light'],
    ['夢の中のように、反応が半拍おくれる|reacts half a beat late, as in a dream', '目を細めて、光を見る|narrows the eyes at the light'],
    ['光の粒が、ゆっくり上へのぼっていく|motes of light rise slowly upward'],
    '少しのあいだ、別の世界に行きたい人'),
  mood('sexy', '色っぽさ', 'sultry and slow-burning', 'セクシー 色っぽ 妖艶 官能 大人っぽ アダルト 艶 ムーディ 誘惑 sexy sultry',
    'ワインの赤と、金色|wine red and gold', '低い位置の暖かい光、深い影|warm light from low down, deep shadows',
    ['グラスの向こうから、目だけを向ける|looks over the glass with only the eyes', '髪を片側に寄せて、横を向く|sweeps the hair to one side and turns away'],
    ['ゆっくり歩いて、光と影を交互に抜ける|walks slowly through bands of light and shadow', '肩越しに、ふり返る|looks back over the shoulder'],
    ['動きは遅く、止まる前に余韻を残す|slow movements that trail off before stopping', '目を伏せてから、上げる|lowers the eyes, then raises them'],
    ['赤い布の上を、光がゆっくりすべる|light slides slowly over red fabric'],
    '夜の時間を、ゆっくり楽しみたい人'),
  mood('comic', 'おかしさ', 'comic and absurd', 'コミカル 爆笑 笑える ギャグ ユーモア おもしろ 面白 コメディ ふざけ シュール ネタ くだらな 変な funny comedy',
    '原色の赤・青・黄|primary red, blue and yellow', '影をつけない、平らで明るい光|flat, bright light without shadows',
    ['真顔のまま、変なことを続ける|keeps doing something odd with a straight face', '大げさに驚いて、のけぞる|reacts with an exaggerated lean back'],
    ['キメ顔で止まった直後に、つまずく|strikes a cool pose, then trips', '大まじめに、全力の決めポーズをする|holds a full-power pose in complete seriousness'],
    ['間を一拍あけてから、反応する|waits one beat before reacting', '表情を、急に変える|changes expression all at once'],
    ['倒れたいすが、一拍おいてもう一つ倒れる|one chair falls, and a beat later another falls'],
    '何も考えずに、笑いたい人'),
  mood('regret', '悔しさ', 'regretful and aching', '悔し くやし 後悔 悔い 未練がまし 罪悪感 罪 懺悔 regret',
    '青と、焼けたオレンジ|blue and burnt orange', '背中側からの光、顔は暗い|light from behind, the face kept dark',
    ['手のひらを見て、ゆっくり閉じる|looks at the palm and slowly closes it', '引き返しかけて、立ち止まる|starts to turn back and stops'],
    ['来た道を、全力でもどる|runs back the way with everything', 'もう届かない背中へ、手をのばす|reaches toward a back already out of reach'],
    ['くちびるを結んで、下を見る|presses the lips together and looks down', '息をはいてから、目を閉じる|exhales, then closes the eyes'],
    ['書きかけの紙が、床に落ちている|a half-written page lies on the floor'],
    'あの日に、もどれたらと思う人'),
  mood('thanks', '感謝', 'grateful and sincere', '感謝 ありがと ありがとう 恩返し 祝福 おめでと 祝う お祝い 祝い 祈り 平和 thanks grateful',
    '明るい金色と、白|bright gold and white', '全体に回った、やわらかい光|soft light all around',
    ['ていねいに、頭を下げる|bows with care', '受け取った花を、胸の前で見る|looks at a flower just received, held at the chest'],
    ['ふり返って、大きく手をふる|turns and waves widely', 'まっすぐ前を見て、笑う|looks straight ahead and smiles'],
    ['すぐに言葉にせず、一度うなずく|nods once before any words', '目を見て、ゆっくり笑う|meets the eyes and smiles slowly'],
    ['テーブルの花に、光が当たっている|light rests on the flowers on the table'],
    '伝えそびれた「ありがとう」がある人'),
]

const MOOD_BY_ID = new Map(MOODS.map((m) => [m.id, m]))
export function moodById(id: string): Mood | undefined {
  return MOOD_BY_ID.get(id)
}

/**
 * 打ち消しの言い回し。「元気がない」「明るくない」「落ち着かない」を、
 * 元の言葉のまま受け取ると正反対の画になるので、ここで見分ける。
 */
const NEGATION = /^(い|く|し|る|さ|げ|そう|的|さん)?(が|は|も|の|じゃ|では|で|に|と|を)?(出|なれ|か|め|め?られ|み)?(ない|なく|なか|ません|ぬ|ず(?!っと))/

export interface MoodHit {
  mood: Mood
  /** 根拠になった言葉 */
  word: string
  index: number
}

/** 文の中から感情を拾う。先に出てきたものほど強いとみなす */
export function findMoods(text: string): MoodHit[] {
  const source = String(text ?? '').normalize('NFKC').toLowerCase()
  const hits: MoodHit[] = []
  for (const m of MOODS) {
    let best: MoodHit | null = null
    for (const key of m.keys) {
      let at = source.indexOf(key.toLowerCase())
      while (at !== -1) {
        const after = source.slice(at + key.length, at + key.length + 8)
        // 「切ない」の「ない」は打ち消しではない。活用の残り（い・く）だけを外してから見る
        const negated = NEGATION.test(after)
        const target = negated ? (m.negated ? moodById(m.negated) : undefined) : m
        if (target && (!best || at < best.index)) {
          best = { mood: target, word: source.slice(at, at + key.length) + (negated ? 'ない' : ''), index: at }
        }
        at = source.indexOf(key.toLowerCase(), at + key.length)
      }
    }
    if (best) hits.push(best)
  }
  hits.sort((a, b) => a.index - b.index)
  const seen = new Set<string>()
  return hits.filter((h) => (seen.has(h.mood.id) ? false : (seen.add(h.mood.id), true)))
}
