declare module 'ali-oss' {
  interface Options {
    region: string
    accessKeyId: string
    accessKeySecret: string
    bucket: string
    authorizationV4?: boolean
  }

  interface HeadResult {
    res: { headers: Record<string, string | undefined>, status: number }
  }

  interface GetResult {
    content?: Buffer | Uint8Array | string
    res: { status: number }
  }

  interface ListResult {
    objects?: Array<{ name: string }>
    nextMarker?: string
    isTruncated: boolean
  }

  export default class OSS {
    constructor(options: Options)
    head: (name: string) => Promise<HeadResult>
    get: (name: string, options?: { headers?: Record<string, string> }) => Promise<GetResult>
    delete: (name: string) => Promise<unknown>
    list: (query: Record<string, unknown>, options?: Record<string, unknown>) => Promise<ListResult>
  }
}
