/**
 * 検索した言葉に近い見本が、プロンプト工房に何件あるか。
 *
 * 「結婚式で流す感動的な曲」のような曲の頼み方は、工房の探し方のほうがずっとよく読める。
 * 同じことをここで作り直さず、工房の検索をそのまま借りる。
 * 工房は Premium の中身なので、出すのは件数だけにする（題名や英文は、開いた先で見る）。
 *
 * 見本のデータは大きいので、検索を開いたときに読み込む。
 */
export async function loadDexCounter(): Promise<(query: string) => number> {
  const [{ filterAndSort }, { BUILTIN_PROMPTS }, { createEmptyFilters }] = await Promise.all([
    import('@/features/tools/prompt-dex/lib/search'),
    import('@/features/tools/prompt-dex/lib/data'),
    import('@/features/tools/prompt-dex/lib/types'),
  ])
  return (query) => {
    const keyword = query.trim()
    // 記号だけ・1文字の英数字では、ほとんど全部の見本が当たってしまう
    if (!/[ぁ-ゖァ-ヶ一-龠]|[a-z0-9]{2}/i.test(keyword.normalize('NFKC'))) return 0
    const found = filterAndSort(BUILTIN_PROMPTS, { ...createEmptyFilters(), keyword }, 'recommended', () => false).length
    // 半分より多いなら、手がかりになっていない
    return found > BUILTIN_PROMPTS.length / 2 ? 0 : found
  }
}
