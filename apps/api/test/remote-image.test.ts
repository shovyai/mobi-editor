import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/accounts'
import { remoteImageError } from '../src/remote-image'
import { SsrfError } from '../src/wechat-draft/ssrf'

describe(`外链取图错误映射`, () => {
  it.each([
    [new SsrfError(`loopback`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`private`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`protocol`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`auth`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`link-local`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`cgnat`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`multicast`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`reserved`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`mapped`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`ula`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`metadata`), 400, `FETCH_BLOCKED`],
    [new SsrfError(`status`, 403), 422, `FETCH_FORBIDDEN`],
    [new SsrfError(`status`, 401), 422, `FETCH_FORBIDDEN`],
    [new SsrfError(`status`, 404), 422, `FETCH_NOT_FOUND`],
    [new SsrfError(`status`, 410), 422, `FETCH_NOT_FOUND`],
    [new SsrfError(`status`, 500), 502, `FETCH_FAILED`],
    [new SsrfError(`status`), 502, `FETCH_FAILED`],
    [new SsrfError(`type`), 422, `NOT_IMAGE`],
    [new SsrfError(`magic`), 422, `NOT_IMAGE`],
    [new SsrfError(`size`), 413, `TOO_LARGE`],
    [new SsrfError(`timeout`), 504, `TIMEOUT`],
    [new SsrfError(`network`), 502, `FETCH_FAILED`],
    [new SsrfError(`redirect`), 502, `FETCH_FAILED`],
    [new SsrfError(`dns`), 502, `FETCH_FAILED`],
  ])(`%s → %i %s`, (error, status, code) => {
    const mapped = remoteImageError(error)
    expect(mapped).toBeInstanceOf(ApiError)
    expect(mapped.statusCode).toBe(status)
    expect(mapped.code).toBe(code)
  })

  it(`不是 SsrfError 的原样抛出`, () => {
    const boom = new Error(`boom`)
    expect(() => remoteImageError(boom)).toThrow(boom)
  })
})
