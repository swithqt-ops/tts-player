import { useState } from 'react'
import { ApiError } from '../lib/api'
import { logout } from '../lib/library'
import { getVoice, setVoice, VOICES } from '../lib/settings'
import { Close } from './icons'

export function Settings({ onClose, onLogout }: { onClose: () => void; onLogout: () => void }) {
  const [voice, setVoiceState] = useState(getVoice)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const leave = async () => {
    setBusy(true)
    setError('')
    try {
      await logout()
      onLogout()
    } catch (e) {
      setError(e instanceof ApiError || !(e instanceof TypeError) ? (e as Error).message : '네트워크에 연결할 수 없어요.')
      setBusy(false)
    }
  }

  return (
    <main className="screen sheet-screen">
      <header className="top-bar">
        <h1 className="top-title">설정</h1>
        <button className="icon-btn" onClick={onClose} aria-label="닫기">
          <Close />
        </button>
      </header>

      <div className="form">
        <div className="card">
          <strong>목소리</strong>
          <div className="seg" role="radiogroup" aria-label="목소리">
            {VOICES.map((v) => (
              <button
                key={v.id}
                role="radio"
                aria-checked={voice === v.id}
                className={voice === v.id ? 'on' : ''}
                onClick={() => {
                  setVoice(v.id)
                  setVoiceState(v.id)
                }}
              >
                {v.label}
                <small>{v.desc}</small>
              </button>
            ))}
          </div>
          <p className="count">새 에피소드를 만들 때 이 목소리를 사용해요.</p>
        </div>

        {error && <p className="notice" role="alert">{error}</p>}
        <button className="btn btn-outline" onClick={leave} disabled={busy}>{busy ? '로그아웃 중…' : '로그아웃'}</button>
        <p className="count center">로그아웃하면 이 기기의 사본만 지워지고, 서버의 에피소드는 그대로 남아요.</p>
      </div>
    </main>
  )
}
