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

/** 「きょう」を決めた日に固定した Date。new Function の引数 'Date' に渡して使う */
const dateAt = (y: number, m: number, d: number) =>
  class extends Date {
    constructor(...a: unknown[]) {
      if (a.length) super(...(a as [number]))
      else super(y, m - 1, d)
    }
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
  const raw = new Function(src + 'return LINES;')() as Record<string, (string | { t: string; p: string })[]>
  /* ちょっとした話（chat）だけは「言葉と、添える小物」の組。言葉のほうを取り出してそろえる */
  const lines = Object.fromEntries(
    Object.entries(raw).map(([k, list]) => [k, list.map((x) => (typeof x === 'string' ? x : x.t))]),
  ) as Record<string, string[]>

  it('ちょっとした話に添える小物は、絵がある', () => {
    const props = raw.chat.map((c) => (c as { p: string }).p)
    for (const p of props) expect(html, p).toContain(`\n  ${p}: "data:image/webp;base64,`)
  })

  it('前の月より多いときの言葉には、何が・いくらの差しこみ口がある', () => {
    for (const line of lines.up) {
      expect(line).toContain('{w}')
      expect(line).toContain('{t}')
      expect(line).toContain('{d}')
      expect(line, '「先月」は、くらべた月によって変わるので直に書かない').not.toContain('先月')
    }
  })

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
  const textOn = (y: number, m: number, d: number) =>
    new Function('Date', ['pad2', 'ymNow', 'ymPlusMonths', 'ymText'].map(grab).join('\n') + '; return ymText;')(
      dateAt(y, m, d),
    ) as (ym: string, withYear?: boolean) => string

  it('今年なら月だけ、前の年なら年もつける', () => {
    const t = textOn(2026, 12, 28)
    expect(t('2026-12')).toBe('12月')
    expect(t('2026-01')).toBe('1月')
    expect(t('2025-10')).toBe('2025年10月')
    expect(t('2026-10', true)).toBe('2026年10月')
  })

  it('年が明けても、半年以内の月には年をつけない（1月に見る「12月」は先月のこと）', () => {
    const t = textOn(2027, 1, 7)
    expect(t('2026-12')).toBe('12月')
    expect(t('2026-07')).toBe('7月')
    expect(t('2026-06')).toBe('2026年6月')
  })

  it('まだ来ていない月には、今年の月でも年をつける（年の選びまちがいに気づけるように）', () => {
    expect(textOn(2026, 12, 28)('2027-12')).toBe('2027年12月')
    expect(textOn(2027, 1, 7)('2027-12')).toBe('2027年12月')
    expect(textOn(2027, 1, 7)('2027-02')).toBe('2027年2月')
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

/* ---------- 未入力のお知らせ・前の月とのくらべ・記録 ---------- */
const rec = new Function(
  ['num', 'pad2', 'ymNow', 'ymPlusMonths', 'ymOf', 'payDate', 'mSide', 'monthHasData', 'skipKey',
   'linkName', 'payLink', 'monthRow', 'readLink', 'missingPays', 'payProgress',
   'gainOverPrev', 'sideGainOverPrev', 'diffLog']
    .map(grab)
    .join('\n') +
    '; return { payDate, missingPays, payProgress, gainOverPrev, sideGainOverPrev, diffLog };',
)() as {
  payDate: (ym: string, day: number) => Date | null
  missingPays: (s: object, today: Date) => { pay: { id: string; name: string }; ym: string; link: string }[]
  payProgress: (s: object, today: Date) => { total: number; done: number }
  gainOverPrev: (s: object, ym: string, link: string, amount: number) => number
  sideGainOverPrev: (s: object, ym: string) => number
  diffLog: (a: object, b: object, at: string, by: string) =>
    { at: string; by: string; kind: string; what: string; ym: string; from: number; to: number }[]
}

/* 種目2つ、入金予定3つ（給料→本業、YouTube→副業、行き先なし1つ） */
const book = (months: object[], extra: object = {}) => ({
  savings: 850,
  loans: [{ id: 'l1', name: '住宅ローン', balance: 2800 }],
  sideKinds: [
    { id: 'kyt', name: 'YouTube', who: 'M' },
    { id: 'khm', name: 'ハンドメイド販売', who: 'Y' },
  ],
  paydays: [
    { id: 'p25', name: '会社の給料日', day: 25, link: 'income' },
    { id: 'p21', name: 'YouTube 支払い', day: 21, link: 'kyt' },
    { id: 'pxx', name: 'その他', day: 10, link: '' },
  ],
  months,
  skips: {},
  ...extra,
})
const row = (ym: string, income: number, sides: Record<string, number>, expense: number) =>
  ({ id: 'm' + ym, ym, income, sides, expense })

describe('payDate（その月の入金日）', () => {
  it('ふつうの日', () => {
    const d = rec.payDate('2026-12', 25)!
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 25])
  })
  it('その月に無い日は、月末に寄せる', () => {
    expect(rec.payDate('2027-02', 31)!.getDate()).toBe(28)
    expect(rec.payDate('2026-11', 31)!.getDate()).toBe(30)
  })
  it('月の形が違えば null', () => {
    expect(rec.payDate('2026/12', 25)).toBe(null)
  })
})

describe('missingPays（入金が未入力のお知らせ）', () => {
  const dec27 = new Date(2026, 11, 27, 9, 0)

  it('入金日を過ぎて、今月ぶんが空のものを古い順に返す', () => {
    const s = book([row('2026-12', 0, {}, 0)])
    expect(rec.missingPays(s, dec27).map((x) => x.pay.name)).toEqual(['YouTube 支払い', '会社の給料日'])
  })

  it('まだ入金日が来ていないものは返さない', () => {
    const s = book([])
    const dec22 = new Date(2026, 11, 22, 9, 0)
    expect(rec.missingPays(s, dec22).map((x) => x.pay.name)).toEqual(['YouTube 支払い'])
  })

  it('入金日の当日は、その日から尋ねる', () => {
    const s = book([])
    const dec21 = new Date(2026, 11, 21, 0, 5)
    expect(rec.missingPays(s, dec21).map((x) => x.pay.name)).toEqual(['YouTube 支払い'])
  })

  it('金額が入っていれば返さない', () => {
    const s = book([row('2026-12', 46, { kyt: 2 }, 0)])
    expect(rec.missingPays(s, dec27)).toEqual([])
  })

  it('「無かった」と答えたものは返さない', () => {
    const s = book([], { skips: { 'p21|2026-12': 1 } })
    expect(rec.missingPays(s, dec27).map((x) => x.pay.name)).toEqual(['会社の給料日'])
  })

  it('行き先が決まっていない入金予定は尋ねない', () => {
    const s = book([])
    expect(rec.missingPays(s, dec27).some((x) => x.pay.name === 'その他')).toBe(false)
  })

  it('消された種目を指している入金予定も尋ねない', () => {
    const s = book([])
    ;(s.paydays[1] as { link: string }).link = 'kieta'
    expect(rec.missingPays(s, dec27).map((x) => x.pay.name)).toEqual(['会社の給料日'])
  })

  it('先月ぶんは、先月から使っていたときだけ尋ねる', () => {
    // 先月に数字がある → 先月の YouTube が空なら尋ねる
    const used = book([row('2026-11', 45, {}, 39)])
    const jan3 = new Date(2026, 11, 3, 9, 0) // 12月3日。今月の入金日はまだどれも来ていない
    expect(rec.missingPays(used, jan3).map((x) => x.ym + ' ' + x.pay.name)).toEqual(['2026-11 YouTube 支払い'])
    // 先月に何も無い（使いはじめ）→ 先月ぶんは尋ねない
    const fresh = book([])
    expect(rec.missingPays(fresh, jan3)).toEqual([])
  })
})

describe('payProgress（今月の入金の片づき具合）', () => {
  const dec27 = new Date(2026, 11, 27)
  it('行き先のある入金予定だけを数える', () => {
    expect(rec.payProgress(book([]), dec27)).toEqual({ total: 2, done: 0 })
  })
  it('金額が入ったもの・「無かった」と答えたものを、片づいたと数える', () => {
    const s = book([row('2026-12', 46, {}, 0)], { skips: { 'p21|2026-12': 1 } })
    expect(rec.payProgress(s, dec27)).toEqual({ total: 2, done: 2 })
  })
})

describe('gainOverPrev（前の月より多いときだけ祝う）', () => {
  const s = book([row('2026-11', 45, { kyt: 2 }, 39), row('2026-12', 46, {}, 0)])

  it('前の月より多ければ、その差を返す', () => {
    expect(rec.gainOverPrev(s, '2026-12', 'kyt', 2.3)).toBeCloseTo(0.3, 6)
    expect(rec.gainOverPrev(s, '2026-12', 'income', 46)).toBe(1)
  })
  it('同じ・少ないときは0（祝わない）', () => {
    expect(rec.gainOverPrev(s, '2026-12', 'kyt', 2)).toBe(0)
    expect(rec.gainOverPrev(s, '2026-12', 'kyt', 1.5)).toBe(0)
  })
  it('前の月に何も入れていなければ0（くらべる相手がいない）', () => {
    expect(rec.gainOverPrev(s, '2026-11', 'kyt', 2)).toBe(0)
    expect(rec.gainOverPrev(book([]), '2026-12', 'kyt', 5)).toBe(0)
  })
  it('前の月にその種目が無くても、月に数字があればくらべる（0から増えた）', () => {
    expect(rec.gainOverPrev(s, '2026-12', 'khm', 1.5)).toBe(1.5)
  })
})

describe('sideGainOverPrev（副業の合計が前の月より多いとき）', () => {
  it('多ければ差、そうでなければ0', () => {
    const up = book([row('2026-11', 45, { kyt: 2 }, 39), row('2026-12', 46, { kyt: 2, khm: 0.8 }, 38)])
    expect(rec.sideGainOverPrev(up, '2026-12')).toBeCloseTo(0.8, 6)
    const down = book([row('2026-11', 45, { kyt: 2 }, 39), row('2026-12', 46, { kyt: 1 }, 38)])
    expect(rec.sideGainOverPrev(down, '2026-12')).toBe(0)
  })
})

describe('diffLog（変わった金額を記録の行にする）', () => {
  const at = '2026-12-27T12:00:00.000Z'
  const before = book([row('2026-12', 46, { kyt: 2 }, 38)])

  it('変わっていなければ何も出さない', () => {
    expect(rec.diffLog(before, book([row('2026-12', 46, { kyt: 2 }, 38)]), at, 'M')).toEqual([])
  })

  it('貯蓄とローン残高の変化', () => {
    const after = book([row('2026-12', 46, { kyt: 2 }, 38)], { savings: 900 })
    ;(after.loans[0] as { balance: number }).balance = 2790
    const log = rec.diffLog(before, after, at, 'M')
    expect(log.map((e) => [e.kind, e.what, e.from, e.to])).toEqual([
      ['savings', '貯蓄', 850, 900],
      ['loan', '住宅ローンの残高', 2800, 2790],
    ])
    expect(log[0].by).toBe('M')
    expect(log[0].at).toBe(at)
  })

  it('月の数字は、月と種目の名前つきで残す', () => {
    const after = book([row('2026-12', 46, { kyt: 2.3, khm: 1.5 }, 40)])
    const log = rec.diffLog(before, after, at, 'Y')
    expect(log.map((e) => [e.ym, e.what, e.from, e.to])).toEqual([
      ['2026-12', '支出', 38, 40],
      ['2026-12', 'YouTube', 2, 2.3],
      ['2026-12', 'ハンドメイド販売', 0, 1.5],
    ])
  })

  it('新しい月を足したときは、0からの変化として残す', () => {
    const after = book([row('2026-12', 46, { kyt: 2 }, 38), row('2027-01', 47, {}, 0)])
    expect(rec.diffLog(before, after, at, '').map((e) => [e.ym, e.what, e.from, e.to])).toEqual([
      ['2027-01', '本業の収入', 0, 47],
    ])
  })

  it('同じ月が2行あっても、足した数でくらべる', () => {
    const twoRows = book([row('2026-12', 40, {}, 38), { id: 'dup', ym: '2026-12', income: 6, sides: { kyt: 2 }, expense: 0 }])
    expect(rec.diffLog(before, twoRows, at, '')).toEqual([])
  })
})

/* ---------- あいさつ・月の仕上がり・これまでの金額 ---------- */
const life = new Function(
  ['num', 'pad2', 'ymNow', 'ymPlusMonths', 'ymOf', 'mSide', 'mIncome', 'monthHasData', 'skipKey', 'linkName',
   'payLink', 'monthRow', 'readLink', 'payProgress', 'hourSlot', 'incomeGainOverPrev', 'recentAmounts',
   'monthDone', 'tidySkips']
    .map(grab)
    .join('\n') + '; return { hourSlot, incomeGainOverPrev, recentAmounts, monthDone, tidySkips };',
)() as {
  hourSlot: (h: number) => string
  incomeGainOverPrev: (s: object, ym: string) => number
  recentAmounts: (s: object, ym: string, link: string, n: number) => { ym: string; amount: number }[]
  monthDone: (s: object, m: object, today: Date) => boolean
  tidySkips: (s: object, today: Date) => void
}

describe('hourSlot（あいさつの時間帯）', () => {
  it('朝・昼・夕方・夜を分ける。真夜中と未明は夜', () => {
    expect([5, 10, 11, 16, 17, 21, 22, 23, 0, 4].map(life.hourSlot)).toEqual([
      'morning', 'morning', 'noon', 'noon', 'evening', 'evening', 'night', 'night', 'night', 'night',
    ])
  })
})

describe('incomeGainOverPrev（収入ぜんたいが前の月より多いとき）', () => {
  it('本業と副業を合わせてくらべる', () => {
    const s = book([row('2026-11', 45, { kyt: 2 }, 39), row('2026-12', 46, { kyt: 1.5 }, 38)])
    expect(life.incomeGainOverPrev(s, '2026-12')).toBeCloseTo(0.5, 6)
  })
  it('少ない・同じ・くらべる月が無いときは0', () => {
    const s = book([row('2026-11', 45, { kyt: 2 }, 39), row('2026-12', 45, { kyt: 2 }, 38)])
    expect(life.incomeGainOverPrev(s, '2026-12')).toBe(0)
    expect(life.incomeGainOverPrev(s, '2026-11')).toBe(0)
  })
})

describe('recentAmounts（入金の画面に出す、これまでの金額）', () => {
  const s = book([row('2026-08', 44, { kyt: 1 }, 36), row('2026-10', 45, {}, 39), row('2026-11', 45, { kyt: 2 }, 39)])
  it('前の月までを古い順に返す。数字の無い月は飛ばす', () => {
    expect(life.recentAmounts(s, '2026-12', 'kyt', 5)).toEqual([
      { ym: '2026-08', amount: 1 },
      { ym: '2026-10', amount: 0 },
      { ym: '2026-11', amount: 2 },
    ])
  })
  it('さかのぼるのは指定した月数まで', () => {
    expect(life.recentAmounts(s, '2026-12', 'kyt', 2).map((x) => x.ym)).toEqual(['2026-10', '2026-11'])
  })
  it('年をまたいでさかのぼれる', () => {
    expect(life.recentAmounts(s, '2027-01', 'income', 2).map((x) => x.ym)).toEqual(['2026-11'])
  })
})

describe('monthDone（その月の帳面が仕上がっているか）', () => {
  const dec27 = new Date(2026, 11, 27)
  it('過ぎた月は、本業の収入と支出がそろっていれば仕上がり', () => {
    const s = book([])
    expect(life.monthDone(s, row('2026-11', 45, {}, 39), dec27)).toBe(true)
    expect(life.monthDone(s, row('2026-11', 45, {}, 0), dec27)).toBe(false)
    expect(life.monthDone(s, row('2026-11', 0, { kyt: 2 }, 39), dec27)).toBe(false)
  })
  it('今月は、入金予定もぜんぶ片づいていること', () => {
    const m = row('2026-12', 46, {}, 38)
    expect(life.monthDone(book([m]), m, dec27)).toBe(false) // YouTube がまだ
    expect(life.monthDone(book([m], { skips: { 'p21|2026-12': 1 } }), m, dec27)).toBe(true)
  })
})

describe('tidySkips（「無かった」の印の掃除）', () => {
  const dec27 = new Date(2026, 11, 27)
  it('金額が入ったもの・消された入金予定・2年より古いものを捨て、ほかは残す', () => {
    const s = book([row('2026-12', 0, { kyt: 2 }, 0)], {
      skips: { 'p21|2026-12': 1, 'p25|2026-12': 1, 'kieta|2026-12': 1, 'p25|2024-11': 1, 'p25|2024-12': 1 },
    }) as unknown as { skips: Record<string, number> }
    life.tidySkips(s, dec27)
    expect(Object.keys(s.skips).sort()).toEqual(['p25|2024-12', 'p25|2026-12'])
  })
})

/* ---------- お祝いで、何とくらべたかを正しく言う ---------- */
describe('savingsGainOverPrev・thanText（くらべた相手の月）', () => {
  /* きょうを 2026年12月27日 に固定して評価する */
  const at = (y: number, m: number, d: number) =>
    new Function(
      'Date',
      ['num', 'pad2', 'ymNow', 'ymPlusMonths', 'ymText', 'savingsGainOverPrev', 'thanText'].map(grab).join('\n') +
        '; return { savingsGainOverPrev, thanText };',
    )(dateAt(y, m, d)) as {
      savingsGainOverPrev: (s: object, v: number) => { ym: string; gain: number } | null
      thanText: (ym: string) => string
    }
  const dec = at(2026, 12, 27)
  const s = { history: [{ ym: '2026-09', savings: 800 }, { ym: '2026-11', savings: 830 }, { ym: '2026-12', savings: 999 }] }

  it('今月の記録ではなく、いちばん近い前の月の記録とくらべる', () => {
    expect(dec.savingsGainOverPrev(s, 850)).toEqual({ ym: '2026-11', gain: 20 })
  })
  it('間があいていれば、記録のある月とくらべ、その月を返す', () => {
    const t = { history: [{ ym: '2026-09', savings: 800 }] }
    expect(dec.savingsGainOverPrev(t, 800.5)).toEqual({ ym: '2026-09', gain: 0.5 })
  })
  it('少ない・同じ・くらべる記録が無いときは出さない', () => {
    expect(dec.savingsGainOverPrev(s, 830)).toBeNull()
    expect(dec.savingsGainOverPrev(s, 700)).toBeNull()
    expect(dec.savingsGainOverPrev({ history: [{ ym: '2026-12', savings: 1 }] }, 850)).toBeNull()
  })
  it('先月なら「先月より」、もっと前なら月の名前で言う。年をまたいでも合う', () => {
    expect(dec.thanText('2026-11')).toBe('先月より')
    expect(dec.thanText('2026-09')).toBe('9月より')
    expect(at(2027, 1, 5).thanText('2026-12')).toBe('先月より')
  })
})

/* ---------- 月の選びまちがいを防ぐ・直す ---------- */
interface MonthRow { id: string; ym: string; income: number; sides: Record<string, number>; expense: number }
interface Book { months: MonthRow[]; sideKinds: object[]; paydays: object[]; skips: Record<string, number> }
const monthTools = (y: number, m: number, d: number) =>
  new Function(
    'Date',
    'var WHO = { Y:"ゆきこ", M:"まさひろ" }, MAXROWS = 40, MAXHIST = 240, MAXMONTHS = 120, MAXLOG = 1000;' +
      ['num', 'pad2', 'uid', 'str', 'safeKey', 'ymNow', 'ymPlusMonths', 'ymOf', 'mSide', 'monthHasData', 'monthRow',
       'sortMonths', 'latestMonth', 'skipKey', 'linkName', 'payLink', 'readLink', 'payProgress', 'monthDone', 'diffLog',
       'aheadMonths', 'inAhead', 'guessMonth', 'monthFields', 'monthClash', 'moveMonth', 'monthChoices', 'freeMonth',
       'defaultKinds', 'defaultPaydays', 'kindFor', 'emptyState', 'normalize']
        .map(grab)
        .join('\n') +
      `; return { latestMonth, monthDone, diffLog, aheadMonths, inAhead, guessMonth, monthClash, moveMonth,
           monthChoices, freeMonth, normalize };`,
  )(dateAt(y, m, d)) as {
    latestMonth: (s: object) => MonthRow
    monthDone: (s: object, m: object) => boolean
    diffLog: (a: object, b: object, at: string, by: string) =>
      { what: string; ym: string; from: number; to: number; src?: string }[]
    aheadMonths: (s: object) => MonthRow[]
    inAhead: (s: object, link: string) => boolean
    guessMonth: (ym: string) => string
    monthClash: (s: object, m: object, to: string) => { key: string; name: string; from: number; to: number }[]
    moveMonth: (s: object, m: object, to: string, picks?: Record<string, string>) => void
    monthChoices: (cur: string) => string[]
    freeMonth: (s: object) => string
    normalize: (o: object) => Book & { log: { src?: string }[] }
  }
const ledger = (...months: object[]) => book(months) as unknown as Book

describe('月の選びまちがい（「2027年12月」に入ってしまった数字）', () => {
  const dec = monthTools(2026, 12, 28)
  const jan = monthTools(2027, 1, 7)

  it('年と月を別々に選ぶ欄（type=month）を使わない', () => {
    // iPhone では年と月が別の輪で回り、月だけ直すと年がずれたまま残る
    expect(html).not.toMatch(/type:\s*"month"|type="month"/)
  })

  it('選べる月に、まだ来ていない月は無い。年をまたいでさかのぼれる', () => {
    const list = dec.monthChoices('2026-12')
    expect(list.slice(0, 2)).toEqual(['2026-12', '2026-11'])
    expect(list).toHaveLength(37)
    expect(new Set(list).size).toBe(list.length)
    expect(jan.monthChoices('2027-01').slice(0, 3)).toEqual(['2027-01', '2026-12', '2026-11'])
  })
  it('古い月を選んでいるときは、そこからさらに1年前まで出す', () => {
    const list = dec.monthChoices('2023-01')
    expect(list[list.length - 1]).toBe('2022-01')
  })
  it('もう先の月に入っている行を直すときだけ、その月をいちばん上に出す', () => {
    expect(dec.monthChoices('2027-12').slice(0, 2)).toEqual(['2027-12', '2026-12'])
  })

  it('「＋ 月を足す」は、今月か、さかのぼって空いている月。先の月は出さない', () => {
    expect(dec.freeMonth(ledger())).toBe('2026-12')
    expect(dec.freeMonth(ledger(row('2026-12', 1, {}, 0), row('2026-11', 1, {}, 0)))).toBe('2026-10')
    expect(jan.freeMonth(ledger(row('2026-12', 1, {}, 0)))).toBe('2027-01')
  })

  it('上のカードに出す月は、先の月をとばす', () => {
    const s = ledger(row('2026-11', 45, {}, 39), row('2026-12', 46, {}, 38), row('2027-12', 0, { kyt: 2.3 }, 0))
    expect(dec.latestMonth(s).ym).toBe('2026-12')
    expect(dec.latestMonth(ledger(row('2027-12', 0, { kyt: 2.3 }, 0))).ym).toBe('')
  })

  it('先の月のうち、数字の入っているものだけを見つける', () => {
    const s = ledger(row('2026-12', 46, {}, 38), row('2027-01', 0, {}, 0), row('2027-12', 0, { kyt: 2.3 }, 0))
    expect(dec.aheadMonths(s).map((x) => x.ym)).toEqual(['2027-12'])
    expect(dec.inAhead(s, 'kyt')).toBe(true)
    expect(dec.inAhead(s, 'income')).toBe(false)
  })

  it('ほんとうの月の見当。年だけのずれは同じ月へ、来月は今月へ', () => {
    expect(dec.guessMonth('2027-12')).toBe('2026-12')
    expect(dec.guessMonth('2027-10')).toBe('2026-10')
    expect(dec.guessMonth('2028-12')).toBe('2026-12')
    expect(dec.guessMonth('2027-01')).toBe('2026-12') // 入金日を過ぎると来月が出ていたころの名残り
    expect(jan.guessMonth('2027-12')).toBe('2026-12') // 年が明けてからでも合う
    expect(dec.guessMonth('2026-11')).toBe('2026-11')
  })

  it('移す先がまだ無ければ、行ごと付けかえる', () => {
    const s = ledger(row('2026-11', 45, {}, 39), row('2027-12', 46, { kyt: 2.3 }, 38))
    dec.moveMonth(s, s.months[1], '2026-12')
    expect(s.months.map((x) => [x.ym, x.income, x.sides.kyt, x.expense])).toEqual([
      ['2026-11', 45, undefined, 39],
      ['2026-12', 46, 2.3, 38],
    ])
  })
  it('移す先があれば、空いている欄だけを埋める。同じ金額は二重に足さない', () => {
    const s = ledger(row('2026-12', 46, { khm: 1 }, 38), row('2027-12', 46, { kyt: 2.3 }, 0))
    expect(dec.monthClash(s, s.months[1], '2026-12')).toEqual([])
    dec.moveMonth(s, s.months[1], '2026-12')
    expect(s.months).toHaveLength(1)
    expect(s.months[0]).toMatchObject({ ym: '2026-12', income: 46, sides: { kyt: 2.3, khm: 1 }, expense: 38 })
  })
  it('ちがう金額がぶつかったら知らせ、選んだほうを残す。選んでいなければ、もとからあるほう', () => {
    const make = () => ledger(row('2026-12', 45, { kyt: 2 }, 38), row('2027-12', 46, { kyt: 2.3 }, 0))
    const s = make()
    expect(dec.monthClash(s, s.months[1], '2026-12')).toEqual([
      { key: 'income', name: '本業の収入', from: 46, to: 45 },
      { key: 'kyt', name: 'YouTube', from: 2.3, to: 2 },
    ])
    dec.moveMonth(s, s.months[1], '2026-12', { income: 'to', kyt: 'from' })
    expect(s.months[0]).toMatchObject({ income: 45, sides: { kyt: 2.3 }, expense: 38 })
    const t = make()
    dec.moveMonth(t, t.months[1], '2026-12')
    expect(t.months[0]).toMatchObject({ income: 45, sides: { kyt: 2 } })
  })

  it('先の月には、数字がそろっていても「済」を押さない', () => {
    const m = row('2027-12', 46, {}, 38)
    expect(dec.monthDone(ledger(m), m)).toBe(false)
  })

  const at = '2026-12-28T04:00:00.000Z'
  it('記録は、移したことが分かる1行になる（「消えた」「入った」の2行にしない）', () => {
    const a = ledger(row('2026-12', 45, {}, 38), row('2027-12', 0, { kyt: 2.3 }, 0))
    const b = ledger(row('2026-12', 45, { kyt: 2.3 }, 38))
    expect(dec.diffLog(a, b, at, '').map((e) => [e.ym, e.what, e.from, e.to, e.src])).toEqual([
      ['2026-12', 'YouTube', 0, 2.3, '2027-12'],
    ])
  })
  it('もとからあるほうを残したときは、先の月から消えたことを残す', () => {
    const a = ledger(row('2026-12', 45, {}, 38), row('2027-12', 46, {}, 0))
    const b = ledger(row('2026-12', 45, {}, 38))
    expect(dec.diffLog(a, b, at, '').map((e) => [e.ym, e.from, e.to, e.src])).toEqual([['2027-12', 46, 0, undefined]])
  })
  it('ふつうに月を消したときは、別の月に同じ金額が入っても「移した」にしない', () => {
    const a = ledger(row('2026-10', 45, {}, 0))
    const b = ledger(row('2026-12', 45, {}, 0))
    expect(dec.diffLog(a, b, at, '').map((e) => [e.ym, e.from, e.to, e.src])).toEqual([
      ['2026-10', 45, 0, undefined],
      ['2026-12', 0, 45, undefined],
    ])
  })

  it('読みこむとき、先の月の空の行だけを捨てる。数字のある行と、記録のもとの月は残す', () => {
    const s = dec.normalize({
      ...book([row('2026-12', 0, {}, 0), row('2027-01', 0, {}, 0), row('2027-12', 0, { kyt: 2.3 }, 0)]),
      log: [
        { at, by: 'M', kind: 'side', what: 'YouTube', ym: '2026-12', from: 0, to: 2.3, src: '2027-12' },
        { at, by: '', kind: 'side', what: 'YouTube', ym: '2026-12', from: 0, to: 1, src: '<b>' },
      ],
    })
    expect(s.months.map((x) => x.ym)).toEqual(['2026-12', '2027-12'])
    expect(s.log.map((e) => e.src)).toEqual(['2027-12', undefined])
  })
})

/* ---------- ほかのアプリから戻ってきたときの読み直し ---------- */
describe('reloadFromServer / catchUp（打った数字を、あとから届いた中身で消さない）', () => {
  /* 通信と暗号化は偽物に差しかえ、読み直しの本物だけを動かす。
     小さな画面は、開いたときの state をつかむ（本物の openPayInput などと同じ） */
  const make = () =>
    new Function(`
      var state = { v:0 }, published = clone(state), localOnly = false, cryptoKey = {}, authToken = "t";
      var dirty = false, locked = false, edits = 0, serverRev = 1, publishedRev = 1, route = "home";
      var openSheetEl = null, catchLater = false, waiting = [], toasts = [], renders = 0, held = null;
      var window = { confirm: function(){ return true; } };
      function normalize(d){ return clone(d); } function clearDraft(){} function writeDraft(){}
      function paintSaveBar(){} function writeLocalVault(){} function unlockScroll(){}
      function render(){ renders++; } function toast(m){ toasts.push(m); }
      function unseal(doc){ return Promise.resolve(doc.body); }
      function apiGet(){ return new Promise(function(ok){ waiting.push(ok); }); }
      ${['clone', 'markDirty', 'reloadFromServer', 'catchUp', 'closeSheet'].map(grab).join('\n')}
      function tick(){ return new Promise(function(r){ setTimeout(r, 5); }); }
      return {
        back: catchUp, byHand: function(){ reloadFromServer(false); },
        open: function(){ held = state; openSheetEl = { remove: function(){} }; },
        close: function(){ closeSheet(); return tick(); },
        decide: function(n){ held.v = n; markDirty(); closeSheet(); return tick(); },
        type: function(n){ state.v = n; markDirty(); },
        saved: function(rev){ published = clone(state); dirty = false; serverRev = publishedRev = rev; },
        lock: function(){ cryptoKey = null; locked = true; state = { v:-1 }; },
        go: function(r){ route = r; },
        reply: function(rev, v){ waiting.shift()({ rev: rev, body: { v: v } }); return tick(); },
        look: function(){ return { v: state.v, rev: serverRev, dirty: dirty, asking: waiting.length, renders: renders, toasts: toasts }; }
      };`)() as {
      back: () => void; byHand: () => void; open: () => void; close: () => Promise<void>
      decide: (n: number) => Promise<void>; type: (n: number) => void; saved: (rev: number) => void
      lock: () => void; go: (r: string) => void; reply: (rev: number, v: number) => Promise<void>
      look: () => { v: number; rev: number; dirty: boolean; asking: number; renders: number; toasts: string[] }
    }

  it('相手が保存していれば、戻ったときに新しい中身になる', async () => {
    const a = make()
    a.back(); await a.reply(2, 7)
    expect(a.look()).toMatchObject({ v: 7, rev: 2, dirty: false })
  })

  it('小さな画面を開いたまま戻ったら待つ。打って決めた数字は残り、読み直しで消えない', async () => {
    const a = make()
    a.open(); a.back()
    expect(a.look().asking).toBe(0)
    await a.decide(5)
    expect(a.look()).toMatchObject({ v: 5, dirty: true, asking: 0 }) // 書きかけがあるので読み直さない
  })
  it('決めずに閉じたら、待たせていた読み直しをする', async () => {
    const a = make()
    a.open(); a.back(); await a.close()
    expect(a.look().asking).toBe(1)
    await a.reply(2, 7)
    expect(a.look()).toMatchObject({ v: 7, rev: 2 })
  })

  it('返事を待つあいだに画面を開いても、つかんでいる中身を入れかえない', async () => {
    const a = make()
    a.back(); a.open(); await a.reply(2, 7)
    expect(a.look()).toMatchObject({ v: 0, rev: 1 })
    await a.decide(5)
    expect(a.look()).toMatchObject({ v: 5, rev: 1, dirty: true }) // 古い版番号のまま送るので、サーバーがぶつかりを教えてくれる
  })
  it('返事を待つあいだに打った数字を消さない。手で読み込んだときは、そう知らせる', async () => {
    const a = make()
    a.back(); a.type(5); await a.reply(2, 7)
    expect(a.look()).toMatchObject({ v: 5, rev: 1, dirty: true, toasts: [] })
    const b = make()
    b.byHand(); b.type(5); await b.reply(2, 7)
    expect(b.look()).toMatchObject({ v: 5, toasts: ['書きかえている途中なので、読み込まなかった'] })
  })
  it('返事を待つあいだに保存まで済んだら、ひと足おそい古い中身にもどさない', async () => {
    const a = make()
    a.back(); a.type(5); a.saved(2); await a.reply(1, 0)
    expect(a.look()).toMatchObject({ v: 5, rev: 2, dirty: false })
  })
  it('返事を待つあいだに鍵がかかったら、中身を入れない', async () => {
    const a = make()
    a.back(); a.lock(); await a.reply(2, 7)
    expect(a.look().v).toBe(-1)
  })

  it('ホームは戻るたびに描き直す（ひとことと日付のため）。入力画面は、相手の保存があったときだけ', async () => {
    const a = make()
    a.back(); await a.reply(1, 0)
    expect(a.look().renders).toBe(1)
    const b = make()
    b.go('edit'); b.back(); await b.reply(1, 0)
    expect(b.look().renders).toBe(0) // 押してある欄から外れないように
    b.back(); await b.reply(2, 7)
    expect(b.look()).toMatchObject({ v: 7, renders: 1 })
  })
})

/* ---------- 保存の最中に、続けて操作したとき ---------- */
describe('save（送っているあいだに変わったぶんを、保存したことにしない）', () => {
  /* 通信と暗号化は偽物に差しかえ、save と settleSave の本物だけを動かす */
  const make = () => {
    const src = `
      var state = { v:0, log:[], skips:{} }, published = clone(state), MAXLOG = 1000, DKEY = "d", route = "home";
      var dirty = false, saving = false, saveAgain = false, localOnly = false, vaultTimer = null, draftGen = 0;
      var serverRev = 1, publishedRev = 1, cryptoKey = {}, authToken = "t";
      var sent = [], waiting = [], drafts = 0, toasts = [], renders = 0;
      function stampHistory(){} function tidySkips(){} function diffLog(){ return []; } function readMe(){ return ""; }
      function paintSaveBar(){} function writeLocalVault(){} function clearDraft(){ draftGen++; drafts = 0; }
      function flushDraft(){ drafts++; } function conflictSheet(){ toasts.push("conflict"); }
      function toast(m){ toasts.push(m); } function afterSave(){ renders++; }
      function seal(s){ return Promise.resolve({ body: clone(s) }); }
      function apiPut(v, rev){ sent.push({ rev: rev, body: v.body });
        return new Promise(function(ok, ng){ waiting.push({ ok: ok, ng: ng }); }); }
      ${grab('clone')}
      ${grab('save')}
      ${grab('settleSave')}
      return {
        edit: function(n){ state.v = n; dirty = true; }, save: save,
        lock: function(){ cryptoKey = null; state = { v:-1, log:[], skips:{} }; saving = false; saveAgain = false; dirty = false; },
        reply: function(rev){ waiting.shift().ok({ rev: rev }); return tick(); },
        fail: function(code){ waiting.shift().ng({ code: code }); return tick(); },
        look: function(){ return { sent: sent.map(function(x){ return [x.rev, x.body.v]; }), dirty: dirty, saving: saving,
          published: published.v, drafts: drafts, toasts: toasts, renders: renders }; }
      };
      function tick(){ return new Promise(function(r){ setTimeout(r, 0); }); }`
    return new Function(src)() as {
      edit: (n: number) => void; save: () => void; lock: () => void
      reply: (rev: number) => Promise<void>; fail: (code: string) => Promise<void>
      look: () => { sent: number[][]; dirty: boolean; saving: boolean; published: number; drafts: number; toasts: string[]; renders: number }
    }
  }
  const tick = () => new Promise((r) => setTimeout(r, 0))

  it('最中にもう一度保存を頼むと、済んでから新しい版番号で続けて送る', async () => {
    const a = make()
    a.edit(1); a.save(); await tick()
    a.edit(2); a.save(); a.edit(3); a.save(); await tick()
    expect(a.look().sent).toEqual([[1, 1]]) // まだ1回目が終わっていない
    await a.reply(2)
    expect(a.look().sent).toEqual([[1, 1], [2, 3]]) // まとめて1回で送る
    expect(a.look().toasts).toEqual([]) // まだ「保存した」とは言わない
    await a.reply(3)
    expect(a.look()).toMatchObject({ dirty: false, saving: false, published: 3, toasts: ['保存した'], renders: 1 })
  })

  it('最中に打った続きは「未保存」のまま残し、画面を動かさない', async () => {
    const a = make()
    a.edit(1); a.save(); await tick()
    a.edit(2)
    await a.reply(2)
    expect(a.look()).toMatchObject({ dirty: true, saving: false, published: 1, drafts: 1, toasts: [], renders: 0 })
  })

  it('最中に鍵がかかったら、届いても画面の中身にはさわらない', async () => {
    const a = make()
    a.edit(1); a.save(); await tick()
    a.lock()
    await a.reply(2)
    expect(a.look()).toMatchObject({ dirty: false, published: 0, toasts: [], renders: 0 })
  })

  it('送れなかったときは、未保存のまま控えを残す', async () => {
    const a = make()
    a.edit(1); a.save(); await tick()
    await a.fail('offline')
    expect(a.look()).toMatchObject({ dirty: true, saving: false, published: 0, drafts: 1 })
    a.save(); await tick()
    expect(a.look().sent).toEqual([[1, 1], [1, 1]]) // 同じ版番号でやり直せる
  })
})
