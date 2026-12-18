/** 기기(localStorage)에만 저장되는 설정. API 키는 어떤 서버로도 보내지 않고 Google 요청에만 쓴다. */

const KEY = 'tts.apiKey'
const VOICE = 'tts.voice'

export const VOICES = [
  { id: 'ko-KR-Wavenet-A', label: 'A', desc: '여성' },
  { id: 'ko-KR-Wavenet-B', label: 'B', desc: '여성' },
  { id: 'ko-KR-Wavenet-C', label: 'C', desc: '남성' },
  { id: 'ko-KR-Wavenet-D', label: 'D', desc: '남성' },
] as const

export const getApiKey = () => localStorage.getItem(KEY) ?? ''
export const setApiKey = (k: string) => localStorage.setItem(KEY, k.trim())
export const clearApiKey = () => localStorage.removeItem(KEY)

export const getVoice = (): string => {
  const v = localStorage.getItem(VOICE)
  return VOICES.some((x) => x.id === v) ? (v as string) : VOICES[0].id
}
export const setVoice = (v: string) => localStorage.setItem(VOICE, v)

/**
 * 월 사용량(이 기기에서 보낸 글자 수). WaveNet 무료 한도는 월 400만 자.
 * Cloud 콘솔에는 월 단위 하드 캡이 없어 앱에서 한 번 더 막는다.
 */
export const MONTHLY_FREE = 4_000_000
export const MONTHLY_GUARD = 3_900_000

const usageKey = () => {
  const d = new Date()
  return `tts.usage.${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
export const getUsage = () => Number(localStorage.getItem(usageKey()) ?? 0)
export const addUsage = (chars: number) => localStorage.setItem(usageKey(), String(getUsage() + chars))

/** 에피소드별 마지막 재생 위치(초) */
export const getPosition = (id: string) => Number(localStorage.getItem(`pos.${id}`) ?? 0)
export const setPosition = (id: string, sec: number) => localStorage.setItem(`pos.${id}`, String(Math.floor(sec)))
export const clearPosition = (id: string) => localStorage.removeItem(`pos.${id}`)
