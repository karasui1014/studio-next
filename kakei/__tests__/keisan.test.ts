/**
 * 家計ダッシュボードの計算をテストする。
 *
 * アプリは index.html 1枚で完結していて import できないので、
 * 中の名前つき関数だけを取り出して評価する。表示の作りが変わっても、
 * 完済予定・利息・金額の書き方が変わっていないことはここで固定される。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8')

/** function NAME( から、対応する } までを切り出す */
function grab(name: string): string {
  const head = html.indexOf(`function ${name}(`)
  if (head < 0) throw new Error(`関数が見つからない: ${name}`)
  let i = html.indexOf('{', head)
  let depth = 0
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') depth++
    else if (html[j] === '}') {
      depth--
      if (depth === 0) return html.slice(head, j + 1)
    }
  }
  throw new Error(`閉じ括弧が見つからない: ${name}`)
}

const src = ['num', 'man', 'payoff', 'yearsText', 'pad2', 'ymPlus'].map(grab).join('\n')
const api = new Function(`${src}; return { num, man, payoff, yearsText, ymPlus };`)() as {
  num: (v: unknown) => number
  man: (v: number) => string
  payoff: (b: number, m: number, r: number) => { months: number; interest: number; ok: boolean; done?: boolean; why?: string }
  yearsText: (m: number) => string
  ymPlus: (m: number) => string
}

describe('num', () => {
  it('数字でないものは 0 になる', () => {
    expect(api.num('12.5')).toBe(12.5)
    expect(api.num('')).toBe(0)
    expect(api.num('あ')).toBe(0)
    expect(api.num(undefined)).toBe(0)
  })
})

describe('man（万円の書き方）', () => {
  it('3桁ごとにカンマを入れる', () => {
    expect(api.man(2800)).toBe('2,800')
    expect(api.man(850)).toBe('850')
  })
  it('端数があるときだけ小数を出す。余分な0は付けない', () => {
    expect(api.man(9.5)).toBe('9.5')
    expect(api.man(10)).toBe('10')
    expect(api.man(100)).toBe('100')
  })
  it('1万円未満（0.35万円＝3,500円）が四捨五入で潰れない', () => {
    expect(api.man(0.35)).toBe('0.35')
    expect(api.man(46.35)).toBe('46.35')
    // 足し算の誤差（0.1+0.2=0.30000000000000004）は出さない
    expect(api.man(0.1 + 0.2)).toBe('0.3')
  })
  it('小数は第2位まで。カンマは整数のところにだけ入る', () => {
    expect(api.man(1234.567)).toBe('1,234.57')
  })
  it('マイナスは −（全角）で出す', () => {
    expect(api.man(-1200)).toBe('−1,200')
  })
  it('丸めて0になるものに、マイナスを付けない', () => {
    expect(api.man(-0.001)).toBe('0')
  })
})

/* ---------- 金額の欄の読み取り ---------- */
const money = new Function(
  ['parseMoney', 'yenText', 'moneyReading'].map(grab).join('\n') + '; return { parseMoney, yenText, moneyReading };',
)() as {
  parseMoney: (t: unknown) => number
  yenText: (v: number) => string
  moneyReading: (v: number) => string
}

describe('parseMoney（打たれた文字を万円の数にする）', () => {
  it('ふつうの数はそのまま', () => {
    expect(money.parseMoney('850')).toBe(850)
    expect(money.parseMoney('9.5')).toBe(9.5)
    expect(money.parseMoney('.5')).toBe(0.5)
  })
  it('全角の数字でも読める', () => {
    expect(money.parseMoney('８５０')).toBe(850)
    expect(money.parseMoney('９．５')).toBe(9.5)
  })
  it('カンマや空白が混じっていても読める', () => {
    expect(money.parseMoney('1,200')).toBe(1200)
    expect(money.parseMoney(' 2，800 ')).toBe(2800)
  })
  it('「円」で終わっていれば万円に直す', () => {
    expect(money.parseMoney('3500円')).toBe(0.35)
    expect(money.parseMoney('３，５００円')).toBe(0.35)
    expect(money.parseMoney('125000円')).toBe(12.5)
  })
  it('「万」「万円」は万円のまま', () => {
    expect(money.parseMoney('3.5万')).toBe(3.5)
    expect(money.parseMoney('35万円')).toBe(35)
  })
  it('読めないもの・空は0', () => {
    expect(money.parseMoney('')).toBe(0)
    expect(money.parseMoney('あいう')).toBe(0)
    expect(money.parseMoney(null)).toBe(0)
  })
  it('マイナスは扱わない（マイナスになる欄が無い）', () => {
    expect(money.parseMoney('-5')).toBe(5)
    expect(money.parseMoney(-5)).toBe(0)
  })
  it('1円より細かいところは丸める', () => {
    expect(money.parseMoney('0.33333333')).toBe(0.3333)
  })
})

describe('yenText（金額の読み）', () => {
  it('1万円未満は円で', () => {
    expect(money.yenText(0.35)).toBe('3,500円')
  })
  it('万と円をまたぐ', () => {
    expect(money.yenText(12.5)).toBe('12万5,000円')
  })
  it('ちょうどの万円', () => {
    expect(money.yenText(850)).toBe('850万円')
    expect(money.yenText(2800)).toBe('2,800万円')
  })
  it('1億を超える', () => {
    expect(money.yenText(12000)).toBe('1億2,000万円')
    expect(money.yenText(10000)).toBe('1億円')
  })
  it('0は空（出さない）', () => {
    expect(money.yenText(0)).toBe('')
  })
})

describe('moneyReading（欄の下に読みを出すかどうか）', () => {
  it('端数があるときは出す', () => {
    expect(money.moneyReading(0.35)).toBe('3,500円')
  })
  it('4桁以上のときは出す（桁の打ちまちがいに気づけるように）', () => {
    expect(money.moneyReading(8500)).toBe('8,500万円')
  })
  it('それ以外は出さない（欄の「万円」を見れば足りる）', () => {
    expect(money.moneyReading(850)).toBe('')
    expect(money.moneyReading(0)).toBe('')
  })
})

describe('payoff（完済までの計算）', () => {
  it('金利0なら 残高 ÷ 毎月', () => {
    const p = api.payoff(100, 10, 0)
    expect(p.ok).toBe(true)
    expect(p.months).toBeCloseTo(10, 6)
    expect(p.interest).toBe(0)
  })

  it('住宅ローンらしい条件で、返済予定表と近い月数になる', () => {
    // 残高2800万円・毎月9.5万円・年0.475% → 元利均等でおよそ25年
    const p = api.payoff(2800, 9.5, 0.475)
    expect(p.ok).toBe(true)
    expect(p.months).toBeGreaterThan(310)
    expect(p.months).toBeLessThan(330)
    // 払う利息は残高の1割前後に収まる
    expect(p.interest).toBeGreaterThan(150)
    expect(p.interest).toBeLessThan(250)
  })

  it('毎月の返済が利息に届かないときは、減らないと伝える', () => {
    const p = api.payoff(3000, 1, 5)
    expect(p.ok).toBe(false)
    expect(p.why).toContain('減らない')
  })

  it('毎月の返済額が空なら、計算せずに理由を返す', () => {
    const p = api.payoff(3000, 0, 1)
    expect(p.ok).toBe(false)
    expect(p.why).toContain('入っていない')
  })

  it('残高が0なら完済ずみ', () => {
    const p = api.payoff(0, 9.5, 0.475)
    expect(p.done).toBe(true)
  })
})

describe('yearsText', () => {
  it('年と月に直す', () => {
    expect(api.yearsText(0)).toBe('完済ずみ')
    expect(api.yearsText(5)).toBe('あと5か月')
    expect(api.yearsText(12)).toBe('あと1年')
    expect(api.yearsText(25.2)).toBe('あと2年2か月')
  })
})

describe('ymPlus', () => {
  it('月をまたいでも年が繰り上がる', () => {
    const now = new Date()
    const t = now.getFullYear() * 12 + now.getMonth() + 13
    expect(api.ymPlus(13)).toBe(`${Math.floor(t / 12)}年${(t % 12) + 1}月`)
  })
})

/* ---------- 入金予定 ---------- */
const pay = new Function(
  ['num', 'nextPayday', 'daysUntil', 'untilText'].map(grab).join('\n') +
    '; return { nextPayday, daysUntil, untilText };',
)() as {
  nextPayday: (day: number, today: Date) => Date
  daysUntil: (d: Date, today: Date) => number
  untilText: (n: number) => string
}

describe('nextPayday（次の入金日）', () => {
  it('まだ来ていない日は、今月の日付', () => {
    const t = pay.nextPayday(25, new Date(2026, 8, 4))
    expect([t.getFullYear(), t.getMonth() + 1, t.getDate()]).toEqual([2026, 9, 25])
  })

  it('当日は今日を返す（もらう日を過ぎてから翌月へ送る）', () => {
    const t = pay.nextPayday(25, new Date(2026, 8, 25))
    expect(t.getDate()).toBe(25)
    expect(t.getMonth() + 1).toBe(9)
  })

  it('過ぎていれば翌月', () => {
    const t = pay.nextPayday(5, new Date(2026, 8, 10))
    expect([t.getFullYear(), t.getMonth() + 1, t.getDate()]).toEqual([2026, 10, 5])
  })

  it('12月をまたぐと年が変わる', () => {
    const t = pay.nextPayday(5, new Date(2026, 11, 20))
    expect([t.getFullYear(), t.getMonth() + 1, t.getDate()]).toEqual([2027, 1, 5])
  })

  it('その月に無い日は、その月の最終日に寄せる（31日→2月28日）', () => {
    const t = pay.nextPayday(31, new Date(2027, 1, 10))
    expect([t.getMonth() + 1, t.getDate()]).toEqual([2, 28])
  })
})

describe('daysUntil / untilText', () => {
  it('時刻に関係なく、日付の差で数える', () => {
    const today = new Date(2026, 8, 4, 23, 50)
    expect(pay.daysUntil(new Date(2026, 8, 5, 0, 10), today)).toBe(1)
    expect(pay.daysUntil(new Date(2026, 8, 4, 0, 10), today)).toBe(0)
  })

  it('0と1は言い換える', () => {
    expect(pay.untilText(0)).toBe('今日')
    expect(pay.untilText(1)).toBe('あした')
    expect(pay.untilText(21)).toBe('あと21日')
  })
})

/* ---------- 案内役のひとこと ---------- */
describe('pickFrom（ひとことの選び方）', () => {
  it('直前と同じものは続けて出さない', () => {
    const api = new Function(
      grab('pickFrom') + '\nvar lastLine = "";\nreturn { pick: pickFrom, last: () => lastLine };',
    )() as { pick: (l: string[]) => string }
    // 2つしかない中から100回引いても、同じ言葉が2回続かない
    const list = ['あ', 'い']
    let prev = ''
    for (let i = 0; i < 100; i++) {
      const line = api.pick(list)
      expect(line).not.toBe(prev)
      expect(list).toContain(line)
      prev = line
    }
  })

  it('選択肢が1つしか無いときは、それを出し続ける（空にならない）', () => {
    const api = new Function(
      grab('pickFrom') + '\nvar lastLine = "";\nreturn { pick: pickFrom };',
    )() as { pick: (l: string[]) => string }
    expect(api.pick(['ひとつだけ'])).toBe('ひとつだけ')
    expect(api.pick(['ひとつだけ'])).toBe('ひとつだけ')
  })
})

describe('LINES（言葉の中身）', () => {
  /* LINES は関数ではないので、宣言からそのまま切り出して評価する */
  const src = html.slice(html.indexOf('var LINES = {'), html.indexOf('/* 直前に出した'))
  const lines = new Function(src + 'return LINES;')() as Record<string, string[]>

  it('どの場面にも複数の言葉がある（毎回同じにならない）', () => {
    for (const [key, list] of Object.entries(lines)) {
      expect(list.length, key).toBeGreaterThanOrEqual(3)
    }
  })

  it('責める言葉を混ぜない', () => {
    const ng = ['だめ', 'ダメ', '無駄', 'まずい', '危険', '失敗']
    for (const [key, list] of Object.entries(lines)) {
      for (const line of list) {
        for (const w of ng) expect(line, `${key}: ${line}`).not.toContain(w)
      }
    }
  })
})

/* ---------- 月ごとの収支 ---------- */
const mon = new Function(
  ['num', 'pad2', 'ymNow', 'uid', 'mSide', 'mSideBy', 'mSideRows', 'mIncome', 'mFlow', 'grandTotal',
   'ymText', 'ymPlusMonths', 'sortMonths', 'latestMonth']
    .map(grab)
    .join('\n') +
    '; return { mSide, mSideBy, mSideRows, mIncome, mFlow, grandTotal, ymText, ymPlusMonths, sortMonths, latestMonth };',
)() as {
  mSide: (m: object) => number
  mSideBy: (s: object, m: object, who: string) => number
  mSideRows: (s: object, m: object) => { name: string; who: string; amount: number }[]
  mIncome: (m: object) => number
  mFlow: (m: object) => number
  grandTotal: (s: object) => {
    income: number; side: number; sideY: number; sideM: number
    expense: number; all: number; flow: number; byKind: Record<string, number>
  }
  ymText: (ym: string, withYear?: boolean) => string
  ymPlusMonths: (ym: string, n: number) => string
  sortMonths: (s: { months: { ym: string }[] }) => void
  latestMonth: (s: object) => { ym: string }
}

/* 種目: YouTube と DomoAi はまさひろ、ハンドメイドはゆきこ */
const kinds = [
  { id: 'kyt', name: 'YouTube', who: 'M' },
  { id: 'kdo', name: 'DomoAi 投稿分', who: 'M' },
  { id: 'khm', name: 'ハンドメイド販売', who: 'Y' },
]
const m = (ym: string, income: number, sides: Record<string, number>, expense: number) =>
  ({ ym, income, sides, expense })

describe('月ごとの計算', () => {
  const oct = m('2026-10', 46, { kyt: 2, kdo: 1.2, khm: 1.5 }, 38)

  it('その月の副業は、種目をぜんぶ足したもの', () => {
    expect(mon.mSide(oct)).toBeCloseTo(4.7, 6)
  })

  it('だれの副業かで分けて足せる', () => {
    const s = { sideKinds: kinds }
    expect(mon.mSideBy(s, oct, 'M')).toBeCloseTo(3.2, 6)
    expect(mon.mSideBy(s, oct, 'Y')).toBeCloseTo(1.5, 6)
  })

  it('その月の収入は 本業＋副業', () => {
    expect(mon.mIncome(oct)).toBeCloseTo(50.7, 6)
  })

  it('その月の収支は 収入−支出', () => {
    expect(mon.mFlow(oct)).toBeCloseTo(12.7, 6)
    expect(mon.mFlow(m('2026-10', 30, {}, 38))).toBe(-8)
  })

  it('0の種目は内訳に出さない（並べても意味がないため）', () => {
    const s = { sideKinds: kinds }
    const rows = mon.mSideRows(s, m('2026-10', 46, { kyt: 2, kdo: 0 }, 38))
    expect(rows.map((r) => r.name)).toEqual(['YouTube'])
  })

  it('消された種目に残った金額は、人ごとの合計に混ざらない', () => {
    // sides に、種目一覧にはもう無い id が残っている場合
    const s = { sideKinds: kinds }
    const ghost = m('2026-10', 46, { kyt: 2, kazure: 9 }, 38)
    expect(mon.mSideBy(s, ghost, 'M')).toBe(2)
    expect(mon.mSideBy(s, ghost, 'Y')).toBe(0)
  })

  it('空の月は0になる（未入力でも壊れない）', () => {
    expect(mon.mIncome({})).toBe(0)
    expect(mon.mFlow({})).toBe(0)
    expect(mon.mSide({})).toBe(0)
  })
})

describe('grandTotal（総合計）', () => {
  const s = {
    sideKinds: kinds,
    months: [
      m('2026-09', 45, { kyt: 1.8, kdo: 1, khm: 1 }, 39),
      m('2026-10', 46, { kyt: 2, kdo: 1.2, khm: 1.5 }, 38),
    ],
  }

  it('すべての月を足す', () => {
    const g = mon.grandTotal(s)
    expect(g.income).toBe(91)
    expect(g.side).toBeCloseTo(8.5, 6)
    expect(g.all).toBeCloseTo(99.5, 6)
    expect(g.expense).toBe(77)
    expect(g.flow).toBeCloseTo(22.5, 6)
  })

  it('人ごとにも、種目ごとにも足す', () => {
    const g = mon.grandTotal(s)
    expect(g.sideY).toBeCloseTo(2.5, 6)
    expect(g.sideM).toBeCloseTo(6, 6)
    expect(g.byKind.kyt).toBeCloseTo(3.8, 6)
    expect(g.byKind.kdo).toBeCloseTo(2.2, 6)
    expect(g.byKind.khm).toBeCloseTo(2.5, 6)
  })

  it('1行も無ければ全部0', () => {
    const g = mon.grandTotal({ sideKinds: kinds, months: [] })
    expect(g.all).toBe(0)
    expect(g.flow).toBe(0)
    expect(g.byKind.kyt).toBe(0)
  })
})

describe('月の並べ替えと取り出し', () => {
  it('古い月から新しい月の順に並べ、いちばん新しい月を取れる', () => {
    const s = { months: [{ ym: '2026-10' }, { ym: '2025-12' }, { ym: '2026-02' }] }
    mon.sortMonths(s)
    expect(s.months.map((x) => x.ym)).toEqual(['2025-12', '2026-02', '2026-10'])
    expect(mon.latestMonth(s).ym).toBe('2026-10')
  })

  it('1行も無いときは空の月を返す（画面が0で出る）', () => {
    expect(mon.latestMonth({ months: [] }).ym).toBe('')
  })
})

describe('ymText / ymPlusMonths', () => {
  it('今年なら月だけ、ほかの年なら年もつける', () => {
    const thisYear = new Date().getFullYear()
    expect(mon.ymText(`${thisYear}-10`)).toBe('10月')
    expect(mon.ymText(`${thisYear - 1}-10`)).toBe(`${thisYear - 1}年10月`)
    expect(mon.ymText(`${thisYear}-10`, true)).toBe(`${thisYear}年10月`)
  })

  it('形が違えば空（壊れた値を画面に出さない）', () => {
    expect(mon.ymText('2026/10')).toBe('')
    expect(mon.ymText('')).toBe('')
  })

  it('月を進めると年もまたぐ', () => {
    expect(mon.ymPlusMonths('2026-10', 1)).toBe('2026-11')
    expect(mon.ymPlusMonths('2026-12', 1)).toBe('2027-01')
    expect(mon.ymPlusMonths('2026-01', 23)).toBe('2027-12')
  })
})

/* ---------- 入金予定から入れる ---------- */
const link = new Function(
  ['num', 'pad2', 'ymNow', 'uid', 'newMonth', 'sortMonths', 'linkName', 'readLink', 'writeLink']
    .map(grab)
    .join('\n') + '; return { linkName, readLink, writeLink };',
)() as {
  linkName: (s: object, link: string) => string | null
  readLink: (s: object, ym: string, link: string) => number
  writeLink: (s: object, ym: string, link: string, v: number) => void
}

const baseState = () => ({
  sideKinds: [{ id: 'kyt', name: 'YouTube', who: 'M' }],
  months: [{ id: 'm1', ym: '2026-10', income: 46, sides: { kyt: 2 }, expense: 38 }],
})

describe('入金の行き先', () => {
  it('名前を引ける。消された種目は null', () => {
    const s = baseState()
    expect(link.linkName(s, 'income')).toBe('本業の収入')
    expect(link.linkName(s, 'kyt')).toBe('YouTube')
    expect(link.linkName(s, 'kazure')).toBe(null)
  })

  it('いま入っている金額を読める。無い月は0', () => {
    const s = baseState()
    expect(link.readLink(s, '2026-10', 'kyt')).toBe(2)
    expect(link.readLink(s, '2026-10', 'income')).toBe(46)
    expect(link.readLink(s, '2026-09', 'kyt')).toBe(0)
  })

  it('その月の行が無ければ作って入れる', () => {
    const s = baseState()
    link.writeLink(s, '2026-11', 'kyt', 3)
    expect(s.months.length).toBe(2)
    expect(link.readLink(s, '2026-11', 'kyt')).toBe(3)
    // 新しい月は後ろ（古い順）に並ぶ
    expect(s.months.map((x) => x.ym)).toEqual(['2026-10', '2026-11'])
  })

  it('同じ月に入れ直すと置き換わる（二重に足さない）', () => {
    const s = baseState()
    link.writeLink(s, '2026-10', 'kyt', 5)
    expect(link.readLink(s, '2026-10', 'kyt')).toBe(5)
    expect(s.months.length).toBe(1)
  })

  it('0を入れるとその種目は消える（0の行を抱えこまない）', () => {
    const s = baseState()
    link.writeLink(s, '2026-10', 'kyt', 0)
    expect(s.months[0].sides).toEqual({})
  })

  it('本業の収入にも入れられる', () => {
    const s = baseState()
    link.writeLink(s, '2026-10', 'income', 50)
    expect(s.months[0].income).toBe(50)
    expect(s.months[0].sides).toEqual({ kyt: 2 })
  })
})
