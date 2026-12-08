import { createServer } from 'node:http'

const port = Number(process.argv[2] || 8799)

createServer((req, res) => {
  const origin = req.headers.origin ?? `(没有 Origin 头)`
  process.stdout.write(`${new Date().toISOString()} ${req.method} ${req.url} Origin=${origin}\n`)
  res.setHeader(`Access-Control-Allow-Origin`, `*`)
  res.setHeader(`Access-Control-Allow-Headers`, `*`)
  res.setHeader(`Access-Control-Allow-Methods`, `POST, GET, OPTIONS`)
  res.statusCode = req.method === `OPTIONS` ? 204 : 200
  res.end(`ok`)
}).listen(port, `127.0.0.1`, () => process.stdout.write(`回显服务已启动：http://127.0.0.1:${port}/\n`))
