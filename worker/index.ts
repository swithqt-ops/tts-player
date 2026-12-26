/**
 * TTS 암기 서버.
 * - Google API 키와 앱 비밀번호는 Worker 비밀값으로만 존재한다.
 * - 스크립트/메타데이터는 D1, mp3 는 KV 에 저장한다.
 * - /api/login 을 뺀 모든 API 는 로그인 쿠키가 있어야 한다.
 */
interface Env {
  DB: D1Database
  AUDIO: KVNamespace
  LOGIN_LIMIT: RateLimit
  GOOGLE_TTS_KEY?: string
  APP_PASSWORD?: string
  /** 로컬 테스트에서만 가짜 Google 서버로 바꿀 때 사용 */
  GOOGLE_TTS_URL?: string
}

const GOOGLE_URL = 'https://texttospeech.googleapis.com/v1/text:synthesize'
const VOICES = ['ko-KR-Wavenet-A', 'ko-KR-Wavenet-B', 'ko-KR-Wavenet-C', 'ko-KR-Wavenet-D']
const MONTHLY_GUARD = 3_900_000
const MAX_AUDIO = 25 * 1024 * 1024 // KV 값 하나의 최대 크기
const MAX_META = 500_000
const COOKIE = '__Host-session'
const SESSION_SEC = 60 * 60 * 24 * 365
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const enc = new TextEncoder()
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const fail = (status: number, error: string) => json({ error }, status)

async function hmac(key: string, msg: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return crypto.subtle.sign('HMAC', k, enc.encode(msg))
}
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

/** 길이와 내용이 시간차로 새지 않도록 해시끼리 비교 */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([hmac('compare', a), hmac('compare', b)])
  return crypto.subtle.timingSafeEqual(x, y)
}

/** 비밀번호를 서명 키로 쓰므로, 비밀번호를 바꾸면 모든 기기가 로그아웃된다 */
const sign = async (password: string, exp: string) => hex(await hmac(password, `session:${exp}`))

const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`

async function loggedIn(req: Request, password: string): Promise<boolean> {
  const value = req.headers.get('Cookie')?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
  const [exp, sig] = value?.split('.') ?? []
  if (!exp || !sig || !(Number(exp) > Date.now() / 1000)) return false
  return sameSecret(sig, await sign(password, exp))
}

/** Google 의 과금 월은 태평양 시간 기준 */
function billingMonth(): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' }).formatToParts()
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  return `${get('year')}-${get('month')}`
}

async function tts(req: Request, env: Env): Promise<Response> {
  if (!env.GOOGLE_TTS_KEY) return fail(424, '서버에 Google API 키가 없어요.')
  const { text, voice } = await req.json<{ text?: unknown; voice?: unknown }>()
  if (typeof text !== 'string' || !text.trim() || enc.encode(text).length > 5000) return fail(400, '읽을 문장이 올바르지 않아요.')
  if (typeof voice !== 'string' || !VOICES.includes(voice)) return fail(400, '지원하지 않는 목소리예요.')

  // 동시 요청이 한도를 넘지 못하게 먼저 예약하고, 실패하면 되돌린다
  const chars = Array.from(text).length
  const month = billingMonth()
  const reserved = await env.DB.prepare(
    `INSERT INTO usage (month, chars) VALUES (?1, ?2)
     ON CONFLICT (month) DO UPDATE SET chars = chars + ?2 WHERE chars + ?2 <= ?3 RETURNING chars`,
  ).bind(month, chars, MONTHLY_GUARD).first()
  if (!reserved) return fail(402, '이번 달 무료 한도에 가까워 생성할 수 없어요.')
  const refund = () => env.DB.prepare('UPDATE usage SET chars = MAX(0, chars - ?2) WHERE month = ?1').bind(month, chars).run()

  let res: Response
  try {
    res = await fetch(env.GOOGLE_TTS_URL ?? GOOGLE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_TTS_KEY },
      body: JSON.stringify({ input: { text }, voice: { languageCode: 'ko-KR', name: voice }, audioConfig: { audioEncoding: 'MP3' } }),
    })
  } catch {
    await refund()
    return fail(503, 'Google에 연결하지 못했어요.')
  }
  if (res.ok) return new Response(res.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

  await refund()
  console.error('google tts', res.status, (await res.text()).slice(0, 500))
  if (res.status === 429) return fail(429, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.')
  if (res.status >= 500) return fail(503, 'Google 음성 서비스에 문제가 있어요.')
  return fail(424, `Google이 요청을 거절했어요 (${res.status}). API 키와 키 제한 설정을 확인해 주세요.`)
}

const LIST = 'id, title, created_at AS createdAt, voice, duration, preview, position, position_at AS positionAt'

async function createEpisode(req: Request, env: Env, id: string): Promise<Response> {
  const body = await req.text()
  if (body.length > MAX_META) return fail(413, '스크립트가 너무 길어요.')
  const ep = JSON.parse(body)
  const valid =
    typeof ep.title === 'string' && typeof ep.preview === 'string' && typeof ep.voice === 'string' &&
    Number.isFinite(ep.createdAt) && Number.isFinite(ep.duration) && Array.isArray(ep.sentences)
  if (!valid) return fail(400, '에피소드 형식이 올바르지 않아요.')
  // 이미 있으면 그대로 둔다: 생성된 에피소드는 수정할 수 없고, 재시도는 성공으로 처리된다
  await env.DB.prepare(
    'INSERT INTO episodes (id, title, created_at, voice, duration, preview, sentences) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
  ).bind(id, ep.title, ep.createdAt, ep.voice, ep.duration, ep.preview, JSON.stringify(ep.sentences)).run()
  return json({ ok: true })
}

async function putAudio(req: Request, env: Env, id: string): Promise<Response> {
  const size = Number(req.headers.get('Content-Length'))
  if (!req.body || !size) return fail(411, 'mp3가 비어 있어요.')
  if (size > MAX_AUDIO) return fail(413, 'mp3가 너무 커요.')
  if (await env.DB.prepare('SELECT 1 FROM episodes WHERE id = ?').bind(id).first()) return json({ ok: true })
  await env.AUDIO.put(id, req.body)
  return json({ ok: true })
}

async function getAudio(env: Env, id: string): Promise<Response> {
  const audio = await env.AUDIO.get(id, 'arrayBuffer')
  if (!audio) return fail(404, 'mp3를 찾을 수 없어요.')
  return new Response(audio, {
    headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

async function api(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  const route = `${req.method} ${url.pathname}`
  if (!env.APP_PASSWORD) return fail(500, '서버에 앱 비밀번호가 설정되지 않았어요.')
  // 다른 사이트에서 보낸 변경 요청 차단
  if (req.method !== 'GET' && req.headers.get('Origin') !== url.origin) return fail(403, '허용되지 않은 요청이에요.')

  if (route === 'POST /api/login') {
    const { success } = await env.LOGIN_LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'local' })
    if (!success) return fail(429, '시도가 너무 많아요. 1분 뒤 다시 해 주세요.')
    const { password } = await req.json<{ password?: unknown }>()
    if (typeof password !== 'string' || !(await sameSecret(password, env.APP_PASSWORD))) return fail(403, '비밀번호가 맞지 않아요.')
    const exp = String(Math.floor(Date.now() / 1000) + SESSION_SEC)
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(`${exp}.${await sign(env.APP_PASSWORD, exp)}`, SESSION_SEC) })
  }

  if (!(await loggedIn(req, env.APP_PASSWORD))) return fail(401, '로그인이 필요해요.')

  if (route === 'POST /api/logout') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) })
  if (route === 'POST /api/tts') return tts(req, env)
  if (route === 'GET /api/usage') {
    const row = await env.DB.prepare('SELECT chars FROM usage WHERE month = ?').bind(billingMonth()).first<{ chars: number }>()
    return json({ chars: row?.chars ?? 0 })
  }
  if (route === 'GET /api/episodes') {
    const { results } = await env.DB.prepare(`SELECT ${LIST} FROM episodes ORDER BY created_at DESC`).all()
    return json(results)
  }

  const [, , kind, id, sub] = url.pathname.split('/')
  if (!id || !ID.test(id)) return fail(404, '없는 주소예요.')
  if (kind === 'audio' && !sub) {
    if (req.method === 'GET') return getAudio(env, id)
    if (req.method === 'PUT') return putAudio(req, env, id)
  }
  if (kind === 'episodes' && !sub) {
    if (req.method === 'GET') {
      const row = await env.DB.prepare('SELECT sentences FROM episodes WHERE id = ?').bind(id).first<{ sentences: string }>()
      return row ? json(JSON.parse(row.sentences)) : fail(404, '에피소드를 찾을 수 없어요.')
    }
    if (req.method === 'PUT') return createEpisode(req, env, id)
    if (req.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM episodes WHERE id = ?').bind(id).run()
      await env.AUDIO.delete(id)
      return json({ ok: true })
    }
  }
  if (kind === 'episodes' && sub === 'position' && req.method === 'PUT') {
    const { position, at } = await req.json<{ position?: unknown; at?: unknown }>()
    if (!Number.isFinite(position) || !Number.isFinite(at)) return fail(400, '재생 위치가 올바르지 않아요.')
    // 여러 기기 중 가장 나중에 들은 위치만 남긴다
    await env.DB.prepare('UPDATE episodes SET position = ?2, position_at = ?3 WHERE id = ?1 AND position_at < ?3').bind(id, position, at).run()
    return json({ ok: true })
  }
  return fail(404, '없는 주소예요.')
}

export default {
  async fetch(req, env) {
    try {
      return await api(req, env)
    } catch (e) {
      if (e instanceof SyntaxError) return fail(400, '요청 형식이 올바르지 않아요.')
      console.error(e)
      return fail(500, '서버 오류가 났어요.')
    }
  },
} satisfies ExportedHandler<Env>
