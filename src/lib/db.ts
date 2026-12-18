import type { Episode } from './types'

/** 메타데이터와 오디오(ArrayBuffer)를 분리 저장 → 목록을 열 때 오디오를 읽지 않는다. */
const DB_NAME = 'tts-memo'
let dbp: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('episodes', { keyPath: 'id' })
      req.result.createObjectStore('audio')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbp
}

async function run<T>(stores: string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    const req = fn(tx)
    tx.oncomplete = () => resolve(req ? req.result : (undefined as T))
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export const listEpisodes = async (): Promise<Episode[]> => {
  const all = await run<Episode[]>(['episodes'], 'readonly', (tx) => tx.objectStore('episodes').getAll())
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

export const getEpisode = (id: string) =>
  run<Episode | undefined>(['episodes'], 'readonly', (tx) => tx.objectStore('episodes').get(id))

export const getAudio = (id: string) =>
  run<ArrayBuffer | undefined>(['audio'], 'readonly', (tx) => tx.objectStore('audio').get(id))

/** 메타와 오디오를 한 트랜잭션으로 저장(둘 중 하나만 남는 일이 없게) */
export const saveEpisode = (ep: Episode, audio: ArrayBuffer) =>
  run<void>(['episodes', 'audio'], 'readwrite', (tx) => {
    tx.objectStore('episodes').put(ep)
    tx.objectStore('audio').put(audio, ep.id)
  })

export const deleteEpisode = (id: string) =>
  run<void>(['episodes', 'audio'], 'readwrite', (tx) => {
    tx.objectStore('episodes').delete(id)
    tx.objectStore('audio').delete(id)
  })

/** 브라우저가 저장소를 임의로 비우지 않도록 요청(허용 여부는 브라우저가 결정) */
export const requestPersistence = () => navigator.storage?.persist?.().catch(() => false)
