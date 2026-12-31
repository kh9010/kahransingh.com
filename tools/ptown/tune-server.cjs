#!/usr/bin/env node
// Dev only: serves the private preview folder over the site root, and takes the ?tune panel's saves.
// node tools/ptown/tune-server.cjs → prints each built invite; add ?tune for the panel.
// A save writes tools/ptown/versions/NN/defaults.json and reruns the build, so the previews carry the values.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process')
const ROOT = path.resolve(__dirname, '../..'), PORT = +process.env.PORT || 8794
const PREVIEW = path.join(process.env.PTOWN_DIR || path.join(os.homedir(), 'Sync/pending-work/ptown-2027'), 'preview')
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  if (req.method === 'POST' && u.pathname === '/__tune') {
    const n = u.searchParams.get('ptown'), file = path.join(__dirname, 'versions', /^\d\d$/.test(n || '') ? n : 'x', 'defaults.json')
    if (!fs.existsSync(file) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) { res.writeHead(400); return res.end() }
    let body = ''; req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy() })
    req.on('end', () => {
      try {
        const o = JSON.parse(body), was = JSON.parse(fs.readFileSync(file, 'utf8'))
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
  const f = [PREVIEW, ROOT].map((r) => path.join(r, p)).find((f) => fs.existsSync(f) && !fs.statSync(f).isDirectory())
  if (!f) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' })
  fs.createReadStream(f).pipe(res)
}).listen(PORT, '127.0.0.1', () => { const d = path.join(PREVIEW, 'ptown'); for (const s of fs.existsSync(d) ? fs.readdirSync(d).filter((s) => !s.startsWith('.')) : []) console.log(`http://127.0.0.1:${PORT}/ptown/${s}/`) })
