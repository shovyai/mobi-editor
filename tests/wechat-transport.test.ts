import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBrowserWechatTransport } from '@/services/wechat/browserTransport'

const sentRequests: { url: string, options: any }[] = []
let requestFailure: unknown = null

vi.mock(`@mobi/shared/utils/fetch`, () => ({
  default: (url: string, options: any) => {
    sentRequests.push({ url, options })
    if (requestFailure) {
      return Promise.reject(requestFailure)
    }
    return Promise.resolve({})
  },
}))

const PROXY = `http://127.0.0.1:8788`

function lastRequest() {
  return sentRequests[sentRequests.length - 1]
}

function fakeFile(name = `shot.png`, type = `image/png`) {
  return new File([new Uint8Array([1, 2, 3, 4])], name, { type })
}

beforeEach(() => {
  sentRequests.length = 0
  requestFailure = null
})

it(`即使页面残留桌面桥接标记，也始终使用浏览器传输`, async () => {
  Object.defineProperty(window, `mobiDesktop`, {
    configurable: true,
    value: { version: 3 },
  })
  vi.resetModules()

  const { getWechatTransport } = await import(`@/services/wechat`)

  expect(getWechatTransport().kind).toBe(`browser`)

  Reflect.deleteProperty(window, `mobiDesktop`)
})

/** 这里把浏览器链路的 URL 拼法钉死，改坏了会在这里先响。 */
describe(`浏览器传输：保持 mp-proxy 的老行为`, () => {
  const transport = createBrowserWechatTransport()

  it(`填了代理时，token 请求打到代理`, async () => {
    await transport.requestStableToken({ appID: `wxid`, appsecret: `secret`, proxyOrigin: PROXY })

    expect(lastRequest().url).toBe(`${PROXY}/cgi-bin/stable_token`)
    expect(lastRequest().options.data).toEqual({
      grant_type: `client_credential`,
      appid: `wxid`,
      secret: `secret`,
    })
  })

  it(`没填代理时，仍然按直连拼 URL`, async () => {
    await transport.requestStableToken({ appID: `wxid`, appsecret: `secret`, proxyOrigin: `` })

    expect(lastRequest().url).toBe(`https://api.weixin.qq.com/cgi-bin/stable_token`)
  })

  it(`代理无法连接时给出启动提示`, async () => {
    requestFailure = new TypeError(`Network Error`)

    await expect(transport.requestStableToken({
      appID: `wxid`,
      appsecret: `secret`,
      proxyOrigin: PROXY,
    })).rejects.toThrow(`无法连接公众号代理 ${PROXY}，请确认 mp-proxy 正在运行`)
  })

  it(`代理路径返回 404 时给出配置提示`, async () => {
    requestFailure = { response: { status: 404 } }

    await expect(transport.requestStableToken({
      appID: `wxid`,
      appsecret: `secret`,
      proxyOrigin: PROXY,
    })).rejects.toThrow(`公众号代理返回 HTTP 404，请检查代理域名`)
  })

  it(`代理地址结尾的斜杠会被吃掉`, async () => {
    await transport.requestStableToken({ appID: `wxid`, appsecret: `secret`, proxyOrigin: `${PROXY}///` })

    expect(lastRequest().url).toBe(`${PROXY}/cgi-bin/stable_token`)
  })

  it(`小图走 uploadimg`, async () => {
    await transport.uploadImage({
      accessToken: `tok`,
      proxyOrigin: PROXY,
      endpoint: `uploadimg`,
      file: fakeFile(),
    })

    expect(lastRequest().url).toBe(`${PROXY}/cgi-bin/media/uploadimg?access_token=tok`)
    expect(lastRequest().options.data).toBeInstanceOf(FormData)
    expect((lastRequest().options.data as FormData).get(`media`)).toBeInstanceOf(File)
  })

  it(`大图走 add_material 并带上 type=image`, async () => {
    await transport.uploadImage({
      accessToken: `tok`,
      proxyOrigin: PROXY,
      endpoint: `add_material`,
      file: fakeFile(`big.gif`, `image/gif`),
    })

    expect(lastRequest().url).toBe(`${PROXY}/cgi-bin/material/add_material?access_token=tok&type=image`)
  })

  it(`上传阶段代理断开时同样给出启动提示`, async () => {
    requestFailure = new TypeError(`Network Error`)

    await expect(transport.uploadImage({
      accessToken: `tok`,
      proxyOrigin: PROXY,
      endpoint: `uploadimg`,
      file: fakeFile(),
    })).rejects.toThrow(`无法连接公众号代理 ${PROXY}，请确认 mp-proxy 正在运行`)
  })

  it(`回源抓图用的就是用户填的代理`, () => {
    expect(transport.resolveImageFetchOrigin(`${PROXY}/`)).toBe(PROXY)
    expect(transport.resolveImageFetchOrigin(``)).toBe(``)
  })

  it(`只有配了代理的网页才给上传结果套图片代理`, () => {
    expect(transport.needsImageDisplayProxy(PROXY)).toBe(true)
    expect(transport.needsImageDisplayProxy(``)).toBe(false)
  })

  it(`外网页面填 localhost 代理会被当场拦下`, () => {
    const location = window.location
    Object.defineProperty(window, `location`, {
      configurable: true,
      value: new URL(`https://md.example.com/md/`),
    })

    expect(() => transport.assertConfigUsable(`http://127.0.0.1:8788`)).toThrow(/局域网 IP/)

    Object.defineProperty(window, `location`, { configurable: true, value: location })
  })
})
