import { byRecent, nextStep, songTitle, type Song } from '@/core/storage/songs'

import { SONG_MILESTONES, type CheerStyle, type SecretarySettings, type SpeakingStyle } from './types'

/**
 * 秘書のひとことを組み立てる。
 *
 * ■ AIは使っていない
 * 文章はすべてこのファイルの中のルールで決まる。外部APIには問い合わせない。
 * 「作りかけの曲がどこで止まっているか」を見れば、次の一歩は機械的に決まるので、
 * それだけで十分に役に立つ——というのがV1からの一貫した判断。
 *
 * ■ 優先順位（上から順に見て、最初に当たったものを言う）
 *   ① 曲数の節目     … いちばん嬉しい報告なので最優先。一度きり
 *   ② 連続日数の節目 … 7日・30日ちょうどの日だけ
 *   ③ 状況に応じた提案 … 止まっている曲の中から日替わりで1つ。押せば続きが始まるボタン付き
 *   ④ ただの挨拶     … 何も無い日
 *
 * ■ 文の作り（③）
 *   いまの状態 ＋ 具体的な最初の一歩 ＋ 応援のひとこと
 * 「話し方」は3つとも、「応援スタイル」は最後のひとことに効く。
 * 以前は話し方があいさつにしか効かず、3種類選べるのに提案がまったく同じ文だった。
 */

export interface SecretaryContext {
  songs: Song[]
  settings: SecretarySettings
  streak: number
  celebratedMilestones: number[]
  /** テスト用。省略すると現在時刻 */
  now?: Date
}

export interface SecretaryAction {
  label: string
  /** Studio の中の行き先 */
  to: string
}

export interface SecretaryMessage {
  text: string
  /** 曲数の節目を祝ったときだけ入る。呼び出し側が「祝った」と記録する */
  milestone?: number
  /** 話に出した曲と、続きを始めるボタン */
  songId?: string
  action?: SecretaryAction
}

// ---------------- 止まっている曲を拾う ----------------

/** 公開までに残っていること。lyrics-check は「プロンプトはあるのに歌詞だけ空」の曲 */
type TodoStep = 'lyrics' | 'prompt' | 'mv' | 'lyrics-check' | 'publish'

export interface SongTodo {
  songId: string
  title: string
  step: TodoStep
  /** 一覧に出す短い説明 */
  note: string
  action: SecretaryAction
}

const TODO_NOTE: Record<TodoStep, string> = {
  lyrics: '歌詞がまだ',
  prompt: 'プロンプトがまだ',
  mv: 'MVの計画がまだ',
  'lyrics-check': '歌詞の欄が空',
  publish: '公開の準備へ',
}

function actionFor(step: TodoStep, songId: string): SecretaryAction {
  const id = encodeURIComponent(songId)
  switch (step) {
    case 'lyrics': return { label: '歌詞を書く', to: `/tools/lyrics-review?song=${id}` }
    case 'prompt': return { label: 'プロンプトを探す', to: `/prompts?song=${id}` }
    case 'mv': return { label: 'MVアイデアを出す', to: `/tools/mv-idea?song=${id}` }
    default: return { label: '曲を開く', to: `/songs/${id}` }
  }
}

function todoFor(song: Song): SongTodo | null {
  const next = nextStep(song)
  if (next === 'done') return null
  const step: TodoStep = next === 'lyrics' && song.sunoPrompt.trim() ? 'lyrics-check' : next
  return {
    songId: song.id, title: songTitle(song), step, note: TODO_NOTE[step], action: actionFor(step, song.id),
  }
}

/** 公開していない曲をぜんぶ見て、次の一歩を並べる。最近さわった曲が先 */
export function songTodos(songs: Song[]): SongTodo[] {
  return byRecent(songs).map(todoFor).filter((t): t is SongTodo => t !== null)
}

// ---------------- 文章 ----------------

/** [ていねい, フレンドリー, クール] */
type ByStyle = readonly [polite: string, friendly: string, cool: string]

function say(style: SpeakingStyle, [polite, friendly, cool]: ByStyle): string {
  return style === 'friendly' ? friendly : style === 'cool' ? cool : polite
}

function byCheer<T>(cheer: CheerStyle, gentle: T, energetic: T, stoic: T): T {
  return cheer === 'energetic' ? energetic : cheer === 'stoic' ? stoic : gentle
}

function greeting(hour: number, style: SpeakingStyle): string {
  if (hour < 5 || hour >= 18) return 'こんばんは' + (style === 'friendly' ? '！' : '。')
  if (hour < 11) {
    return style === 'polite' ? 'おはようございます。' : style === 'friendly' ? 'おはよう！' : 'おはよう。'
  }
  return 'こんにちは' + (style === 'friendly' ? '！' : '。')
}

/** 応援のひとこと。提案の最後に付ける。毎日同じ締めにならないよう、日替わりで選ぶ */
const CHEER_TAIL: Record<CheerStyle, ByStyle[]> = {
  gentle: [
    ['今日は10分だけでも十分です。', '今日は10分だけでも十分だよ。', '今日は10分だけでいい。'],
    ['思いついた所からで大丈夫です。', '思いついた所からで大丈夫だよ。', '思いついた所からでいい。'],
    ['疲れている日は、曲を開くだけでもいいですよ。', '疲れてる日は、曲を開くだけでもいいからね。', '疲れている日は、曲を開くだけでもいい。'],
  ],
  energetic: [
    ['今日のうちに、ひとつ決めてしまいましょう！', '今日のうちに、ひとつ決めちゃおう！', '今日のうちに、ひとつ決めよう！'],
    ['この曲、早く聴いてみたいです！', 'この曲、早く聴いてみたいな！', 'この曲、早く聴いてみたい！'],
    ['気分が乗っているうちに、いきましょう！', '気分が乗ってるうちに、いっちゃおう！', '気分が乗っているうちに、いこう！'],
  ],
  stoic: [
    ['まず1つだけ決めましょう。', 'まず1つだけ決めよう。', 'まず1つだけ決める。'],
    ['手を付ければ、続きは見えてきます。', '手を付ければ、続きは見えてくるよ。', '手を付ければ、続きは見えてくる。'],
    ['1日1つで、曲は進みます。', '1日1つで、曲は進むよ。', '1日1つで、曲は進む。'],
  ],
}

/** 公開まぎわの曲に付けるひとこと。「10分だけ」のような始めるための声かけは合わないので分ける */
const PUBLISH_TAIL: Record<CheerStyle, ByStyle> = {
  gentle: ['急がなくて大丈夫です。', '急がなくて大丈夫だよ。', '急がなくていい。'],
  energetic: ['公開の日が楽しみです！', '公開の日が楽しみだね！', '公開の日が楽しみだ！'],
  stoic: ['あと一歩です。', 'あと一歩だよ。', 'あと一歩。'],
}

const FACT: Record<TodoStep, (t: string) => ByStyle> = {
  lyrics: (t) => [
    `「${t}」は、歌詞がまだ空です。`,
    `「${t}」、歌詞がまだ空っぽだよ。`,
    `「${t}」、歌詞は未着手。`,
  ],
  prompt: (t) => [
    `「${t}」は歌詞ができていますね。次はスタイルプロンプトです。`,
    `「${t}」の歌詞、できてるね！次はスタイルプロンプトだよ。`,
    `「${t}」は歌詞まで完了。次はスタイルプロンプト。`,
  ],
  mv: (t) => [
    `「${t}」は、MVの計画がまだです。絵コンテから始めてみませんか？`,
    `「${t}」、MVがまだだね。絵コンテから始めてみない？`,
    `「${t}」はMV未着手。絵コンテから固めよう。`,
  ],
  'lyrics-check': (t) => [
    `「${t}」は、歌詞の欄が空です。歌なしの曲なら、このままで大丈夫です。`,
    `「${t}」、歌詞の欄が空だよ。歌なしの曲なら、このままで大丈夫。`,
    `「${t}」、歌詞の欄が空。歌なしの曲なら、このままでいい。`,
  ],
  publish: (t) => [
    `「${t}」は、もう公開の準備に入れそうです。`,
    `「${t}」、もう公開の準備に入れそうだよ！`,
    `「${t}」は公開待ち。`,
  ],
}

/** 最初の一歩。大きな目標ではなく、数分でできることを1つだけ言う */
const TIPS: Record<TodoStep, ByStyle[]> = {
  lyrics: [
    [
      'サビの1行だけ先に決めると、残りが書きやすくなります。',
      'サビの1行だけ先に決めると、残りが書きやすいよ。',
      'サビの1行を先に決めると、残りが書きやすい。',
    ],
    [
      '「いつ・どこで・だれが」を一言ずつ書き出すところから始めませんか？',
      '「いつ・どこで・だれが」を一言ずつ書き出すところから始めよう。',
      '「いつ・どこで・だれが」を一言ずつ書き出す。そこからでいい。',
    ],
    [
      'いまの気持ちを3つ並べて、いちばん強いものをサビにするのも手です。',
      'いまの気持ちを3つ並べて、いちばん強いものをサビにするのもありだよ。',
      '気持ちを3つ並べて、いちばん強いものをサビにする手もある。',
    ],
  ],
  prompt: [
    [
      'ジャンル・テンポ・声・主役の楽器の4つを決めれば、最初の1本が作れます。',
      'ジャンル・テンポ・声・主役の楽器の4つを決めれば、最初の1本が作れるよ。',
      'ジャンル・テンポ・声・主役の楽器。この4つで最初の1本が作れる。',
    ],
    [
      '1本作ったら、1か所だけ変えて聴き比べると、どの言葉が効いたのか分かりやすくなります。',
      '1本作ったら、1か所だけ変えて聴き比べると、どの言葉が効いたのか分かりやすいよ。',
      '1本作ったら、1か所だけ変えて聴き比べる。どの言葉が効いたのか分かる。',
    ],
    [
      '工房から近い雰囲気のものを1つ選んで、そこから直すのが早道です。',
      '工房から近い雰囲気のものを1つ選んで、そこから直すのが早いよ。',
      '工房から近いものを1つ選んで直す。それが早い。',
    ],
  ],
  mv: [
    [
      'サビの1カットだけ先に決めると、全体の雰囲気がそろえやすくなります。',
      'サビの1カットだけ先に決めると、全体の雰囲気がそろえやすいよ。',
      'サビの1カットを先に決めると、全体がそろえやすい。',
    ],
    [
      '「だれが・どこで・何をしている」を一言で書ければ、最初のカットになります。',
      '「だれが・どこで・何をしている」を一言で書けたら、もう最初のカットだよ。',
      '「だれが・どこで・何をしている」。一言書ければ、最初のカットになる。',
    ],
  ],
  'lyrics-check': [
    [
      '歌のある曲なら、歌詞を貼っておくと、レビューやMVの企画に使えます。',
      '歌のある曲なら、歌詞を貼っておくと、レビューやMVの企画に使えるよ。',
      '歌があるなら、歌詞を貼っておくといい。レビューやMVの企画に使える。',
    ],
  ],
  publish: [
    [
      'タイトルと説明文の下書きを、曲のメモに書いておけます。',
      'タイトルと説明文の下書き、曲のメモに書いておけるよ。',
      'タイトルと説明文の下書きは、曲のメモに書いておける。',
    ],
    [
      '一度スマホのスピーカーで聴くと、声の大きさの違いに気づきやすくなります。',
      '一度スマホのスピーカーで聴くと、声の大きさの違いに気づきやすいよ。',
      '一度スマホのスピーカーで聴く。声の大きさの違いに気づきやすい。',
    ],
    [
      '公開したら、曲の状態を「公開済み」に変えてください。完成した曲として数えます。',
      '公開したら、曲の状態を「公開済み」に変えてね。完成した曲として数えるよ。',
      '公開したら、状態を「公開済み」に。完成した曲として数える。',
    ],
  ],
}

/** 曲に書いてある雰囲気やジャンルを使った一歩。書いていない曲には出さない */
function personalTips(step: TodoStep, song: Song | undefined): ByStyle[] {
  const mood = song?.mood.trim() ?? ''
  const genre = song?.genre.trim() ?? ''
  // 長い文が入っていると、秘書の話が読みにくくなる
  if (step === 'lyrics' && mood && mood.length <= 12) {
    return [[
      `雰囲気は「${mood}」でしたね。その場面をひとつ思い浮かべて、1行目にしてみませんか？`,
      `雰囲気は「${mood}」だったね。その場面をひとつ思い浮かべて、1行目にしてみよう。`,
      `雰囲気は「${mood}」。その場面をひとつ、1行目にする。`,
    ]]
  }
  if (step === 'prompt' && genre && genre.length <= 16) {
    return [[
      `ジャンルは「${genre}」でしたね。あとはテンポと声を決めれば、最初の1本が作れます。`,
      `ジャンルは「${genre}」だったね。あとはテンポと声を決めれば、最初の1本が作れるよ。`,
      `ジャンルは「${genre}」。あとはテンポと声だけだ。`,
    ]]
  }
  if (step === 'mv' && song?.lyrics.trim()) {
    return [[
      '歌詞の中で、いちばん絵が浮かぶ1行を選ぶところから始められます。',
      '歌詞の中で、いちばん絵が浮かぶ1行を選ぶところから始められるよ。',
      '歌詞の中で、いちばん絵が浮かぶ1行を選ぶ。そこからだ。',
    ]]
  }
  return []
}

const REFLECT: ByStyle[] = [
  [
    '良かったところをメモに1行残すと、次の曲のヒントになります。',
    '良かったところをメモに1行残すと、次の曲のヒントになるよ。',
    '良かったところをメモに1行。次の曲の材料になる。',
  ],
  [
    'いま聴くと、次はこうしたい、がひとつ見つかるかもしれません。',
    'いま聴くと、次はこうしたい、がひとつ見つかるかも。',
    'いま聴けば、次に試すことがひとつ見つかるかもしれない。',
  ],
]

// ---------------- 組み立て ----------------

/** 何日目か。端末の時計での日付で数える（UTCで数えると、日本では朝9時に話が変わってしまう） */
function dayNumber(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

/** 日付をたねにして選ぶ。同じ日は何度開いても同じことを言う（うるさくしない） */
function pick<T>(items: T[], seed: number): T {
  return items[seed % items.length]
}

/** 日替わりで話題にする曲の数。古い曲まで順番に回すと、いま作っている曲の番が来ない */
const ROTATE = 5

export function buildSecretaryMessage(ctx: SecretaryContext): SecretaryMessage {
  const { songs, settings, streak, celebratedMilestones } = ctx
  const now = ctx.now ?? new Date()
  const cheer = settings.cheerStyle
  const style = settings.speakingStyle
  const me = settings.firstPerson.trim() || '私'
  const seed = dayNumber(now)
  const catchphrase = settings.catchphrase.trim()
  const finish = (text: string) => (catchphrase ? `${text} ${catchphrase}` : text)
  const tail = say(style, pick(CHEER_TAIL[cheer] ?? CHEER_TAIL.gentle, seed))

  // ① 曲数の節目。いちばん大きいものを1つだけ。
  // 30曲を祝ったあとに10曲を祝い直さないよう、前に祝った節目より大きいものだけを見る
  const total = songs.length
  const done = Math.max(0, ...celebratedMilestones)
  const m = [...SONG_MILESTONES].reverse().find((n) => total >= n && n > done)
  if (m) {
    const text = say(style, byCheer<ByStyle>(
      cheer,
      [
        `登録した曲が${m}曲に届きましたね。${me}も嬉しいです。`,
        `登録した曲が${m}曲に届いたね。${me}も嬉しいな。`,
        `登録した曲が${m}曲に届いた。${me}も嬉しい。`,
      ],
      [
        `ついに${m}曲達成です！ここまで積み上げたのは、すごいことです！`,
        `ついに${m}曲達成！ここまで積み上げたの、すごいよ！`,
        `${m}曲達成！ここまで積み上げたのは強い！`,
      ],
      [
        `${m}曲。着実に積み上がっています。`,
        `${m}曲。着実に積み上がってるね。`,
        `${m}曲。着実だ。`,
      ],
    ))
    return { text: finish(text), milestone: m }
  }

  // ② 連続日数の節目。ちょうどその日だけ言う
  if (streak === 7) {
    return {
      text: finish(say(style, byCheer<ByStyle>(
        cheer,
        [
          '一週間続きましたね。この調子で、無理せずいきましょう。',
          '一週間続いたね。この調子で、無理せずいこう。',
          '一週間続いた。この調子で、無理せずいこう。',
        ],
        [
          '7日連続です！習慣になってきましたね！',
          '7日連続！もう習慣になってきたね！',
          '7日連続！習慣になってきた！',
        ],
        ['7日継続。継続は力です。', '7日継続。継続は力だね。', '7日継続。継続は力なり。'],
      ))),
    }
  }
  if (streak === 30) {
    return {
      text: finish(say(style, byCheer<ByStyle>(
        cheer,
        [
          '30日継続、おつかれさまです。もう立派な習慣ですね。',
          '30日続いたね、おつかれさま。もう立派な習慣だね。',
          '30日継続、おつかれさま。もう立派な習慣だ。',
        ],
        [
          '30日連続！ここまで続けられたのは、すごいことです！',
          '30日連続！ここまで続くの、すごいよ！',
          '30日連続！ここまで続けたのは強い！',
        ],
        ['30日。数字は裏切りません。', '30日。数字は裏切らないね。', '30日。数字は裏切らない。'],
      ))),
    }
  }

  // ③ 状況に応じた提案。止まっている曲と、公開した曲の振り返りから、日替わりで1つ
  if (total === 0) {
    const hello = greeting(now.getHours(), style)
    return {
      text: finish(hello + say(style, [
        'まずは1曲、曲名だけでも登録してみませんか？あとからいつでも変えられます。',
        'まずは1曲、曲名だけでも登録してみよう。あとからいつでも変えられるよ。',
        'まずは1曲。曲名だけで登録できる。あとから変えていい。',
      ])),
      action: { label: '曲を作る', to: '/songs' },
    }
  }

  const candidates: (() => SecretaryMessage)[] = songTodos(songs).slice(0, ROTATE).map((todo) => () => {
    const song = songs.find((s) => s.id === todo.songId)
    const tips = [...personalTips(todo.step, song), ...TIPS[todo.step]]
    // 話題の順番と同じ数え方をすると、曲ごとにいつも同じ助言になる。一巡したら次の助言へ
    const tip = pick(tips, Math.floor(seed / count))
    // 「このままで大丈夫」と言ったあとに「進めよう」とは言わない
    const end = todo.step === 'lyrics-check' ? ''
      : todo.step === 'publish' ? say(style, PUBLISH_TAIL[cheer] ?? PUBLISH_TAIL.gentle) : tail
    return {
      text: finish(say(style, FACT[todo.step](todo.title)) + say(style, tip) + end),
      songId: todo.songId,
      action: todo.action,
    }
  })

  // 公開済みの曲は「振り返り」を促す。
  // 楽曲批評ツールは Master 限定で開けない人がいるので、特定のツール名は出さない。
  const published = songs.filter((s) => s.status === 'published')
  if (published.length > 0) {
    candidates.push(() => {
      const target = pick(published, seed)
      const title = songTitle(target)
      return {
        text: finish(
          say(style, [
            `「${title}」を聴き返してみませんか？`,
            `「${title}」、聴き返してみない？`,
            `「${title}」を聴き返す頃合いだ。`,
          ]) + say(style, pick(REFLECT, Math.floor(seed / count))),
        ),
        songId: target.id,
        action: { label: '曲を開く', to: `/songs/${encodeURIComponent(target.id)}` },
      }
    })
  }

  const count = candidates.length
  if (count > 0) return pick(candidates, seed)()

  // ④ 何も言うことが無い日
  return {
    text: finish(greeting(now.getHours(), style) + say(style, [
      '今日は何から作りますか？', '今日は何から作る？', '今日は何から作る？',
    ])),
  }
}
