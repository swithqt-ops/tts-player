/**
 * MP3 조각 이어 붙이기.
 * 문장마다 따로 합성한 mp3 를 하나로 합치려면 ID3 태그와 Xing/Info 헤더 프레임을 떼어 내야
 * 이음매에 잡음/공백이 생기지 않는다. 남은 프레임 수로 각 조각의 정확한 길이도 구한다.
 */

const BITRATE_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const BITRATE_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
const SAMPLE_RATE: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG1
  2: [22050, 24000, 16000], // MPEG2
  0: [11025, 12000, 8000], // MPEG2.5
}

export interface Mp3Chunk {
  /** 프레임만 이어 붙인 바이트 */
  data: Uint8Array
  /** 초 단위 길이 */
  duration: number
}

export function parseMp3(bytes: Uint8Array): Mp3Chunk {
  let pos = 0
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size = (bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]
    pos = 10 + size + (bytes[5] & 0x10 ? 10 : 0)
  }

  const frames: Uint8Array[] = []
  let total = 0
  let seconds = 0

  while (pos + 4 <= bytes.length) {
    if (bytes[pos] === 0x54 && bytes[pos + 1] === 0x41 && bytes[pos + 2] === 0x47) break // ID3v1
    const b1 = bytes[pos + 1]
    const b2 = bytes[pos + 2]
    const version = (b1 >> 3) & 3
    const layer = (b1 >> 1) & 3
    const bitrateIdx = b2 >> 4
    const rateIdx = (b2 >> 2) & 3
    if (bytes[pos] !== 0xff || (b1 & 0xe0) !== 0xe0 || version === 1 || layer !== 1 || bitrateIdx === 0 || bitrateIdx === 15 || rateIdx === 3) {
      pos++ // 동기화 재탐색
      continue
    }
    const v1 = version === 3
    const bitrate = (v1 ? BITRATE_V1 : BITRATE_V2)[bitrateIdx] * 1000
    const rate = SAMPLE_RATE[version][rateIdx]
    const len = Math.floor(((v1 ? 144 : 72) * bitrate) / rate) + ((b2 >> 1) & 1)
    if (pos + len > bytes.length) break

    const mono = bytes[pos + 3] >> 6 === 3
    const sideInfo = v1 ? (mono ? 17 : 32) : mono ? 9 : 17
    const tagAt = pos + 4 + sideInfo
    const tag = String.fromCharCode(bytes[tagAt], bytes[tagAt + 1], bytes[tagAt + 2], bytes[tagAt + 3])
    if (tag !== 'Xing' && tag !== 'Info') {
      frames.push(bytes.subarray(pos, pos + len))
      total += len
      seconds += (v1 ? 1152 : 576) / rate
    }
    pos += len
  }

  const data = new Uint8Array(total)
  let off = 0
  for (const f of frames) {
    data.set(f, off)
    off += f.length
  }
  return { data, duration: seconds }
}

export function joinMp3(chunks: Mp3Chunk[]): ArrayBuffer {
  const total = chunks.reduce((n, c) => n + c.data.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    out.set(c.data, off)
    off += c.data.length
  }
  return out.buffer
}
