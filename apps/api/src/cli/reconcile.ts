import { resolve } from 'node:path'
import { reconcileObjects } from '../assets'
import { loadConfig, loadLocalEnvFile } from '../config'
import { openDatabase, openStorage } from '../runtime'

loadLocalEnvFile(resolve(process.cwd(), `.env`))
loadLocalEnvFile(resolve(process.cwd(), `apps/api/.env`))

const config = loadConfig(process.env)
const { db, close } = await openDatabase(config)
try {
  const report = await reconcileObjects(db, openStorage(config))
  console.log(JSON.stringify(report))
}
finally {
  await close()
}
