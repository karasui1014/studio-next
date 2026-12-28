import type { Brief } from './brief'
import { dropDenied } from './denial'
import type { Trouble } from './fixRoutes'
import { normalize } from './scan'

/**
 * 困りごとの直し方に添える、「この曲ではここ」という一言。
 * 入力の中に、原因になりそうな言葉や行が見つかったときだけ出す。見つからなければ、何も言わない。
 */

const quote = (items: string[]) => items.map((s) => `「${s}」`).join('')
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

/** 書かれている英語の中から、当てはまる言葉を、書かれたとおりに抜き出す */
function wordsIn(brief: Brief, re: RegExp): string[] {
  return [...new Set((brief.prompt.source.match(new RegExp(re.source, 'gi')) ?? []).map((w) => w.trim()))].slice(0, 4)
}

/** 「速すぎる」のか「遅すぎる」のか。どちらとも書かれていなければ null */
export function tempoWish(note: string): 'slower' | 'faster' | null {
  const t = dropDenied(normalize(note))
  if (/(速|早)(すぎ|い)|せわしな|(もっと|もう少し|ちょっと)(遅|ゆっくり)|(遅く|ゆっくり)(に)?(したい|して)|(下げ|落と)/.test(t)) return 'slower'
  if (/(遅|おそ)(すぎ|い)|もたつ|もっさり|間延び|(もっと|もう少し|ちょっと)(速|早)|(速く|早く)(したい|して)|上げ/.test(t)) return 'faster'
  return null
}

/** 「テンポをもうちょっと上げたい、130くらい」の数字。BPM としてありえる範囲だけを読む */
export function wishedBpm(note: string): number | null {
  const t = normalize(note).replace(/\s+/g, '')
  const m = /bpm(?:は|が|を|で)?([0-9]{2,3})|([0-9]{2,3})bpm|(?:^|[^0-9.])([0-9]{2,3})(?![0-9.]|分|秒|回|番|年|曲|歳|才|代|人|%|hz|小節)(?=くらい|ぐらい|ほど|程度|前後|まで|に(?:し|上|下)|$)/.exec(t)
  const n = m ? Number(m[1] ?? m[2] ?? m[3]) : 0
  return n >= 50 && n <= 220 ? n : null
}

/** 「もう少し短くしたい。3分くらい」の長さ */
const LENGTH = /([0-9]+(?:\.[0-9])?(?:分半?|秒)(?:[0-9]+秒)?)(?=くらい|ぐらい|ほど|程度|前後|以内|まで|に(?:し|収|お|ま)|で(?:$|、|。|終)|$)/

function tempoHint(brief: Brief): string {
  const wish = tempoWish(brief.input.note)
  const goal = wishedBpm(brief.input.note)
  if (goal) return `目標は ${goal} BPM と読み取りました。作り直すなら、スタイル欄の BPM を ${goal} にします。${brief.bpm ? '' : 'いまの BPM が分からないときは、できた曲に合わせて手をたたき、1分間の回数を数えると、おおよその差が分かります。'}`
  if (!brief.bpm) return wish ? 'いまの BPM が分からないので、数字は出していません。スタイル欄に書いた BPM を「くわしく伝える」に入れると、次に試す数字を出します。' : ''
  const now = Math.round((brief.bpm.min + brief.bpm.max) / 2)
  const range = (a: number, b: number) => `${Math.min(a, b)}〜${Math.max(a, b)}`
  const kept = brief.prompt.form === 'empty' ? '' : '下の「スタイル欄」の数字は、書いてもらったままにしてあります。'
  const down = range(now - 15, now - 10)
  const up = range(now + 10, now + 15)
  return wish === 'slower' ? `いまの指定は ${now} BPM です。作り直すなら、次は ${down} のあいだを試してください。${kept}`
    : wish === 'faster' ? `いまの指定は ${now} BPM です。作り直すなら、次は ${up} のあいだを試してください。${kept}`
      : `いまの指定は ${now} BPM です。速く感じるなら ${down}、遅く感じるなら ${up} のあいだが、次に試す目安です。`
}

export function hintFor(trouble: Trouble, brief: Brief): string {
  const { lyrics } = brief
  const sung = brief.instrumental ? [] : lyrics.lines
  switch (trouble.id) {
    case 'tempo': return tempoHint(brief)
    case 'too-long':
    case 'too-short': {
      const goal = LENGTH.exec(normalize(brief.input.note).replace(/\s+/g, ''))?.[1]
      return goal && !brief.input.duration ? `目標の長さは「${goal}」と読み取りました。切る所や足す所は、この長さに近づくように選んでください。` : ''
    }
    case 'noise': {
      const hit = wordsIn(brief, /\b(lo-?fi|vinyl crackle|vinyl|crackle|tape|distorted|distortion|gritty|dusty|raw|bitcrushed)\b/)
      if (hit.length > 0) return `スタイル欄に${quote(hit)}があります。ざらついた音を呼ぶ言葉なので、わざとでなければ、まずここを消してみてください。`
      return brief.genre?.id === 'lofi' ? 'ローファイは、レコードのようなざらつきが持ち味のジャンルです。どこまで減らすかを、先に決めておくと迷いません。' : ''
    }
    case 'robotic': {
      const hit = wordsIn(brief, /\b(vocaloid( style)?|auto-?tuned?|vocoder|robotic|electropop|hyperpop|glitch(y)?|talk ?box)\b/)
      return hit.length > 0 ? `スタイル欄に${quote(hit)}があります。機械のような声に寄りやすい言葉なので、消して比べてみてください。` : ''
    }
    case 'rap': {
      if (/\brap\b|hip.?hop|trap/i.test(brief.prompt.source)) {
        const hit = wordsIn(brief, /\b(rap( flow)?|hip.?hop|trap)\b/)
        return `スタイル欄に${quote(hit)}があります。ラップの多いジャンルなので、歌わせたいときは、声の所に sung（歌う）とはっきり書いてください。`
      }
      const long = [...sung].sort((a, b) => b.length - a.length)[0] ?? ''
      return long.replace(/\s/g, '').length > 20 ? `いちばん長い行は「${cut(long, 30)}」（${long.replace(/\s/g, '').length}字）です。まず、ここを2行に分けてみてください。` : ''
    }
    case 'skipped': {
      const round = lyrics.source.split(/\r?\n/).filter((l) => /^\s*[(（].+[)）]\s*$/.test(l)).map((l) => l.trim())
      if (round.length > 0) return `歌詞の${quote(round.slice(0, 2).map((l) => cut(l, 20)))}は、かっこで囲まれています。飛ばされたのがここなら、かっこを外してみてください。`
      const long = sung.filter((l) => l.replace(/\s/g, '').length > 28)
      if (long.length > 0) return `「${cut(long[0], 26)}」は、ほかより長い行です。飛ばされたのがここなら、2行に分けてみてください。`
      return sung.length > 0 && !lyrics.hasHeadings ? '歌詞に [Verse] や [Chorus] の見出しがありません。付けておくと、どこを歌うかが伝わりやすくなります。' : ''
    }
    case 'repeats':
      return sung.length > 0 && lyrics.length < 200
        ? `歌う部分は ${lyrics.length}字です。1分に60〜120字が大まかな目安なので、${Math.max(1, Math.round(lyrics.length / 90))}分より長い曲だと、同じ所のくり返しで埋まりやすい量です。` : ''
    case 'long-break': {
      const rows = lyrics.source.split(/\r?\n/).filter((l) => /^\s*[[［【].*(instrumental|solo|interlude|break(?!down)|間奏|ソロ)/i.test(l)).map((l) => l.trim())
      return rows.length > 0 ? `歌詞に ${rows.slice(0, 2).join('、')} の行があります。ここが間奏を呼んでいるので、消すと短くなりやすい所です。` : ''
    }
    case 'english': {
      const kana = [...new Set(sung.join('\n').match(/(マイ|ユー|アイ|ラブ|ラヴ|ユア|ベイビー|フォーエバー|フォーエヴァー|グッバイ|ハッピー|エンド|スター|ドリーム|ハート|レッツ|ゴー|オール|ナイト|ネバー|エバー|ストーリー|ミュージック|ダンス|ダーリン|トゥナイト|ウィッシュ|キス)+/g) ?? [])].slice(0, 3)
      if (kana.length > 0) return `歌詞の${quote(kana)}は、カタカナで書かれています。英語らしく歌ってほしいなら、ここを英語のつづりにしてください。`
      return ''
    }
    case 'genre-off':
      return brief.prompt.genres.length > 1
        ? `スタイル欄に、ジャンルの言葉が${brief.prompt.genres.length}つあります（${brief.prompt.genres.slice(0, 4).map((g) => g.label).join('・')}）。いちばんほしい1つを先頭に置き、合わないものを消すのが先です。` : ''
    case 'key-change-off': {
      const rows = lyrics.source.split(/\r?\n/).filter((l) => /^\s*[[［【].*(key ?change|modulat|転調)/i.test(l)).map((l) => l.trim())
      if (rows.length > 0) return `歌詞に ${rows.slice(0, 2).join('、')} の行があります。転調を頼む言葉なので、まずここから消してください。`
      const hit = wordsIn(brief, /\b(key change( up)?|modulation|modulates?|modulating)\b/)
      return hit.length > 0 ? `スタイル欄に${quote(hit)}があります。転調を頼む言葉なので、まずここから消してください。` : ''
    }
    default: return ''
  }
}
