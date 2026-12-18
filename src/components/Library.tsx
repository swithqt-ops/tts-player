import { useEffect, useState } from 'react'
import { deleteEpisode, listEpisodes } from '../lib/db'
import { clearPosition, getApiKey } from '../lib/settings'
import { saveMp3 } from '../lib/download'
import type { Episode } from '../lib/types'
import { Dots, DottedRing, PlayIcon, Plus } from './icons'
import { Sheet } from './Sheet'

function ago(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000)
  if (s < 60) return '방금 전'
  if (s < 3600) return `${Math.floor(s / 60)}분 전`
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`
  return `${Math.floor(s / 86400)}일 전`
}

const minutes = (sec: number) => `${Math.max(1, Math.round(sec / 60))}분`

interface Props {
  onPlay: (id: string) => void
  onNew: () => void
  onSettings: () => void
}

export function Library({ onPlay, onNew, onSettings }: Props) {
  const [items, setItems] = useState<Episode[] | null>(null)
  const [menu, setMenu] = useState<Episode | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const hasKey = !!getApiKey()

  const reload = () => listEpisodes().then(setItems, () => setItems([]))
  useEffect(() => {
    reload()
  }, [])

  const close = () => {
    setMenu(null)
    setConfirming(false)
  }

  const remove = async () => {
    if (!menu) return
    await deleteEpisode(menu.id)
    clearPosition(menu.id)
    close()
    reload()
  }

  const download = async () => {
    if (!menu) return
    const ep = menu
    close()
    try {
      await saveMp3(ep)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('mp3를 저장하지 못했어요.')
    }
  }

  return (
    <main className="screen library">
      <header className="lib-header">
        <h1>Library</h1>
        <button className="ring-btn" onClick={onSettings} aria-label="설정">
          <DottedRing />
        </button>
      </header>

      {error && (
        <p className="notice" role="alert" onClick={() => setError('')}>
          {error}
        </p>
      )}

      {items && items.length === 0 && (
        <div className="empty">
          <p>아직 에피소드가 없어요.</p>
          <p className="muted">
            {hasKey ? '오른쪽 아래 + 버튼으로 첫 에피소드를 만들어 보세요.' : '먼저 오른쪽 위 설정에서 Google API 키를 입력하세요.'}
          </p>
        </div>
      )}

      <ul className="list">
        {items?.map((ep) => (
          <li key={ep.id} className="item">
            <span className="ago">{ago(ep.createdAt)}</span>
            <h2>{ep.title}</h2>
            <p className="preview">{ep.preview}</p>
            <div className="item-row">
              <button className="pill" onClick={() => onPlay(ep.id)} aria-label={`${ep.title} 재생`}>
                <PlayIcon width={14} height={14} />
                {minutes(ep.duration)}
              </button>
              <button className="more" onClick={() => setMenu(ep)} aria-label="더보기">
                <Dots width={22} height={22} />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <button className="fab" onClick={onNew} aria-label="새 에피소드">
        <Plus width={28} height={28} />
      </button>

      {menu && (
        <Sheet onClose={close} title={menu.title}>
          {confirming ? (
            <>
              <p className="sheet-msg">삭제하면 되돌릴 수 없어요.</p>
              <button className="btn btn-danger" onClick={remove}>삭제</button>
              <button className="btn btn-outline" onClick={() => setConfirming(false)}>취소</button>
            </>
          ) : (
            <>
              <button className="btn btn-outline" onClick={download}>mp3 저장</button>
              <button className="btn btn-danger" onClick={() => setConfirming(true)}>삭제</button>
            </>
          )}
        </Sheet>
      )}
    </main>
  )
}
