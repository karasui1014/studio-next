import { oldestCheckedAt, ownKind, rulesFor, SERVICE_LABEL, type ReleaseRule } from '@/core/facts/release'
import { SUNO_CREDITS, SUNO_LIMITS } from '@/core/facts/suno'
import { SUNO_FEATURES_CHECKED_AT } from '@/core/facts/sunoFeatures'
import { allTroubles, buildBrief, closeMood, conflicts, describe, formatMinutes, openChoices, saysMood, type Brief } from './brief'
import { nearTroubles, planNote, routeFor, sourcesFor, TROUBLES, type Attempt, type Trouble } from './fixRoutes'
import { hintFor } from './hints'
import { chorusIdeas, titleIdeas } from './ideas'
import { formatBpm, genreDefaults, uniqueBy } from './read'
import { buildSheet, CORE_CHARS, editProse, findArtist, genreIn } from './sheet'
import type { Choice, ProducerInput, ProducerResult, Sheet, Stage, Step } from './types'

/**
 * 次にやることを、順番に並べる。
 *
 * ■ 約束
 * - 端末の中だけで動く。AIは呼ばず、外へ何も送らない。同じ入力なら同じ答え。
 * - 段階で順番を変える。作る前は「決めること」、直すときは「直す手」、公開前は「確かめること」が先。
 * - そろっている人にも、必ず次の一歩を出す（「問題ありません」で終わらせない）。
 * - 音は聴いていない。直るとは約束せず、試す候補として出す。
 */

interface Ranked { rank: number; step: Step }

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

/** 歌詞が英語中心か（1行の長さの目安が違うため） */
const mostlyEnglish = (s: string) => (s.match(/[a-z]/gi)?.length ?? 0) > s.length / 2

// ---------- まだ決まっていないもの ----------

const CHOICE_STEP: Record<Choice['field'], Pick<Step, 'id' | 'title' | 'short' | 'why'> & { rank: number }> = {
  genre: {
    id: 'suno-missing-genre', rank: 10, title: 'ジャンルを決める', short: 'ジャンル',
    why: 'ジャンルは曲の土台です。書いていないと、作るたびに違う種類の曲になりやすくなります。',
  },
  singer: {
    id: 'suno-missing-vocal', rank: 12, title: '歌う声を決める', short: '声',
    why: '声の指定が見当たりません。書いていないと、作るたびに違う声になりやすい所です。',
  },
  mood: {
    id: 'suno-missing-mood', rank: 16, title: '雰囲気を決める', short: '雰囲気',
    why: '「切ない」「前向き」のような、気持ちを表す言葉が見当たりません。同じジャンルでも、これで別の曲になります。',
  },
  bpm: {
    id: 'suno-missing-tempo', rank: 18, title: 'テンポを決める', short: 'テンポ',
    why: '曲の速さの指定が見当たりません。数字で書くと、思った速さに近づきやすくなります。',
  },
}

function choiceSteps(choices: Choice[], brief: Brief): Ranked[] {
  return choices.map((choice) => {
    const { rank, ...base } = CHOICE_STEP[choice.field]
    if (choice.field === 'singer' && brief.voiceQuality) {
      base.why = `声の感じ（${brief.singerLabel.replace('（声の感じ）', '')}）は読み取れました。だれの声かも決めておくと、作るたびに変わりにくくなります。`
    }
    return {
      rank,
      step: {
        ...base, target: 'style', detected: true, choice,
        how: ['下の候補から選ぶと、スタイル欄に入ります。ぴったりのものが無ければ、「くわしく伝える」に自分の言葉で書いてください。'],
      },
    }
  })
}

// ---------- スタイル欄 ----------

function styleSteps(brief: Brief, sheet: Sheet): Ranked[] {
  const { prompt, input } = brief
  const out: Ranked[] = []
  const push = (rank: number, step: Omit<Step, 'target' | 'detected'>) =>
    out.push({ rank, step: { target: 'style', detected: true, ...step } })
  if (prompt.form === 'empty') return out

  const artist = findArtist(input.sunoPrompt)
  if (artist) {
    push(8, {
      id: 'suno-artist-name', short: '人の名前',
      title: '歌手やバンドの名前を、音の特徴に書き替える',
      why: `「${artist}」と書かれています。スタイル欄に実在のアーティスト名を入れると、作るのに失敗することがあります。`,
      how: ['その人の曲の、声・楽器・年代・テンポを言葉にして置き替えます。', '例：breathy female vocals, 90s style, clean electric guitar'],
    })
  }
  if (!artist && prompt.likes.length > 0) {
    push(8, {
      id: 'suno-artist-name', short: '人の名前',
      title: `「${prompt.likes[0]}」を、音の特徴に書き替える`,
      why: 'これが歌手・バンド・作品の名前なら、スタイル欄には使わないほうが安全です。実在のアーティスト名を入れると、作るのに失敗することがあります。',
      how: ['その曲の、声・楽器・年代・テンポを言葉にして、書き足します。下の「スタイル欄」からは、名前を外してあります。', '例：breathy female vocals, 90s style, clean electric guitar'],
    })
  }
  if (prompt.japanese) {
    push(17, {
      id: 'suno-japanese', short: '英語への置き替え',
      title: 'プロンプトを、英語に置き替えたものと入れ替える',
      why: '指定はきちんと書かれています。ただ、スタイル欄の言葉は英語で書かれた例が多いので、英語にして試すのがおすすめです。',
      how: ['下の「スタイル欄」に、英語にしたものを用意しました。', '日本語のままと英語の両方で作って、比べてみるのも手です。'],
      ...(prompt.untranslated.length > 0
        ? { notes: [`英語にできなかった言葉があります：${prompt.untranslated.map((u) => `「${u}」`).join('')}。必要なら、英語にして足してください。サビやイントロのような場所の話は、歌詞の見出しに書くと伝わりやすくなります。`] }
        : {}),
    })
  }

  // 欄に書いたことと、プロンプトの食い違い
  const gaps: string[] = []
  const vibe = brief.troubles.some((t) => t.id === 'vibe') || brief.inferred.some((t) => t.id === 'vibe')
  if (brief.otherGenre && brief.genre) {
    gaps.push(`ジャンルが、欄では「${brief.genre.label}」、プロンプトでは「${brief.otherGenre.label}」です。`)
  }
  const moodGap = prompt.moods.find((p) => brief.moods.some((m) => brief.fieldMoods.includes(m.id) && conflicts(m.id, p.id)))
  if (moodGap && !vibe) {
    gaps.push(`雰囲気が、欄では「${brief.moods.find((m) => conflicts(m.id, moodGap.id))!.label}」、プロンプトでは「${moodGap.label}」です。`)
  }
  if (brief.bpm && prompt.bpm && (brief.bpm.min !== prompt.bpm.min || brief.bpm.max !== prompt.bpm.max)) {
    gaps.push(`テンポが、BPM の欄では ${formatBpm(brief.bpm)}、プロンプトでは ${formatBpm(prompt.bpm)} です。`)
  }
  if (brief.voice && prompt.voice?.singer && prompt.voice.singer !== brief.singer) {
    gaps.push(`声が、「くわしく伝える」では「${brief.singerLabel}」、プロンプトでは「${prompt.voice.label}」です。`)
  }
  if (gaps.length > 0) {
    // 文章の中は全部は直せないので、直していない所を「合わせてあります」と言わない
    const edit = prompt.form === 'prose' ? editProse(brief, vibe) : null
    const over = prompt.source.length > SUNO_LIMITS.style
    push(15, {
      id: 'style-mismatch', short: '食い違い',
      title: '食い違っている指定を、どちらかにそろえる',
      why: gaps.join(''),
      how: over
        ? ['プロンプトが長すぎるので、こちらでは直していません。縮めるときに、一緒にそろえてください。']
        : [
          ...(!edit || edit.changed.length > 0
            ? [edit
              ? `下の「スタイル欄」では、${edit.changed.map(([a, b]) => `「${a}」を「${b}」に`).join('、')}書き替えてあります。`
              : '下の「スタイル欄」は、「くわしく伝える」で選んだほうに合わせてあります。']
            : []),
          ...(edit?.manual ?? []),
          'プロンプトのほうが正しいときは、「くわしく伝える」のその欄を空にして、もう一度見てください。',
        ],
    })
  }

  // 狙いが、プロンプトに入っているか
  const lost = brief.moods.filter((m) => !saysMood(prompt, m) && !prompt.moods.some((p) => closeMood(p.id, m.id)))
  const pair = prompt.form === 'tags'
    ? prompt.moods.flatMap((a, i) => prompt.moods.slice(i + 1).filter((b) => conflicts(a.id, b.id)).map((b) => [a, b] as const))[0]
    : undefined
  if (!pair && !vibe && !moodGap && prompt.moods.length > 0 && brief.moods.length > 0 && lost.length === brief.moods.length) {
    const against = prompt.moods.find((p) => lost.some((l) => conflicts(l.id, p.id)))
    push(20, {
      id: 'aim-not-in-prompt', short: '狙いの雰囲気',
      title: against ? '狙いとプロンプトの、どちらの雰囲気にするかを決める' : '狙いの雰囲気を、プロンプトにも書く',
      why: against
        ? `狙いからは「${lost[0].label}」、プロンプトからは「${against.label}」と読み取れます。この2つは打ち消し合いやすい組です。`
        : `狙いから読み取れる「${lost[0].label}」が、プロンプトに見当たりません。`,
      how: against
        ? ['狙いに合わせるなら、プロンプトの雰囲気の言葉を消して、書き替えます。', 'プロンプトのほうが合っているなら、このままで大丈夫です。']
        : sheet.style.includes(lost[0].tag)
          ? [`下の「スタイル欄」には ${lost[0].tag} を足してあります。`]
          : prompt.moods.length < 3
            ? [`スタイル欄に ${lost[0].tag} を足します。`]
            : [`雰囲気の言葉がすでに${prompt.moods.length}つあるので、合わないものを1つ消して、${lost[0].tag} に入れ替えます。`],
    })
  }

  if (prompt.form === 'tags') {
    if (pair) {
      push(19, {
        id: 'suno-mood-conflict', short: '打ち消し合う雰囲気',
        title: '打ち消し合う雰囲気を、片方にする',
        why: `「${pair[0].label}」と「${pair[1].label}」が両方書かれています。逆向きの言葉なので、どちらも中途半端になりやすい組です。`,
        how: [
          brief.moods.length > 0
            ? `狙いから読み取れるのは「${brief.moods[0].label}」です。それに近いほうだけを残します。${lost.length > 0 && !prompt.moods.some((p) => closeMood(p.id, brief.moods[0].id)) ? `近いものが無ければ、${brief.moods[0].tag} に書き替えます。` : ''}`
            : '曲でいちばん感じてほしいほうを1つ残します。',
          '「Aメロは静かに、サビは激しく」のように場所で分けたいときは、スタイル欄ではなく、歌詞の見出しに書きます。',
        ],
      })
    }
    const kept = prompt.tokens.filter((t) => t.kind !== 'unwanted')
    if (kept.length > 15) {
      const moods = kept.filter((t) => t.kind === 'mood')
      const insts = kept.filter((t) => t.kind === 'instrument')
      push(40, {
        id: 'suno-many-tags', short: '言葉の数',
        title: `言葉を、${kept.length}個から12個くらいまで減らす`,
        why: '言葉が多いと、1つずつの効きが薄まりやすく、後ろのほうは読まれにくくなります。',
        how: [
          ...(moods.length > 2 ? [`雰囲気の言葉が${moods.length}つあります（${moods.map((t) => t.text).join('、')}）。いちばん近い2つだけを残します。`] : []),
          ...(insts.length > 3 ? [`楽器が${insts.length}つあります。主役の2つを残し、あとは Suno に任せます。`] : []),
          'ジャンル・声・テンポは、そのまま残します。',
        ],
      })
    }
  }

  const like = genreDefaults(brief.genre ?? undefined)
  if (brief.bpm && like) {
    const [min, max] = like.bpm
    // 140 と 70 のように、倍・半分で数えることがあるので、それも範囲に入れる
    const inside = [1, 2, 0.5].some((k) => brief.bpm!.max * k >= min * 0.88 && brief.bpm!.min * k <= max * 1.12)
    if (!inside) {
      push(30, {
        id: 'suno-bpm-range', short: 'テンポとジャンル',
        title: 'テンポが、狙いどおりかを確かめる',
        why: `「${brief.genre!.label}」でよく使われるのは ${min}〜${max} BPM で、${formatBpm(brief.bpm)} は離れています。`,
        how: ['わざとなら、このままで大丈夫です。意外な組み合わせは、個性にもなります。', `迷っているなら、${like.bpm[2]} BPM でも1回作って、比べてください。`],
      })
    }
  }

  const length = input.sunoPrompt.trim().length
  if (length > SUNO_LIMITS.style) {
    push(14, {
      id: 'suno-too-long', short: '長さ',
      title: `スタイル欄を、${SUNO_LIMITS.style.toLocaleString()}字以内に縮める`,
      why: `いま ${length.toLocaleString()}字です。目安の上限（${SUNO_LIMITS.style.toLocaleString()}字）を超えた分は、使われないおそれがあります。`,
      how: ['「2番のあとでピアノだけにする」のような場所の話は、歌詞欄の見出しに移します。', 'ジャンル・雰囲気・声・テンポは、前の200字に残します。'],
    })
  } else if (length >= 600 || prompt.form === 'prose') {
    const head = input.sunoPrompt.slice(0, CORE_CHARS)
    const late: string[] = []
    if (prompt.genres.length > 0 && !genreIn(brief, head)) late.push('ジャンル')
    if (prompt.voice && !/vocal|voice|singer|instrumental|choir|duet|rap/i.test(head)) late.push('声')
    if (prompt.bpm && !new RegExp(String(prompt.bpm.min)).test(head)) late.push('テンポ')
    if (length > CORE_CHARS && late.length > 0) {
      push(25, {
        id: 'suno-core-late', short: '大事な指定の位置',
        title: `${late.join('と')}を、前のほうに置く`,
        why: `長い指示でも使えますが、よく見られるのは前のほうです。${late.join('と')}が、最初の${CORE_CHARS}字の外にあります。`,
        how: sheet.styleNotes.some((n) => n.startsWith('いちばん前に'))
          ? ['下の「スタイル欄」では、いちばん前に置き直しました。']
          : ['その部分を切り取って、いちばん前に貼り直してください。こちらでは動かしていません。'],
      })
    }
  }

  if (!prompt.hasInstrument && brief.instruments.length === 0) {
    push(38, {
      id: 'suno-missing-instruments', short: '主役の楽器',
      title: '主役にしたい楽器を、2つまで書く',
      why: '楽器の指定が見当たりません。主役が決まっていると、伴奏がまとまりやすくなります。',
      how: like
        ? [`「${brief.genre!.label}」でよく使うのは ${like.inst.slice(0, 2).join('、')} です。${like.inst.some((i) => sheet.style.includes(i)) ? '下の「スタイル欄」に足してあります。' : '合うものがあれば、スタイル欄に足してください。'}`]
        : ['好きな曲を思い出して、いちばん耳に残る楽器を1つ書いてください。'],
    })
  }
  return out
}

// ---------- 歌詞 ----------

function lyricSteps(brief: Brief): Ranked[] {
  const { lyrics, input } = brief
  const out: Ranked[] = []
  const push = (rank: number, step: Omit<Step, 'detected'>) => out.push({ rank, step: { detected: true, ...step } })
  if (lyrics.lines.length === 0 || brief.instrumental) return out

  if (!lyrics.hasHeadings) {
    push(13, {
      id: 'lyrics-no-sections', target: 'lyrics', short: '歌詞の見出し',
      title: '歌詞に、[Verse] や [Chorus] の見出しを付ける',
      why: 'どこがサビか分からないまま作ると、曲の山が思わぬ所に来ることがあります。',
      how: lyrics.source.trim().split(/\n\s*\n/).length >= 2
        ? ['下に、見出しを付けた歌詞を用意しました（推定です）。サビの場所が合っているかだけ、確かめてください。']
        : ['Aメロ・Bメロ・サビの切れ目に、空行を入れます。', 'それぞれの上に、[Verse 1]・[Pre-Chorus]・[Chorus] と書きます。'],
    })
  }

  const wantsShort = input.destinations.some((d) => d === 'shorts' || d === 'tiktok-instagram')
  if (wantsShort && lyrics.startsWithChorus !== true) {
    push(22, {
      id: 'structure-hook-first', target: 'lyrics', short: 'ショート用の出だし',
      title: 'ショート用に、サビから始まる版を考える',
      why: 'ショート動画は、最初の1〜2秒で続きを見るかどうかが決まりやすいためです。いまの歌詞は、サビ始まりではないようです。',
      how: ['いちばん手軽なのは、できた曲のサビだけを切り出すことです。', '曲ごと作るなら、歌詞の先頭にサビを置いた短い版を、別に作ります。'],
    })
  }

  if (lyrics.lines.length >= 4 && !lyrics.hook) {
    const chorus = lyrics.sections.find((s) => s.kind === 'chorus' && s.lines.length > 0)
    const line = chorus?.lines[0] ?? ''
    push(24, {
      id: 'lyrics-no-hook-repeat', target: 'lyrics', short: 'くり返す一行',
      title: 'くり返す一行（フック）を、1つ決める',
      why: '2回以上出てくる言葉が見当たりません。くり返す一行があると、1回聴いただけでも残りやすくなります。',
      how: [
        line ? `サビの最後に、1行目の「${cut(line, 20)}」をもう一度置くのが、いちばん簡単です。` : 'サビで一番伝えたい1行を選び、サビの最後にもう一度置きます。',
        'わざとくり返さない歌詞なら、このままで大丈夫です。',
      ],
    })
  }

  // 長さに対して歌詞が足りているか。1分あたりの文字数は、曲の速さで大きく変わるので、幅をもって見る
  const minutes = brief.minutes
  const need = minutes !== null ? Math.round(minutes * 60) : 100
  if (lyrics.length < need && !(minutes !== null && minutes < 1)) {
    push(26, {
      id: 'lyrics-short', target: 'lyrics', short: '歌詞の量',
      title: minutes !== null ? `${formatMinutes(minutes)}の曲にするには、歌詞を足す` : '曲の長さに、歌詞の量を合わせる',
      why: minutes !== null
        ? `歌う部分は ${lyrics.length}字です。大まかな目安（1分に60〜120字）だと、${formatMinutes(minutes)}には少なめです。足りないと、同じ所のくり返しや、長い間奏で埋まることがあります。`
        : `歌う部分は ${lyrics.length}字で、${lyrics.length < 60 ? '1分に満たない' : '1分前後の'}分量です（1分に60〜120字が大まかな目安）。1回で最長${SUNO_LIMITS.songMinutes}分まで作れるので、長い曲にしたいなら足りません。`,
      how: ['1番と同じ形で、2番を書き足します。1番から時間が進んだ場面にすると、書きやすくなります。', 'もともと短い曲や、間奏を長く聴かせる曲なら、このままで大丈夫です。'],
    })
  }
  if (input.lyrics.length > SUNO_LIMITS.lyrics) {
    push(14, {
      id: 'lyrics-too-long', target: 'lyrics', short: '歌詞の長さ',
      title: `歌詞欄を、${SUNO_LIMITS.lyrics.toLocaleString()}字以内に縮める`,
      why: `いま ${input.lyrics.length.toLocaleString()}字で、目安の上限を超えています。`,
      how: ['前半と後半に分け、後半は Extend（続きを足す機能）で作ります。'],
    })
  }

  const long = lyrics.lines.filter((l) => l.replace(/\s/g, '').length > (mostlyEnglish(l) ? 60 : 28))
  // ラップは言葉を詰めて歌うものなので、長い行を直させない
  const rap = /rap/.test(brief.voice) || /rap/i.test(input.sunoPrompt) || brief.genre?.like === 'hiphop' || brief.genre?.like === 'trap'
  if (long.length > 0 && !rap) {
    push(42, {
      id: 'lyrics-long-lines', target: 'lyrics', short: '長い行',
      title: '長い行を、2行に分ける',
      why: `1行に言葉を詰めすぎると、早口になって聞き取りにくくなります。長い行が${long.length}行あります。`,
      how: ['意味の切れ目で改行します。切れない行は、言葉を2〜3割減らします。'],
      example: `「${cut(long[0], 34)}」`,
    })
  }

  const title = input.title.trim()
  if (title && title.length <= 12 && !lyrics.lines.join('\n').toLowerCase().includes(title.toLowerCase())) {
    push(44, {
      id: 'lyrics-title-disconnect', target: 'title', short: '曲名と歌詞',
      title: `曲名「${title}」を、歌詞のどこかに入れるかを決める`,
      why: '曲名が歌詞に出てこないようです。歌の中で曲名を聞くと、あとから曲を探してもらいやすくなります。',
      how: [
        'サビの最初か最後の行に入れるのが、いちばん残りやすい場所です。',
        lyrics.hook ? `逆に、くり返している「${cut(lyrics.hook, 14)}」を曲名にする手もあります。` : '雰囲気で付けた曲名なら、このままで大丈夫です。',
      ],
    })
  }
  return out
}

// ---------- 困りごと ----------

function troubleSteps(brief: Brief, stage: Stage, troubles: Trouble[]): Ranked[] {
  const { keep } = brief
  // 「ノイズ」と「音が安っぽい」は、どちらも Remaster から始まる。並べるだけだと、2回かけるのかと迷う
  let remastered = ''
  return troubles.map((t, i): Ranked => {
    const extra: string[] = []
    if (brief.inferred.includes(t) && !brief.input.note.includes(t.label)) {
      extra.push(`書いてもらった「気になること」から、「${t.label}」と読み取りました。`)
    }
    if (stage === 'fix' && t.id === 'vibe' && brief.moods.length === 0) {
      extra.push('「狙い」に、どんな雰囲気にしたいかを書くと、スタイル欄をそれに合わせて直します。')
    }
    if (t.id === 'muffled' && brief.genre?.id === 'lofi') {
      extra.push('ローファイは、少しこもった音が持ち味のジャンルです。歌詞が聞き取れるなら、直さなくてもよいかもしれません。')
    }
    const hint = hintFor(t, brief)
    if (hint) extra.push(hint)
    const asked = brief.instrumental ? t.preventInst ?? '歌なしの曲では、この準備は要りません。' : t.prevent
    const sourced = (list: { label: string; url: string }[]) =>
      (list.length > 0 ? { sources: list, asOf: SUNO_FEATURES_CHECKED_AT } : {})
    if (stage === 'make') {
      return {
        rank: 34 + i / 100,
        step: {
          id: `trouble-${t.id}`, target: t.prevent ? 'style' : 'song', short: t.label, detected: false,
          title: t.prevent ? `「${t.label}」を防ぐ準備をしておく` : `「${t.label}」は、曲ができてから直す`,
          why: t.prevent ? '前もって手を打っておくと、作り直す回数を減らせることがあります。' : 'これは、できた曲を聴かないと決められない所です。',
          how: [(t.prevent && asked) || '曲ができたら、上の段階で「曲はできたが、直したい」を選んでください。直す機能を出します。'],
          check: t.prevent && !(brief.instrumental && /歌|声|サビ/.test(t.check)) ? t.check : undefined, notes: extra,
          ...(t.prevent ? sourced(sourcesFor([], asked ?? '')) : {}),
        },
      }
    }
    const route = routeFor(t, brief.plan, Boolean(keep))
    const note = planNote(brief.plan, route.first.feature)
    if (note) extra.push(note)
    if (keep) {
      extra.push(route.first.remake
        ? `作り直すと、残したい「${cut(keep, 20)}」も変わることがあります。いまの曲は、消さずに残しておいてください。`
        : `残したい「${cut(keep, 20)}」が変わりにくい手から並べています。それでも少し変わることはあります。`)
    }
    const howOf = (a: Attempt) => (brief.instrumental && a.inst) || a.how
    if (route.first.title.includes('Remaster')) {
      if (remastered) extra.unshift(`「${remastered}」の手順と同じ Remaster です。先に1回だけかけて、両方が直ったかをまとめて聴いてください。`)
      else remastered = t.label
    }
    if (brief.instrumental && howOf(route.first).some((h) => /歌詞|歌の/.test(h))) {
      extra.push('歌なしの曲なので、手順の中の歌詞や歌の話は、とばしてください。')
    }
    if (t.id === 'vibe' && brief.prompt.form === 'prose') extra.push(...editProse(brief, true).manual.filter((m) => m.startsWith('雰囲気')))
    const nextNote = route.next ? planNote(brief.plan, route.next.feature) : ''
    return {
      rank: 20 + i,
      step: {
        id: `trouble-${t.id}`, target: 'song', short: t.label, detected: false,
        title: route.reordered ? route.first.title : t.title,
        why: route.reordered
          ? `「${t.label}」を直す手のうち、${route.locked.length > 0 ? 'いまのプランで使える' : '曲を作り直さずに済む'}ものから選びました。`
          : t.why,
        how: howOf(route.first), check: t.check,
        ...sourced(sourcesFor([route.first.feature], howOf(route.first).join(''))),
        fallback: route.next
          ? {
            title: route.next.title,
            how: nextNote ? [...howOf(route.next), nextNote] : howOf(route.next),
            sources: sourcesFor([route.next.feature], howOf(route.next).join('')),
          }
          : undefined,
        notes: [
          ...extra,
          ...(route.locked.length > 0 ? [`いまのプランでは使えないので、外した手があります：${route.locked.join('、')}`] : []),
        ],
      },
    }
  })
}

// ---------- 公開のルール ----------

function ruleStep(rule: ReleaseRule): Step {
  return {
    id: `release-${rule.id}`, target: 'release', short: rule.title, detected: false,
    title: rule.title, why: rule.text, how: [rule.action],
    service: SERVICE_LABEL[rule.service], severity: rule.severity, asOf: rule.asOf,
    sources: [{ label: '元の案内', url: rule.sourceUrl }, ...(rule.moreUrl ? [{ label: 'もう1つの説明', url: rule.moreUrl }] : [])],
  }
}

const STREAMING = ['spotify', 'apple-music', 'tidal']

function releaseSteps(brief: Brief, rules: ReleaseRule[]): Ranked[] {
  const { input } = brief
  const out: Ranked[] = []
  if (input.destinations.length === 0) {
    out.push({
      rank: 0,
      step: {
        id: 'release-pick', target: 'release', short: '公開先', detected: true,
        title: '公開先を選ぶ', why: '確かめることは、出す場所によってまったく違います。',
        how: ['上の「公開先」の札から選んで、もう一度見てください。まだ迷っているなら、候補を全部選んで比べられます。'],
      },
    })
  }
  const stream = input.destinations.filter((d) => STREAMING.includes(d))
  if (stream.length > 0 && !input.destinations.some((d) => d === 'tunecore-jp' || d === 'distrokid')) {
    out.push({
      rank: 1.5,
      step: {
        id: 'release-distributor', target: 'release', short: '配信代行', detected: true,
        title: '配信代行を決める',
        why: 'Spotify などの配信サービスには、ふつう、TuneCore Japan や DistroKid のような配信代行を通して出します。AIの曲の条件は、代行ごとに違います。',
        how: ['使う代行を決めて、「公開先」にも足してください。その代行のルールも出します。'],
      },
    })
  }
  const base = { stop: 1, must: 2, care: 3, know: 4 }
  rules.filter((r) => r.severity !== 'know').forEach((r, i) => {
    out.push({ rank: base[r.severity] + i / 100, step: ruleStep(r) })
  })
  if (input.destinations.some((d) => d === 'shorts' || d === 'tiktok-instagram')) {
    out.push({
      rank: 3.9,
      step: {
        id: 'release-shorts-cut', target: 'release', short: 'ショートの切り出し', detected: false,
        title: 'サビから始まる短い動画を、1本切り出す',
        why: 'ショート動画は、最初の1〜2秒で続きを見るかどうかが決まりやすいためです。',
        how: ['サビの頭の、歌い出しちょうどから始めます。', '歌詞を画面に大きく出すと、音を出せない人にも伝わります。', '全部を聴ける動画への行き方（関連動画など）を付けておきます。'],
      },
    })
  }
  return out
}

// ---------- 最後の一歩 ----------

function generateStep(brief: Brief): Step {
  const { input, scenes } = brief
  const peak = brief.instrumental ? '真ん中あたり' : 'サビ'
  const who = input.audience.trim()
  const { keep } = brief
  return {
    id: 'next-generate', target: 'next', short: '聴き比べ', detected: false,
    title: `2曲作って、最初の10秒と${peak}だけを聴き比べる`,
    why: `全部を聴く前に、出だしと${peak}の2か所で選ぶと、早く決められます。`,
    how: [
      '下の「Suno に入れるもの」を、欄ごとにコピーして貼ります。',
      `1回作ると2曲できます（${SUNO_CREDITS.song}クレジット）。`,
      `聴くときの見方：${scenes[0]?.tip ?? (brief.instrumental ? '主役のメロディを、1回聴いただけで思い出せるか' : '歌い出しの前に、どんな曲か想像できるか')}。`,
      ...(who ? [`「${cut(who, 24)}」に聴かせる場面を思い浮かべて、途中で止めたくなる所がないかを見ます。`] : []),
      ...(keep ? [`残したい「${cut(keep, 20)}」が、ちゃんと入っているかを確かめます。`] : []),
      ...(brief.minutes !== null && brief.minutes > SUNO_LIMITS.songMinutes ? [`1回で作れるのは最長${SUNO_LIMITS.songMinutes}分です。まず短く作り、気に入ったら Extend（続きを足す機能）で伸ばします。`] : []),
      '違うと思ったら、変えるのは1回に1つだけにします。何が効いたかが分かります。',
    ],
    notes: ['曲ができたら、上の段階で「曲はできたが、直したい」を選ぶと、直し方を出します。'],
  }
}

function pickTroubleStep(brief: Brief): Step {
  return {
    id: 'fix-pick', target: 'song', short: '気になる所', detected: true,
    title: '気になる所を、1つに決める',
    why: '一度にいくつも直すと、何が効いたのか分からなくなるためです。',
    how: [
      '最初の10秒・1番のサビ・最後の20秒、の3か所だけを聴きます。',
      '「地味」「こもる」「長い」のように、ひとことで書き出します。',
      '上の「困りごと」から近いものを選んで、もう一度見てください。',
      ...(brief.input.audience.trim() ? [`「${cut(brief.input.audience.trim(), 24)}」が聴いたら、どこで止めるかを考えると見つけやすくなります。`] : []),
    ],
    ...(brief.keptFromNote.length > 0 || brief.fine.length > 0 ? {
      notes: [
        ...(brief.keptFromNote.length > 0 ? [`「${cut(brief.keptFromNote.join('・'), 40)}」は、変えたくない所として覚えておきます。気になる所を選ぶと、ここが変わりにくい直し方から出します。`] : []),
        ...(brief.fine.length > 0 ? [`「${cut(brief.fine.join('・'), 40)}」は、困っていない所と読み取りました。直したい所なら、困りごとの札から選んでください。`] : []),
      ],
    } : {}),
  }
}

function noteStep(brief: Brief): Step {
  // 2つ以上あるときは、1つずつ聞く。まとめて聞くと、どれの答えか分からなくなる
  const [note, ...others] = brief.unmatched
  return {
    id: 'note-unmatched', target: 'song', short: '気になること', detected: true,
    title: `「${cut(note, 24)}」に近いものを選ぶ`,
    why: `${brief.inferred.length > 0 ? '書いてもらった「気になること」のうち、ここは' : 'この言葉だけでは、'}どの直し方が合うかを決められませんでした。いちばん近いものを選んでもらえれば、直し方を出します。`,
    near: nearTroubles(note, [...brief.troubles, ...brief.inferred].map((t) => t.id)).map((t) => ({ id: t.id, label: t.label, for: note })),
    ...(note.length > 24 ? { example: `「${note}」` } : {}),
    ...(others.length > 0 ? { notes: [`${others.slice(0, 3).map((o) => `「${cut(o, 24)}」`).join('')}も読み取れていません。1つ選ぶと、次に出します。`] } : {}),
    how: [
      '迷ったら、いちばん気になる所をもう一度聴いて、声・楽器・言葉・長さのどれの話かを考えると、選びやすくなります。',
      '近いものが無ければ、いちばん下の「AIに相談する文」をコピーして、ふだん使っているAIに聞いてみてください。この内容も入れてあります。',
    ],
  }
}

function compareStep(brief: Brief): Step {
  const { keep } = brief
  return {
    id: 'next-compare', target: 'next', short: '聴き比べ', detected: false,
    title: '直した曲と元の曲を続けて聴き、よいほうを残す',
    why: '直した直後は、新しいほうがよく聞こえがちです。元の曲と比べると、落ち着いて選べます。',
    how: [
      '音の大きさをそろえて、同じ所を続けて聴きます。',
      ...(keep ? [`残したい「${cut(keep, 20)}」が、消えていないかを確かめます。`] : []),
      '迷ったら、次の日にもう一度だけ聴いて決めます。',
    ],
  }
}

// ---------- 良いところ ----------

function goodPoints(brief: Brief): string[] {
  const { prompt, lyrics, input } = brief
  const out: string[] = []
  if (prompt.genres.length > 0 && prompt.hasMood && prompt.voice && (prompt.bpm || prompt.tempoWord)) {
    out.push('プロンプトに、ジャンル・雰囲気・声・テンポの4つがそろっています。')
  }
  if (lyrics.hasHeadings && lyrics.sections.some((s) => s.kind === 'chorus')) out.push('歌詞に見出しがあり、サビの場所がはっきりしています。')
  if (lyrics.hook) out.push(`「${cut(lyrics.hook, 18)}」がくり返されていて、耳に残る形になっています。`)
  if (lyrics.startsWithChorus && input.destinations.includes('shorts')) out.push('サビから始まっているので、ショートに向いた形です。')
  if (input.title.trim() && lyrics.lines.join('\n').toLowerCase().includes(input.title.trim().toLowerCase())) out.push(`曲名「${input.title.trim()}」が、歌詞の中に出てきます。`)
  if (brief.keep) out.push(`残したい所（${cut(brief.keep, 24)}）が決まっています。迷ったときの物差しになります。`)
  return out.slice(0, 4)
}

// ---------- まとめ ----------

export function analyze(input: ProducerInput): ProducerResult {
  const stage: Stage = input.stage || 'make'
  const brief = buildBrief(input)
  const troubles = allTroubles(brief, TROUBLES)
  const rules = rulesFor({
    destinations: input.destinations, version: input.version, ownParts: input.ownParts,
    free: input.plan === '' ? null : input.plan === 'free',
  })
  const ranked: Ranked[] = []
  let choices: Choice[] = []
  let sheet: ProducerResult['sheet'] = null
  let shownRules: ReleaseRule[] = []

  if (stage === 'release') {
    shownRules = input.destinations.length > 0 ? rules : rules.filter((r) => r.service === 'suno')
    ranked.push(...releaseSteps(brief, shownRules))
    if (brief.unmatched.length > 0) ranked.push({ rank: 5, step: noteStep(brief) })
    // 公開の前に困りごとが残っているなら、出す前に直すほうが先
    ranked.push(...troubleSteps(brief, 'fix', troubles).map((r) => ({
      rank: 0.5 + r.rank / 1000,
      step: { ...r.step, notes: ['困りごとが選ばれたままなので、公開の前に直すものとして先に出しています。直し終わっていたら、「できた」を押してください。', ...(r.step.notes ?? [])] },
    })))
    // 手順が「下の歌詞欄に用意しました」と言うものは、公開の段階でも必ず出す
    if (troubles.some((t) => t.cues) && !brief.instrumental) {
      sheet = { ...buildSheet(brief, troubles), style: '', styleNotes: [], exclude: '', excludeNote: '' }
    }
    ranked.push(...lyricSteps(brief).filter((r) => r.step.id === 'lyrics-title-disconnect').map((r) => ({ ...r, rank: 6 })))
  } else {
    // 直すときは、プロンプトを貼っていない人にまで「ジャンルが無い」とは言わない
    const askStyle = stage === 'make' || brief.prompt.form !== 'empty'
    choices = askStyle ? openChoices(brief) : []
    const built = buildSheet(brief, troubles)
    const textSteps = [...choiceSteps(choices, brief), ...styleSteps(brief, built), ...lyricSteps(brief)]
    if (stage === 'make') {
      ranked.push(...textSteps, ...troubleSteps(brief, 'make', troubles), { rank: 90, step: generateStep(brief) })
    } else {
      if (troubles.length === 0 && brief.unmatched.length === 0) ranked.push({ rank: 5, step: pickTroubleStep(brief) })
      ranked.push(...troubleSteps(brief, 'fix', troubles))
      ranked.push(...textSteps.map((r) => ({
        rank: 100 + r.rank,
        step: { ...r.step, notes: [...(r.step.notes ?? []), 'これは、作り直すときに効く直しです。いまの曲が気に入っているなら、後回しで大丈夫です。'] },
      })))
      ranked.push({ rank: 90, step: compareStep(brief) })
    }
    if (brief.unmatched.length > 0) ranked.push({ rank: 33, step: noteStep(brief) })
    if (input.destinations.length > 0) {
      shownRules = rules
      // 作っても出せないおそれがあるものは、作る前に知らせる
      const stops = rules.filter((r) => r.severity === 'stop')
      ranked.push(...stops.map((r, i) => ({ rank: (stage === 'make' ? 9 : 95) + i / 100, step: ruleStep(r) })))
    }
    const known = askStyle || brief.genre !== null || brief.moods.length > 0 || brief.lyrics.lines.length > 0
    // 曲のことが何も分からないのに「スタイル欄」を出すと、いまのスタイルを消して貼ってしまう。歌詞に書く指示だけを出す
    sheet = known ? built : { ...built, style: '', styleNotes: [], exclude: '', excludeNote: '' }
    // 「ラップは入れないでほしい」だけでも、「入れない音」には書ける。使ったのに何も見せないと、読めなかったように見える
    if (!sheet.style && !sheet.lyrics && sheet.cues.length === 0 && !sheet.exclude) sheet = null
  }

  const steps = uniqueBy(ranked.sort((a, b) => a.rank - b.rank).map((r) => r.step), (s) => s.id)
  const know = shownRules
    .filter((r) => (stage === 'release' ? r.severity === 'know' : r.severity !== 'stop'))
    .map(ruleStep)

  return {
    stage,
    reading: describe(brief),
    steps, know,
    rulesCheckedAt: oldestCheckedAt(shownRules),
    sheet, choices, unused: [...brief.unused, ...(sheet?.style ? sheet.skipped : [])],
    good: goodPoints(brief),
    chorusIdeas: stage === 'release' ? [] : chorusIdeas(brief),
    titleIdeas: titleIdeas(brief),
  }
}

/** 公開前の答えを、もっと絞れるときの案内。無ければ空 */
export function narrowingHint(input: ProducerInput): string {
  if (input.stage !== 'release' || input.destinations.length === 0) return ''
  const missing = [
    ownKind(input.ownParts) === 'unknown' ? '「自分で作った部分」' : '',
    !input.version && input.destinations.includes('tunecore-jp') ? '「作った Suno の版」' : '',
    input.plan === '' ? '「ダウンロードしたときのプラン」' : '',
  ].filter(Boolean)
  return missing.length > 0 ? `${missing.join('と')}を選ぶと、当てはまるものだけに絞れます。` : ''
}
