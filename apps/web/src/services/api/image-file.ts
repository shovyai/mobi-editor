const ASSET_MIME = {
  'image/jpeg': `jpg`,
  'image/png': `png`,
  'image/gif': `gif`,
} as const

export type AssetMime = keyof typeof ASSET_MIME

export function normalizeAssetMime(mime: string, fileName = ``): AssetMime | null {
  const value = mime === `image/jpg` ? `image/jpeg` : mime
  if (value === `image/jpeg` || value === `image/png` || value === `image/gif`)
    return value
  const lower = fileName.toLowerCase()
  if (lower.endsWith(`.jpg`) || lower.endsWith(`.jpeg`))
    return `image/jpeg`
  if (lower.endsWith(`.png`))
    return `image/png`
  if (lower.endsWith(`.gif`))
    return `image/gif`
  return null
}

export function extensionForMime(mime: AssetMime) {
  return ASSET_MIME[mime]
}

export function fitWithin(width: number, height: number, maxEdge = 2560) {
  const edge = Math.max(width, height)
  if (edge <= maxEdge)
    return { width, height }
  const scale = maxEdge / edge
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export async function sha256Hex(bytes: ArrayBuffer) {
  if (typeof globalThis.crypto?.subtle?.digest !== `function`) {
    const { default: CryptoJS } = await import(`crypto-js`)
    const input = new Uint8Array(bytes)
    const words: number[] = []
    for (let index = 0; index < input.length; index++) {
      const wordIndex = index >>> 2
      words[wordIndex] = (words[wordIndex] ?? 0) | (input[index] << (24 - (index % 4) * 8))
    }
    return CryptoJS.SHA256(CryptoJS.lib.WordArray.create(words, input.length)).toString(CryptoJS.enc.Hex)
  }
  const digest = await globalThis.crypto.subtle.digest(`SHA-256`, bytes)
  return [...new Uint8Array(digest)].map(item => item.toString(16).padStart(2, `0`)).join(``)
}

export function matchMobiAssetUrl(src: string, enabled: boolean, imgOrigin = ``) {
  if (!enabled)
    return false
  try {
    const url = new URL(src)
    const origin = imgOrigin || (typeof window === `undefined` ? `` : window.location.origin)
    if (!/^https?:$/.test(url.protocol) || url.origin !== new URL(origin).origin)
      return false
    return /^\/u\/[\w-]+\/\d{4}\/\d{2}\/[\w-]{22}\.(?:jpg|png|gif)$/.test(url.pathname)
  }
  catch {
    return false
  }
}
