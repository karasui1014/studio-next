import { updateSong, type Song, type UpdateResult } from './songs'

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
  let pending: Partial<Song> = {}

  return {
    edit(patch: Partial<Song>) {
      pending = { ...pending, ...patch }
    },
    /** 未保存の分。別の場所で曲が変わったときに、入力中の内容を重ねて見せるために使う */
    pending: () => pending,
    /** 曲を消したときに呼ぶ。これを忘れると、離れるときの保存で曲が復活する */
    discard() {
      pending = {}
    },
    flush(): UpdateResult {
      if (Object.keys(pending).length === 0) return 'same'
      const result = updateSong(songId, pending)
      // 失敗したときは持ったままにして、次の機会にもう一度試す
      if (result !== 'failed') pending = {}
      return result
    },
  }
}
