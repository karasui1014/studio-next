import { SINGING_LABEL, VIDEO_CHECKED_AT, VIDEO_MODELS } from '@/core/facts/video'
import { cn } from '@/core/ui/cn'
import { CheckedAt } from '../../ui'
import { buttonClass, Fold } from './common'

/** 動画AIのくらべ表。スマホで横にはみ出さないよう、表ではなく1つずつの囲みで並べる */
export function ModelTable({ selectedId, onPick }: { selectedId: string; onPick: (id: string) => void }) {
  return (
    <Fold title="動画AIをくらべる" note="1回に作れる長さ・歌に口が合うか・参照画像の数">
      <CheckedAt date={VIDEO_CHECKED_AT} />
      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
        動画AIは数か月で変わります。使う前に、長さと料金は公式の画面でも確かめてください。
      </p>
      <ul className="mt-3 grid gap-2.5 md:grid-cols-2">
        {VIDEO_MODELS.map((m) => (
          <li key={m.id} className={cn('flex flex-col rounded-lg border p-3', selectedId === m.id ? 'border-primary' : 'border-border')}>
            <p className="text-[13px] font-bold">{m.name}</p>
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-relaxed">
              <dt className="text-muted-foreground">1回の長さ</dt><dd>{m.minSec}〜{m.maxSec}秒</dd>
              <dt className="text-muted-foreground">歌に口が</dt><dd>{SINGING_LABEL[m.singing]}{m.singingNote ? `（${m.singingNote}）` : ''}</dd>
              <dt className="text-muted-foreground">参照画像</dt><dd>{m.refs === null ? '枚数は未確認' : `${m.refs}点まで`}</dd>
              <dt className="text-muted-foreground">使える所</dt><dd>{m.where}</dd>
            </dl>
            <p className="mt-1.5 flex-1 text-[12px] leading-relaxed text-muted-foreground">{m.note}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" className={buttonClass} disabled={selectedId === m.id} onClick={() => onPick(m.id)}>
                {selectedId === m.id ? 'いま選んでいます' : 'これで組み直す'}
              </button>
              <a href={m.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-[12px] underline underline-offset-2">公式を見る</a>
            </div>
          </li>
        ))}
      </ul>
    </Fold>
  )
}
