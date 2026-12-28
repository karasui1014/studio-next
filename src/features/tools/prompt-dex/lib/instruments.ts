/**
 * 差し替えられる楽器の一覧。
 * 本文の英語（find）と、コツの日本語（ja）の両方で見分ける。
 */

export interface Instrument {
  key: string
  label: string
  /** 文の中で、この楽器を指す言い方（飾りの言葉ごと） */
  find: RegExp
  /** 置き換えたときに書く言葉 */
  en: string
  /** 「piano riff」のように、後ろに言葉が続くときの形 */
  short: string
  /** コツの文に出てくる日本語の呼び名。楽器を外したあと、その楽器の助言を残さないために使う */
  ja: RegExp
  /** 入れ替え元として出さないもの */
  targetOnly?: boolean
}

const words = (mods: string, noun: string) => new RegExp(`\\b(?:(?:${mods})[ ,-]+)*(?:${noun})\\b`, 'gi')

/** 楽器の種類が変わると意味が通らなくなる飾りの言葉。やわらかい・速いなど、どの楽器にも使える言葉は残す */
const GUITAR_MODS =
  'jangly,? bright|electric|acoustic|clean|distorted|crunchy|jangly|jangling|fingerpicked|strummed|steel-string|12-string|nylon|palm-muted|' +
  'muted|double-tracked|wah-wah|wah|filtered|funk|reverb-drenched|reverb|chorus|heavy|single'

export const INSTRUMENTS: Instrument[] = [
  { key: 'epiano', label: 'エレピ', ja: /エレピ/, find: /\b(?:electric piano|rhodes(?: piano)?)\b/gi, en: 'electric piano', short: 'electric piano' },
  { key: 'piano', label: 'ピアノ', ja: /(?<!アマ)ピアノ/, find: /(?<!electric )(?<!rhodes )\b(?:(?:grand|felt|honky-tonk|upright) )?piano\b/gi, en: 'grand piano', short: 'piano' },
  { key: 'guitar', label: 'ギター', ja: /ギター/, find: words(GUITAR_MODS, 'guitars?|power chords'), en: 'electric guitar', short: 'guitar', targetOnly: false },
  { key: 'agtr', label: 'アコースティックギター', ja: /アコースティックギター|アコギ/, find: /\bacoustic guitars?\b/gi, en: 'acoustic guitar', short: 'acoustic guitar', targetOnly: true },
  { key: 'strings', label: 'ストリングス', ja: /弦|ストリングス/, find: /(?<!low )\b(?:(?:orchestral|staccato|disco|pizzicato) )?strings\b/gi, en: 'strings', short: 'string' },
  { key: 'synth', label: 'シンセ', ja: /シンセ/, find: /\b(?:(?:supersaw|saw|plucky|glitchy|analog|arpeggiated|layered|sparkling|square) )*(?:synths?|synthesizers?)\b(?! bass| pads?|[ -]?pop|wave)/gi, en: 'synth', short: 'synth' },
  { key: 'brass', label: 'ブラス', ja: /ブラス|金管/, find: /\b(?:(?:retro|punchy) )?(?:brass(?: section| hits| stabs)?|horns)\b/gi, en: 'brass section', short: 'brass' },
  { key: 'sax', label: 'サックス', ja: /サックス/, find: /\b(?:live )?(?:saxophone|sax)\b/gi, en: 'saxophone', short: 'saxophone' },
  { key: 'trumpet', label: 'トランペット', ja: /トランペット/, find: /\b(?:muted )?trumpet\b/gi, en: 'trumpet', short: 'trumpet' },
  { key: 'violin', label: 'バイオリン', ja: /バイオリン/, find: /\bviolin\b/gi, en: 'solo violin', short: 'violin' },
  { key: 'flute', label: 'フルート', ja: /フルート/, find: /(?<!shakuhachi )(?<!shinobue )\bflute\b/gi, en: 'flute', short: 'flute' },
  { key: 'shamisen', label: '三味線', ja: /三味線/, find: /\bshamisen\b/gi, en: 'shamisen', short: 'shamisen' },
  { key: 'koto', label: '琴', ja: /琴/, find: /\bkoto\b/gi, en: 'koto', short: 'koto' },
  { key: 'shakuhachi', label: '尺八', ja: /尺八/, find: /\bshakuhachi(?: flute)?\b/gi, en: 'shakuhachi flute', short: 'shakuhachi' },
  { key: 'organ', label: 'オルガン', ja: /オルガン/, find: /\b(?:(?:hammond|spooky) )?organ\b/gi, en: 'organ', short: 'organ' },
  { key: 'musicbox', label: 'オルゴール', ja: /オルゴール/, find: /\bmusic box\b/gi, en: 'music box', short: 'music box' },
  { key: 'accordion', label: 'アコーディオン', ja: /アコーディオン/, find: /\baccordion\b/gi, en: 'accordion', short: 'accordion' },
  { key: 'harmonica', label: 'ハーモニカ', ja: /ハーモニカ/, find: /\bharmonica\b/gi, en: 'harmonica', short: 'harmonica' },
  { key: 'ukulele', label: 'ウクレレ', ja: /ウクレレ/, find: /\bukulele\b/gi, en: 'ukulele', short: 'ukulele' },
  { key: 'marimba', label: 'マリンバ', ja: /マリンバ/, find: /\bmarimba\b/gi, en: 'marimba', short: 'marimba' },
  { key: 'banjo', label: 'バンジョー', ja: /バンジョー/, find: /\bbanjo\b/gi, en: 'banjo', short: 'banjo' },
]

export const has = (re: RegExp, text: string) => new RegExp(re.source, 'i').test(text)
