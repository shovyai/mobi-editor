export function safeRandomId(): string {
  const crypto = globalThis.crypto
  if (typeof crypto?.randomUUID === `function`)
    return crypto.randomUUID()

  if (typeof crypto?.getRandomValues === `function`) {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 0x0F) | 0x40
    bytes[8] = (bytes[8] & 0x3F) | 0x80
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, `0`)).join(``)
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }

  const random = Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, `0`)
  return `${random}-${Date.now().toString(16)}`
}
