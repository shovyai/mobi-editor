import type { AppConfig } from './config'
import type { CdnRefresher } from './services'
import CdnClient, { RefreshObjectCachesRequest } from '@alicloud/cdn20180510'
import { $OpenApiUtil } from '@alicloud/openapi-core'

interface RefreshClient {
  refreshObjectCaches: (request: RefreshObjectCachesRequest) => Promise<unknown>
}

interface CdnLogger {
  info: (fields: { enabled: boolean }, message: string) => void
}

export class NoopCdnRefresher implements CdnRefresher {
  async refresh() {}
}

export class AliyunCdnRefresher implements CdnRefresher {
  constructor(private readonly client: RefreshClient) {}

  async refresh(urls: string[]) {
    let batch: string[] = []
    let domains = new Set<string>()
    const submit = async () => {
      if (!batch.length)
        return
      // RefreshObjectCaches limits each File request to 1,000 URLs and 10 domains.
      // https://help.aliyun.com/zh/cdn/developer-reference/api-cdn-2018-05-10-refreshobjectcaches
      await this.client.refreshObjectCaches(new RefreshObjectCachesRequest({
        objectType: `File`,
        objectPath: batch.join(`\n`),
      }))
      batch = []
      domains = new Set()
    }

    for (const url of urls) {
      const domain = new URL(url).hostname
      if (batch.length >= 1000 || (!domains.has(domain) && domains.size >= 10))
        await submit()
      batch.push(url)
      domains.add(domain)
    }
    await submit()
  }
}

export function createCdnRefresher(config: AppConfig, logger?: CdnLogger) {
  logger?.info({ enabled: config.cdnRefreshEnabled }, `cdn refresh configured`)
  if (!config.cdnRefreshEnabled)
    return new NoopCdnRefresher()
  const client = new CdnClient(new $OpenApiUtil.Config({
    accessKeyId: config.cdnAccessKeyId,
    accessKeySecret: config.cdnAccessKeySecret,
    readTimeout: config.cdnRefreshTimeoutMs,
    connectTimeout: config.cdnRefreshTimeoutMs,
  }))
  return new AliyunCdnRefresher(client)
}
