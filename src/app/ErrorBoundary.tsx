import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** 変わったらエラーを消して描き直す（画面の行き先を渡す） */
  resetKey?: string
}

/** 公開し直したあと、開きっぱなしの画面が古いファイルを取りに行って失敗したときの文 */
function isStaleBuild(error: Error): boolean {
  return /dynamically imported module|module script|ChunkLoad|Failed to fetch/i.test(error.message)
}

/**
 * 画面のどこかで例外が出ても、真っ白にしない。
 *
 * ■ なぜ必要か
 * 受け止める場所が無かったため、曲データが1つ壊れているだけでホームが真っ白になり、
 * 開き直しても戻らず、データを取り出す画面にもたどり着けなかった。
 * ここでは必ず「データ管理を開く」を出し、書き出しだけはできるようにする。
 *
 * ルーターの外側でも使うので、行き先は Link ではなく # 付きのふつうのリンクにしている。
 */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidMount() {
    window.addEventListener('hashchange', this.reset)
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey) this.reset()
  }

  componentWillUnmount() {
    window.removeEventListener('hashchange', this.reset)
  }

  reset = () => {
    if (this.state.error) this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    const stale = isStaleBuild(error)
    const button = 'inline-flex min-h-[44px] items-center justify-center rounded-lg px-5 text-[13.5px] font-bold'

    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-10 text-center">
        <h1 className="text-[19px] font-extrabold tracking-tight">
          {stale ? 'この画面を読み込めませんでした' : 'この画面を表示できませんでした'}
        </h1>
        <p className="mt-2.5 text-[13.5px] leading-relaxed text-muted-foreground">
          {stale
            ? 'Studio が新しくなったか、電波が途切れたのかもしれません。「開き直す」を押すと、たいてい直ります。'
            : 'ごめんなさい、途中で問題が起きました。作ったものは、この端末に残っています。'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={`${button} ${stale ? 'bg-primary text-primary-foreground' : 'border border-border'}`}
          >
            開き直す
          </button>
          <a href="#/data" onClick={this.reset} className={`${button} ${stale ? 'border border-border' : 'bg-primary text-primary-foreground'}`}>
            データ管理を開く
          </a>
          <a href="#/" onClick={this.reset} className={`${button} border border-border`}>ホームへ</a>
        </div>
        {!stale && (
          <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">
            何度も出るときは、まず「データ管理」で書き出して、控えを取っておくと安心です。
          </p>
        )}
        <details className="mt-5 text-left text-[11.5px] text-muted-foreground">
          <summary className="cursor-pointer py-2 text-center">問い合わせのときに伝える内容</summary>
          <p className="mt-1 rounded-lg bg-muted px-3 py-2 font-mono [overflow-wrap:anywhere]">{error.message.slice(0, 300)}</p>
        </details>
      </div>
    )
  }
}
