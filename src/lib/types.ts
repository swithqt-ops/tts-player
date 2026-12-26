export interface Sentence {
  text: string
  /** 초 */
  start: number
  end: number
}

export interface EpisodeMeta {
  id: string
  title: string
  createdAt: number
  voice: string
  /** 초 */
  duration: number
  preview: string
}

/** 기기에 보관하는 사본 */
export interface LocalEpisode extends EpisodeMeta {
  /** 아직 내려받지 않았으면 없음 */
  sentences?: Sentence[]
  /** 서버에 올라갔는지 */
  synced: boolean
}

export interface Episode extends EpisodeMeta {
  sentences: Sentence[]
}

export const MAX_CHARS = 20000
