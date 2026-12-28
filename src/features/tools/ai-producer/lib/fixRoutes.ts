import { SUNO_CREDITS, SUNO_MODELS } from '@/core/facts/suno'
import { SUNO_FEATURES, type FeaturePlans, type SunoFeatureId } from '@/core/facts/sunoFeatures'
import type { Cue } from './lyrics'
import { normalize, uniqueBy } from './read'
import type { SunoPlan } from './types'

/**
 * 困りごと → Suno のどの機能で直すか。
 *
 * ■ 並び順の意味
 * 「曲全体が変わる直し」から「細かい直し」の順。
 * 先に音程や音量を整えても、あとで曲を作り直すと、その手間が消えてしまうため。
 *
 * ■ 書き方の約束
 * - どれも「試す候補」。直るとは約束しない。
 * - できるだけ、いまの曲を残したまま直せる手を先に置く。
 * - プランによって使えない手は出さず、確かめられないものには、そう書く。
 */

export interface Attempt {
  title: string
  how: string[]
  /** 使う機能。無ければ、どのプランでもできる手（作り直しなど） */
  feature?: SunoFeatureId
  /** 曲を新しく作り直す手か（残したい所も変わりうるので、注意を添える） */
  remake?: boolean
  /** 歌なしの曲のときの手順。歌詞や見出しの話をしない */
  inst?: string[]
}

export interface Trouble {
  id: string
  label: string
  /** 自由に書いた文から、この困りごとを読み取るための言葉 */
  detect: RegExp
  /** 同じ文にこれがあれば、この困りごとではない（「短くしたい」を「短い」と読まない、など） */
  not?: RegExp
  title: string
  why: string
  attempts: Attempt[]
  /** 直ったかどうかの確かめ方 */
  check: string
  /** これから作る人が、先に手を打てること。無ければ「できてから直すもの」 */
  prevent?: string
  /** 歌なしの曲で、先に手を打てること。書いていなければ「歌なしの曲では要らない」と伝える */
  preventInst?: string
  cues?: Cue[]
  /** スタイル欄に足す英語（工房の元データの語） */
  style?: string[]
  exclude?: string[]
  variety?: 0 | 3
  wild?: boolean
}

export const TROUBLES: Trouble[] = [
  {
    id: 'not-as-prompted',
    label: 'スタイルどおりにならない',
    detect: /スタイル(どおり|通り)|(頼んだ|指定した|書いた)のに.{1,14}(に?なる|になって|にしか)|(指示|指定)(した)?(どおり|通り|とおり)に(ならない|なって(い)?ない|いかない)|(ジャンル|楽器|曲)が?.{0,4}と違う(曲|もの|ジャンル)|指定(した|と|どおり|通り).{0,12}(違|ならない|なって(い)?ない|効かない|無視|入らない|入って(い)?ない)|プロンプト(どおり|通り|が効|を無視|と違)|(思った|イメージ|想像|狙った?)(した)?(どおり|通り|とおり)|(思って(い)?た|思った|イメージ|想像して(い)?た|想像)の?と.{0,4}(違|ちが)/,
    not: /声|ボーカル|歌い方|雰囲気|曲調|アレンジ/,
    title: 'Variety を 0 にして、書いたとおりに作らせる',
    why: 'Variety が上がっていると、Suno がスタイル欄の言葉を書き換えて幅を出します。0 にすると、書いた言葉がそのまま使われます。',
    attempts: [
      {
        feature: 'variety', remake: true, title: 'Variety を 0 にして作る',
        how: ['作る画面の設定で、Variety を 0 にします。', '入ってほしくない音は、Exclude（入れない音を書く欄）に移します。', 'スタイル欄はそのままで、もう2曲だけ作ってください。'],
      },
      {
        remake: true, title: '大事な言葉を前に出す',
        how: ['ジャンル・雰囲気・声・テンポを、スタイル欄の最初の200字に入れます。', 'いまのプロンプトを上に入れてもらえれば、下の「スタイル欄」に、その順で並べ直します。'],
      },
    ],
    check: 'ジャンルと声の2つが、頭の30秒で合っているか',
    prevent: '最初の2曲は、Variety を 0 にして作ってください。書いた言葉がそのまま使われるので、何が効いたかが分かります。',
    preventInst: '最初の2曲は、Variety を 0 にして作ってください。書いた言葉がそのまま使われるので、何が効いたかが分かります。',
    variety: 0,
  },
  {
    id: 'vibe',
    label: 'メロディは好き、雰囲気が違う',
    detect: /(メロディ|曲)は.{0,6}(好き|いい|良い|気に入).{0,14}(雰囲気|アレンジ|伴奏|感じ|けど|が、)|(雰囲気|曲調)が.{0,8}(違|ちが|合わ|合って(い)?ない)|アレンジが.{0,6}(違|合わ|気に入ら|気に入って(い)?ない|いまいち)|(雰囲気|アレンジ|曲調)(を|だけ|だけを)(変え|かえ)たい/,
    not: /(雰囲気|曲調)が.{0,4}(毎回|急に)/,
    title: 'Cover で、メロディを残して雰囲気を変える',
    why: '最初から作り直すと、気に入っているメロディまで変わってしまうためです。',
    attempts: [
      {
        feature: 'cover', title: 'Cover を使う',
        how: ['曲の「…」メニューから、Remix → Cover を選びます。', 'スタイル欄を、変えたい雰囲気の言葉に替えて作ります。下に「スタイル欄」が出ていれば、それを使えます。', 'メロディが変わりすぎるときは、Max Mode（クレジットを多く使う、ていねいな設定）を試してください。'],
      },
      {
        remake: true, title: 'スタイルを直して作り直す',
        how: ['雰囲気の言葉を替えたスタイル欄（下に出ていれば、それ）を貼って、新しく2曲作ります。', '元の曲は消さずに残しておいてください。'],
      },
    ],
    check: '元の曲と続けて聴いて、サビのメロディが同じに聞こえるか',
    prevent: '雰囲気の言葉は2つまでにして、打ち消し合わない組にしてください。',
    preventInst: '雰囲気の言葉は2つまでにして、打ち消し合わない組にしてください。',
  },
  {
    id: 'samey',
    label: 'どれも似た曲になる',
    detect: /似(た|て|る|たり)|同じ曲ばかり|代わり映え|かわりばえ|ワンパターン|マンネリ|いつも同じ|同じような/,
    title: 'Variety を上げて、違う曲を出す',
    why: '同じスタイルと同じ設定のままでは、似た曲が続きやすいためです。',
    attempts: [
      {
        feature: 'variety', remake: true, title: 'Variety を上げる',
        how: ['Variety を 3 に上げて、2曲作ります。', '気に入ったら、次は 1 に戻して、その方向で詰めます。'],
      },
      {
        feature: 'wild', remake: true, title: `${SUNO_MODELS.latestWild} に替える`,
        how: [`モデルを ${SUNO_MODELS.latestWild} に替えます。作るたびのメロディの違いが大きい版です。`, 'スタイル欄は変えずに、版だけを替えて比べてください。'],
      },
      {
        remake: true, title: '楽器か年代を1つだけ替える',
        how: ['スタイル欄の楽器を1つ、いつもと違うものに替えます。', '一度に全部を変えると、何が効いたか分からなくなります。'],
      },
    ],
    check: '前の曲と続けて聴いて、サビの形が違うか',
    prevent: 'Variety を 2〜3 に上げて作り、いちばん違う1曲を選んでから、1 に戻して詰めてください。',
    preventInst: 'Variety を 2〜3 に上げて作り、いちばん違う1曲を選んでから、1 に戻して詰めてください。',
    variety: 3, wild: true,
  },
  {
    id: 'weak-chorus',
    label: 'サビが地味',
    detect: /サビ.{0,12}(地味|弱|盛り上が(ら|り(に|が)?(欠|足|ない|弱))|目立た|物足り|もの足り|印象|薄|パッとし|ぱっとし|迫力|インパクト|平坦|普通|しょぼ|ショボ|埋もれ|開け(ない|て(い)?ない)|(差|違い)が(ない|無|少な|弱|分から|わから))|サビに入っても.{0,4}(何も|あまり)?.{0,2}変わら|サビ.{0,6}(ひと押し|もう一歩|足りな)|サビ(な|だ)のに.{0,6}(静か|暗|小さ)|盛り上がら|盛り上がりに欠|盛り上がりが(ない|無|足り|弱|欠)|盛り上がり(を|が)感じ(ない|られない)|盛り上が.{0,10}(しょぼ|ショボ|地味|弱い)/,
    title: 'サビの手前を静かにして、サビとの差を作る',
    why: 'サビだけを強くするより、直前を引いたほうが、差がはっきりします。',
    attempts: [
      {
        feature: 'extend', title: 'サビの手前から作り直す',
        inst: ['曲の「…」メニューから Extend を選び、つなぐ位置を、いちばん盛り上がる所の少し手前に合わせます。', 'スタイル欄に breakdown before the climax（山場の前で音を減らす）を足して作ります。', 'つないだ所から後ろが新しくなります。前は変わりません。'],
        how: ['曲の「…」メニューから Extend を選び、つなぐ位置をサビの2行くらい手前に合わせます。', '続きの歌詞を入れ、サビ手前の2行の上に [Pre-Chorus | Breakdown]（ここで音を減らす）、サビの上に [Chorus] と書きます。', 'つないだ所から後ろが新しくなります。前は変わりません。'],
      },
      {
        remake: true, title: '山場の前を静かにして作り直す',
        inst: ['スタイル欄に breakdown before the climax（山場の前で音を減らす）を足します。', '2曲だけ作って、山場に入る瞬間を聴き比べます。'],
        how: ['下の「歌詞欄」に、見出しに書く指示を用意しました。歌詞の見出しと入れ替えます。', '2曲だけ作って比べます。スタイル欄まで替えるのは、それでも足りないときにします。'],
      },
    ],
    check: 'サビに入った瞬間に、音が増えた・広がったと感じるか',
    prevent: 'サビの手前を静かにする指示を、歌詞の見出しに先に入れておきます。下の「歌詞欄」に用意しました。',
    preventInst: '山場の手前で、主役の楽器だけになる所を作ります。スタイル欄に breakdown before the climax（山場の前で音を減らす）を足して試してください。',
    cues: [
      { kind: 'pre', where: 'all', add: 'Breakdown', why: 'サビの手前で音を減らす' },
    ],
    style: ['quiet verses building to explosive chorus'],
  },
  {
    id: 'monotone',
    label: '展開が単調',
    detect: /単調|だらだら|ダラダラ|展開が(ない|無い|少な|弱)|変化が(ない|無い|少な|乏し)|飽き|だれる|ダレる|中だるみ|メリハリ|めりはり|抑揚|一本調子|起伏|のっぺり|ずっと同じ|(全体|曲|ずっと).{0,4}(平坦|平ら)|1番と2番.{0,6}同じ/,
    title: '1か所だけ、はっきり変わる所を作る',
    why: '同じ音の重なりが続くと、よい曲でも途中で飽きられやすいためです。',
    attempts: [
      {
        feature: 'extend', title: '2番のサビのあとから作り直す',
        inst: ['Extend のつなぐ位置を、同じ感じが続いて飽きてくる所に合わせます。', 'スタイル欄を、主役の楽器を1つだけ残した静かな内容（例：solo piano）にして、短い静かな部分を作ります。', '気に入ったら、その続きを、もう一度 Extend で元のスタイルに戻します。'],
        how: ['Extend のつなぐ位置を、2番のサビの終わりに合わせます。', '続きの歌詞の頭に [Bridge | Breakdown] と書き、短い静かな部分を作ります。'],
      },
      {
        remake: true, title: '変わる所を1つ足して作り直す',
        inst: ['スタイル欄に stripped-down middle section（真ん中で音を減らす）を足します。', '足すのは1つだけにすると、効いたかどうかが分かります。'],
        how: ['下の「歌詞欄」に、見出しに書く指示を用意しました。歌詞の見出しと入れ替えます。', '指示は1曲に2つまでにすると、効いたかどうかが分かります。'],
      },
    ],
    check: '目を閉じて聴いて、「変わった」と分かる所が1つあるか',
    prevent: '2番のサビのあとに、静かな部分を1つ入れておきます。下の「歌詞欄」に用意しました。',
    preventInst: '途中で一度、主役の楽器だけになる所を作ります。スタイル欄に stripped-down middle section（真ん中で音を減らす）を足して試してください。',
    cues: [
      { kind: 'bridge', where: 'first', add: 'Breakdown', why: '途中で一度、静かにする' },
      { kind: 'chorus', where: 'last', add: 'Key Change', why: '最後のサビで音の高さを上げる' },
    ],
  },
  {
    id: 'second-half',
    label: '後半だけ気に入らない',
    detect: /後半|後ろの(ほう|方)|[23二三]番に(入って|なって|なると)|[23二三]番(から|が|だけ)|途中から|途中で.{0,3}(声|歌手|テンポ|雰囲気|曲調).{0,4}(変わ|変になる)|(最後|終わり)の(ほう|方)/,
    not: /1番と2番|歌詞.{0,10}(変え|直|差し替)/,
    title: '気に入らない所の手前から、つなぎ直す',
    why: '前半が気に入っているなら、残したまま後ろだけを新しくできるためです。',
    attempts: [
      {
        feature: 'extend', title: 'Extend でつなぎ直す',
        how: ['曲の「…」メニューから Extend を選びます。', 'つなぐ位置を、気に入らない所の少し手前（歌の切れ目）に合わせます。', '残りの歌詞だけを入れて作り、よいほうを選んでつなげます。'],
        inst: ['曲の「…」メニューから Extend を選びます。', 'つなぐ位置を、気に入らない所の少し手前（メロディの切れ目）に合わせます。', 'スタイル欄は変えずに作り、よいほうを選んでつなげます。'],
      },
      {
        remake: true, title: '見出しを整えて作り直す',
        how: ['後半の歌詞にも [Verse 2] [Chorus] の見出しがあるかを確かめます。', '見出しをそろえてから、2曲作ります。'],
        inst: ['スタイル欄に consistent arrangement throughout（最後まで同じ編成で）を足します。', '2曲だけ作って、後半どうしを聴き比べます。'],
      },
    ],
    check: 'つなぎ目の前後10秒を聴いて、音量や声が急に変わらないか',
    prevent: '後半の歌詞にも、[Verse 2] や [Chorus] の見出しを必ず付けておいてください。',
    preventInst: '後半で変えたいことがあれば、曲ができてから Extend（途中から作り直す機能）で足すつもりで、まず前半だけで選んでください。',
  },
  {
    id: 'too-short',
    label: '短い・途中で終わる',
    detect: /短(い|すぎ|くて|くな)|途中で.{0,6}(終わ|切れ)|尺が(足り|短)|最後まで(歌(わない|って(くれ)?ない)|行かない|いかない)|もっと長く|長くしたい|伸ばしたい|[0-9]+(分|秒)(半)?(しか(ない|無|な)|で終わって)|長さが足り/,
    not: /短(く|め).{0,4}(したい|して|する|できる)|イントロ|前奏|間奏|アウトロ|行が短/,
    title: '終わりの手前から、続きを足す',
    why: '最初から作り直さなくても、続きだけを足せるためです。',
    attempts: [
      {
        feature: 'extend', title: 'Extend で続きを足す',
        how: ['Extend のつなぐ位置を、終わりに向かう前の歌の切れ目に合わせます。', 'まだ歌っていない歌詞だけを入れます。', '最後に [Outro] と書いて、終わる場所を伝えます。'],
        inst: ['Extend のつなぐ位置を、終わりに向かう前のメロディの切れ目に合わせます。', 'スタイル欄は変えずに作り、元の曲と自然につながるほうを選びます。'],
      },
      {
        remake: true, title: '歌詞の量を足して作り直す',
        how: ['2番か、間に入る短い部分（[Bridge]）の歌詞を足します。', '最後の行のあとに [Outro] と書いて、2曲作ります。'],
        inst: ['作る画面で長さを選べるときは、ほしい長さに合わせます。', 'スタイル欄は変えずに、2曲作ります。'],
      },
    ],
    check: '曲が自然に終わっているか（歌詞があるなら、最後の行まで歌っているか）',
    prevent: '長さの分だけ歌詞を用意し、最後の行のあとに [Outro] と書いておいてください。',
    preventInst: 'ほしい長さを「くわしく伝える」に書いておいてください。足りなければ、曲ができてから Extend（続きを足す機能）で伸ばします。',
  },
  {
    id: 'long-intro',
    label: 'イントロが長い',
    detect: /(イントロ|前奏).{0,8}(長|なが[いくす]|短く|縮め|切りたい|カット|いらない|要らない)|歌い出し.{0,6}(遅|おそ|長|なが[いくす])|なかなか(歌が|始まら)|(イントロ|前奏)だけで[0-9]+秒|(最初|出だし)の.{0,10}(部分|所)が長|歌(が|に)?(始まる|入る|歌い出す)まで.{0,6}(長|なが[いくす]|遅|かか)/,
    title: '長いイントロは、切るか作り直すかを決める',
    why: '曲の中身が気に入っているなら、頭を切るだけで済むためです。',
    attempts: [
      {
        feature: 'studio', title: 'Studio で頭を切る',
        how: ['Studio で曲を開き、イントロの要らない小節を切ります。', '切った所に、短いフェードイン（だんだん大きくする）を付けます。'],
      },
      {
        title: '手元の編集アプリで頭を切る',
        how: ['動画や音の編集アプリで、歌い出しの4小節か2小節前から始めます。', '小節の頭で切ると、つながりが自然です。'],
      },
      {
        remake: true, title: '歌い出しを先頭に書いて作り直す',
        how: ['歌詞の先頭の [Intro] を消し、1行目を [Verse 1] か [Chorus] にします。', 'スタイル欄は変えずに、2曲作ります。'],
      },
    ],
    check: '再生してから、何秒で歌が始まるか',
    prevent: '歌詞の先頭には [Intro] を書かず、[Verse 1] か [Chorus] から始めてください。',
    preventInst: 'スタイル欄に starts immediately with the main theme（すぐに主役のメロディから始まる）を足して試してください。',
  },
  {
    id: 'ending',
    label: '終わり方が不自然',
    detect: /終わり方|(曲|歌)の?終わりが|(プツ|ぷつ|ブツ|ぶつ)[んッっリり]*と?.{0,2}終|(最後|終わり)が中途半端|きれいに終わら(ない|ず)|終わった(感じ|気)がし(ない|ません)|急に(終わ|切れ)|ぶつ切り|ブツ切り|唐突に終|(最後|終わり|ラスト|エンディング|アウトロ)(が|は|の(部分|所|ところ)|で)?.{0,4}(プツ|ぷつ|ブツ|ぶつ|切れ|途切れ|唐突|不自然|変|終わらない|急に終)/,
    not: /途中で|(最後|ラスト)のサビ/,
    title: '最後の歌のあとから、終わりだけを作り直す',
    why: '終わりは短いので、曲の大部分を残したまま直せるためです。',
    attempts: [
      {
        feature: 'extend', title: 'Extend で終わりを作る',
        how: ['Extend のつなぐ位置を、最後の歌の終わりに合わせます。', '歌詞の欄に [Outro] だけを入れて作ります。'],
        inst: ['Extend のつなぐ位置を、最後のメロディの終わりに合わせます。', 'スタイル欄に gentle outro（静かに終わる）を足して作ります。'],
      },
      {
        title: 'フェードアウトで終える',
        how: ['手元の編集アプリで、最後の5〜8秒をだんだん小さくします。', '最後のくり返しの途中から小さくすると、切れた感じが出にくくなります。'],
      },
    ],
    check: '最後の音のあとに、「終わった」と感じる間があるか',
    prevent: '歌詞の最後に [Outro] を書いて、終わる場所を伝えておいてください。',
    preventInst: '終わりは、曲ができてからフェードアウト（だんだん小さくする）でも整えられます。先に準備しなくても大丈夫です。',
  },
  {
    id: 'misread',
    label: '歌詞を読み違える',
    detect: /読み(が)?(違|間違|まちが|方が)|漢字.{0,8}(読|違)|発音が.{0,4}(違|変|おかし|悪|不自然)|誤読|[「『"“].{1,20}[」』"”](が|を|は|って).{0,3}[「『"“].{1,20}[」』"”].{0,4}(歌|読|聞こえ|聴こえ|発音|な(る|っ))|[ぁ-んァ-ヶ一-龠](が|を)[ぁ-んァ-ヶ一-龠]{1,10}(と|って)(歌われ|読まれ|歌う|読む|歌って|読んで|発音)|歌詞(と|が)(違|ちが).{0,8}(歌|聞|聴)/,
    title: '読み違えた所だけを、ひらがなにして直す',
    why: '漢字の読みは、同じ字でも何通りもあります。読みのとおりに書けば、迷わせずに済みます。',
    attempts: [
      {
        feature: 'editLyrics', title: 'Edit Lyrics で直す',
        how: ['曲の「…」メニューから、Edit → Edit Lyrics を選びます（Web だけ）。', '読み違えた言葉だけを、ひらがなに書き替えます。ほかの行は触りません。', '2曲できるので、伴奏が変わっていないほうを選びます。'],
      },
      {
        remake: true, title: '歌詞をひらがなに直して作り直す',
        how: ['読み違えた言葉と、読みが2つ以上ある漢字を、ひらがなにします。', 'スタイル欄は変えずに、2曲作ります。'],
      },
    ],
    check: '直した行だけでなく、ほかの行も歌詞を見ながら1回聴く',
    prevent: '「今日（きょう／こんにち）」のように読みが2つある漢字は、先にひらがなにしておいてください。歌詞レビューで、読みと拍の数を確かめられます。',
  },
  {
    id: 'lyric-part',
    label: '歌詞の一部を変えたい',
    detect: /歌詞.{0,10}(変え|直し|直す|差し替|書き(換|替|直)|一部)/,
    not: /変え(ずに|たくない|ない)|読み/,
    title: '曲を残したまま、歌詞だけを差し替える',
    why: '歌詞を直すためだけに作り直すと、メロディも声も変わってしまうためです。',
    attempts: [
      {
        feature: 'editLyrics', title: 'Edit Lyrics で直す',
        how: ['曲の「…」メニューから、Edit → Edit Lyrics を選びます（Web だけ）。', '前の歌詞と文字の数をそろえて書き替えると、メロディに乗りやすくなります。', '2曲できるので、ほかの所が変わっていないほうを選びます。'],
      },
      {
        feature: 'extend', title: '変えたい行の手前からつなぎ直す',
        how: ['Extend のつなぐ位置を、変えたい行の手前に合わせます。', '新しい歌詞を、そこから最後まで入れます。'],
      },
      {
        remake: true, title: '直した歌詞で作り直す',
        how: ['歌詞を直して、同じスタイル欄で2曲作ります。', '元の曲は残しておいてください。'],
      },
    ],
    check: '直した行の前後で、メロディが不自然に詰まっていないか',
    prevent: '歌詞の迷っている行は、作る前に決めておいてください。文字の数が変わると、メロディも変わります。',
  },
  {
    id: 'voice-wrong',
    label: '声がイメージと違う',
    detect: /(声|ボーカル|歌い方).{0,8}(イメージ|想像|思って(い)?た|思った|狙い).{0,6}(違|ちが)|(声|ボーカル|歌い方)(が|は)[^、]{0,4}(合わない|合って(い)?ない|幼い|幼く|子どもっぽ|子供っぽ|こどもっぽ|老け|違う$|ちがう$|違います$)|(男|女)(性|の人)?の?(声|ボーカル)に(なる|なって|なった)|(子ども|子供|こども|おじさん|おばさん|機械|ロボット)(みたい|のよう)な(声|歌い方)|もっと.{1,8}(声|歌い方)(が|で|に)|声が.{0,3}(高|低|太|細)(すぎ|い$)/,
    not: /毎回|曲ごと|作るたび|前の曲/,
    title: 'Cover で、メロディを残して声を変える',
    why: 'メロディが気に入っているなら、最初から作り直すより、残せるものが多いためです。',
    attempts: [
      {
        feature: 'cover', title: 'Cover で声を変える',
        how: ['曲の「…」メニューから、Remix → Cover を選びます。', 'スタイル欄の声の言葉を、「female vocals」のような性別と、声の感じ（breathy＝息多め、husky＝ハスキー など）の2つに書き替えます。', 'Advanced Options の Vocal Gender（男女の選択）も合わせて、2曲作ります。'],
      },
      {
        remake: true, title: '声の指定を直して作り直す',
        how: ['スタイル欄の声の言葉を、性別と声の感じの2つにして、前のほうに置きます（いまの Sunoプロンプトを上に貼って、「くわしく伝える」で声を選ぶと、入れ替えたものを用意します）。', '同じ歌詞で2曲作り、声だけを聴き比べます。'],
      },
    ],
    check: '歌い出しの10秒を聴いて、思い浮かべていた人の声に近いか',
    prevent: '声は、性別と声の感じの2つを、はじめから決めておいてください。「くわしく伝える」で選ぶと、スタイル欄に入ります。',
  },
  {
    id: 'voice-changes',
    label: '声が毎回変わる',
    detect: /(声|ボーカル|歌手|歌い手).{0,10}(毎回|曲ごと|曲によって|作るたび|作る度|生成するたび|安定し|バラバラ|ばらばら)|(毎回|曲ごと|曲によって|作るたび|作る度|生成するたび|前の曲と).{0,12}(声|ボーカル|歌手|歌い手)|同じ(人の)?(声|歌手)|同じ人に歌|毎回(別|違う|ちがう)の?人/,
    title: '気に入った声を保存して、次の曲でも使う',
    why: '言葉だけで声を決めると、作るたびに違う人が歌うことがあるためです。',
    attempts: [
      {
        feature: 'personas', title: 'Style Personas を使う',
        how: ['いちばん声が気に入っている曲を1つ選びます。', '作る画面の Voices の中にある Style Personas で、その曲を元に登録します。', '次からは、それを選んで作ります。'],
      },
      {
        remake: true, title: '声の言葉を具体的にする',
        how: ['「female vocals」だけでなく、声の感じも1つ添えます（上の「くわしく伝える」で選べます）。', 'Advanced Options の Vocal Gender（男女の選択）も合わせます。'],
      },
    ],
    check: '2曲を続けて聴いて、同じ人が歌っているように聞こえるか',
    prevent: '声は「女性・ハスキー」のように2つの言葉で決めて、毎回同じ言葉を使ってください。',
  },
  {
    id: 'muffled',
    label: '音がこもる',
    detect: /こも(る|り|っ(?!てな|ていな))|もこもこ|モコモコ|もわもわ|もわっ|くぐも|抜けが(悪|ない)|音質.{0,3}(悪|低|よくない|良くない|いまいち|イマイチ|気にな)|音が.{0,3}(悪|遠|よくない|良くない|ぼやけ|ぼんやり|くもって|クリア(じゃ|では)ない)/,
    title: 'Remaster で、曲はそのまま、音だけを作り直す',
    why: 'こもった音は v6 で不満が多かった点で、v6.1 で改善したと Suno が説明しています。',
    attempts: [
      {
        feature: 'v61', title: `${SUNO_MODELS.latest} で Remaster する`,
        how: ['曲の「…」メニューから Remaster を選びます。', `モデルを ${SUNO_MODELS.latest} に、変化の強さを Subtle（いちばん控えめ）にします。`, '足りなければ Normal、High の順に上げます。上げるほど、声や演奏も変わります。'],
      },
      {
        feature: 'remaster', title: 'Remaster を控えめにかける',
        how: ['曲の「…」メニューから Remaster を選びます。', '変化の強さは Subtle（いちばん控えめ）から試します。'],
      },
      {
        remake: true, title: 'こもりにくい言葉に替えて作り直す',
        how: ['スタイル欄に polished radio-ready production（つやのある、はっきりした仕上がり）を足します。', 'Exclude に muddy mix（こもった音）を入れます。'],
      },
    ],
    check: 'イヤホンとスマホのスピーカーの両方で聴いて、歌詞が聞き取れるか',
    prevent: `有料プランなら、はじめから ${SUNO_MODELS.latest} を選んでください。こもりを改善したと説明されている版です。`,
    preventInst: `有料プランなら、はじめから ${SUNO_MODELS.latest} を選んでください。こもりを改善したと説明されている版です。`,
    style: ['polished radio-ready production'], exclude: ['muddy mix'],
  },
  {
    id: 'balance',
    label: '楽器が大きい・歌が聞こえにくい',
    detect: /(楽器|伴奏|ギター|ドラム|ベース|シンセ|ピアノ|ストリングス|シンバル|ハイハット|キック|太鼓|コーラス|オケ).{0,10}(大き|うるさ|邪魔|じゃま|目立|強すぎ|主張|前に出|出すぎ|やかまし|小さ|聞こえな|聴こえな|(なし|無し)に(したい|して)|消したい|なくしたい|外したい|抜きたい|いらない|要らない)|(歌|声|ボーカル|歌詞).{0,10}(小さ|埋も|聞こえ(に|な|づ|ず)|聴こえ(に|な|づ|ず)|引っ込|かき消|負けて|(聞|聴)き(取れ(な|ず)|取り(に|づ)|とれ(な|ず)|とり(に|づ)))|何を?(歌って|言って)(い)?るか.{0,3}(分から|わから|聞き取)|音量.{0,6}(バランス|釣り合い)/,
    title: '曲を音ごとに分けて、大きさをそろえる',
    why: '作り直さずに、うるさい楽器だけを下げられるためです。',
    attempts: [
      {
        feature: 'stems', title: '12の音に分けて調整する',
        how: ['曲の「…」メニューから Get Stems を選び、Auto Split で分けます。', `${SUNO_CREDITS.stems12} クレジットかかります。歌と伴奏の2つでよければ、${SUNO_CREDITS.stems2} クレジットの分け方もあります。`, '編集アプリか Studio に並べて、じゃまな楽器だけを少し下げます。'],
      },
      {
        feature: 'remaster', title: 'Remaster を控えめにかける',
        how: ['曲の「…」メニューから Remaster を選び、Subtle にします。', '楽器と歌の釣り合いを整える使い方も、公式の説明にあります。'],
      },
      {
        remake: true, title: 'じゃまな楽器を Exclude に入れて作り直す',
        how: ['いちばんじゃまな楽器を1つだけ、Exclude（入れない音を書く欄）に英語で入れます。', 'スタイル欄からも、その楽器を消します。'],
      },
    ],
    check: '小さい音で流して、歌詞が聞き取れるか',
    prevent: '主役の楽器は2つまでにしてください。多いほど、歌とぶつかりやすくなります。',
    preventInst: '主役の楽器は2つまでにしてください。多いほど、どれが主役か分かりにくくなります。',
  },
  {
    id: 'pitch',
    label: '音程が気になる',
    detect: /音程|音痴|オンチ|ピッチ|音(が|を).{0,3}(外|はず)[しすれさ]|フラットし|調子が?(外れ|はずれ)|歌が下手|半音.{0,4}(ずれ|ズレ|違)/,
    title: '外れた所の手前から、つなぎ直す',
    why: '合っている所を残したまま、外れた所から後ろだけを新しくできるためです。ほかに直したい所があるなら、そちらを先にしてください。作り直すと、直した音程も消えてしまいます。',
    attempts: [
      {
        feature: 'extend', title: '外れた所の手前からつなぎ直す',
        how: ['曲の「…」メニューから Extend を選び、つなぐ位置を、音が外れる所の手前に合わせます。', '残りの歌詞を入れて作り、よいほうを選びます。'],
      },
      {
        feature: 'vocalTune', title: 'Studio の Vocal Tune で直す',
        how: ['Studio で、歌のトラックに Vocal Tune（歌の音程を直す機能）を使います。', '音程を直す速さ（retune time）を変えられます。機械のような声に聞こえるときは、耳で聴きながら少しずつ動かしてください。', '公式の説明では、録音した歌や、取り込んだ歌が対象です。Suno が歌った声にどこまで効くかは、書かれていません（未確認）。'],
      },
      {
        remake: true, title: '同じ設定でもう2曲作る',
        how: ['同じ歌詞とスタイル欄で、2曲作ります。', '高すぎて外れているようなら、歌詞の言葉を少し減らします。'],
      },
    ],
    check: '伴奏と合わせて聴いて、気になるか（歌だけで聴くと、小さなずれも目立ちます）',
  },
]

export function troubleById(id: string): Trouble | undefined {
  return TROUBLES.find((t) => t.id === id)
}

/** ほめている所。「気に入っていない」「好きになれない」は、ほめていない */
const PRAISE = /悪くない|気にならない|問題(は)?ない|大丈夫|好き|気に入って|いい感じ|(は|も|が)(いい|良い|よい|最高|完璧)(です|ね|の|ん)*$/
const NOT_PRAISE = /もっと|ほうが(いい|良い)|気に入って(い)?(ない|ません)|好き(じゃ|では|に)な|いい感じ(じゃ|では|に)(な|し)/

/** 「ドラムをなしにしたい」のように、外したいとはっきり書いた所 */
const WISH_AWAY = /(なし|無し)に(したい|して)|(外|消|なく|無く)したい|抜きたい|いらない|要らない|入れたくない|使いたくない|入れないで/

/** 前置きだけの一節（「イヤホンで聴くと」「曲が長いので」）。これだけでは、気になることとして数えない */
const LEAD_IN = /(と|ので|から|て|で|ば|が|は|に|も|を|の|たら|とき|時)$/

export interface NoteRead {
  ids: string[]
  /** 外したいと書かれた所（Exclude の材料にする） */
  wishes: string[]
  /** 困りごととして読み取れなかった所。黙って捨てず、画面で知らせる */
  unread: string[]
}

/**
 * 「気になること」の文を読む。
 * 文ごと・一節ごとに見て、読めた所と読めなかった所を分ける。
 * 1つ読めたからといって、残りを無かったことにしない。
 */
export function readNote(text: string): NoteRead {
  const ids = new Set<string>()
  const wishes: string[] = []
  const unread: string[] = []
  const idsIn = (raw: string) => {
    const t = normalize(raw)
    return TROUBLES.filter((x) => x.detect.test(t) && !x.not?.test(t)).map((x) => x.id)
  }
  const praise = (raw: string) => PRAISE.test(normalize(raw).trim()) && !NOT_PRAISE.test(normalize(raw))

  for (const sentence of text.split(/[。\n!！?？]+/).map((s) => s.trim().replace(/^(あと|それと|それから|また|そして)[、,]?\s*(?!で)/, '')).filter(Boolean)) {
    // 「メロディは好きだけど、アレンジが合わない」は、文のまるごとで1つの困りごと
    const whole = idsIn(sentence)
    const wholeOnly = whole.filter((id) => id === 'vibe')
    const clauses = sentence.split(/[、,，]|けれども?|けど|だけど|のに/).map((c) => c.trim()).filter(Boolean)
    const found = clauses.map((c) => (praise(c) ? [] : idsIn(c)))
    // 読点をまたいだ書き方（「声が、毎回変わる」）は、文のまるごとで読み直す
    const spanning = found.every((f) => f.length === 0) && !clauses.some(praise) ? whole : wholeOnly
    for (const id of [...found.flat(), ...spanning]) ids.add(id)
    wishes.push(...clauses.filter((c) => WISH_AWAY.test(normalize(c))))

    if (found.every((f) => f.length === 0) && spanning.length === 0) {
      const rest = clauses.filter((c) => !praise(c))
      if (rest.length > 0) unread.push(clauses.some(praise) ? rest.join('、') : sentence)
    } else {
      unread.push(...clauses.filter((c, i) =>
        found[i].length === 0 && !praise(c) && c.length >= 4 && !LEAD_IN.test(c) && !wholeOnly.length))
    }
  }
  return { ids: TROUBLES.filter((t) => ids.has(t.id)).map((t) => t.id), wishes, unread }
}

/** 自由に書いた文から、困りごとを読み取る */
export function detectTroubles(text: string): string[] {
  return readNote(text).ids
}

const isPremier = (plan: SunoPlan) => plan === 'premier' || plan === 'platinum'

/** そのプランで使える手か。プランを選んでいないときは、隠さずに条件を添えて出す */
export function canUse(plan: SunoPlan, feature: SunoFeatureId | undefined): boolean {
  if (!feature || plan === '') return true
  const need: FeaturePlans = SUNO_FEATURES[feature].plans
  if (need === 'paid') return plan !== 'free'
  if (need === 'premier') return isPremier(plan)
  return true
}

/** 使えるかどうかの但し書き。言うことが無ければ空 */
export function planNote(plan: SunoPlan, feature: SunoFeatureId | undefined): string {
  if (!feature) return ''
  const need: FeaturePlans = SUNO_FEATURES[feature].plans
  if (need === 'all') return ''
  if (need === 'unknown') return '使えるプランは、公式の料金表とヘルプに見当たりません。プランによって使えないことがあります。'
  if (plan !== '') return ''
  return need === 'paid' ? '有料プラン（Pro 以上）で使えます。' : 'Premier と Platinum のプランで使えます。'
}

export interface Route {
  first: Attempt
  next: Attempt | null
  /** いまのプランでは使えない手（名前だけ） */
  locked: string[]
  /** 残したい所のために、並びを変えたか */
  reordered: boolean
}

/** 使える手を、試す順に。残したい所があるときは、曲を作り直さない手を先にする */
export function routeFor(trouble: Trouble, plan: SunoPlan, keepSomething = false): Route {
  const open = trouble.attempts.filter((a) => canUse(plan, a.feature))
  // v6.1 の Remaster が使えるなら、ただの Remaster はくり返さない
  const usable = open[0]?.feature === 'v61' ? open.filter((a) => a.feature !== 'remaster') : open
  const sorted = keepSomething
    ? [...usable.filter((a) => !a.remake), ...usable.filter((a) => a.remake)]
    : usable
  return {
    first: sorted[0],
    next: sorted[1] ?? null,
    locked: trouble.attempts.filter((a) => !canUse(plan, a.feature)).map((a) => a.title),
    reordered: sorted[0] !== trouble.attempts[0],
  }
}

/**
 * その手順に出てくる機能の、公式の説明。
 * 機能の名前は変わりやすいので、どの手順からも元の説明を開けるようにする。
 */
export function sourcesFor(features: (SunoFeatureId | undefined)[], text: string): { label: string; url: string }[] {
  const named = (Object.keys(SUNO_FEATURES) as SunoFeatureId[])
    .filter((id) => features.includes(id) || text.includes(SUNO_FEATURES[id].name))
  const ordered = [...named.filter((id) => features.includes(id)), ...named.filter((id) => !features.includes(id))]
  return uniqueBy(ordered.map((id) => ({ label: `${SUNO_FEATURES[id].name} の公式の説明`, url: SUNO_FEATURES[id].sourceUrl })), (s) => s.url).slice(0, 3)
}
