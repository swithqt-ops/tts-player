import type { LocalEpisode } from './types'

/** 기기에 두는 사본. 원본은 서버에 있고, 이 사본 덕분에 인터넷 없이도 재생된다. */
let dbp: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('tts-player', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('episodes', { keyPath: 'id' })
      req.result.createObjectStore('audio')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbp
}

async function run<T>(mode: IDBTransactionMode, fn: (episodes: IDBObjectStore, audio: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(['episodes', 'audio'], mode)
    const req = fn(tx.objectStore('episodes'), tx.objectStore('audio'))
    tx.oncomplete = () => resolve(req ? req.result : (undefined as T))
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export const listLocal = async () =>
  (await run<LocalEpisode[]>('readonly', (e) => e.getAll())).sort((a, b) => b.createdAt - a.createdAt)
export const getLocal = (id: string) => run<LocalEpisode | undefined>('readonly', (e) => e.get(id))
export const getLocalAudio = (id: string) => run<ArrayBuffer | undefined>('readonly', (_, a) => a.get(id))
export const listAudioIds = () => run<IDBValidKey[]>('readonly', (_, a) => a.getAllKeys())

export const saveLocal = (ep: LocalEpisode, audio?: ArrayBuffer) =>
  run<void>('readwrite', (e, a) => {
    e.put(ep)
    if (audio) a.put(audio, ep.id)
  })

export const deleteLocal = (id: string) =>
  run<void>('readwrite', (e, a) => {
    e.delete(id)
    a.delete(id)
  })

export const clearLocal = () =>
  run<void>('readwrite', (e, a) => {
    e.clear()
    a.clear()
  })

/** 브라우저가 저장소를 임의로 비우지 않도록 요청(허용 여부는 브라우저가 결정) */
export const requestPersistence = () => navigator.storage?.persist?.().catch(() => false)
