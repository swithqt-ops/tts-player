/** 기기(localStorage)에 저장되는 설정 */
const VOICE = 'tts.voice'

export const VOICES = [
  { id: 'ko-KR-Wavenet-A', label: 'A', desc: '여성' },
  { id: 'ko-KR-Wavenet-B', label: 'B', desc: '여성' },
  { id: 'ko-KR-Wavenet-C', label: 'C', desc: '남성' },
  { id: 'ko-KR-Wavenet-D', label: 'D', desc: '남성' },
] as const

export const getVoice = (): string => {
  const v = localStorage.getItem(VOICE)
  return VOICES.some((x) => x.id === v) ? (v as string) : VOICES[0].id
}
export const setVoice = (v: string) => localStorage.setItem(VOICE, v)

/** WaveNet 월 무료 한도. 실제 차단은 서버가 390만 자에서 한다. */
export const MONTHLY_FREE = 4_000_000

/** 에피소드별 마지막 재생 위치. at 은 기기 간에 어느 쪽이 최신인지 가리는 시각(ms) */
export interface Position {
  sec: number
  at: number
}
export const getPosition = (id: string): Position => {
  try {
    return JSON.parse(localStorage.getItem(`pos.${id}`) ?? '') as Position
  } catch {
    return { sec: 0, at: 0 }
  }
}
export const setPosition = (id: string, sec: number, at = Date.now()) =>
  localStorage.setItem(`pos.${id}`, JSON.stringify({ sec: Math.floor(sec), at }))
export const clearPosition = (id: string) => localStorage.removeItem(`pos.${id}`)
