// 외부 의존성 없이 아이콘 PNG 생성: 노란 바탕 + 남색 재생 삼각형 + 음파 막대
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const YELLOW = [0xf2, 0xe2, 0x05]
const NAVY = [0x3a, 0x3d, 0x4a]

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

// 단위 좌표(0..1)에서 도형 안인지
function inShape(x, y) {
  // 재생 삼각형
  const tri = (() => {
    const ax = 0.36, ay = 0.28, bx = 0.36, by = 0.72, cx = 0.72, cy = 0.5
    const d = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry)
    const d1 = d(x, y, ax, ay, bx, by), d2 = d(x, y, bx, by, cx, cy), d3 = d(x, y, cx, cy, ax, ay)
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0
    return !(neg && pos)
  })()
  // 왼쪽 음파 막대 2개
  const bar = (cx, h) => Math.abs(x - cx) < 0.025 && Math.abs(y - 0.5) < h
  return tri || bar(0.22, 0.09) || bar(0.28, 0.15)
}

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size)
  const S = 3 // 3x3 슈퍼샘플링
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      let hit = 0
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        if (inShape((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size)) hit++
      }
      const t = hit / (S * S)
      for (let c = 0; c < 3; c++) raw[y * (size * 3 + 1) + 1 + x * 3 + c] = Math.round(YELLOW[c] * (1 - t) + NAVY[c] * t)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  writeFileSync(new URL(`../public/${name}`, import.meta.url), png(size))
  console.log('wrote', name)
}
