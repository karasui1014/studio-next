import { replyFormat } from '@/core/handoff/reply'
import { SUNO_CHECKED_AT, SUNO_SEQUENCE } from '@/core/facts/suno'
import { formatChecked } from '@/core/facts/freshness'
import { videoModel } from '@/core/facts/video'
import { makeGenerationsText, makePlanMemoText } from './export'
import { shotsBySection } from './edit'
import { sceneEn } from './prompts'
import { applyWords } from './ownWords'
import { REPLY_CAMERAS, REPLY_COMPOSITIONS, REPLY_NAME } from './reply'
import { toEnglish } from './words'
import { formatSec, shotSeconds, type MvIdeaInput, type MvPlanDetail, type MvShot, type MvTimelineBlock } from './types'

/**
 * 次の道具へ渡す文。
 * このツールは AI を呼ばないので、AIチャットや Suno へは利用者が自分で貼る。
 * 貼った先で迷わないよう、「何をしてほしいか」と「勝手にしてほしくないこと」まで書く。
 */

const no = (s: Pick<MvShot, 'no'>) => `S${String(s.no).padStart(2, '0')}`
const plain = (s: string) => s.replace(/^見せ場: ?/, '')
const titleOf = (input: MvIdeaInput) => input.title.trim() || '（曲名はまだ決めていません）'

/** AIチャットに相談するための文 */
export function makeChatBrief(input: MvIdeaInput, detail: MvPlanDetail): string {
  const model = videoModel(detail.modelId ?? '')
  const c = detail.consistency
  const lyrics = input.lyrics.trim() || input.timedLyrics?.trim() || ''
  const row = (label: string, value: string | undefined) => (value?.trim() ? `- ${label}：${value.trim()}` : '')
  return [
    'あなたは、ミュージックビデオの監督の相談相手です。下の曲の企画とカット表を読んで、もっと「この曲だけの映像」になるように手伝ってください。',
    '',
    '■ 曲',
    row('曲名', titleOf(input)),
    row('説明', input.description),
    row('ジャンル', input.genre),
    row('感情', input.mood),
    `- 映像の長さ：${formatSec(detail.durationSec)}（${detail.orientation === 'vertical' ? '縦型 9:16' : '横型 16:9'}）`,
    '',
    '■ 企画',
    row('題', detail.conceptTitle),
    row('内容', detail.overview),
    row('冒頭', detail.opening3s),
    row('サビ', detail.chorusHighlight),
    row('最後', detail.lastScene),
    row('人物', [c.characters, c.ageRange, c.hair, c.outfit].filter(Boolean).join('、')),
    row('色と光', [c.colors, c.light].filter(Boolean).join('／')),
    row('画風', c.texture),
    row('使う動画AI', model ? `${model.name}（1回${model.minSec}〜${model.maxSec}秒）` : 'まだ決めていない（1回15秒までで組んでいる）'),
    '',
    `■ カット表（${detail.shots.length}カット）`,
    ...shotsBySection(detail.timeline, detail.shots).flatMap(({ block, shots }) => [
      `【${block.label} ${formatSec(block.startSec)}〜${formatSec(block.endSec)}】${block.summary}`,
      ...shots.map((s) => `${no(s)} ${formatSec(s.startSec)}〜（${shotSeconds(s)}秒）${plain(s.scene)}｜${s.composition}・${s.cameraMove}${s.singing ? '｜歌うカット' : ''}${s.lyricText ? `｜歌詞「${s.lyricText}」` : ''}`),
    ]),
    ...(lyrics ? ['', '■ 歌詞', lyrics] : []),
    '',
    '■ 守ってほしいこと',
    '- 人物のカットを2つ続けない。同じ構図・同じカメラの動きを続けない',
    '- 各区間の始まりの時刻は、曲に合わせてあるので動かさない',
    '- 画面に文字を描かせない（歌詞と曲名は編集で載せる）',
    `- 出さないもの：${c.forbidden || '実在の人物、実在のロゴ'}`,
    '',
    '■ お願いしたいこと（1つずつ、私の返事を待ちながら進めてください）',
    '1. 曲の説明や歌詞と合っていないカット、ほかの曲でも使えそうなありふれたカットを、理由つきで5つまで挙げる',
    '2. 挙げたカットの代わりを、同じ秒数で2案ずつ出す（だれが・どこで・何をするかまで具体的に）',
    '3. 私が選んだら、直したカットだけを、下の「返事の書き方」の形で書く。秒数は変えない',
    '',
    '■ 返事の書き方（手元のツールに、そのまま戻せます）',
    '- 1行に1カット。「番号｜だれが・どこで・何をするか（日本語）｜同じ内容の英語｜構図｜カメラ」',
    '- 英語は、画に映るものだけを短い1文で書く。画風・カメラ・文字のことは入れない',
    `- 構図は、次から選ぶ：${REPLY_COMPOSITIONS.join('、')}`,
    `- カメラは、次から選ぶ：${REPLY_CAMERAS.join('、')}`,
    replyFormat(REPLY_NAME, '「S02｜祖父が踏切の前で手を振る｜the grandfather waves in front of the railway crossing｜全身｜固定」のように書く'),
  ].filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n')
}

type Section = { block: MvTimelineBlock; shots: MvShot[] }

/** Sequence に入る数ごとに、区間の切れ目で分ける。1区間が入りきらないときだけ途中で分ける */
export function splitForSequence(detail: MvPlanDetail, max: number = SUNO_SEQUENCE.shots): MvShot[][] {
  const sections: Section[] = shotsBySection(detail.timeline, detail.shots).filter((s) => s.shots.length > 0)
  const total = detail.shots.length
  if (total <= max) return total > 0 ? [detail.shots] : []
  // 41カットを「40と1」に割らないよう、同じくらいの数を目標にする
  const target = total / Math.ceil(total / max)
  const out: MvShot[][] = []
  let current: MvShot[] = []
  for (const s of sections) {
    const over = current.length + s.shots.length
    if (current.length > 0 && (over > max || over - target > target - current.length)) { out.push(current); current = [] }
    for (const shot of s.shots) {
      if (current.length >= max) { out.push(current); current = [] }
      current.push(shot)
    }
  }
  if (current.length > 0) out.push(current)
  return out
}

/** 1カットのメモ。英語で、構図 → 動き → カメラ → 終わり */
function sequenceNote(s: MvShot, detail: MvPlanDetail): string {
  const c = detail.consistency
  const setting = toEnglish(s.background, s.en, c.en)
  // 一枚絵の企画の動画用プロンプトは「絵を止めたまま」だけなので、何が映るかを足す
  const body = detail.approach === 'still-anime' ? `Scene: ${sceneEn(s, c)}. ${s.videoPrompt}` : s.videoPrompt
  const note = applyWords(`${toEnglish(s.composition, s.en, c.en)}. ${body} Setting: ${setting}.`, detail.words)
  return note.length > SUNO_SEQUENCE.noteChars ? `${note.slice(0, SUNO_SEQUENCE.noteChars - 1)}…` : note
}

/** Suno の Visuals（Sequence）で組んでもらうための指示文。Suno につないだAIチャットに貼る */
export function makeSunoSequenceBrief(input: MvIdeaInput, detail: MvPlanDetail): string {
  const c = detail.consistency
  const en = (v: string) => applyWords(toEnglish(v, c.en), detail.words)
  const refs = detail.references ?? []
  const people = refs.filter((r) => r.role === 'character')
  const places = refs.filter((r) => r.role === 'place')
  const props = refs.filter((r) => r.role === 'prop')
  const parts = splitForSequence(detail)
  const offset = detail.songOffsetSec ?? 0
  const singing = detail.shots.some((s) => s.singing)
  const describe = (r: (typeof refs)[number]) => `- ${r.name} … ${r.prompt}`
  return [
    `Suno の Visuals（Sequence）で、曲「${titleOf(input)}」のMVの下書きを組んでください。下の計画の順番と秒数を守ってください。`,
    '',
    '■ 進め方',
    '1. 私の Suno のライブラリから曲を探し、曲名と長さを見せて「この曲で合っていますか」と聞く',
    '2. 曲の区間と拍を調べ、下の秒数とずれている所があれば、直す案を先に見せる',
    ...(refs.length > 0 ? [`3. ${detail.approach === 'still-anime' ? '人物や場所' : '人物・場所'}の参照画像を、私がもう持っているかを聞く（1つにつき1〜${SUNO_SEQUENCE.refImages}枚）。無ければ、下の文で作る`] : ['3. 人物は出しません。参照画像は使わずに進める']),
    `4. Sequence を作る${parts.length > 1 ? `。カットが${detail.shots.length}あるので、下のとおり${parts.length}つに分ける` : ''}`,
    '5. まず各カットの静止画だけを入れて、仮つなぎを見せる。動画にするのは、私が選んだカットから',
    `6. 画像や動画を作る前に、毎回、かかる Visual credits と残りを見せて、私の返事を待つ（まとめて作るのは1回${SUNO_SEQUENCE.perCall}カットまで）`,
    '',
    '■ 全体の決まり',
    `- aspect: ${detail.orientation === 'vertical' ? '9:16' : '16:9'}`,
    `- look: ${en(c.texture)}`,
    `- palette: ${en(c.colors)}`,
    `- light: ${en(c.light)}`,
    '- rules: No text, captions or logos in any shot. Keep the same character design and the same places throughout.',
    `- lyrics: 字幕を焼き込むかどうかは、作る前に私に聞く${singing ? '。「歌う」と書いたカットだけ口を合わせ、ほかのカットでは歌わせない' : '。画面の中で歌う人はいない'}`,
    ...(people.length > 0 ? ['', '■ 登場人物（characters）', ...people.map(describe)] : []),
    ...(places.length > 0 ? ['', '■ 場所（sets）', ...places.map(describe)] : []),
    ...(props.length > 0 ? ['', '■ 小道具（参照画像があると形がそろいます）', ...props.map(describe)] : []),
    ...parts.flatMap((shots, i) => {
      const from = offset + shots[0].startSec
      return [
        '',
        `■ カット${parts.length > 1 ? ` その${i + 1}` : ''}（${shots.length}カット・曲の${formatSec(from)}から。song_start_s は ${from}）`,
        ...shots.map((s) => {
          const who = people.filter((r) => s.refIds?.includes(r.id) || (c.twin === true && r.id === 'hero' && s.refIds?.includes('other'))).map((r) => r.name)
          const where = places.find((r) => s.refIds?.includes(r.id))?.name
          return [
            `${no(s)}｜${shotSeconds(s)}秒`,
            who.length > 0 ? `characters: ${who.join('、')}` : '',
            where ? `set: ${where}` : '',
            s.singing ? `歌う${s.lyricText ? `「${s.lyricText}」` : ''}` : '',
            `notes: ${sequenceNote(s, detail)}`,
          ].filter(Boolean).join('｜')
        }),
      ]
    }),
    '',
    `（この指示文は、${formatChecked(SUNO_CHECKED_AT)}に確かめた Suno の仕様に合わせています）`,
  ].join('\n')
}

/** 曲の「MVプロンプト・計画」に残す文。あとで曲の画面だけ見ても、作業を続けられるように */
export function makeSongNote(detail: MvPlanDetail): string {
  const gens = makeGenerationsText(detail)
  const refs = detail.references ?? []
  return [
    makePlanMemoText(detail),
    ...(refs.length > 0 ? ['', '■ 先に作る参照画像', ...refs.map((r) => `${r.name}: ${r.prompt}`)] : []),
    '',
    gens ? '■ まとめて作るプロンプト（1回の生成ごと）' : '■ カットごとの絵のプロンプト',
    gens || detail.shots.map((s) => `【${no(s)}｜${formatSec(s.startSec)}〜${formatSec(s.endSec)}】${s.imagePrompt}`).join('\n'),
  ].join('\n')
}

/** 絵だけで作る企画で、最初のコマのプロンプトをまとめて渡す */
export function makeImagePromptsText(shots: MvShot[], lang: 'en' | 'ja' = 'en'): string {
  return shots.map((s) => `【${no(s)}｜${shotSeconds(s)}秒】\n${lang === 'ja' ? s.imagePromptJa ?? s.imagePrompt : s.imagePrompt}`).join('\n\n')
}
