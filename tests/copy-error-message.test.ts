import { describe, expect, it } from 'vitest'
import { describeCopyError } from '@/utils/copy-error'

function domError(name: string, message: string) {
  const error = new Error(message)
  error.name = name
  return error
}

describe(`复制失败时给用户看的话`, () => {
  it(`浏览器拒绝写剪贴板：说清原因和下一步，不露英文原文`, () => {
    const text = describeCopyError(domError(`NotAllowedError`, `Failed to execute 'write' on 'Clipboard': Write permission denied.`))

    expect(text).toContain(`剪贴板`)
    expect(text).toMatch(/允许|权限/)
    expect(text).not.toMatch(/Failed to execute|permission denied/i)
  })

  it(`只有英文 message 没有 name 时，按内容识别权限问题`, () => {
    const text = describeCopyError(new Error(`Document is not focused.`))

    expect(text).not.toMatch(/Document is not focused/)
    expect(text).toContain(`页面`)
  })

  it(`不是 https 的页面被浏览器禁止写剪贴板`, () => {
    const text = describeCopyError(domError(`SecurityError`, `Clipboard API is only available in secure contexts`))

    expect(text).toContain(`https`)
    expect(text).not.toMatch(/secure contexts/)
  })

  it(`应用自己抛出的中文原因原样保留`, () => {
    expect(describeCopyError(new Error(`有 2 张图还没上传，先传到图床再复制`))).toBe(`有 2 张图还没上传，先传到图床再复制`)
  })

  it(`认不出的英文错误：给通用提示，不露原文`, () => {
    const text = describeCopyError(new Error(`Unexpected token < in JSON at position 0`))

    expect(text).toBe(`没复制成功，请再点一次复制。`)
  })

  it(`抛出来的不是 Error（字符串、undefined）也不崩`, () => {
    expect(describeCopyError(`boom`)).toBe(`没复制成功，请再点一次复制。`)
    expect(describeCopyError(undefined)).toBe(`没复制成功，请再点一次复制。`)
    expect(describeCopyError(`图片太大`)).toBe(`图片太大`)
  })
})
