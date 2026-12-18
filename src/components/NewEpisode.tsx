import { useMemo, useRef, useState } from 'react'
import { requestPersistence, saveEpisode } from '../lib/db'
import { guessTitle, parseMarkdown } from '../lib/markdown'
import { addUsage, getApiKey, getUsage, getVoice, MONTHLY_FREE, MONTHLY_GUARD, setVoice, VOICES } from '../lib/settings'
import { generateEpisode, TtsError } from '../lib/tts'
import { MAX_CHARS, type Episode } from '../lib/types'
import { Close, FileIcon } from './icons'

interface Props {
  onClose: () => void
  onDone: () => void
  onSettings: () => void
}

/** 목록 미리보기: 첫 문장이 제목과 같으면 제외 */
function previewOf(sentences: string[], title: string) {
  const rest = sentences[0] === title.trim() ? sentences.slice(1) : sentences
  return rest.join(' ').slice(0, 120)
}

export function NewEpisode({ onClose, onDone, onSettings }: Props) {
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  const [voice, setVoiceState] = useState(getVoice)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const parsed = useMemo(() => parseMarkdown(text), [text])
  const usage = getUsage()
  const hasKey = !!getApiKey()
  const overLimit = parsed.chars > MAX_CHARS
  const overQuota = usage + parsed.chars > MONTHLY_GUARD
  const canGenerate = hasKey && parsed.chars > 0 && !overLimit && !overQuota && !progress

  const changeText = (value: string) => {
    setText(value)
    if (!titleTouched) setTitle(guessTitle(value))
    setError('')
  }

  const pickFile = async (file?: File) => {
    if (!file) return
    try {
      changeText(await file.text())
    } catch {
      setError('파일을 읽지 못했어요.')
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  const skippedNote = [
    parsed.skipped.code && `코드블록 ${parsed.skipped.code}개`,
    parsed.skipped.table && `표 ${parsed.skipped.table}개`,
    parsed.skipped.image && `이미지 ${parsed.skipped.image}개`,
  ]
    .filter(Boolean)
    .join(', ')

  const generate = async () => {
    const key = getApiKey()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setError('')
    setProgress({ done: 0, total: parsed.sentences.length })
    let billed = 0
    let wake: WakeLockSentinel | null = null
    try {
      wake = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null
      const result = await generateEpisode(
        parsed.sentences,
        voice,
        key,
        (done, total, chars) => {
          billed = chars
          setProgress({ done, total })
        },
        ctrl.signal,
      )
      const ep: Episode = {
        id: crypto.randomUUID(),
        title: title.trim() || '제목 없음',
        createdAt: Date.now(),
        voice,
        duration: result.duration,
        preview: previewOf(parsed.sentences, title),
        sentences: result.sentences,
      }
      await saveEpisode(ep, result.audio)
      setVoice(voice)
      requestPersistence()
      onDone()
    } catch (e) {
      if ((e as Error).name === 'AbortError') setError('생성을 취소했어요.')
      else if (e instanceof TtsError) setError(e.message)
      else setError('에피소드를 저장하지 못했어요. 저장 공간을 확인해 주세요.')
      setProgress(null)
    } finally {
      addUsage(billed)
      wake?.release().catch(() => {})
      abortRef.current = null
    }
  }

  return (
    <main className="screen sheet-screen">
      <header className="top-bar">
        <h1 className="top-title">새 에피소드</h1>
        <button className="icon-btn" onClick={onClose} disabled={!!progress} aria-label="닫기">
          <Close />
        </button>
      </header>

      <div className="form">
        {!hasKey && (
          <p className="notice">
            Google API 키가 필요해요.{' '}
            <button className="link" onClick={onSettings}>설정 열기</button>
          </p>
        )}

        <input
          className="field"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            setTitleTouched(true)
          }}
          placeholder="제목"
          maxLength={80}
          aria-label="제목"
        />

        <div className="card">
          <div className="card-head">
            <strong>내용</strong>
            <button className="btn-small" onClick={() => fileRef.current?.click()}>
              <FileIcon width={16} height={16} /> 파일 선택
            </button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept=".txt,.md,.markdown,text/plain,text/markdown"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
          </div>
          <textarea
            value={text}
            onChange={(e) => changeText(e.target.value)}
            placeholder="텍스트나 마크다운을 붙여넣거나 파일을 선택하세요. 생성하기 전에는 자유롭게 수정할 수 있어요."
            aria-label="내용"
          />
          <p className={`count ${overLimit ? 'bad' : ''}`}>
            {parsed.chars.toLocaleString()} / {MAX_CHARS.toLocaleString()}자
          </p>
          {skippedNote && <p className="count">{skippedNote}는 읽지 않아요.</p>}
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
                onClick={() => setVoiceState(v.id)}
              >
                {v.label}
                <small>{v.desc}</small>
              </button>
            ))}
          </div>
        </div>

        <p className="count center">
          이번 달 사용량 {usage.toLocaleString()} / {MONTHLY_FREE.toLocaleString()}자 (이 기기 기준)
        </p>
        {overLimit && <p className="notice">에피소드당 최대 {MAX_CHARS.toLocaleString()}자까지 만들 수 있어요.</p>}
        {overQuota && !overLimit && <p className="notice">이번 달 무료 한도에 가까워 생성할 수 없어요.</p>}
        {error && <p className="notice" role="alert">{error}</p>}
      </div>

      <footer className="bottom-bar">
        <button className="btn btn-yellow" disabled={!canGenerate} onClick={generate}>
          생성
        </button>
      </footer>

      {progress && (
        <div className="overlay" role="status">
          <div className="progress-card">
            <strong>음성을 만들고 있어요</strong>
            <div className="bar">
              <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
            <p className="muted">
              {progress.done} / {progress.total}문장 · 화면을 끄지 마세요
            </p>
            <button className="btn btn-outline" onClick={() => abortRef.current?.abort()}>취소</button>
          </div>
        </div>
      )}
    </main>
  )
}
