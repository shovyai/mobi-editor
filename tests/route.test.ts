import { describe, expect, it } from 'vitest'
import { parseHash, stepToHash } from '../apps/web/src/utils/route'

describe(`hash route`, () => {
  it(`maps the four steps and leaves an empty hash alone`, () => {
    expect(parseHash(``)).toBeNull()
    expect(parseHash(`#`)).toBeNull()
    expect(parseHash(`#/`)).toBeNull()
    expect(parseHash(`#/write`)).toBe(`write`)
    expect(parseHash(`#/layout`)).toBe(`layout`)
    expect(parseHash(`#/publish`)).toBe(`publish`)
    expect(parseHash(`#/drafts`)).toBe(`drafts`)
    expect(parseHash(`#/nope`)).toBeNull()
    expect(parseHash(`#/write/extra`)).toBeNull()
  })

  it(`keeps the legal pages and ignores case and extra slashes`, () => {
    expect(parseHash(`#privacy`)).toBe(`privacy`)
    expect(parseHash(`#terms`)).toBe(`terms`)
    expect(parseHash(`#PRIVACY`)).toBe(`privacy`)
    expect(parseHash(`#/Terms/`)).toBe(`terms`)
    expect(parseHash(`#/WRITE`)).toBe(`write`)
    expect(parseHash(`#/write/`)).toBe(`write`)
    expect(parseHash(`#//layout`)).toBe(`layout`)
    expect(parseHash(`#write`)).toBe(`write`)
  })

  it(`round-trips each step`, () => {
    for (const step of [`write`, `layout`, `publish`, `drafts`] as const) {
      expect(stepToHash(step)).toBe(`#/${step}`)
      expect(parseHash(stepToHash(step))).toBe(step)
    }
  })
})
