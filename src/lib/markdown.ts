/**
 * 텍스트/마크다운 → 읽을 문장 목록.
 * - 제목은 한 문장, 목록은 항목별로 끊는다.
 * - 링크는 텍스트만, URL·이미지·코드블록·표는 읽지 않는다(건너뛴 개수는 따로 센다).
 */

export interface Skipped {
  code: number
  table: number
  image: number
}

export interface Parsed {
  sentences: string[]
  skipped: Skipped
  chars: number
}

/** Google TTS 요청 한 건의 입력 한도는 5000바이트 → 여유를 두고 4500 */
const MAX_BYTES = 4500
const encoder = new TextEncoder()
const SENTENCE = /[\s\S]+?(?:[.!?。！？…]+["'”’)\]]*(?=\s|$)|$)/g
const HAS_CONTENT = /[\p{L}\p{N}]/u
/** 줄 맨 앞의 번호/가나다 표기(1. 가. (1) ①). 뒤 내용과 한 문장으로 읽는다. */
const ENUM = /^(?:\(\d{1,2}\)|\d{1,2}[.)]|[가-하][.)]|\([가-하]\)|[①-⑳])\s+/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/

function cleanInline(s: string): string {
  return s
    .replace(/\[\^[^\]]*\]/g, '') // 각주 표시 [^271]
    .replace(/<!--.*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    .replace(/<https?:\/\/[^>]+>/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 4500바이트를 넘는 문장은 공백 단위로 쪼갠다(공백이 없으면 글자 수로 강제 분할). */
function splitLong(s: string): string[] {
  if (encoder.encode(s).length <= MAX_BYTES) return [s]
  const out: string[] = []
  let cur = ''
  const push = () => {
    if (cur.trim()) out.push(cur.trim())
    cur = ''
  }
  for (const word of s.split(' ')) {
    const next = cur ? `${cur} ${word}` : word
    if (encoder.encode(next).length > MAX_BYTES) {
      push()
      if (encoder.encode(word).length > MAX_BYTES) {
        const chars = Array.from(word)
        for (let i = 0; i < chars.length; i += 1000) out.push(chars.slice(i, i + 1000).join(''))
      } else cur = word
    } else cur = next
  }
  push()
  return out
}

export function parseMarkdown(raw: string): Parsed {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  const skipped: Skipped = { code: 0, table: 0, image: 0 }
  const sentences: string[] = []
  let inFence = false
  let inTable = false
  let i = 0

  // YAML front matter
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, idx) => idx > 0 && l.trim() === '---')
    if (end > 0) i = end + 1
  }

  for (; i < lines.length; i++) {
    const line = lines[i]

    if (/^\s*(```|~~~)/.test(line)) {
      if (!inFence) skipped.code++
      inFence = !inFence
      continue
    }
    if (inFence) continue

    // 표: 구분선(---|---)이 따라오는 줄부터 '|'가 있는 줄이 이어지는 동안
    if (inTable) {
      if (line.includes('|')) continue
      inTable = false
    }
    if (line.includes('|') && TABLE_SEP.test(lines[i + 1] ?? '')) {
      inTable = true
      skipped.table++
      continue
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) continue // 가로줄

    if (/^\s*\[\^[^\]]+\]:/.test(line)) continue // 각주 정의

    const images = line.match(/!\[[^\]]*\]\([^)]*\)/g)
    if (images) skipped.image += images.length

    let text = line
      .replace(/^\s*>+\s?/, '')
      .replace(/^\s*#{1,6}\s+(.*?)\s*#*\s*$/, '$1')
      .replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/, '') // 번호 목록의 번호는 그대로 읽는다
    text = cleanInline(text)
    if (!text) continue

    const m = text.match(ENUM)
    const prefix = m ? m[0].trim() : ''
    const body = m ? text.slice(m[0].length) : text
    const parts = (body.match(SENTENCE) ?? []).map((x) => x.trim()).filter(Boolean)
    if (prefix) {
      if (parts.length) parts[0] = `${prefix} ${parts[0]}`
      else parts.push(prefix)
    }
    for (const t of parts) {
      if (!HAS_CONTENT.test(t)) continue
      sentences.push(...splitLong(t))
    }
  }

  const chars = sentences.reduce((n, s) => n + Array.from(s).length, 0)
  return { sentences, skipped, chars }
}

/** 제목 자동 입력용: 첫 제목(#) 또는 첫 줄 */
export function guessTitle(raw: string): string {
  for (const line of raw.split(/\r?\n/)) {
    const t = cleanInline(line.replace(/^\s*#{1,6}\s+/, '').replace(/^\s*([-*+]|\d+[.)])\s+/, ''))
    if (t) return Array.from(t).slice(0, 60).join('')
  }
  return ''
}
