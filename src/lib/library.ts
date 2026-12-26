import { api, send } from './api'
import { clearLocal, deleteLocal, getLocal, getLocalAudio, listAudioIds, listLocal, saveLocal } from './db'
import { clearPosition, getPosition, setPosition } from './settings'
import type { Episode, EpisodeMeta, LocalEpisode, Sentence } from './types'

type ServerEpisode = EpisodeMeta & { position: number; positionAt: number }

const changed = () => window.dispatchEvent(new Event('library-changed'))

async function upload(ep: LocalEpisode) {
  const audio = await getLocalAudio(ep.id)
  if (!audio) return
  await api(`audio/${ep.id}`, { method: 'PUT', headers: { 'Content-Type': 'audio/mpeg' }, body: audio })
  const { synced: _, ...data } = ep
  await send('PUT', `episodes/${ep.id}`, data)
  await saveLocal({ ...ep, synced: true })
}

/** 스크립트와 mp3 를 내려받아 기기에 저장 */
async function download(ep: LocalEpisode): Promise<{ ep: Episode; audio: ArrayBuffer }> {
  const [sentences, audio] = await Promise.all([
    api(`episodes/${ep.id}`).then((r) => r.json() as Promise<Sentence[]>),
    api(`audio/${ep.id}`).then((r) => r.arrayBuffer()),
  ])
  const full = { ...ep, sentences }
  // 내려받는 사이에 삭제됐으면 되살리지 않는다
  if (await getLocal(ep.id)) await saveLocal(full, audio)
  return { ep: full, audio }
}

async function syncOnce() {
  for (const ep of await listLocal()) if (!ep.synced) await upload(ep).catch((e) => console.warn('upload', e))

  const server = (await api('episodes').then((r) => r.json())) as ServerEpisode[]
  const local = new Map((await listLocal()).map((e) => [e.id, e]))
  for (const { position, positionAt, ...meta } of server) {
    if (!local.has(meta.id)) await saveLocal({ ...meta, synced: true })
    local.delete(meta.id)
    const mine = getPosition(meta.id)
    if (positionAt > mine.at) setPosition(meta.id, position, positionAt)
    else if (mine.at > positionAt) await pushPosition(meta.id)
  }
  // 다른 기기에서 삭제된 에피소드 정리
  for (const ep of local.values()) {
    if (!ep.synced) continue
    await deleteLocal(ep.id)
    clearPosition(ep.id)
  }
  changed()

  // 인터넷 없이도 들을 수 있게 미리 받아 둔다
  const have = new Set(await listAudioIds())
  for (const ep of await listLocal()) if (ep.synced && !have.has(ep.id)) await download(ep)
}

let running: Promise<void> | null = null
let again = false

/** 서버와 맞춘다. 이미 진행 중이면 끝난 뒤 한 번 더 돈다. 실패(오프라인 등)하면 다음 기회에 다시 시도한다. */
export function sync(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await syncOnce().catch((e) => console.warn('sync', e))
    } while (again)
    running = null
    changed()
  })()
  return running
}

export async function loadEpisode(id: string): Promise<{ ep: Episode; audio: ArrayBuffer }> {
  const [ep, audio] = await Promise.all([getLocal(id), getLocalAudio(id)])
  if (!ep) throw new Error('episode missing')
  if (ep.sentences && audio) return { ep: { ...ep, sentences: ep.sentences }, audio }
  return download(ep)
}

export async function removeEpisode(id: string) {
  await send('DELETE', `episodes/${id}`)
  await deleteLocal(id)
  clearPosition(id)
}

export const pushPosition = (id: string) => {
  const { sec, at } = getPosition(id)
  return api(`episodes/${id}/position`, {
    method: 'PUT',
    keepalive: true, // 앱을 닫는 중에도 전송되도록
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ position: sec, at }),
  }).catch(() => {}) // 실패해도 다음 동기화 때 다시 보낸다
}

/** 로그아웃하면서 기기의 사본을 지운다. 아직 못 올린 에피소드가 있으면 거절한다. */
export async function logout() {
  await sync()
  const all = await listLocal()
  if (all.some((e) => !e.synced)) throw new Error('아직 서버에 올리지 못한 에피소드가 있어요. 인터넷 연결을 확인해 주세요.')
  await send('POST', 'logout')
  for (const e of all) clearPosition(e.id)
  await clearLocal()
}
