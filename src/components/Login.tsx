import { useState, type FormEvent } from 'react'
import { ApiError, send } from '../lib/api'

export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await send('POST', 'login', { password })
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '네트워크에 연결할 수 없어요.')
      setBusy(false)
    }
  }

  return (
    <main className="screen login">
      <form onSubmit={submit}>
        <h1 className="top-title">TTS 암기</h1>
        <input type="text" name="username" autoComplete="username" value="tts" readOnly hidden />
        <input
          className="field"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="비밀번호"
          autoComplete="current-password"
          aria-label="비밀번호"
        />
        {error && <p className="notice" role="alert">{error}</p>}
        <button className="btn btn-navy" disabled={busy || !password}>{busy ? '확인 중…' : '로그인'}</button>
      </form>
    </main>
  )
}
