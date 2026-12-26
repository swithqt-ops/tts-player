/** 서버 호출. 로그인이 풀리면 'unauthorized' 이벤트로 로그인 화면을 띄운다. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function api(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`/api/${path}`, init)
  if (res.ok) return res
  const body = (await res.json().catch(() => null)) as { error?: string } | null
  if (res.status === 401) window.dispatchEvent(new Event('unauthorized'))
  throw new ApiError(res.status, body?.error ?? `서버 오류가 났어요 (${res.status}).`)
}

export const send = (method: string, path: string, data?: unknown) =>
  api(path, { method, headers: { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) })
