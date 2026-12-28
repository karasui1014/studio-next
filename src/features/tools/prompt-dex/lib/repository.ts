import { STORAGE_KEYS } from './deps'
import { BUILTIN_PROMPTS, LEGACY_ID_MAP } from './data'
import {
  normalizeEntry,
  PROMPT_DEX_SCHEMA_VERSION,
  type PromptEntry,
} from './types'
import { dropEntry, fillFromPrompt, putEntry, separateIds } from './userEntries'

/**
 * データ取得層の抽象。
 * builtin(コード内)+ユーザーデータ(ブラウザ内保存)を扱う。
 * この境界を挟むことで、将来 builtin を外部DBやリモートJSONへ移す際も
 * 呼び出し側(ストア/UI)を変えずに差し替えられる(開発憲章: 取得層の分離)。
 */
export interface PromptDexRepository {
  getBuiltins(): PromptEntry[]
  getUserEntries(): PromptEntry[]
  /** 足す・書き換える。保存できたら true。できなかったら false（画面で必ず知らせる） */
  putUserEntry(entry: PromptEntry): boolean
  removeUserEntry(id: string): boolean
  /** 壊れていて読めなかった自分用のデータ（そのままの文字）。無ければ空 */
  getUnreadable(): string[]
  getFavorites(): string[]
  saveFavorites(ids: string[]): boolean
}

/**
 * まとめて無くなった見本の id を、引っ越し先の id に読み替える。
 * 知らない id も捨てない(自分用の★や、あとから戻る見本の★を消さないため)。
 * 引っ越し先にも★が付いていたときは、1つにまとめる。
 */
export function migrateFavoriteIds(ids: string[]): string[] {
  return [...new Set(ids.map((id) => (Object.hasOwn(LEGACY_ID_MAP, id) ? LEGACY_ID_MAP[id] : id)))]
}

/** 壊れていて読めなかった保存データの控え。2つ目からは後ろに「:2」「:3」が付く */
const BROKEN_KEY = `${STORAGE_KEYS.promptDexUser}:unreadable`

/** 自分用の保存データを読む。読めない形なら null */
function parseList(text: string | null): unknown[] | null {
  if (!text) return []
  try {
    const parsed: unknown = JSON.parse(text)
    // 見本や引っ越し前の id と重なる自分用も、別のものとして扱う
    return Array.isArray(parsed)
      ? separateIds(parsed, [...BUILTIN_PROMPTS.map((e) => e.id), ...Object.keys(LEGACY_ID_MAP)])
      : null
  } catch {
    return null
  }
}

/** 控えの保存先を、古い順に並べる */
function brokenKeys(storage: Storage): string[] {
  const keys: string[] = []
  for (let n = 1; ; n += 1) {
    const key = n === 1 ? BROKEN_KEY : `${BROKEN_KEY}:${n}`
    if (storage.getItem(key) === null) return keys
    keys.push(key)
  }
}

class LocalPromptDexRepository implements PromptDexRepository {
  getBuiltins(): PromptEntry[] {
    return BUILTIN_PROMPTS
  }

  getUserEntries(): PromptEntry[] {
    if (typeof window === 'undefined') return []
    try {
      return (parseList(window.localStorage.getItem(STORAGE_KEYS.promptDexUser)) ?? [])
        .map((e) => normalizeEntry(e, 'user'))
        .filter((e): e is PromptEntry => e !== null)
        // ここにあるものは、出どころが何と書いてあっても自分用。見本に混ざって、直せも消せもしなくなるのを防ぐ
        .map((e) => fillFromPrompt(e.source === 'builtin' ? { ...e, source: 'user' } : e))
    } catch {
      return []
    }
  }

  putUserEntry(entry: PromptEntry): boolean {
    return this.updateUserEntries((raw) => putEntry(raw, entry))
  }

  removeUserEntry(id: string): boolean {
    return this.updateUserEntries((raw) => dropEntry(raw, id))
  }

  /**
   * 保存の直前に、もう一度読んでから書き換える。
   * 別のタブで足したばかりのものを、古い一覧で上書きして消さないため。
   */
  private updateUserEntries(change: (raw: unknown[]) => unknown[]): boolean {
    try {
      const storage = window.localStorage
      const text = storage.getItem(STORAGE_KEYS.promptDexUser)
      const raw = parseList(text)
      // 読めない中身は、捨てずに別の場所へ写してから新しく始める。前の控えは上書きしない
      if (raw === null && text) {
        const keys = brokenKeys(storage)
        if (!keys.some((key) => storage.getItem(key) === text)) {
          storage.setItem(keys.length === 0 ? BROKEN_KEY : `${BROKEN_KEY}:${keys.length + 1}`, text)
        }
      }
      storage.setItem(STORAGE_KEYS.promptDexUser, JSON.stringify(change(raw ?? [])))
      return true
    } catch {
      return false
    }
  }

  getUnreadable(): string[] {
    if (typeof window === 'undefined') return []
    try {
      const storage = window.localStorage
      const now = storage.getItem(STORAGE_KEYS.promptDexUser)
      const kept = brokenKeys(storage).map((key) => storage.getItem(key)!)
      return [...new Set([...kept, ...(now && parseList(now) === null ? [now] : [])])]
    } catch {
      return []
    }
  }

  getFavorites(): string[] {
    if (typeof window === 'undefined') return []
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.promptDexFavorites)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      // 読むときに読み替えるだけで、ここでは保存し直さない。次に★を付け外ししたときに新しい id で残る
      return migrateFavoriteIds(parsed.filter((x): x is string => typeof x === 'string'))
    } catch {
      return []
    }
  }

  saveFavorites(ids: string[]): boolean {
    try {
      window.localStorage.setItem(STORAGE_KEYS.promptDexFavorites, JSON.stringify(ids))
      return true
    } catch {
      return false
    }
  }
}

export const promptDexRepository: PromptDexRepository = new LocalPromptDexRepository()

// ---------- JSON書き出し / 読み込み ----------

export interface PromptDexExport {
  app: 'ai-music-studio'
  kind: 'prompt-dex'
  schemaVersion: number
  exportedAt: string
  entries: PromptEntry[]
  favorites: string[]
}

export function buildExport(entries: PromptEntry[], favorites: string[]): PromptDexExport {
  return {
    app: 'ai-music-studio',
    kind: 'prompt-dex',
    schemaVersion: PROMPT_DEX_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    entries,
    favorites,
  }
}

/**
 * 読み込んだJSONから PromptEntry[] を安全に取り出す。
 * ラッパー({entries:[...]})でも、素の配列でも受け付ける。
 * source は 'imported' に統一する(取り込んだデータであることを明示)。
 */
export function parseImport(text: string): PromptEntry[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('JSONを読み取れませんでした')
  }
  let rawList: unknown
  if (Array.isArray(parsed)) {
    rawList = parsed
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).entries)) {
    rawList = (parsed as Record<string, unknown>).entries
  } else {
    throw new Error('プロンプト図鑑のデータではないようです')
  }
  const entries = (rawList as unknown[])
    .map((e) => normalizeEntry(e, 'imported'))
    .filter((e): e is PromptEntry => e !== null)
    .map((e) => ({ ...e, source: 'imported' as const }))
  if (entries.length === 0) {
    throw new Error('取り込めるプロンプトが見つかりませんでした')
  }
  return entries
}
