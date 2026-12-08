import { createHash } from 'node:crypto'
import { useTestImageProcessor } from '../src/wechat-draft/images'

const processes: string[] = []

export function recordedProcesses() {
  return processes.slice()
}

export function tinyJpeg(mark = 0) {
  const bytes = Buffer.from([
    0xFF,
    0xD8,
    0xFF,
    0xE0,
    0x00,
    0x10,
    0x4A,
    0x46,
    0x49,
    0x46,
    0x00,
    0x01,
    0x01,
    0x00,
    0x00,
    0x01,
    0x00,
    0x01,
    0x00,
    0x00,
    0xFF,
    0xD9,
  ])
  bytes[bytes.length - 3] = mark & 255
  return bytes
}

export function installFixtureProcessor() {
  processes.length = 0
  useTestImageProcessor((body, process) => {
    processes.push(process)
    const mark = createHash(`sha256`).update(body).update(process).digest()[0] ?? 1
    return tinyJpeg(mark)
  })
}
