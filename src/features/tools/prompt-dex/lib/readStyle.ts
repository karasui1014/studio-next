/** スタイルの文から、速さと声を読み取る。英語でも日本語でもよい */

/** 本文の「128 BPM」「BPM128」から数字を読む */
export function readBpm(text: string): number | undefined {
  const m = /(\d{2,3})\s*bpm/i.exec(text.normalize('NFKC')) ?? /bpm\s*[:：=]?\s*(\d{2,3})/i.exec(text.normalize('NFKC'))
  const n = m ? Number(m[1]) : NaN
  return n >= 30 && n <= 300 ? n : undefined
}

/** 本文から声を見分ける。分からなければ空（決めつけない） */
export function readVocal(text: string): string {
  const t = text.normalize('NFKC').toLowerCase()
  const female = /\bfemale\b|\bwom[ae]n\b|\bgirl|\bsoprano\b(?! sax)/.test(t) || /女性|女声|女の子/.test(t)
  const male = /\bmale\b|\bm[ae]n\b|\bboy|\btenor\b(?! sax)/.test(t) || /男性|男声|男の子/.test(t)
  if ((female && male) || /\bduet\b|デュエット|男女/.test(t)) return 'mixed'
  if (female) return 'female'
  if (male) return 'male'
  if (/\binstrumental\b(?!\s+(?:break|solo|interlude))|インスト|歌なし|\bno vocals?\b/.test(t)) return 'instrumental'
  return ''
}
