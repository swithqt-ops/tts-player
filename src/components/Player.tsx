import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { loadEpisode, pushPosition } from '../lib/library'
import { getPosition, setPosition } from '../lib/settings'
import type { Episode, Sentence } from '../lib/types'
import { Close, Next, PauseIcon, PlayIcon, Prev } from './icons'

const RATES = [0.75, 1, 1.25, 1.5, 2]
/** 문장 경계에서 부동소수점 오차로 이전 문장이 강조되지 않도록 하는 허용 오차(초) */
const EPS = 0.05

const fmt = (s: number) => {
  const t = Math.max(0, Math.floor(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

/** 현재 시간이 속한 문장 인덱스(이진 탐색) */
function indexAt(sentences: Sentence[], t: number): number {
  let lo = 0
  let hi = sentences.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (sentences[mid].start <= t + EPS) lo = mid
    else hi = mid - 1
  }
  return lo
}

const Script = memo(function Script({
  sentences,
  active,
  onSeek,
}: {
  sentences: Sentence[]
  active: number
  onSeek: (i: number) => void
}) {
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [active])
  return (
    <ul className="script">
      {sentences.map((s, i) => (
        <li key={i} ref={i === active ? ref : undefined}>
          <button className={i === active ? 'active' : ''} onClick={() => onSeek(i)}>
            {s.text}
          </button>
        </li>
      ))}
    </ul>
  )
})

export function Player({ id, onClose }: { id: string; onClose: () => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const lastSaved = useRef(0)
  const [ep, setEp] = useState<Episode | null>(null)
  const [src, setSrc] = useState('')
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [rate, setRate] = useState(1)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let url = ''
    let cancelled = false
    ;(async () => {
      const { ep: meta, audio: buf } = await loadEpisode(id)
      if (cancelled) return
      url = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }))
      setEp(meta)
      setSrc(url)
    })().catch(() => setFailed(true))
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [id])

  const sentences = ep?.sentences ?? []
  const active = ep ? indexAt(sentences, time) : 0

  const seekTo = useCallback((t: number) => {
    const a = audio.current
    if (!a) return
    a.currentTime = Math.max(0, t)
    setTime(a.currentTime)
  }, [])

  const seekSentence = useCallback(
    (i: number) => {
      const s = ep?.sentences[i]
      if (s) seekTo(s.start)
    },
    [ep, seekTo],
  )

  const prev = useCallback(() => {
    const a = audio.current
    if (!a || !ep) return
    const i = indexAt(ep.sentences, a.currentTime)
    // 문장 앞부분이 아니면 현재 문장 처음으로, 아니면 이전 문장으로
    seekSentence(a.currentTime - ep.sentences[i].start > 1.5 ? i : Math.max(0, i - 1))
  }, [ep, seekSentence])

  const next = useCallback(() => {
    const a = audio.current
    if (!a || !ep) return
    const i = indexAt(ep.sentences, a.currentTime)
    if (i < ep.sentences.length - 1) seekSentence(i + 1)
  }, [ep, seekSentence])

  const toggle = useCallback(() => {
    const a = audio.current
    if (!a) return
    if (a.paused) {
      if (a.ended) a.currentTime = 0
      a.play().catch(() => {})
    } else a.pause()
  }, [])

  // 잠금화면/제어센터 컨트롤
  useEffect(() => {
    if (!ep || !('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.metadata = new MediaMetadata({ title: ep.title, artist: 'TTS 암기' })
    const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, h)
      } catch {
        /* 일부 동작은 지원하지 않을 수 있음 */
      }
    }
    set('play', toggle)
    set('pause', toggle)
    set('previoustrack', prev)
    set('nexttrack', next)
    set('seekto', (d) => d.seekTime != null && seekTo(d.seekTime))
    return () => {
      for (const a of ['play', 'pause', 'previoustrack', 'nexttrack', 'seekto'] as const) set(a, null)
    }
  }, [ep, toggle, prev, next, seekTo])

  const onLoaded = () => {
    const a = audio.current
    if (!a || !ep) return
    a.playbackRate = rate
    const pos = getPosition(id).sec
    if (pos > 0 && pos < ep.duration - 2) {
      a.currentTime = pos
      setTime(pos)
    }
    a.play().catch(() => {}) // iOS 가 막으면 재생 버튼으로
  }

  const onTime = () => {
    const a = audio.current
    if (!a) return
    setTime(a.currentTime)
    if (Math.abs(a.currentTime - lastSaved.current) >= 2) {
      lastSaved.current = a.currentTime
      setPosition(id, a.currentTime)
    }
  }

  const cycleRate = () => {
    const r = RATES[(RATES.indexOf(rate) + 1) % RATES.length]
    setRate(r)
    if (audio.current) audio.current.playbackRate = r
  }

  const close = () => {
    const a = audio.current
    if (a) {
      a.pause()
      if (!a.ended) {
        setPosition(id, a.currentTime)
        pushPosition(id)
      }
    }
    onClose()
  }

  const duration = ep?.duration ?? 0

  return (
    <main className="screen player">
      <header className="top-bar">
        <h1 className="top-title ellipsis">{ep?.title ?? ''}</h1>
        <button className="icon-btn" onClick={close} aria-label="닫기">
          <Close />
        </button>
      </header>

      {failed && <p className="notice">에피소드를 불러오지 못했어요.</p>}
      {ep && <Script sentences={sentences} active={active} onSeek={seekSentence} />}

      {src && (
        <audio
          ref={audio}
          src={src}
          preload="auto"
          playsInline
          onLoadedMetadata={onLoaded}
          onTimeUpdate={onTime}
          onPlay={() => setPlaying(true)}
          onPause={(e) => {
            setPlaying(false)
            if (e.currentTarget.ended) return
            setPosition(id, e.currentTarget.currentTime)
            pushPosition(id)
          }}
          onEnded={() => {
            setPlaying(false)
            setPosition(id, 0)
            pushPosition(id)
          }}
        />
      )}

      <footer className="controls">
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={Math.min(time, duration)}
          onChange={(e) => seekTo(Number(e.target.value))}
          aria-label="재생 위치"
        />
        <div className="times">
          <span>{fmt(time)}</span>
          <span>{fmt(duration)}</span>
        </div>
        <div className="buttons">
          <button className="rate" onClick={cycleRate} aria-label="재생 속도">
            {rate}x
          </button>
          <button className="ctl" onClick={prev} aria-label="이전 문장">
            <Prev width={26} height={26} />
          </button>
          <button className="play" onClick={toggle} aria-label={playing ? '일시정지' : '재생'}>
            {playing ? <PauseIcon width={30} height={30} /> : <PlayIcon width={30} height={30} />}
          </button>
          <button className="ctl" onClick={next} aria-label="다음 문장">
            <Next width={26} height={26} />
          </button>
          <span className="rate-spacer" />
        </div>
      </footer>
    </main>
  )
}
