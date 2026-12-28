/**
 * かたかなの名前を、英語のプロンプトに書ける形にする（「ユキ」→「Yuki」）。
 * 日本語のまま渡すと、動画AIが文字として画面に描いてしまうことがあるため。
 */
const PAIRS = 'キャ kya キュ kyu キョ kyo シャ sha シュ shu ショ sho チャ cha チュ chu チョ cho ニャ nya ニュ nyu ニョ nyo ヒャ hya ヒュ hyu ヒョ hyo ミャ mya ミュ myu ミョ myo リャ rya リュ ryu リョ ryo ギャ gya ギュ gyu ギョ gyo ジャ ja ジュ ju ジョ jo ビャ bya ビュ byu ビョ byo ピャ pya ピュ pyu ピョ pyo ファ fa フィ fi フェ fe フォ fo ティ ti ディ di ウィ wi ウェ we ヴァ va ヴィ vi ヴェ ve ヴォ vo シェ she ジェ je チェ che'
  + ' ア a イ i ウ u エ e オ o カ ka キ ki ク ku ケ ke コ ko サ sa シ shi ス su セ se ソ so タ ta チ chi ツ tsu テ te ト to ナ na ニ ni ヌ nu ネ ne ノ no ハ ha ヒ hi フ fu ヘ he ホ ho マ ma ミ mi ム mu メ me モ mo ヤ ya ユ yu ヨ yo ラ ra リ ri ル ru レ re ロ ro ワ wa ヲ o ン n ガ ga ギ gi グ gu ゲ ge ゴ go ザ za ジ ji ズ zu ゼ ze ゾ zo ダ da ヂ ji ヅ zu デ de ド do バ ba ビ bi ブ bu ベ be ボ bo パ pa ピ pi プ pu ペ pe ポ po ヴ vu'
const TABLE = new Map<string, string>()
PAIRS.split(' ').forEach((k, i, all) => { if (i % 2 === 0) TABLE.set(k, all[i + 1]) })

/** 読めない字が1つでもあれば null（当てずっぽうの名前を作らない） */
export function romaji(kana: string): string | null {
  let out = ''
  for (let i = 0; i < kana.length; i++) {
    if (kana[i] === 'ー') continue
    if (kana[i] === 'ッ') { const next = TABLE.get(kana.slice(i + 1, i + 3)) ?? TABLE.get(kana[i + 1] ?? ''); if (!next) return null; out += next[0]; continue }
    const two = TABLE.get(kana.slice(i, i + 2))
    const one = TABLE.get(kana[i])
    if (two && kana.length > i + 1) { out += two; i++ } else if (one) out += one
    else return null
  }
  return out ? out[0].toUpperCase() + out.slice(1) : null
}
