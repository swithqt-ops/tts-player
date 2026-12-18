export interface Sentence {
  text: string
  /** 초 */
  start: number
  end: number
}

export interface Episode {
  id: string
  title: string
  createdAt: number
  voice: string
  /** 초 */
  duration: number
  preview: string
  sentences: Sentence[]
}

export const MAX_CHARS = 20000
