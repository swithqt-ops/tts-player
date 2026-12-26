import { api, ApiError } from './api'
import { joinMp3, parseMp3, type Mp3Chunk } from './mp3'
import type { Sentence } from './types'

const CONCURRENCY = 4

export class TtsError extends Error {}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** 한 문장을 mp3 바이트로. 연결 끊김/429/5xx 는 짧게 재시도한다. */
async function synthesize(text: string, voice: string, signal: AbortSignal): Promise<Uint8Array> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await api('tts', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice }),
      })
      const json = (await res.json()) as { audioContent?: string }
      if (!json.audioContent) throw new TtsError('음성 데이터를 받지 못했어요.')
      return fromBase64(json.audioContent)
    } catch (e) {
      if ((e as Error).name === 'AbortError' || e instanceof TtsError) throw e
      const status = e instanceof ApiError ? e.status : 0
      const retryable = status === 0 || status === 429 || status >= 500
      if (!retryable || attempt >= 3) throw new TtsError(status ? (e as Error).message : '네트워크에 연결할 수 없어요.')
      await sleep(600 * 2 ** attempt, signal)
    }
  }
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(new DOMException('aborted', 'AbortError'))
    })
  })
}

export interface Generated {
  audio: ArrayBuffer
  duration: number
  sentences: Sentence[]
}

/** 문장 단위로 합성 → 정확한 길이로 타임스탬프 계산 → 하나의 mp3로 결합 */
export async function generateEpisode(
  texts: string[],
  voice: string,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<Generated> {
  const chunks: Mp3Chunk[] = new Array(texts.length)
  const inner = new AbortController()
  signal.addEventListener('abort', () => inner.abort())
  let next = 0
  let done = 0

  const worker = async () => {
    while (next < texts.length) {
      const i = next++
      const bytes = await synthesize(texts[i], voice, inner.signal)
      chunks[i] = parseMp3(bytes)
      onProgress(++done, texts.length)
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, texts.length) }, worker))
  } catch (e) {
    inner.abort()
    throw e
  }

  let t = 0
  const sentences = texts.map((text, i) => {
    const start = t
    t += chunks[i].duration
    return { text, start, end: t }
  })
  return { audio: joinMp3(chunks), duration: t, sentences }
}
