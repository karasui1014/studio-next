/** かなの基本。拍の数え方・母音・文字の種類の見分け */

/** 前のかなと合わせて1拍になる小さい字 */
const SMALL = new Set('ゃゅょぁぃぅぇぉゎ')

export const isHiragana = (ch: string): boolean => /[ぁ-ゖゝゞ]/.test(ch)
export const isKatakana = (ch: string): boolean => /[ァ-ヺヽヾ]/.test(ch)
export const isKana = (ch: string): boolean => isHiragana(ch) || isKatakana(ch) || ch === 'ー'
export const isKanji = (ch: string): boolean => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆〇]/.test(ch)
export const isLatin = (ch: string): boolean => /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(ch)
export const isDigit = (ch: string): boolean => /[0-9]/.test(ch)

/** カタカナをひらがなに寄せる（ヴ→ゔ、ー はそのまま） */
export function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
}

/**
 * ひらがなの拍数。
 * っ・ん・ー はそれぞれ1拍（歌では1音ぶんの長さを取る）。ゃゅょぁぃぅぇぉ は前の字と合わせて1拍。
 * 小さい字が先頭や「っ」のあとに来たとき（ぁぁぁ・っぇ）は、合わせる相手がいないので1拍と数える。
 */
export function kanaMora(kana: string): number {
  let count = 0
  let hasBase = false
  for (const ch of toHiragana(kana)) {
    if (SMALL.has(ch)) {
      if (!hasBase) count += 1
      hasBase = false
    } else if (/[ぁ-ゖー]/.test(ch)) {
      count += 1
      hasBase = ch !== 'っ' && ch !== 'ん' && ch !== 'ー'
    } else {
      hasBase = false
    }
  }
  return count
}

const VOWEL_ROWS: Record<string, string> = {
  a: 'あかさたなはまやらわがざだばぱゃぁゎ',
  i: 'いきしちにひみりぎじぢびぴぃゐ',
  u: 'うくすつぬふむゆるぐずづぶぷゅぅゔ',
  e: 'えけせてねへめれげぜでべぺぇゑ',
  o: 'おこそとのほもよろをごぞどぼぽょぉ',
}
const VOWEL_OF = new Map<string, string>()
for (const [vowel, row] of Object.entries(VOWEL_ROWS)) for (const ch of row) VOWEL_OF.set(ch, vowel)

export const vowelOf = (ch: string): string => VOWEL_OF.get(ch) ?? ''

/**
 * 拍ごとの母音の並び。ん は n、っ は q。
 * のばす音は前の母音をくり返す（ー、おう→oo、えい→ee）。「こう」と「こお」は歌うと同じ響きになるため。
 */
export function vowelsOf(kana: string): string[] {
  const out: string[] = []
  const text = [...toHiragana(kana)]
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    const prev = out[out.length - 1] ?? ''
    if (SMALL.has(ch) && i > 0 && vowelOf(text[i - 1]) !== '') {
      out[out.length - 1] = vowelOf(ch)
    } else if (ch === 'ー') {
      out.push(prev || 'a')
    } else if (ch === 'ん') {
      out.push('n')
    } else if (ch === 'っ') {
      out.push('q')
    } else if (ch === 'う' && prev === 'o') {
      out.push('o')
    } else if (ch === 'い' && prev === 'e') {
      out.push('e')
    } else if (vowelOf(ch)) {
      out.push(vowelOf(ch))
    }
  }
  return out
}

/** 濁る音（か→が）。くり返しの「々」や、推定の読みに使う */
export function voiced(kana: string): string {
  const at = 'かきくけこさしすせそたちつてとはひふへほ'.indexOf(kana[0])
  if (at < 0 || /[がぎぐげござじずぜぞだぢづでどばびぶべぼ]/.test(kana.slice(1))) return kana
  return 'がぎぐげござじずぜぞだぢづでどばびぶべぼ'[at] + kana.slice(1)
}

/**
 * 1文字ずつ半角・全角をそろえる。文字の位置を変えたくないので、1文字が2文字以上になるもの（㍿ など）はそのまま。
 * iPhone が自動で入れる曲がったアポストロフィ（’）もここでそろえる。
 */
export function normalizeChars(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if ('’‘ʼ＇`´'.includes(ch)) {
      out += "'"
      continue
    }
    const next = text[i + 1]
    const code = text.codePointAt(i) ?? 0
    if (code >= 0x20000 && code < 0x40000) {
      // 𠮷 のような2文字ぶんを使う漢字。𠮷 は 吉 と同じ字として読み、ほかは「表に無い漢字」として扱う
      out += `${code === 0x20bb7 ? '吉' : '\u3400'}\u0000`
      i += 1
      continue
    }
    if (next === '\u3099' || next === '\u309a') {
      // Mac のファイル名などから貼ると、「が」が「か＋濁点」の2文字に分かれていることがある
      const joined = (ch + next).normalize('NFC')
      if (joined.length === 1) {
        out += `${joined}\u0000`
        i += 1
        continue
      }
    }
    // 半角カタカナの濁点（ｶﾞ）は2文字で1つの音。位置を保つため、2文字目は読まない印に置きかえる
    if (/[ｦ-ﾝ]/.test(ch) && (next === 'ﾞ' || next === 'ﾟ')) {
      const joined = (ch + next).normalize('NFKC')
      if (joined.length === 1) {
        out += `${joined}\u0000`
        i += 1
        continue
      }
    }
    const fixed = ch.normalize('NFKC')
    out += fixed.length === 1 ? fixed : ch
  }
  return out
}

/** 漢字の音読みをつなぐ。前の字の つ・く・ち は、続く音に合わせて詰まる（鬱＋蒼＝うっそう） */
export function joinOn(parts: readonly string[]): string {
  let out = ''
  parts.forEach((part, i) => {
    const next = parts[i + 1]?.[0] ?? ''
    if (part.length > 1 && /[つち]$/.test(part) && 'かきくけこさしすせそたちつてとはひふへほ'.includes(next) && next) {
      out += `${part.slice(0, -1)}っ`
    } else if (part.length > 1 && part.endsWith('く') && next && 'かきくけこ'.includes(next)) {
      out += `${part.slice(0, -1)}っ`
    } else if (out.endsWith('っ') && 'はひふへほ'.includes(part[0])) {
      out += 'ぱぴぷぺぽ'['はひふへほ'.indexOf(part[0])] + part.slice(1)
    } else {
      out += part
    }
  })
  return out
}
