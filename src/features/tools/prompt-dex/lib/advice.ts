import { has, INSTRUMENTS } from './instruments'
import { readVocal } from './readStyle'
import type { PromptEntry } from './types'

/**
 * 直したあとの文に合わなくなった助言を外す。
 *
 * 見本の助言は、見本の文に向けて書いてある。声や楽器を替えると「男性の声なら…」「バンジョーを聴かせる」のように、
 * もう済んだことや、もう無い音の話が残り、読んだ人が迷う。
 * 直す前と後の文をくらべて、「前には当てはまり、後では当てはまらない」ものだけを外す。だから、直していない見本の助言は減らない。
 */

const body = (e: PromptEntry) => `${e.prompt}\n${e.styleLong ?? ''}\n${e.lyricTemplate ?? ''}`

const contains = (text: string, words: string) =>
  new RegExp(`(?<![a-z0-9])${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'i').test(text)

/** 助言の中の、Suno に貼る英語。数字だけのものは、速さの所で見る */
const fragments = (tip: string) => [...tip.matchAll(/[A-Za-z0-9][A-Za-z0-9 ,&'.-]*[A-Za-z0-9]/g)]
  .filter((m) => !/^\d+$/.test(m[0]))
  .map((m) => ({ text: m[0], after: tip.slice(m.index + m[0].length) }))

/** 「〜に変える」「〜を足す」のように、これから入れる言葉として書いてあるもの */
const PROPOSED = /^ ?(?:も)?(?:に(?:変え|弱め|置き)|を(?:足|入れ)|と書)/

/** 歌う人がいないと意味のない助言 */
const ABOUT_SINGING =
  /歌|声|ハモリ|ハミング|コーラス|合唱|ラップ|早口|韻|漢字|日本語|かけ声|合いの手|コール|名前|文字数|音節|助詞|言葉を詰め|言葉を並べ|1行|行を|行が|行の|最後の行|Vocal Gender/
// 歌なしの見本に声を足すと、歌詞の骨組みも一般的な形に入れ替わる。もとの骨組みの話も外す
const ABOUT_NO_SINGING = /歌なし|Instrumental|掛け声|骨組み/
const ABOUT_GENDER = /男性|女性|Vocal Gender/
const ABOUT_TEMPO = /テンポが速い|速すぎ|ゆっくりなので|このテンポ|テンポに合わせ|せわしなく/

function staleCheck(before: PromptEntry, next: PromptEntry): (tip: string) => boolean {
  const [was, now] = [body(before), body(next)]
  const [wasOut, nowOut] = [before.exclude ?? '', next.exclude ?? '']
  const bpmChanged = before.bpmNumber !== next.bpmNumber
  const voiceChanged = before.vocal !== next.vocal || readVocal(before.prompt) !== readVocal(next.prompt)
  const lost = INSTRUMENTS.filter((i) => has(i.find, was) && !has(i.find, now))

  return (tip) => {
    for (const { text, after } of fragments(tip)) {
      if (contains(was, text) && !contains(now, text)) return true
      if (!contains(was, text) && contains(wasOut, text) && !contains(`${now}\n${nowOut}`, text)) return true
      // 勧めている言葉が、もう入っている
      if (PROPOSED.test(after) && !contains(was, text) && contains(now, text)) return true
    }
    if (lost.some((i) => i.ja.test(tip))) return true
    if (voiceChanged) {
      if (ABOUT_GENDER.test(tip)) return true
      if (next.vocal === 'instrumental' && (ABOUT_SINGING.test(tip) || /Instrumental/.test(tip))) return true
      if (before.vocal === 'instrumental' && ABOUT_NO_SINGING.test(tip)) return true
    }
    if (bpmChanged) {
      // 「90年代」の 90 は速さではない
      if (before.bpmNumber && new RegExp(`(?<!\\d)${before.bpmNumber}(?!\\d|年)`).test(tip)) return true
      if (before.bpm !== next.bpm && ABOUT_TEMPO.test(tip)) return true
      // 「104 BPM に上げ」は、もう104より速いなら意味が逆になる
      const goal = /(\d{2,3})(?: BPM)? ?(?:前後)?(?:に|まで)(上げ|下げ)/.exec(tip)
      const bpm = next.bpmNumber
      if (goal && bpm && (goal[2] === '上げ' ? bpm >= Number(goal[1]) : bpm <= Number(goal[1]))) return true
    }
    return false
  }
}

/** before の助言のうち、next にも当てはまるものだけを残す */
export function fitTips(
  next: PromptEntry, before: PromptEntry,
): Pick<PromptEntry, 'successPoints' | 'failurePoints' | 'adjustments' | 'settings'> {
  const stale = staleCheck(before, next)
  const keep = (list: string[]) => list.filter((tip) => !stale(tip))
  const { settings } = next
  return {
    successPoints: keep(next.successPoints),
    failurePoints: keep(next.failurePoints),
    adjustments: keep(next.adjustments),
    settings: settings?.note && stale(settings.note) ? { ...settings, note: undefined } : settings,
  }
}
