import { getAudio } from './db'
import type { Episode } from './types'

/**
 * mp3 를 기기에 저장.
 * iOS 는 <a download> 가 불안정해서 공유 시트(→ "파일에 저장")를 우선 쓰고,
 * 지원하지 않는 환경에서만 일반 다운로드로 대체한다.
 */
export async function saveMp3(ep: Episode): Promise<void> {
  const buf = await getAudio(ep.id)
  if (!buf) throw new Error('audio missing')
  const name = `${ep.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'episode'}.mp3`
  const file = new File([buf], name, { type: 'audio/mpeg' })

  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: ep.title })
    return
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
