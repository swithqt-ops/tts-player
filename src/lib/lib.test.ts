import { describe, expect, it } from 'vitest'
import { guessTitle, parseMarkdown } from './markdown'
import { joinMp3, parseMp3 } from './mp3'

describe('parseMarkdown', () => {
  it('제목·목록·링크를 문장으로 바꾼다', () => {
    const md = '# 한국사\n\n- 고조선은 기원전 2333년에 세워졌다. 단군이 건국했다.\n- [삼국시대](https://example.com)는 **고구려**, 백제, 신라다.\n'
    const p = parseMarkdown(md)
    expect(p.sentences).toEqual(['한국사', '고조선은 기원전 2333년에 세워졌다.', '단군이 건국했다.', '삼국시대는 고구려, 백제, 신라다.'])
  })
  it('코드블록·표·이미지는 건너뛰고 개수를 센다', () => {
    const md = '본문입니다.\n```js\nconst a = 1\n```\n| a | b |\n|---|---|\n| 1 | 2 |\n![그림](x.png)\n끝.'
    const p = parseMarkdown(md)
    expect(p.sentences).toEqual(['본문입니다.', '끝.'])
    expect(p.skipped).toEqual({ code: 1, table: 1, image: 1 })
  })
  it('소수점에서는 문장을 끊지 않는다', () => {
    expect(parseMarkdown('원주율은 3.14 이다. 맞다!').sentences).toEqual(['원주율은 3.14 이다.', '맞다!'])
  })
  it('기호만 있는 줄과 YAML front matter 는 무시한다', () => {
    expect(parseMarkdown('---\ntitle: x\n---\n***\n...\n안녕').sentences).toEqual(['안녕'])
  })
  it('5000바이트 제한을 넘는 문장은 쪼갠다', () => {
    const long = Array.from({ length: 800 }, () => '가나다라').join(' ') // 공백 포함 약 8KB
    const p = parseMarkdown(long)
    expect(p.sentences.length).toBeGreaterThan(1)
    for (const s of p.sentences) expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(4500)
  })
  it('번호·가나다 표기는 뒤 내용과 한 문장으로 읽는다', () => {
    const md = '## 1. 절차하자의 독자적 위법사유 여부\n\n### 가. 문제점\n\n(1) 첫째 항목이다. 둘째 문장이다.\n\n1.5배 늘었다.'
    expect(parseMarkdown(md).sentences).toEqual(['1. 절차하자의 독자적 위법사유 여부', '가. 문제점', '(1) 첫째 항목이다.', '둘째 문장이다.', '1.5배 늘었다.'])
  })
  it('각주 표시와 각주 정의는 읽지 않는다', () => {
    expect(parseMarkdown('할 수도 있는데,[^271] 이렇게 된다.\n\n[^271]: 대법원 판결').sentences).toEqual(['할 수도 있는데, 이렇게 된다.'])
  })
  it('제목 추정', () => {
    expect(guessTitle('\n## 영어 단어 **1주차**\n내용')).toBe('영어 단어 1주차')
  })
})

/** MPEG2 Layer3 24kHz mono 32kbps 프레임(96바이트, 24ms) */
function frame(): number[] {
  return [0xff, 0xf3, 0x44, 0xc0, ...new Array(92).fill(0)]
}
function infoFrame(): number[] {
  const f = frame()
  f.splice(13, 4, 0x49, 0x6e, 0x66, 0x6f) // "Info" (MPEG2 mono: 4+9)
  return f
}

describe('parseMp3', () => {
  it('프레임 수로 길이를 구하고 ID3/Info 를 제거한다', () => {
    const id3 = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5]
    const bytes = new Uint8Array([...id3, ...infoFrame(), ...Array.from({ length: 10 }, frame).flat()])
    const c = parseMp3(bytes)
    expect(c.duration).toBeCloseTo(0.24, 5)
    expect(c.data.length).toBe(960)
  })
  it('조각을 이어 붙인다', () => {
    const a = parseMp3(new Uint8Array(frame()))
    const joined = joinMp3([a, a, a])
    expect(joined.byteLength).toBe(288)
  })
})
