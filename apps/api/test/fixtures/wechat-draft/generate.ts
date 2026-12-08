import { deflateSync } from 'node:zlib'

const CRC_TABLE = new Uint32Array(256)
for (let index = 0; index < 256; index += 1) {
  let value = index
  for (let bit = 0; bit < 8; bit += 1)
    value = (value & 1) ? (0xEDB88320 ^ (value >>> 1)) : (value >>> 1)
  CRC_TABLE[index] = value >>> 0
}

function crc32(data: Buffer) {
  let crc = 0xFFFFFFFF
  for (const byte of data)
    crc = CRC_TABLE[(crc ^ byte) & 0xFF]! ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function chunk(type: string, data: Buffer) {
  const name = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, sum])
}

export function makePng(width: number, height: number, fill?: Buffer) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const row = width * 3 + 1
  const raw = Buffer.alloc(row * height)
  if (fill)
    raw.set(fill.subarray(0, raw.length))
  for (let y = 0; y < height; y += 1)
    raw[y * row] = 0
  const signature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
  return Buffer.concat([
    signature,
    chunk(`IHDR`, ihdr),
    chunk(`IDAT`, deflateSync(raw)),
    chunk(`IEND`, Buffer.alloc(0)),
  ])
}

export function makeGif() {
  return Buffer.from([
    0x47,
    0x49,
    0x46,
    0x38,
    0x39,
    0x61,
    0x01,
    0x00,
    0x01,
    0x00,
    0x80,
    0x00,
    0x00,
    0xFF,
    0xFF,
    0xFF,
    0x00,
    0x00,
    0x00,
    0x2C,
    0x00,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    0x01,
    0x00,
    0x00,
    0x02,
    0x02,
    0x44,
    0x01,
    0x00,
    0x3B,
  ])
}

export function tallPngHeader() {
  const bytes = Buffer.alloc(29)
  bytes.set(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))
  bytes.writeUInt32BE(13, 8)
  bytes.write(`IHDR`, 12, `ascii`)
  bytes.writeUInt32BE(100, 16)
  bytes.writeUInt32BE(20_000, 20)
  bytes[24] = 8
  bytes[25] = 2
  return bytes
}
