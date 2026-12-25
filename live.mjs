import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'

// One random session per process. Read-only GET; no file serving or control endpoints.
export async function serve(template, provider) {
  const route = '/' + randomUUID() + '/'
  const clients = new Set()
  let last = null,
    ended = false
  const html = template
    .replace("connect-src 'none'", "connect-src 'self'")
    .replace('/*session*/null', () => JSON.stringify({ live: provider }))
  const server = createServer((req, res) => {
    const host = '127.0.0.1:' + server.address().port
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (
      req.method !== 'GET' ||
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host)
    ) {
      res.writeHead(403)
      res.end()
      return
    }
    if (req.url === route) {
      res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' })
      res.end(html)
      return
    }
    if (req.url !== route + 'events' || clients.size >= 5) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream;charset=utf-8' })
    res.write(': connected\n\n')
    if (last) res.write(last)
    if (ended) {
      res.end()
      return
    }
    clients.add(res)
    res.on('close', () => clients.delete(res))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + route
  console.error('Spanwake live: ' + url)
  return {
    url,
    update(data, done = false, warning = null) {
      if (ended || (!done && !data?.events?.length)) return
      last = 'data: ' + JSON.stringify({ data, done, warning }) + '\n\n'
      for (const res of clients) {
        if (done) res.end(last)
        else if (!res.writableNeedDrain) res.write(last)
      }
      if (done) {
        ended = true
        server.close()
        server.closeIdleConnections()
      }
    },
  }
}
