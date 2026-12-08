import { resolve } from 'node:path'
import { createApp } from './app'
import { loadConfig, loadLocalEnvFile } from './config'
import { openDatabase, openStorage } from './runtime'

loadLocalEnvFile(resolve(process.cwd(), `.env`))
loadLocalEnvFile(resolve(process.cwd(), `apps/api/.env`))

async function main() {
  const config = loadConfig(process.env)
  const database = await openDatabase(config)
  const app = await createApp({
    config,
    db: database.db,
    storage: openStorage(config),
    startJobs: true,
  }).catch(async (error: unknown) => {
    await database.close().catch(() => {})
    throw error
  })
  app.addHook(`onClose`, database.close)
  try {
    await app.listen({ host: config.host, port: config.port })
  }
  catch (error) {
    await app.close()
    throw error
  }
  for (const signal of [`SIGINT`, `SIGTERM`] as const)
    process.once(signal, () => void app.close().catch(() => { process.exitCode = 1 }))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : `启动失败`)
  process.exitCode = 1
})
