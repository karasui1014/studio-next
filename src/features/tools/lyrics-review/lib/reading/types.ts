/**
 * 読みの出どころ。
 * - dict  … 辞書に書いてある読み
 * - rule  … 決まりで読める（かな・数字・略語・「漢字（よみ）」と書かれたふりがな）
 * - guess … 辞書に無く、1字ごとの読みやつづりから推定した。画面では必ず「推定」と分かるようにする
 * - user  … 利用者が直した読み
 */
export type ReadingSource = 'dict' | 'rule' | 'guess' | 'user'

export type TokenKind =
  /** 名詞・副詞など */
  | 'word'
  /** 動詞・形容詞（送りがなまで含む） */
  | 'verb'
  /** ひらがな・カタカナの部分 */
  | 'kana'
  /** 助詞 */
  | 'particle'
  | 'number'
  | 'english'
  /** AI・SNS のような略語 */
  | 'acronym'
  /** 空白・記号（拍は0） */
  | 'symbol'

export interface ReadToken {
  /** 元の歌詞のままの文字。全部つなぐと元の行に戻る */
  surface: string
  /** ひらがなの読み。表に無い英単語は、つづりのまま（小文字） */
  reading: string
  /** 拍数。英単語は音節数（英語は1音節が1つの音符に乗るため） */
  mora: number
  source: ReadingSource
  kind: TokenKind
  /** 行の中の位置（文字数） */
  start: number
  /** 声に出したときの音が書き方と違うときだけ（助詞の は＝わ、へ＝え、を＝お） */
  sound?: string
  /** 動詞・形容詞の、送りがなの前まで。読みを直すときの見出しに使う */
  stem?: { surface: string; reading: string }
  /** 作者が「宇宙（そら）」のように読みを書きそえていた */
  ruby?: boolean
  /**
   * 表に無い漢字をふくみ、読みが分からない。reading には、読めた送りがなだけが入る（無ければ空）。
   * 途中までの読みを正しい読みのように見せたり、歌詞に入れたりしないための印。拍数は1字2拍の仮の数
   */
  unknown?: boolean
}

export interface LineReading {
  text: string
  tokens: ReadToken[]
  /** 行全体の読み。空白は半角1つにまとめる。読みの分からない語は、もとの漢字のまま入れる */
  reading: string
  mora: number
  /** 推定の読みが混ざっているか */
  hasGuess: boolean
}

/**
 * 利用者が直した読み。キーは見出し、値はひらがなの読み。
 * 動詞・形容詞は「抱〜」のように「〜」を付けて、送りがなの前までを書く（抱いて・抱く・抱けば に全部効く）。
 * キーは overrideFor() で作る。
 */
export type ReadingOverrides = Readonly<Record<string, string>>
