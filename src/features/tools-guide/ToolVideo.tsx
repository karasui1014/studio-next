import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Pause, Play } from 'lucide-react'

/** いま再生している動画。1本だけ動くように、次を再生したら前を止める */
let current: HTMLVideoElement | null = null

const isWide = () => window.matchMedia?.('(min-width: 640px)').matches ?? true
const isStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * 紹介動画（公式サイトにある動画ファイルを、そのまま再生する）。
 *
 * ■ 軽くするための約束
 * - 画面の近くに来たものだけ読み込む。離れたら止める。
 * - スマホでは、押すまで読み込まない（10本が縦に並んで長くなり、通信も使っていたため）。
 * - もう一度押すと止まる。PCでは、マウスを乗せても再生できる。
 * - 読み込めない動画は、黒い枠を残さず枠ごと消す（相手のサイトの都合で消えることがある）。
 */
export function ToolVideo({ name, src }: { name: string; src: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [open, setOpen] = useState(isWide)
  const [near, setNear] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [broken, setBroken] = useState(false)
  /** スマホで「見る」を押して開いたときは、もう一度押さなくても始める */
  const autoplay = useRef(false)
  /** マウスを乗せて再生が始まった時刻。乗せてすぐ押した人の動画を、止めてしまわないため */
  const hoveredAt = useRef(0)

  useEffect(() => {
    const box = boxRef.current
    if (!open || !box) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const watch = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNear(true)
      else videoRef.current?.pause()
    }, { rootMargin: '120px' })
    watch.observe(box)
    return () => watch.disconnect()
  }, [open])

  useEffect(() => {
    if (near && autoplay.current) {
      autoplay.current = false
      play()
    }
  }, [near])

  function play() {
    const v = videoRef.current
    if (!v) return
    if (current && current !== v) current.pause()
    current = v
    v.play().catch(() => { /* 再生を断られても、押し直せる */ })
  }

  if (broken) return null

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          autoplay.current = true
          setOpen(true)
        }}
        className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border px-3.5 text-[12.5px] font-semibold"
      >
        <Play className="h-3.5 w-3.5" />
        紹介動画を見る
        <span className="sr-only">（{name}）</span>
      </button>
    )
  }

  // 指で触ったときも pointerenter が起きる。そこで再生すると、続く click で止まってしまう
  const onEnter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || isStill()) return
    hoveredAt.current = Date.now()
    play()
  }
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') videoRef.current?.pause()
  }

  const toggle = () => {
    if (!playing) play()
    else if (Date.now() - hoveredAt.current > 700) videoRef.current?.pause()
  }

  return (
    <div
      ref={boxRef}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className="relative mt-3 aspect-video overflow-hidden rounded-lg bg-muted"
    >
      {near && (
        <video
          ref={videoRef}
          // 末尾の #t は、iPhone でも最初の1コマを見せるため
          src={`${src}#t=0.1`}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          tabIndex={-1}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      )}
      <button
        type="button"
        onClick={toggle}
        aria-label={`${name} の紹介動画を${playing ? '止める' : '再生する'}`}
        className="absolute inset-0 grid place-items-center"
      >
        {playing ? (
          <span className="absolute bottom-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-black/50">
            <Pause className="h-3.5 w-3.5 fill-white text-white" />
          </span>
        ) : (
          <span className="grid h-12 w-12 place-items-center rounded-full bg-black/45">
            <Play className="h-5 w-5 fill-white text-white" />
          </span>
        )}
      </button>
    </div>
  )
}
