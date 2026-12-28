import { englishHeading, rewriteHeading, rewriteTag, type ParsedStructure } from './structure'

/**
 * 構成と、角かっこの指示について気づいたこと。
 *
 * Suno は、使えるタグの一覧を公式に出していない。だから「まちがい」とは言わず、
 * 「こう書いてあります」「こういう書き方も試せます」までにとどめる。
 */
export interface StructureNote {
  id: 'broken' | 'no-chorus' | 'no-headings' | 'headings-style' | 'empty' | 'paren-direction' | 'tags' | 'preamble' | 'skipped'
  title: string
  detail: string
  /** 関係する行（いまの並びの番号） */
  lines: number[]
  /** 言い切れる直しだけ。行番号 → 直したあとの行 */
  fix?: { label: string; edits: { index: number; text: string }[] }
}

/** （　）の中が、歌う言葉ではなく演奏の指示に見えるもの */
const PAREN_DIRECTION = /^[（(]\s*(?:.*(?:ギター|ピアノ|ドラム|ストリングス|転調|フェード|リピート|くり返し|繰り返し|ささやく|囁く|ささやき|囁き|語りかける|セリフ|台詞|語り|無音|ブレイク|静かに|激しく).*)[)）]$/

/** 見出しの書き方を [Chorus] の形にしたもの。そのままでよければ null */
function toStandard(structure: ParsedStructure, index: number): string | null {
  const heading = structure.info[index].heading
  if (!heading || heading.standard || structure.info[index].type !== 'heading') return null
  const section = structure.sections.find((s) => s.headingLine === index)
  // 「1番」だけの行のすぐ後に「Aメロ」が続くときは、2つの見出しが並んでしまうので触らない
  if (!section || (heading.base === '番' && section.endLine < section.startLine)) return null
  // 「【1番】【Aメロ】」のように番号だけが上の行にあるときは、番号を受けついで [Verse 1] にする
  const above = heading.kind === 'verse' && heading.num === null ? partNumber(structure, index) : null
  return rewriteHeading(above === null ? heading : { ...heading, num: above.num })
}

/** すぐ上に「1番」だけの見出しがあれば、その番号と行 */
function partNumber({ info }: ParsedStructure, index: number): { num: number | null; index: number } | null {
  let i = index - 1
  while (i >= 0 && info[i].type === 'blank') i -= 1
  const heading = i >= 0 && info[i].type === 'heading' ? info[i].heading : null
  return heading?.base === '番' && !heading.direction && heading.num ? { num: heading.num, index: i } : null
}

export function structureNotes(structure: ParsedStructure): StructureNote[] {
  const { info, sections, explicit, lines } = structure
  const notes: StructureNote[] = []
  const lyricCount = info.filter((l) => l.type === 'lyric').length

  const broken = info.flatMap((l, i) => (l.broken ? [i] : []))
  if (broken.length > 0) {
    const edits = broken.flatMap((index) => {
      const heading = info[index].heading
      const text = lines[index].trim()
      // 見出しと分かるときだけ、かっこを足す
      if (!heading) return []
      const open = text[0] === '【' || text.endsWith('】') ? '【' : text[0] === '［' || text.endsWith('］') ? '［' : '['
      const close = open === '【' ? '】' : open === '［' ? '］' : ']'
      return [{ index, text: `${/^[[［【]/.test(text) ? '' : open}${text}${/[\]］】]$/.test(text) ? '' : close}` }]
    })
    notes.push({
      id: 'broken', title: '角かっこの片方がありません',
      detail: '閉じていないと、指示の言葉まで歌われることがあります。', lines: broken,
      ...(edits.length > 0 ? { fix: { label: 'かっこを足す', edits } } : {}),
    })
  }

  if (!explicit && sections.length >= 2) {
    notes.push({
      id: 'no-headings', title: '見出しが書かれていません',
      detail: `空行の区切りから「${sections.map((s) => s.name).join('・')}」と推定して数えています。違っていたら、歌詞に [Verse 1] や [Chorus] を書くと、そのとおりに数えます。`,
      lines: [],
    })
  }

  const headings = structure.headingLineIndexes
  const odd = headings.flatMap((index) => {
    const text = info[index].broken ? null : toStandard(structure, index)
    return text ? [{ index, text }] : []
  })
  // 「1番」だけの行。番号を下の見出しへ移せたら消し、移せなければ残す
  const parts = headings.filter((i) => info[i].heading!.base === '番' && !odd.some((o) => o.index === i))
  const moved = parts.filter((i) => odd.some((o) => info[o.index].heading!.kind === 'verse' && info[o.index].heading!.num === null && partNumber(structure, o.index)?.index === i))
  const stay = parts.filter((i) => !moved.includes(i))
  const names = (list: number[]): string => list.map((i) => `「${lines[i].trim()}」`).join('')
  // 英語にすると言葉が落ちてしまう見出しは、変えずに残していることを伝える
  const left = headings.filter((i) => !info[i].broken && !info[i].heading!.standard && !odd.some((o) => o.index === i) && info[i].heading!.base !== '番')
  if (odd.length > 0) {
    const bare = odd.some((o) => !/^[[［]/.test(lines[o.index].trim()))
    notes.push({
      id: 'headings-style', title: bare ? '角かっこの無い見出しがあります' : '日本語の見出しがあります',
      detail: `${bare ? '[ ] で囲んでいないと、見出しの言葉が歌詞として歌われることがあります。' : '日本語の見出しがどこまで効くかは、公式に書かれていません。'}`
        + 'サビがうまく分かれないときは、英語の見出しを試せます。'
        + (left.length > 0 ? `${names(left)}は、英語にすると伝わらない言葉が出るので、そのまま残します。` : '')
        + (moved.length > 0 ? `${names(moved)}は、番号を下の見出しに移して（[Verse ${info[moved[0]].heading!.num}] など）、行は空けます。` : '')
        + (stay.length > 0 ? `${names(stay)}は、そのまま残します。Suno に貼るときは、消しておくと安心です。` : ''),
      lines: [...odd.map((o) => o.index), ...moved].sort((a, b) => a - b),
      fix: { label: '見出しを [Chorus] の形にそろえる', edits: [...odd, ...moved.map((index) => ({ index, text: '' }))].sort((a, b) => a.index - b.index) },
    })
  }

  if (explicit && lyricCount >= 6 && sections.length >= 2 && !sections.some((s) => s.kind === 'chorus')) {
    notes.push({
      id: 'no-chorus', title: 'サビの見出しが見当たりません',
      detail: 'サビがあるなら、その前に [Chorus] と書くと、どこがサビかを伝えられます。サビの無い曲なら、このままで大丈夫です。', lines: [],
    })
  }

  const empty = sections.filter((s) => s.headingLine !== null && s.endLine < s.startLine
    && ['verse', 'pre', 'chorus', 'bridge'].includes(s.kind) && !s.label.endsWith('番'))
  if (empty.length > 0) {
    notes.push({
      id: 'empty', title: '見出しのあとに歌詞がありません',
      detail: `「${empty.map((s) => s.name).join('・')}」です。前と同じサビを歌わせたいときは、歌詞をもう一度書いておくと伝わりやすくなります。`,
      lines: empty.map((s) => s.headingLine!),
    })
  }

  const inParens = (i: number): boolean => PAREN_DIRECTION.test(lines[i].trim())
  // 「（静かに）」だけの行は、名札としてではなく、こちらで知らせる
  const parens = info.flatMap((l, i) => ((l.type === 'lyric' || (l.type === 'direction' && l.tag)) && inParens(i) ? [i] : []))
  if (parens.length > 0) {
    notes.push({
      id: 'paren-direction', title: '（　）で書いた指示のような行があります',
      detail: '（　）の中は、合いの手として歌われることがあります。歌わせたくない指示なら、[ ] で囲む書き方を試せます。',
      lines: parens,
      fix: {
        label: '[ ] に替える',
        edits: parens.map((index) => ({ index, text: lines[index].trim().replace(/^[（(]\s*/, '[').replace(/\s*[)）]$/, ']') })),
      },
    })
  }

  const tagged = info.flatMap((l, i) => (l.tag && !parens.includes(i) ? [i] : []))
  if (tagged.length > 0) {
    const kinds = [...new Set(tagged.map((i) => info[i].tag!))]
    // 同じ人が続けて歌う行では、指示をくり返さない
    let last = ''
    const edits = lines.flatMap((_, index) => {
      const { tag, sung, type } = info[index]
      if (!tag) {
        if (type !== 'blank') last = ''
        return []
      }
      const next = rewriteTag(tag)
      const text = [...(next === last ? [] : [next]), ...(type === 'lyric' ? [sung.trim()] : [])].join('\n')
      last = next
      return [{ index, text }]
    })
    notes.push({
      id: 'tags', title: '歌い手や歌い方の名札が、歌詞の行に付いています',
      detail: `${kinds.slice(0, 4).map((k) => `「${k}」`).join('')}${kinds.length > 4 ? 'など' : ''}は、拍に入れずに数えています。このまま Suno に貼ると、名札まで歌われることがあります。`
        + '[ ] の指示にして上の行に分ける書き方を試せます（どこまで効くかは、公式に書かれていません）。',
      lines: tagged,
      fix: { label: '名札を [ ] にして、上の行に分ける', edits },
    })
  }

  const skipped = info.flatMap((l, i) => (l.type === 'note' ? [i] : []))
  if (skipped.length > 0) {
    notes.push({
      id: 'skipped', title: '歌わない行として、数えていない行があります',
      detail: '作詞・作曲の名前や、番号だけの行などです。Suno に貼ると歌われることがあるので、貼るときは消しておくと安心です。歌う行がまざっていたら、「1」を「いち」にするなど、書き方を少し変えると数えます。',
      lines: skipped,
    })
  }

  if (sections[0]?.label === '冒頭') {
    notes.push({
      id: 'preamble', title: '最初の見出しより前に、歌詞があります',
      detail: 'このツールでは「冒頭」として数えています。出だしに歌うなら [Intro] か [Verse 1] を付けると、役割が伝わりやすくなります。',
      lines: [sections[0].startLine],
    })
  }
  return notes
}

/**
 * 推定した見出しを足した歌詞。見出しの無い歌詞を Suno に渡すときに使う。
 * 歌詞そのものは1文字も変えない。
 */
export function withEstimatedHeadings(structure: ParsedStructure): string {
  if (structure.explicit) return structure.lines.join('\n')
  const at = new Map(structure.sections.map((s) => [
    s.startLine, englishHeading({ ...s, num: s.kind === 'verse' ? s.num ?? 1 : null }),
  ]))
  return structure.lines.flatMap((line, i) => (at.has(i) ? [at.get(i)!, line] : [line])).join('\n')
}
