import { joinMp3, parseMp3, type Mp3Chunk } from './mp3'
import type { Sentence } from './types'

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize'
const CONCURRENCY = 4

export class TtsError extends Error {}

function explain(status: number, body: string): string {
  if (status === 400 && /API key/i.test(body)) return 'API 키가 올바르지 않아요. 설정에서 다시 확인해 주세요.'
  if (status === 403) return '이 키로는 Text-to-Speech를 쓸 수 없어요. API 활성화와 키 제한 설정을 확인해 주세요.'
  if (status === 429) return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'
  return `음성 생성에 실패했어요 (오류 ${status}).`
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** 한 문장을 mp3 바이트로. 429/5xx 는 짧게 재시도한다. */
export async function synthesize(text: string, voice: string, apiKey: string, signal?: AbortSignal): Promise<Uint8Array> {
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode: 'ko-KR', name: voice },
          audioConfig: { audioEncoding: 'MP3' },
        }),
      })
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      if (attempt < 3) {
        await sleep(600 * 2 ** attempt, signal)
        continue
      }
      throw new TtsError('네트워크에 연결할 수 없어요.')
    }
    if (res.ok) {
      const json = (await res.json()) as { audioContent?: string }
      if (!json.audioContent) throw new TtsError('음성 데이터를 받지 못했어요.')
      return fromBase64(json.audioContent)
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await sleep(600 * 2 ** attempt, signal)
      continue
    }
    throw new TtsError(explain(res.status, await res.text().catch(() => '')))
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
  apiKey: string,
  onProgress: (done: number, total: number, chars: number) => void,
  signal: AbortSignal,
): Promise<Generated> {
  const chunks: Mp3Chunk[] = new Array(texts.length)
  const inner = new AbortController()
  signal.addEventListener('abort', () => inner.abort())
  let next = 0
  let done = 0
  let chars = 0

  const worker = async () => {
    while (next < texts.length) {
      const i = next++
      const bytes = await synthesize(texts[i], voice, apiKey, inner.signal)
      chunks[i] = parseMp3(bytes)
      chars += Array.from(texts[i]).length
      onProgress(++done, texts.length, chars)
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
