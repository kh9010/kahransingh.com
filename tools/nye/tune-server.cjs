#!/usr/bin/env node
// Dev only: serves the site root and takes the NYE ?tune panel's saves.
// node tools/nye/tune-server.cjs → http://127.0.0.1:8793/nye/versions/01/?tune  (or any built invite page + ?tune)
// A save writes tools/nye/versions/NN/defaults.json and reruns the build, so the committed pages carry the values.
const http = require('http'), fs = require('fs'), path = require('path'), { execFile } = require('child_process')
const ROOT = path.resolve(__dirname, '../..'), PORT = +process.env.PORT || 8793
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  if (req.method === 'POST' && u.pathname === '/__tune') {
    const n = u.searchParams.get('nye'), file = path.join(__dirname, 'versions', n || 'x', 'defaults.json')
    if (!/^\d\d$/.test(n || '') || !fs.existsSync(file) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) { res.writeHead(400); return res.end() }
    let body = ''; req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy() })
    req.on('end', () => {
      try {
        const o = JSON.parse(body), was = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (!o || typeof o !== 'object' || Array.isArray(o)) throw 0
        if (Object.keys(o).sort().join() !== Object.keys(was).sort().join()) throw 0
        if (!Object.values(o).every((v) => typeof v === 'string' && v.length < 80 && !/[;{}<>]/.test(v))) throw 0
        fs.writeFileSync(file, JSON.stringify(o, null, 2) + '\n')
        execFile(process.execPath, [path.join(__dirname, 'build.mjs')], { cwd: ROOT }, () => {})
        res.writeHead(204); res.end()
      } catch { res.writeHead(400); res.end() }
    })
    return
  }
  let p = path.normalize(decodeURIComponent(u.pathname)); if (p.endsWith('/')) p += 'index.html'
  const f = path.join(ROOT, p)
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' })
  fs.createReadStream(f).pipe(res)
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}/nye/versions/01/?tune`))
