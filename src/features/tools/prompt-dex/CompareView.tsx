import { useMemo, useState, type ReactNode } from 'react'

import { CopyButton, Field, inputClass, useReveal } from '../ui'
import { compareStyles, COMPARE_EXAMPLE } from './lib/compareStyle'
import { ActionButton, Fold } from './parts'

/**
 * 効き目を見る：書いたスタイルと、Suno の曲ページに出ているスタイルを並べて、残った言葉を見つける。
 * 音は聴いていないので、「見当たらない」を「効いていない」とは言わない。
 */
export function CompareView({
  written, shown, onChange, onKeep,
}: {
  written: string
  shown: string
  onChange: (patch: { written?: string; shown?: string }) => void
  /** Suno の側のスタイルを自分用に足す */
  onKeep: (style: string) => void
}) {
  const [asked, setAsked] = useState(false)
  const { ref, reveal } = useReveal<HTMLHeadingElement>()
  const hasText = Boolean(written.trim() || shown.trim())
  const ready = Boolean(written.trim() && shown.trim())
  const result = useMemo(() => (ready ? compareStyles(written, shown) : null), [ready, written, shown])
  const visible = asked && result !== null

  const area = (value: string, key: 'written' | 'shown', placeholder: string) => (
    <textarea
      rows={5}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange({ [key]: e.target.value })}
      className={`${inputClass} text-[16px] leading-relaxed sm:text-[14px]`}
    />
  )

  return (
    <div className="space-y-4">
      <section aria-label="スタイルをくらべる" className="rounded-xl border border-border bg-card p-3.5">
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          自分が書いたスタイルと、できた曲のページに出ているスタイルを貼ると、どの言葉が残ったかを見比べられます。
          文字を比べるだけで、音は聴いていません。
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Field label="書いたスタイル" hint="スタイル欄に貼った文">
            {area(written, 'written', '例：city pop, 110 BPM, clean guitar')}
          </Field>
          <Field label="曲ページのスタイル" hint="Suno の曲のページに出ている文">
            {area(shown, 'shown', '例：City pop, 112 BPM, lush strings')}
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton tone="primary" disabled={!ready} onClick={() => { setAsked(true); reveal() }}>くらべる</ActionButton>
          {hasText
            ? <ActionButton onClick={() => { onChange({ written: '', shown: '' }); setAsked(false) }}>両方を空にする</ActionButton>
            : <ActionButton onClick={() => { onChange(COMPARE_EXAMPLE); setAsked(true); reveal() }}>例で試す</ActionButton>}
        </div>
        {hasText && !ready && (
          <p className="mt-2 text-[12px] text-muted-foreground">両方に貼ると、くらべられます。</p>
        )}
      </section>

      {/* 見出しは結果が出る前から置いておく。押した瞬間に、そこへ画面を動かせるように */}
      <h2 ref={ref} tabIndex={-1} className={visible ? 'scroll-mt-20 text-[16px] font-bold outline-none' : 'sr-only'}>
        くらべた結果
      </h2>
      {visible && (
        <div className="space-y-3 text-[13px] leading-relaxed">
          {result.languageGap ? (
            <p className="rounded-xl border border-border bg-card p-3.5">
              片方が日本語、もう片方が英語なので、文字ではくらべられません。近い意味の言葉が入っているか、読んで確かめてください。
            </p>
          ) : (
            <>
              <p>
                {result.identical
                  ? '書いた文が、そのまま出ています。'
                  : `書いた言葉${result.kept.length + result.partial.length + result.missing.length}個のうち、残ったのは${result.kept.length}個、一部だけ残ったのは${result.partial.length}個、見当たらないのは${result.missing.length}個でした。`}
              </p>
              <div className="grid items-start gap-3 md:grid-cols-2">
                <Group title="残った" count={result.kept.length}>
                  {result.kept.map((k) => (
                    <li key={k.written}>
                      <span className="font-semibold">{k.written}</span>
                      {k.note && <Sub>{`曲ページ：${k.shown}。${k.note}`}</Sub>}
                    </li>
                  ))}
                </Group>
                <Group title="一部だけ" count={result.partial.length}>
                  {result.partial.map((p) => (
                    <li key={p.written}>
                      <span className="font-semibold">{p.written}</span>
                      <Sub>{`曲ページ：${p.shown}。${p.note ?? `無い言葉：${p.missing.join('・')}`}`}</Sub>
                    </li>
                  ))}
                </Group>
                <Group title="見当たらない" count={result.missing.length}>
                  {result.missing.map((m) => {
                    const other = result.opposite.find((o) => o.written === m)
                    return (
                      <li key={m}>
                        <span className="font-semibold">{m}</span>
                        {other && <Sub>{`曲ページ：${other.shown}。反対の意味になっています`}</Sub>}
                      </li>
                    )
                  })}
                </Group>
                <Group title="Suno が足した" count={result.added.length}>
                  {result.added.map((m) => <li key={m} className="font-semibold">{m}</li>)}
                </Group>
              </div>
              {result.missing.length > 0 && (
                <CopyButton text={result.missing.join(', ')} label="見当たらない言葉をコピー" />
              )}
            </>
          )}

          <div className="rounded-xl border border-border bg-card p-3.5">
            <p className="font-bold">「見当たらない」は「効いていない」ではありません</p>
            <p className="mt-1">
              曲ページの文に無くても、音には入っていることがあります。文に残っていても、音に出ないこともあります。必ず曲を聴いて確かめてください。
            </p>
          </div>
          <Fold title="聴いても入っていないと感じたら、試すこと">
            <ul className="list-disc space-y-1 pl-4">
              <li>大事な言葉を、スタイルのいちばん前へ移します。</li>
              <li>言葉の数を減らします。反対の意味の言葉（静か・激しい など）が一緒に入っていないかも見ます。</li>
              <li>Variety（言葉をどこまで言い換えてよいかの設定）を 0 にします。書いた言葉のまま作る設定です。</li>
              <li>1回に1か所だけ直すと、どこが効いたか分かりやすくなります。</li>
            </ul>
          </Fold>
          <ActionButton onClick={() => onKeep(shown)}>曲ページのスタイルを自分用に残す</ActionButton>
        </div>
      )}
    </div>
  )
}

function Sub({ children }: { children: ReactNode }) {
  return <span className="block text-[12px] text-muted-foreground">{children}</span>
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-3.5">
      <h3 className="text-[13px] font-bold">{`${title}（${count}）`}</h3>
      {count > 0
        ? <ul className="mt-1.5 space-y-1.5 break-words">{children}</ul>
        : <p className="mt-1.5 text-[12px] text-muted-foreground">ありません。</p>}
    </section>
  )
}
