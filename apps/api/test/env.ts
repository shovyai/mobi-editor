import { rejectionReason } from '../src/wechat-draft/ssrf'

export function testEnv(overrides: Record<string, string> = {}) {
  return {
    NODE_ENV: `test`,
    DATABASE_URL: `postgres://mobi:mobi@127.0.0.1:54329/mobi`,
    SESSION_SECRET: `test-session-secret-not-for-production`,
    PUBLIC_WEB_ORIGINS: `http://localhost:5173`,
    API_ORIGIN: `http://127.0.0.1:8787`,
    IMG_ORIGIN: `http://127.0.0.1:8787`,
    OSS_REGION: `cn-hangzhou`,
    OSS_BUCKET: `example-img-bucket`,
    OSS_ACCESS_KEY_ID: `test-only-access-key-id`,
    OSS_ACCESS_KEY_SECRET: `test-only-access-key-secret`,
    OSS_MOCK: `true`,
    ...overrides,
  }
}

export const browserHeaders = {
  "origin": `http://localhost:5173`,
  'x-mobi-request': `1`,
  'content-type': `application/json`,
}

export function sessionCookie(headers: { [key: string]: unknown }) {
  const raw = headers[`set-cookie`]
  const line = Array.isArray(raw) ? String(raw[0] ?? ``) : raw == null ? `` : String(raw)
  if (!line)
    return ``
  return line.split(`;`)[0]
}

export function setCookieLine(headers: { [key: string]: unknown }) {
  const raw = headers[`set-cookie`]
  return Array.isArray(raw) ? String(raw[0] ?? ``) : raw == null ? `` : String(raw)
}

// Mocked remote image requests use a documentation address. Apply the actual
// address checks to every other address, including redirects.
export function rejectNonFixtureAddress(address: string) {
  return address === `203.0.113.20` ? null : rejectionReason(address)
}
