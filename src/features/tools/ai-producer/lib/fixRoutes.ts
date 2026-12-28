import { SUNO_CREDITS, SUNO_MODELS } from '@/core/facts/suno'
import { SUNO_FEATURES, type SunoFeatureId } from '@/core/facts/sunoFeatures'
import type { Cue } from './lyrics'
import { normalize } from './read'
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
}

export interface Trouble {
  id: string
  label: string
  /** 自由に書いた文から、この困りごとを読み取るための言葉 */
  detect: RegExp
  title: string
  why: string
  attempts: Attempt[]
  /** 直ったかどうかの確かめ方 */
  check: string
  /** これから作る人が、先に手を打てること。無ければ「できてから直すもの」 */
  prevent?: string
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
    detect: /スタイル(どおり|通り)|指定(した|と|どおり|通り).{0,8}(違|ならない|効かない|無視)|プロンプト(どおり|通り|が効)|思った(とおり|通り)|イメージと違/,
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
    variety: 0,
  },
  {
    id: 'vibe',
    label: 'メロディは好き、雰囲気が違う',
    detect: /(メロディ|曲)は.{0,6}(好き|いい|良い|気に入).{0,14}(雰囲気|アレンジ|伴奏|感じ|けど|が、)|雰囲気が(違|ちが|合わ)|アレンジが(違|合わ|気に入ら)/,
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
  },
  {
    id: 'samey',
    label: 'どれも似た曲になる',
    detect: /似(た|て|る|たり)|代わり映え|かわりばえ|ワンパターン|マンネリ|いつも同じ|同じような/,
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
    variety: 3, wild: true,
  },
  {
    id: 'weak-chorus',
    label: 'サビが地味',
    detect: /サビ.{0,12}(地味|弱|盛り上が(ら|り(に|が)?(欠|足|ない))|目立た|物足り|印象|薄|パッとし|ぱっとし)|盛り上がら|盛り上がりに欠/,
    title: 'サビの手前を静かにして、サビとの差を作る',
    why: 'サビだけを強くするより、直前を引いたほうが、差がはっきりします。',
    attempts: [
      {
        feature: 'extend', title: 'サビの手前から作り直す',
        how: ['曲の「…」メニューから Extend を選び、つなぐ位置をサビの2行くらい手前に合わせます。', '続きの歌詞を入れ、サビ手前の2行の上に [Pre-Chorus | Breakdown]（ここで音を減らす）、サビの上に [Chorus] と書きます。', 'つないだ所から後ろが新しくなります。前は変わりません。'],
      },
      {
        remake: true, title: '見出しに指示を書いて作り直す',
        how: ['下の「歌詞欄」に、見出しに書く指示を用意しました。歌詞の見出しと入れ替えます。', '2曲だけ作って比べます。スタイル欄まで替えるのは、それでも足りないときにします。'],
      },
    ],
    check: 'サビに入った瞬間に、音が増えた・広がったと感じるか',
    prevent: 'サビの手前を静かにする指示を、歌詞の見出しに先に入れておきます。下の「歌詞欄」に用意しました。',
    cues: [
      { kind: 'pre', where: 'all', add: 'Breakdown', why: 'サビの手前で音を減らす' },
    ],
    style: ['quiet verses building to explosive chorus'],
  },
  {
    id: 'monotone',
    label: '展開が単調',
    detect: /単調|展開が(ない|無い|少な|弱)|変化が(ない|無い|少な)|飽き|だれる|ダレる|中だるみ/,
    title: '1か所だけ、はっきり変わる所を作る',
    why: '同じ音の重なりが続くと、よい曲でも途中で飽きられやすいためです。',
    attempts: [
      {
        feature: 'extend', title: '2番のサビのあとから作り直す',
        how: ['Extend のつなぐ位置を、2番のサビの終わりに合わせます。', '続きの歌詞の頭に [Bridge | Breakdown] と書き、短い静かな部分を作ります。'],
      },
      {
        remake: true, title: '見出しに指示を書いて作り直す',
        how: ['下の「歌詞欄」に、見出しに書く指示を用意しました。歌詞の見出しと入れ替えます。', '指示は1曲に2つまでにすると、効いたかどうかが分かります。'],
      },
    ],
    check: '目を閉じて聴いて、「変わった」と分かる所が1つあるか',
    prevent: '2番のサビのあとに、静かな部分を1つ入れておきます。下の「歌詞欄」に用意しました。',
    cues: [
      { kind: 'bridge', where: 'first', add: 'Breakdown', why: '途中で一度、静かにする' },
      { kind: 'chorus', where: 'last', add: 'Key Change', why: '最後のサビで音の高さを上げる' },
    ],
  },
  {
    id: 'second-half',
    label: '後半だけ気に入らない',
    detect: /後半|2番(から|が|だけ)|二番(から|が|だけ)|途中から|(最後|終わり)の(ほう|方)/,
    title: '気に入らない所の手前から、つなぎ直す',
    why: '前半が気に入っているなら、残したまま後ろだけを新しくできるためです。',
    attempts: [
      {
        feature: 'extend', title: 'Extend でつなぎ直す',
        how: ['曲の「…」メニューから Extend を選びます。', 'つなぐ位置を、気に入らない所の少し手前（歌の切れ目）に合わせます。', '残りの歌詞だけを入れて作り、よいほうを選んでつなげます。'],
      },
      {
        remake: true, title: '見出しを整えて作り直す',
        how: ['後半の歌詞にも [Verse 2] [Chorus] の見出しがあるかを確かめます。', '見出しをそろえてから、2曲作ります。'],
      },
    ],
    check: 'つなぎ目の前後10秒を聴いて、音量や声が急に変わらないか',
    prevent: '後半の歌詞にも、[Verse 2] や [Chorus] の見出しを必ず付けておいてください。',
  },
  {
    id: 'too-short',
    label: '短い・途中で終わる',
    detect: /短(い|すぎ|く)|途中で(終わ|切れ)|尺が(足り|短)|最後まで歌/,
    title: '終わりの手前から、続きを足す',
    why: '最初から作り直さなくても、続きだけを足せるためです。',
    attempts: [
      {
        feature: 'extend', title: 'Extend で続きを足す',
        how: ['Extend のつなぐ位置を、終わりに向かう前の歌の切れ目に合わせます。', 'まだ歌っていない歌詞だけを入れます。', '最後に [Outro] と書いて、終わる場所を伝えます。'],
      },
      {
        remake: true, title: '歌詞の量を足して作り直す',
        how: ['2番か、間に入る短い部分（[Bridge]）の歌詞を足します。', '最後の行のあとに [Outro] と書いて、2曲作ります。'],
      },
    ],
    check: '用意した歌詞を、最後の行まで歌っているか',
    prevent: '長さの分だけ歌詞を用意し、最後の行のあとに [Outro] と書いておいてください。',
  },
  {
    id: 'long-intro',
    label: 'イントロが長い',
    detect: /イントロ.{0,6}(長|なが)|歌い出し.{0,6}(遅|おそ)|なかなか歌が/,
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
  },
  {
    id: 'ending',
    label: '終わり方が不自然',
    detect: /終わり方|終わりが|急に終わ|ぶつ切り|ブツ切り|唐突に終/,
    title: '最後の歌のあとから、終わりだけを作り直す',
    why: '終わりは短いので、曲の大部分を残したまま直せるためです。',
    attempts: [
      {
        feature: 'extend', title: 'Extend で終わりを作る',
        how: ['Extend のつなぐ位置を、最後の歌の終わりに合わせます。', '歌詞の欄に [Outro] だけを入れて作ります。'],
      },
      {
        title: 'フェードアウトで終える',
        how: ['手元の編集アプリで、最後の5〜8秒をだんだん小さくします。', '最後のくり返しの途中から小さくすると、切れた感じが出にくくなります。'],
      },
    ],
    check: '最後の音のあとに、「終わった」と感じる間があるか',
    prevent: '歌詞の最後に [Outro] を書いて、終わる場所を伝えておいてください。',
  },
  {
    id: 'misread',
    label: '歌詞を読み違える',
    detect: /読み(違|間違|まちが|方が)|漢字.{0,8}(読|違)|発音が(違|変|おかし)|誤読/,
    title: '読み違えた所だけを、ひらがなにして直す',
    why: '漢字の読みは、同じ字でも何通りもあります。読みのとおりに書けば、迷わせずに済みます。',
    attempts: [
      {
        feature: 'editLyrics', title: 'Edit Lyrics で直す',
        how: ['曲の「…」メニューから、Edit → Edit Lyrics を選びます（Web だけ）。', '読み違えた言葉だけを、ひらがなに書き替えます。ほかの行は触りません。', '2曲できるので、伴奏が変わっていないほうを選びます。'],
      },
      {
        remake: true, title: '歌詞を読みに開いて作り直す',
        how: ['読み違えた言葉と、読みが2つ以上ある漢字を、ひらがなにします。', 'スタイル欄は変えずに、2曲作ります。'],
      },
    ],
    check: '直した行だけでなく、ほかの行も歌詞を見ながら1回聴く',
    prevent: '「今日（きょう／こんにち）」のように読みが2つある漢字は、先にひらがなにしておいてください。歌詞レビューで、読みと拍の数を確かめられます。',
  },
  {
    id: 'lyric-part',
    label: '歌詞の一部を変えたい',
    detect: /歌詞.{0,10}(変え|直し|差し替|書き(換|替|直)|一部)/,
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
    id: 'voice-changes',
    label: '声が毎回変わる',
    detect: /声.{0,8}(毎回|変わ|違う|安定し|バラバラ|ばらばら)|同じ声|歌手が変/,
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
    detect: /こも(る|っ|り)|もこもこ|モコモコ|もわ|くぐも|抜けが(悪|ない)|音質が(悪|低)|音が(悪|遠)/,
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
    style: ['polished radio-ready production'], exclude: ['muddy mix'],
  },
  {
    id: 'balance',
    label: '楽器が大きい・歌が聞こえにくい',
    detect: /(楽器|伴奏|ギター|ドラム|ベース|シンセ|ピアノ).{0,8}(大き|うるさ|邪魔|じゃま|目立ち|強すぎ|主張)|(歌|声|ボーカル).{0,8}(小さ|埋も|聞こえ(に|な|づ)|聴こえ(に|な|づ)|引っ込)|音量.{0,6}(バランス|釣り合い)/,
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
  },
  {
    id: 'pitch',
    label: '音程が気になる',
    detect: /音程|音痴|オンチ|ピッチ|音が(外れ|はずれ)|音を外|フラットし/,
    title: '歌の音程だけを直す',
    why: '音程は、ほかの直しが全部終わってからが向いています。先に直しても、作り直すと消えてしまうためです。',
    attempts: [
      {
        feature: 'vocalTune', title: 'Studio の Vocal Tune で直す',
        how: ['Studio で、歌のトラックに Vocal Tune を足します（Add effect から選びます）。', '最初に、Key（曲の調）が合っているかを確かめます。', 'Time を 150〜200ms くらいに上げ、Flex を少し足すと、自然な歌い方が残りやすい、と公式の説明にあります。'],
      },
      {
        feature: 'extend', title: '外れた所の手前からつなぎ直す',
        how: ['Extend のつなぐ位置を、音が外れる所の手前に合わせます。', '残りの歌詞を入れて作り、よいほうを選びます。'],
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

/** 自由に書いた文から、困りごとを読み取る */
export function detectTroubles(text: string): string[] {
  const t = normalize(text)
  if (!t.trim()) return []
  // 「音程は悪くない」「サビは好き」のように、ほめている所は困りごとではない
  const bad = t.split(/[。\n!！]|、|,|けど|だけど|のに/)
    .filter((c) => !/悪くない|気にならない|問題(は)?ない|大丈夫|好き|気に入って|いい感じ/.test(c))
  return TROUBLES
    .filter((x) => bad.some((c) => x.detect.test(c)) || (x.id === 'vibe' && x.detect.test(t)))
    .map((x) => x.id)
}

const isPremier = (plan: SunoPlan) => plan === 'premier' || plan === 'platinum'

/** そのプランで使える手か。プランを選んでいないときは、隠さずに条件を添えて出す */
export function canUse(plan: SunoPlan, feature: SunoFeatureId | undefined): boolean {
  if (!feature || plan === '') return true
  const need = SUNO_FEATURES[feature].plans
  if (need === 'paid') return plan !== 'free'
  if (need === 'premier') return isPremier(plan)
  return true
}

/** 使えるかどうかの但し書き。言うことが無ければ空 */
export function planNote(plan: SunoPlan, feature: SunoFeatureId | undefined): string {
  if (!feature) return ''
  const need = SUNO_FEATURES[feature].plans
  if (need === 'unknown') return '使えるプランは公式に書かれていないため、プランによって使えないことがあります。'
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
