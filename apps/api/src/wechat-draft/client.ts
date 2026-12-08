export class WechatCallError extends Error {
  constructor(readonly wxErrcode: number, readonly wxErrmsg = ``) {
    super(`wechat ${wxErrcode}`)
    this.name = `WechatCallError`
  }
}

export interface DraftArticle {
  article_type: `news`
  title: string
  author: string
  digest: string
  content: string
  content_source_url?: string
  thumb_media_id: string
  need_open_comment: 0 | 1
  only_fans_can_comment: 0 | 1
  /** 封面裁剪范围，格式 X1_Y1_X2_Y2，四个 0 到 1 的小数（相对封面原图） */
  pic_crop_235_1?: string
  pic_crop_1_1?: string
}

function endpoint(origin: string, path: string, query: Record<string, string>) {
  const url = new URL(path.replace(/^\//, ``), `${origin}/`)
  for (const [key, value] of Object.entries(query))
    url.searchParams.set(key, value)
  return url
}

async function send(url: URL, init: RequestInit, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(20_000)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  try {
    return await fetch(url, { ...init, signal: combined })
  }
  catch (error) {
    if (signal?.aborted)
      throw error
    throw new WechatCallError(-1)
  }
}

async function readBody(response: Response) {
  let data: unknown
  try {
    data = await response.json()
  }
  catch {
    throw new WechatCallError(-1)
  }
  if (!data || typeof data !== `object`)
    throw new WechatCallError(-1)
  const record = data as Record<string, unknown>
  const wxErrcode = Number(record.errcode ?? 0)
  if (wxErrcode)
    throw new WechatCallError(wxErrcode, typeof record.errmsg === `string` ? record.errmsg.slice(0, 200) : ``)
  return record
}

export async function requestStableToken(origin: string, appid: string, secret: string, signal?: AbortSignal) {
  const response = await send(endpoint(origin, `/cgi-bin/stable_token`, {}), {
    method: `POST`,
    headers: { 'content-type': `application/json` },
    body: JSON.stringify({
      grant_type: `client_credential`,
      appid,
      secret,
    }),
  }, signal)
  const data = await readBody(response)
  const token = typeof data.access_token === `string` ? data.access_token : ``
  const expiresIn = Number(data.expires_in ?? 0)
  if (!token || !Number.isFinite(expiresIn) || expiresIn <= 0)
    throw new WechatCallError(-1)
  return { token, expiresIn }
}

function mediaForm(bytes: Buffer, filename: string, mime: string) {
  const form = new FormData()
  form.append(`media`, new Blob([Uint8Array.from(bytes)], { type: mime }), filename)
  return form
}

export async function uploadContentImage(origin: string, token: string, bytes: Buffer, filename: string, mime: string, signal?: AbortSignal) {
  const response = await send(endpoint(origin, `/cgi-bin/media/uploadimg`, { access_token: token }), {
    method: `POST`,
    body: mediaForm(bytes, filename, mime),
  }, signal)
  const data = await readBody(response)
  const url = typeof data.url === `string` ? data.url : ``
  if (!url)
    throw new WechatCallError(-1)
  return url
}

export async function uploadCoverMaterial(origin: string, token: string, bytes: Buffer, filename: string, mime: string, signal?: AbortSignal) {
  const response = await send(endpoint(origin, `/cgi-bin/material/add_material`, {
    access_token: token,
    type: `image`,
  }), {
    method: `POST`,
    body: mediaForm(bytes, filename, mime),
  }, signal)
  const data = await readBody(response)
  const mediaId = typeof data.media_id === `string` ? data.media_id : ``
  if (!mediaId)
    throw new WechatCallError(-1)
  return mediaId
}

export async function uploadImageMaterial(origin: string, token: string, bytes: Buffer, filename: string, mime: string, signal?: AbortSignal) {
  const response = await send(endpoint(origin, `/cgi-bin/material/add_material`, {
    access_token: token,
    type: `image`,
  }), {
    method: `POST`,
    body: mediaForm(bytes, filename, mime),
  }, signal)
  const data = await readBody(response)
  const url = typeof data.url === `string` ? data.url : ``
  if (!url)
    throw new WechatCallError(-1)
  return url
}

export async function countDrafts(origin: string, token: string, signal?: AbortSignal) {
  const response = await send(endpoint(origin, `/cgi-bin/draft/count`, { access_token: token }), {
    method: `POST`,
    headers: { 'content-type': `application/json` },
    body: `{}`,
  }, signal)
  await readBody(response)
}

export async function addDraft(origin: string, token: string, article: DraftArticle, signal?: AbortSignal) {
  const response = await send(endpoint(origin, `/cgi-bin/draft/add`, { access_token: token }), {
    method: `POST`,
    headers: { 'content-type': `application/json` },
    body: JSON.stringify({ articles: [article] }),
  }, signal)
  const data = await readBody(response)
  const mediaId = typeof data.media_id === `string` ? data.media_id : ``
  if (!mediaId)
    throw new WechatCallError(-1)
  return mediaId
}
