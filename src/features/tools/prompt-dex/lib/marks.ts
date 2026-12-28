export interface MarkedPart {
  text: string
  changed: boolean
}

/** 差し替えで変わった言葉に印を付けるため、文を「同じ部分」と「変わった部分」に分ける */
export function markChanges(before: string, after: string): MarkedPart[] {
  const split = (t: string) => t.match(/\s+|[^\s,.\]]+|[,.\]]/g) ?? []
  const a = split(before)
  const b = split(after)
  // いちばん長い共通の並び（LCS）を、後ろから求める
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }

  const parts: MarkedPart[] = []
  const push = (text: string, changed: boolean) => {
    // すき間や記号だけの違いには、印を付けない
    const flag = changed && /\w/.test(text)
    const last = parts[parts.length - 1]
    if (last && last.changed === flag) last.text += text
    else parts.push({ text, changed: flag })
  }
  let i = 0
  let j = 0
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) {
      push(b[j], false)
      i++
      j++
    } else if (i < a.length && table[i + 1][j] >= table[i][j + 1]) {
      i++
    } else {
      push(b[j], true)
      j++
    }
  }
  return parts
}
