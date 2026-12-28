import { onRetrySave, reportSave } from './saveState'
import { unsavedSongKey, updateSong, type Song, type UpdateResult } from './songs'

/**
 * 端末に残せなかった書きかえ。ページを開いている間だけ預かり、同じ曲を開きなおしたら続きから見せる。
 * 預からないと、空きが足りないまま別の画面へ移っただけで、書いた歌詞が消える。
 */
const held = new Map<string, Partial<Song>>()

onRetrySave(() => held.forEach((patch, id) => {
  if (updateSong(id, patch) !== 'failed') letGo(id)
}))

function letGo(id: string) {
  held.delete(id)
  reportSave(unsavedSongKey(id), true)
}

/**
 * 曲の画面で「まだ保存していない書きかえ」を持つ入れ物。
 *
 * ■ なぜ画面から分けたか
 * 入力が止まるのを待つタイマーを、画面を離れるときに捨てていたため、
 * 書いた直後に戻ると最後の入力が消えていた。
 * 「何を変えたか」をここで持ち、離れるときに必ず flush() する。
 *
 * 変えた項目だけを持つので、開いただけなら保存も更新日時の変更も起きない。
 */
export function createSongEdits(songId: string) {
  let pending: Partial<Song> = held.get(songId) ?? {}

  return {
    edit(patch: Partial<Song>) {
      pending = { ...pending, ...patch }
    },
    /** 未保存の分。別の場所で曲が変わったときに、入力中の内容を重ねて見せるために使う */
    pending: () => pending,
    /** 曲を消したときに呼ぶ。これを忘れると、離れるときの保存で曲が復活する */
    discard() {
      pending = {}
      letGo(songId)
    },
    flush(): UpdateResult {
      if (Object.keys(pending).length === 0) return 'same'
      const result = updateSong(songId, pending)
      // 失敗したときは持ったままにして、次の機会にもう一度試す
      if (result === 'failed') held.set(songId, pending)
      else {
        pending = {}
        letGo(songId)
      }
      return result
    },
  }
}
