import { describe, expect, it } from 'vitest'

import { SUNO_LIMITS, SUNO_MODELS } from '@/core/facts/suno'
import { BUILTIN_PROMPTS, LEGACY_ID_MAP, PICKUP_IDS } from '../data'
import { settingsLines } from '../settings'
import { COMMON_TIPS } from '../tips'
import { bpmToBand, isVerified, verificationLabel, type PromptEntry } from '../types'

const byId = new Map(BUILTIN_PROMPTS.map((e) => [e.id, e]))

/** 2026年8月までに配った58件のうち、本文を書き換えない約束の36件。値は本文の指紋(FNV-1a) */
const FROZEN: Record<string, string> = {
  'bp-jpop-bright': '6f4cfbf3',
  'bp-jpop-ballad': 'dfd37b37',
  'bp-rock-band': '82704d08',
  'bp-anison-op': 'eeea15aa',
  'bp-lofi-study': '0aa3568a',
  'bp-lofi-shorts': '87c2fa76',
  'bp-edm-festival': '901835a1',
  'bp-future-bass': '5e7778e8',
  'bp-game-battle': '6c7bbdc3',
  'bp-game-chiptune': '1866356d',
  'bp-ambient-focus': '91c96cfa',
  'bp-shorts-hook': '08b9e143',
  'bp-acoustic-inst': 'fff6196b',
  'bp-citypop': '292c3cf2',
  'bp-rnb-soul': '7126d236',
  'bp-fusion-jazzhop': 'ce2ef7c0',
  'bp-fusion-citypop-ff': '4514f5cb',
  'bp-fusion-phonk': 'dea7e23c',
  'bp-fusion-hyperpop': '173e6371',
  'bp-fusion-synthwave': '0bcb9a7c',
  'bp-fusion-trap-orch': 'a9a4f501',
  'bp-fusion-dnb-jazz': '471fc082',
  'bp-fusion-kpop': 'd68179f1',
  'bp-fusion-symphonic-metal': '5ffde2ef',
  'bp-fusion-country-pop': 'de2d6aed',
  'bp-fusion-jazz-bossa': '1cfb499d',
  'bp-trend-corridos': '18573fec',
  'bp-trend-drill': '8b30737b',
  'bp-trend-boombap': '613dc910',
  'bp-trend-gospel': 'ce7109f2',
  'bp-trend-indie-rock': 'a2be7ce9',
  'bp-trend-melodic-techno': '3dcd6906',
  'bp-trend-nudisco': '3be26a71',
  'bp-trend-poppunk': '445403b7',
  'bp-trend-altrnb': 'b71957b2',
  'bp-trend-wafu': '53015b9c',
}

/** Udio 向けから、id を変えずに Suno 用へ移した10件 */
const CONVERTED = [
  'bp-fusion-afro', 'bp-fusion-reggaeton', 'bp-fusion-folktronica', 'bp-fusion-neosoul',
  'bp-fusion-tropical-house', 'bp-fusion-neoclassical', 'bp-trend-dreampop',
  'bp-trend-cinematic-trailer', 'bp-trend-singer-songwriter', 'bp-trend-reggae',
]

function fingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (const ch of text) {
    hash ^= ch.codePointAt(0)!
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** 画面に出る日本語と英語をぜんぶつないだもの */
const allText = (e: PromptEntry) =>
  [
    e.title, e.description, e.prompt, e.styleLong, e.exclude, e.lyricTemplate, e.settings?.note,
    e.genre, e.subgenre, e.era, ...e.instruments, ...e.successPoints, ...e.failurePoints, ...e.adjustments, ...e.tags,
    ...(e.keywords ?? []),
  ].join('\n')

const styles = (e: PromptEntry) => `${e.prompt}\n${e.styleLong}`.toLowerCase()

describe('見本の顔ぶれ', () => {
  it('全部で69件あり、id が重なっていない', () => {
    expect(BUILTIN_PROMPTS).toHaveLength(69)
    expect(byId.size).toBe(69)
    expect(new Set(BUILTIN_PROMPTS.map((e) => e.title)).size).toBe(69)
  })

  it('8月までの58件の id は、残っているか、引っ越し先がある', () => {
    const old = [...Object.keys(FROZEN), ...CONVERTED, ...Object.keys(LEGACY_ID_MAP)]
    expect(new Set(old).size).toBe(58)
    for (const id of old) expect(byId.has(LEGACY_ID_MAP[id] ?? id), id).toBe(true)
    // 読み替えは1回で終わること(引っ越し先が、さらに引っ越していない)
    for (const to of Object.values(LEGACY_ID_MAP)) expect(LEGACY_ID_MAP[to], to).toBeUndefined()
  })

  it('もとの36件の英語の本文は、1文字も変わっていない', () => {
    for (const [id, print] of Object.entries(FROZEN)) expect(fingerprint(byId.get(id)!.prompt), id).toBe(print)
  })

  it('日本の利用者に近い分野が、言葉で見つかる', () => {
    const wanted = [
      'ボカロ', 'アイドル', '昭和歌謡', '演歌', 'クリスマス', '卒業', '夏', 'エモ', '和風', 'R&B',
      '子ども', '弾き語り', '失恋', 'ラップ', 'アニメ', '盆踊り', 'シューゲイザー', 'ボサノバ', '8ビット',
      '誕生日', 'ハロウィン', '悲しい', '怖い', '秋', '母の日',
    ]
    for (const word of wanted) expect(BUILTIN_PROMPTS.some((e) => allText(e).includes(word)), word).toBe(true)
  })

  it('おすすめ順の先頭には、いろいろな分野が並ぶ', () => {
    expect(PICKUP_IDS.every((id) => byId.has(id))).toBe(true)
    expect(BUILTIN_PROMPTS.slice(0, PICKUP_IDS.length).map((e) => e.id)).toEqual(PICKUP_IDS)
    expect(new Set(BUILTIN_PROMPTS.slice(0, 10).map((e) => e.genre)).size).toBeGreaterThanOrEqual(8)
    // はじめて向けが先に出る並びなので、先頭の見本はすべて「はじめて向け」であること
    for (const id of PICKUP_IDS) expect(byId.get(id)!.beginnerFriendly, id).toBe(true)
  })

  it('感情と用途は決まった言葉だけで、1件しか当たらない選択肢がない', () => {
    const EMOTIONS = [
      '切ない', '前向き', '爽やか', 'エモい', '感動的', 'ノスタルジック', '熱い', '疾走感', '高揚', '落ち着く',
      'おしゃれ', '大人っぽい', 'ダーク', 'かっこいい', 'かわいい', '楽しい', '温かい', '壮大', '緊張感',
    ]
    const USES = ['MV', 'Shorts', '作業用BGM', 'ゲーム', '映像・Vlog', 'ライブ', 'カフェ', 'ダンス', '季節・行事']
    const count = (words: string[], pick: (e: PromptEntry) => string[]) => {
      for (const e of BUILTIN_PROMPTS) for (const w of pick(e)) expect(words, `${e.id} ${w}`).toContain(w)
      for (const w of words) expect(BUILTIN_PROMPTS.filter((e) => pick(e).includes(w)).length, w).toBeGreaterThan(1)
    }
    count(EMOTIONS, (e) => e.emotions)
    count(USES, (e) => e.uses)
  })
})

describe('貼り付ける英語', () => {
  it('どの見本にも、文章版・入れたくない音・歌詞の骨組み・設定・目安のBPMがある', () => {
    for (const e of BUILTIN_PROMPTS) {
      expect(e.styleLong!.length, e.id).toBeGreaterThan(200)
      expect(e.exclude, e.id).toBeTruthy()
      expect(e.lyricTemplate, e.id).toBeTruthy()
      expect(e.settings?.variety, e.id).toBeGreaterThanOrEqual(0)
      expect(e.bpmNumber, e.id).toBeGreaterThan(40)
      expect(e.services, e.id).toEqual(['Suno'])
    }
  })

  it('Suno の上限の中に収まり、英語だけで書かれている', () => {
    for (const e of BUILTIN_PROMPTS) {
      expect(e.prompt.length, e.id).toBeLessThanOrEqual(SUNO_LIMITS.style)
      expect(e.styleLong!.length, e.id).toBeLessThanOrEqual(SUNO_LIMITS.style)
      expect(e.exclude!.length, e.id).toBeLessThanOrEqual(SUNO_LIMITS.exclude)
      expect(e.lyricTemplate!.length, e.id).toBeLessThanOrEqual(SUNO_LIMITS.lyrics)
      expect(`${e.prompt}${e.styleLong}${e.exclude}${e.lyricTemplate}`, e.id).not.toMatch(/[\u3000-\u9fff\uff00-\uffef]/)
    }
  })

  it('新しく書いたタグ版は、5〜12個の言葉でできている', () => {
    for (const e of BUILTIN_PROMPTS) {
      if (e.id in FROZEN) continue
      const n = e.prompt.split(',').length
      expect(n, `${e.id} ${n}個`).toBeGreaterThanOrEqual(5)
      expect(n, `${e.id} ${n}個`).toBeLessThanOrEqual(12)
    }
  })

  it('BPM の数字と帯が合い、タグ版と文章版で食い違わない', () => {
    for (const e of BUILTIN_PROMPTS) {
      expect(bpmToBand(e.bpmNumber!), e.id).toBe(e.bpm)
      const inStyles = [...`${e.prompt} ${e.styleLong}`.matchAll(/(\d+) BPM/g)].map((m) => Number(m[1]))
      expect(inStyles.length, e.id).toBeGreaterThan(0)
      expect(new Set(inStyles), e.id).toEqual(new Set([e.bpmNumber]))
      expect(e.styleLong, `${e.id} 文章版にBPMが無い`).toContain(`${e.bpmNumber} BPM`)
      // 本文に数字が無い見本には、書き足し方の案内がある
      if (!/\d+ BPM/.test(e.prompt)) expect(e.adjustments.join(), e.id).toContain(`${e.bpmNumber} BPM`)
    }
  })

  it('入れたくない音はスタイルに書かず、スタイルの言葉とぶつからない', () => {
    for (const e of BUILTIN_PROMPTS) {
      expect(styles(e), e.id).not.toMatch(/\bno (vocals?|drums?|singing)\b/)
      for (const word of e.exclude!.split(',').map((w) => w.trim().toLowerCase())) {
        expect(word, e.id).not.toBe('')
        expect(styles(e).includes(word), `${e.id}「${word}」が、入れたい音にも書いてある`).toBe(false)
      }
    }
  })

  it('歌詞の骨組みは、角かっこの行だけでできている', () => {
    for (const e of BUILTIN_PROMPTS) {
      const lines = e.lyricTemplate!.split('\n').filter(Boolean)
      expect(lines.length, e.id).toBeGreaterThanOrEqual(4)
      for (const line of lines) expect(line, e.id).toMatch(/^\[[A-Z][^[\]]+\]$/)
      // 歌なしの見本に、歌の区切りを入れない
      if (e.vocal === 'instrumental') expect(e.lyricTemplate, e.id).not.toMatch(/\[(Verse|Chorus|Final Chorus|Pre-Chorus)/)
      else expect(e.lyricTemplate, e.id).toMatch(/\[(Verse|Hook)/)
    }
  })

  it('楽器の札は、タグ版の英語に書いてある', () => {
    const WORDS: Record<string, RegExp> = {
      エレキギター: /guitar|power chords/, ギター: /guitar/, アコースティックギター: /acoustic|guitar/, ナイロンギター: /nylon guitar/,
      ピアノ: /piano/, エレピ: /rhodes|electric piano/, キーボード: /keys/, オルガン: /organ/, シンセ: /synth|saw|pulse/, シンセベース: /synth bass/,
      パッド: /pads/, ベース: /bass/, ウッドベース: /upright bass/, 808: /808/, ドラム: /drum|beat/, ドラムマシン: /electronic drums|gated drums/,
      キック: /kick/, ハイハット: /hi-hats/, ブレイクビーツ: /breakbeats/, パーカッション: /percussion|shakers|dembow/, 手拍子: /clap/,
      ストリングス: /strings?|orchestra/, チェロ: /cello/, ブラス: /brass|horns/, トランペット: /trumpet/, チューバ: /tuba/, サックス: /sax/,
      オーケストラ: /orchestra/, オーケストラヒット: /orchestral hits/, コーラス: /choir|harmonies/, ボーカルチョップ: /vocal chops/,
      グロッケン: /glockenspiel/, マリンバ: /marimba/, スチールドラム: /steel drums/, カウベル: /cowbell/, 鈴: /sleigh bells/, 口笛: /whistling/,
      ハーモニカ: /harmonica/, ウクレレ: /ukulele/, バンジョー: /banjo/, レキント: /requinto/, '8bit音源': /8-bit/,
      琴: /koto/, 尺八: /shakuhachi/, 三味線: /shamisen/, 太鼓: /taiko/, 篠笛: /shinobue/,
    }
    for (const e of BUILTIN_PROMPTS)
      for (const name of e.instruments) expect(e.prompt.toLowerCase(), `${e.id} ${name}`).toMatch(WORDS[name] ?? /登録されていない楽器/)
  })
})

describe('説明とコツ', () => {
  it('古い前提・根拠のない言い切りが残っていない', () => {
    const NG = [
      /8語以上/, /4〜7語/, /v5/i, /Prompt Strength/i, /\budio\b/i, /Manual Mode/i, /Custom mode/i, /Style Personas?/i,
      /確実に/, /必ず良く/, /バズ/, /最新トレンド/, /世界的に/, /常連/, /即出る/, /検証済み/, /確認済み/,
    ]
    const text = [...BUILTIN_PROMPTS.map(allText), ...COMMON_TIPS.map((t) => `${t.title}${t.body}`)]
    for (const t of text) for (const re of NG) expect(t, String(re)).not.toMatch(re)
  })

  it('アーティスト名を書いていない', () => {
    const NAMES = [
      'taylor', 'weeknd', 'drake', 'billie', 'yoasobi', '米津', 'peso pluma', 'bad bunny', 'ado', 'vaundy',
      'aimer', '初音', 'hatsune', 'miku', 'sakamichi', 'perfume', 'bts', '山下', '竹内', '美空',
    ]
    for (const e of BUILTIN_PROMPTS)
      for (const name of NAMES) {
        const re = /[a-z]/.test(name) ? new RegExp(`\\b${name}\\b`, 'i') : new RegExp(name)
        expect(allText(e), `${e.id} ${name}`).not.toMatch(re)
      }
  })

  it('「英語」で説明した言葉は、貼り付ける英語の中に本当にある', () => {
    for (const e of BUILTIN_PROMPTS) {
      const quoted = [...e.successPoints, ...e.failurePoints].flatMap((p) => [...p.matchAll(/「([\x20-\x7e]+)」/g)].map((m) => m[1]))
      expect(quoted.length, `${e.id} 言葉の説明が無い`).toBeGreaterThan(0)
      for (const q of quoted) expect(styles(e), `${e.id}「${q}」`).toContain(q.toLowerCase())
    }
  })

  it('「A を B に変える」の A は、貼り付ける英語の中に本当にある', () => {
    for (const e of BUILTIN_PROMPTS) {
      const source = `${styles(e)}\n${e.lyricTemplate!.toLowerCase()}`
      for (const point of [...e.failurePoints, ...e.adjustments])
        for (const m of point.matchAll(/([A-Za-z0-9][\x20-\x7e]*?) を ([A-Za-z0-9][\x20-\x7e]*?) (?:前後)?(?:に|まで)/g)) {
          if (/^(Vocal Gender|Weirdness|Variety|Instrumental)$/.test(m[1])) continue
          expect(source, `${e.id}: ${point}`).toContain(m[1].toLowerCase())
        }
    }
  })

  it('同じ注意書きを、何枚ものカードで使い回していない', () => {
    const seen = new Map<string, string>()
    for (const e of BUILTIN_PROMPTS)
      for (const p of [...e.successPoints, ...e.failurePoints, e.description]) {
        expect(seen.get(p), `${e.id}: ${p}`).toBeUndefined()
        seen.set(p, e.id)
      }
  })
})

describe('確かめ具合と設定', () => {
  it('生成して聴いていないので、全部「未確認」と出る', () => {
    for (const e of BUILTIN_PROMPTS) {
      expect(isVerified(e), e.id).toBe(false)
      expect(verificationLabel(e), e.id).toMatch(/^参考（v6\.1(-wild)? では未確認）$/)
      expect([SUNO_MODELS.latest, SUNO_MODELS.latestWild], e.id).toContain(e.targetModel)
    }
  })

  it('日付と版の両方がそろったときだけ「確認済み」になる', () => {
    const e = BUILTIN_PROMPTS[0]
    expect(verificationLabel({ ...e, checkedAt: '2027-01-10' })).toContain('未確認')
    expect(verificationLabel({ ...e, checkedAt: '2027-01-10', checkedModel: 'v6.1' })).toBe('v6.1 で確認済み')
    expect(verificationLabel({ ...e, source: 'user' })).toBe('')
  })

  it('声の設定が、見本の声と食い違わない', () => {
    for (const e of BUILTIN_PROMPTS) {
      if (e.vocal === 'female' || e.vocal === 'male') {
        expect(e.settings?.vocalGender, e.id).toBe(e.vocal)
        // female の中にも male の文字があるので、単語として見る
        const other = e.vocal === 'female' ? /\bmale\b/ : /\bfemale\b/
        expect(styles(e), e.id).not.toMatch(other)
      } else {
        expect(e.settings?.vocalGender, e.id).toBeUndefined()
      }
    }
  })

  it('設定は、やさしい日本語つきの行になる', () => {
    const lines = settingsLines(byId.get('bp-jpop-bright')!)
    expect(lines.map((l) => l.label)).toEqual(['モデル', 'Variety', 'Vocal Gender'])
    expect(lines.find((l) => l.label === 'Variety')).toMatchObject({ value: '0（Off）', meaning: '書いた言葉をそのまま使う' })
    expect(settingsLines(byId.get('bp-lofi-study')!).some((l) => l.label === 'Instrumental' && l.value === 'オン')).toBe(true)
    for (const e of BUILTIN_PROMPTS) {
      // 0 から上げているものには、理由が書いてある
      if (e.settings!.variety! > 0 || e.settings!.weirdness !== undefined) expect(e.settings!.note, e.id).toBeTruthy()
    }
  })
})
