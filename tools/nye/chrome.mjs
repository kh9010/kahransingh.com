// Headless Chrome over CDP, and a static server for the site root. Shared by build.mjs (the link-preview
// pictures) and test.mjs (screenshots, the reveal, the RSVP tap). Same browser search as tools/share_card.mjs.
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, mkdtempSync, rmSync, createReadStream, statSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

export function findChrome() {
  if (process.env.CHROME) return process.env.CHROME
  const base = path.join(os.homedir(), '.cache/puppeteer/chrome-headless-shell')
  if (existsSync(base)) for (const v of readdirSync(base).sort().reverse()) for (const d of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-linux64']) { const p = path.join(base, v, d, 'chrome-headless-shell'); if (existsSync(p)) return p }
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) if (existsSync(p)) return p
  return null
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }

// Serves `roots` in order (first hit wins), so a private build folder can sit over the repo.
export function serve(roots, extra) {
  return new Promise((res) => {
    const server = http.createServer((req, rsp) => {
      const u = new URL(req.url, 'http://x')
      if (extra && extra(req, rsp, u)) return
      let p = path.normalize(decodeURIComponent(u.pathname)); if (p.endsWith('/')) p += 'index.html'
      for (const root of roots) {
        const f = path.join(root, p)
        if (f.startsWith(root) && existsSync(f) && !statSync(f).isDirectory()) {
          rsp.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' })
          return createReadStream(f).pipe(rsp)
        }
      }
      rsp.writeHead(404); rsp.end()
    })
    server.listen(0, '127.0.0.1', () => res({ server, base: `http://127.0.0.1:${server.address().port}` }))
  })
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.wait = new Map(); this.handlers = []; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && this.wait.has(m.id)) { const [ok, no] = this.wait.get(m.id); this.wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result) } else for (const h of this.handlers) h(m) } }
  send(method, params = {}) { const id = ++this.id; return new Promise((ok, no) => { this.wait.set(id, [ok, no]); this.ws.send(JSON.stringify({ id, method, params })) }) }
  async eval(expr) { const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value }
}

export async function waitFor(fn, what, ms = 30000) {
  const end = Date.now() + ms
  for (;;) { try { const v = await fn(); if (v) return v } catch {} if (Date.now() > end) throw new Error('timed out waiting for ' + what); await new Promise((r) => setTimeout(r, 100)) }
}

export async function launch() {
  const bin = findChrome(); if (!bin) throw new Error('no Chrome found (set CHROME)')
  const profile = mkdtempSync(path.join(os.tmpdir(), 'nye-chrome-'))
  const port = 9300 + Math.floor(Math.random() * 600)
  const proc = spawn(bin, ['--headless', '--hide-scrollbars', '--no-first-run', '--use-mock-keychain', '--password-store=basic', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' })
  const close = () => { try { proc.kill() } catch {} try { rmSync(profile, { recursive: true, force: true }) } catch {} }
  try {
    const targets = await waitFor(() => fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()), 'Chrome')
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
    const cdp = new CDP(ws); await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
    return { cdp, close }
  } catch (e) { close(); throw e }
}
