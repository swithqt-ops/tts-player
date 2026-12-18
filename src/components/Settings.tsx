import { useState } from 'react'
import { addUsage, clearApiKey, getApiKey, getVoice, setApiKey, setVoice, VOICES } from '../lib/settings'
import { synthesize, TtsError } from '../lib/tts'
import { Close } from './icons'

export function Settings({ onClose }: { onClose: () => void }) {
  const [saved, setSaved] = useState(getApiKey)
  const [value, setValue] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [voice, setVoiceState] = useState(getVoice)

  const mask = saved ? `저장됨 ····${saved.slice(-4)}` : 'AIza...'

  const save = () => {
    const v = value.trim()
    if (!v) return
    setApiKey(v)
    setSaved(v)
    setValue('')
    setMsg({ ok: true, text: '저장했어요.' })
  }

  const test = async () => {
    const key = value.trim() || saved
    if (!key) return setMsg({ ok: false, text: '먼저 키를 입력해 주세요.' })
    setBusy(true)
    setMsg(null)
    try {
      await synthesize('테스트', getVoice(), key)
      addUsage(3)
      setMsg({ ok: true, text: '연결됐어요. 키가 정상 동작해요.' })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof TtsError ? e.message : '연결에 실패했어요.' })
    }
    setBusy(false)
  }

  const remove = () => {
    clearApiKey()
    setSaved('')
    setMsg({ ok: true, text: '키를 삭제했어요.' })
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
          <strong>Google API 키</strong>
          <input
            className="field plain"
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={mask}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Google API 키"
          />
          <p className="count">
            키는 이 기기에만 저장되고, 음성 생성 요청을 Google에 보낼 때만 쓰여요. 키에는 반드시 Text-to-Speech API 제한과 웹사이트 제한을 걸어 두세요.
          </p>
        </div>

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

        {msg && (
          <p className={`notice ${msg.ok ? 'ok' : ''}`} role="status">
            {msg.text}
          </p>
        )}

        <button className="btn btn-navy" onClick={save} disabled={!value.trim()}>저장</button>
        <button className="btn btn-outline" onClick={test} disabled={busy || (!value.trim() && !saved)}>
          {busy ? '확인 중…' : '연결 테스트'}
        </button>
        <button className="btn btn-danger" onClick={remove} disabled={!saved}>키 삭제</button>
      </div>
    </main>
  )
}
