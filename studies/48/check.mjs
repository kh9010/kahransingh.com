#!/usr/bin/env node
// Study 48 check: today's home with the facets as doors and the card's cue (?v=new, the default) against today's home as it is (?v=live),
// at 1440x900 (a mouse), 390x844 and 844x390 (a finger):
//   doors   every facet of his work, tapped once from rest, crosses at once to exactly its plan's pair, and nothing of a piece is on the page,
//           at the tap or through the crossing (no piece element, no card, no text beyond the home's own)
//   hold    a tap is told from a hold by its events' own times: a page held up between the press and the release still crosses (desk)
//   drag    a finger dragged up from a door facet moves the page; nothing crosses, nothing opens (phones)
//   cards   an idea (Context) and the chain still open the card on a phone, the panel and the chain on a desk, as on live
//   cue     while words lie below the room the card's point is a lit facet with a 44px button; each press turns one whole-line screenful,
//           and at the end the cue is gone; with nothing below, no cue
//   lift    as a card with more opens, its words lift once and settle back at the start; one lift per opening; none under reduced motion
//   rest    at rest new is live, pixel for pixel, at all three sizes
//   words   no instruction text on the page; every dial is read; no system name
// Run: node studies/48/check.mjs   (GROUPS=static,rest,doors,hold,drag,cards,reduce · SIZES=desk,phone,low · LIMIT=n doors per size · SHOTS=dir
//      MUTATE=<name> to see one check go red · QUIET=1). Screenshots go to $SHOTS (default a temp folder).
import { spawn } from 'node:child_process'
import { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync, statSync, createReadStream, rmSync, mkdtempSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..')
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 's48-shots'); mkdirSync(SHOTS, { recursive: true })
const GROUPS = new Set((process.env.GROUPS || 'static,rest,doors,hold,drag,cards,reduce').split(','))
const SIZES = new Set((process.env.SIZES || 'desk,phone,low').split(',')), LIMIT = +(process.env.LIMIT || 1e9)
let failures = 0, oks = 0
const check = (ok, label, detail) => { if (ok) { oks++; if (!process.env.QUIET) console.log('ok   ' + label) } else { failures++; console.log('FAIL ' + label + (detail ? ' — ' + detail : '')) } }
const read = f => readFileSync(path.join(ROOT, f), 'utf8')
const BANNED = /day[\s-]?flow|raw\.db/i

/* ---------- MUTATE: each changes only the served bytes of the study, never a file; each is meant to turn one check red ---------- */
const MUT = process.env.MUTATE || '', SJ = '/studies/48/stone.js'
const MUTS = {
  dwait: [SJ, s => s.replace("const nextStep = (w, i) => { const p = planOf(w)[i]; return p ? p.steps[p.steps.length - 1] : null }", "const nextStep = (w, i) => { const p = planOf(w)[i]; return p ? (p.steps.length > 1 ? { t: 'say', big: '' } : p.steps[0]) : null }")], // a door's first tap only answers
  dwrong: [SJ, s => s.replace("const nextStep = (w, i) => { const p = planOf(w)[i]; return p ? p.steps[p.steps.length - 1] : null }", "const nextStep = (w, i) => { const P = planOf(w), p = P.find((q, k) => k > i && q && q.to) || P.find(q => q && q.to); return p ? p.steps[p.steps.length - 1] : null }")], // it crosses to another facet's pair
  dpiece: [SJ, s => s.replace("else if (pl) { const st = nextStep(cur, ci); to = pairTo(st.to);", "else if (pl) { const st = nextStep(cur, ci); document.body.append(Object.assign(document.createElement('p'), { textContent: st.to.poem })); to = pairTo(st.to);")], // its piece's words on the page
  dhold: [SJ, s => s.replace("if (!away && up - p.down < num('press-tap-ms', 260))", "if (!away && performance.now() - p.t0 < num('press-tap-ms', 260))")], // a tap told by when its handler ran
  dragx: [SJ, s => s.replace("app.addEventListener('pointercancel', () => { pressAt = null; if (pressWait) { clearTimeout(pressWait); pressWait = 0; return } pressUp(true) })", "app.addEventListener('pointercancel', e => { const a = pressAt; pressAt = null; if (pressWait) { clearTimeout(pressWait); pressWait = 0; if (a) pressGo = pressStart(a, e.timeStamp) } pressUp(false, e.timeStamp) })")], // a drag the browser took is a tap
  cnone: [SJ, s => s.replace("if (!more) return hideBtn() //", "if (true) return hideBtn() //")], // the point never a facet
  cend: [SJ, s => s.replace("const below = Math.max(0, last - el.scrollTop - el.clientHeight), more = below > 1", "const below = Math.max(0, last - el.scrollTop - el.clientHeight), more = true")], // the cue left at the end
  cpage: [SJ, s => s.replace("let top = Math.floor(next[0])", "let top = Math.floor(next[0]) + 9")], // a press lands mid-line
  csmall: ['/studies/48/stone.css', s => s.replace('#card .card-more { position: absolute; z-index: 3; width: 44px; height: 44px;', '#card .card-more { position: absolute; z-index: 3; width: 26px; height: 26px;')],
  lnone: [SJ, s => s.replace("if (reduce() || !CARD.open || !CARD.el || !CARD.cue || CARD.cue.lift) return", "if (true) return")], // never lifts
  lreduce: [SJ, s => s.replace("if (reduce() || !CARD.open || !CARD.el || !CARD.cue || CARD.cue.lift) return", "if (!CARD.open || !CARD.el || !CARD.cue || CARD.cue.lift) return")], // lifts under reduced motion
  ccard: [SJ, s => s.replace("if (p.kind === 'idea') { pulse(i, .8, 500);", "if (p.kind === 'idea') { return; pulse(i, .8, 500);")], // an idea's facet no longer opens
  rest: ['/studies/48/defaults.json', s => s.replace('"seam-px": "2.2"', '"seam-px": "2.6"')], // at rest it is not live
}
if (MUT && !MUTS[MUT]) { console.error('unknown MUTATE ' + MUT + '; one of ' + Object.keys(MUTS).join(' ')); process.exit(2) }
let mutHit = false
const serve = (u, s) => { if (MUT && MUTS[MUT][0] === u) { const t = MUTS[MUT][1](s); if (t !== s) mutHit = true; return t } return s }

/* ---------- static ---------- */
const page = read('studies/48/index.html'), stone = read('studies/48/stone.js'), css = read('studies/48/stone.css'), defaults = JSON.parse(read('studies/48/defaults.json'))
if (GROUPS.has('static')) {
  const body = /<body>([\s\S]*?)<noscript>/.exec(page)[1].replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const home = /<body>([\s\S]*?)<noscript>/.exec(read('index.html'))[1].replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  check(body === home, 'no instruction text: the page\'s own words are the live home\'s, and nothing more', body)
  const src = page + '\n' + stone + '\n' + css, unread = Object.keys(defaults).filter(k => !new RegExp(`['"\`]${k}['"\`]`).test(src) && !src.includes(`var(--${k}`))
  const live = JSON.parse(read('v4/defaults.json')), drift = Object.keys(live).filter(k => k in defaults && defaults[k] !== live[k]), gone = Object.keys(live).filter(k => !(k in defaults)), added = Object.keys(defaults).filter(k => !(k in live))
  check(!unread.length, `every dial is read (${Object.keys(defaults).length})`, unread.join(', '))
  check(!drift.length && gone.sort().join() === 'align-zoom,card-piece-px,glimpse-alpha,text-min-px,win-hold-ms' && added.every(k => k.startsWith('cue-')), `the live home's dials at their live values, less the pieces' five, plus ${added.length} cue- dials`, JSON.stringify({ drift, gone, added }))
  check(!/\b(backEl|pieceEl|showWin|hideWin|glimpse\(|deepen\(|depthOf)\b/.test(stone.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), 'nothing of the pieces is left in the study\'s script')
  check(!BANNED.test(page.replace(/<!--[\s\S]*?-->/g, '')) && !BANNED.test(stone.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), 'no system name in the study\'s served page or script')
}

/* ---------- PNG, decoded here (Chrome's screenshots: 8-bit RGB or RGBA, not interlaced) ---------- */
function png(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = []
  while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len)
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; if (d[8] !== 8 || d[12] !== 0) throw new Error('png: only 8-bit, not interlaced') } else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break; p += 12 + len }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0; if (!bpp) throw new Error('png: colour type ' + ct)
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(w * h * 4)
  let prev = Buffer.alloc(stride)
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)))
    for (let x = 0; x < stride; x++) { const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0
      line[x] = (line[x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (() => { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c })() : 0)) & 255 }
    for (let x = 0; x < w; x++) { out[(y * w + x) * 4] = line[x * bpp]; out[(y * w + x) * 4 + 1] = line[x * bpp + 1]; out[(y * w + x) * 4 + 2] = line[x * bpp + 2]; out[(y * w + x) * 4 + 3] = bpp === 4 ? line[x * bpp + 3] : 255 }
    prev = line }
  return { w, h, d: out } }
function diff(A, B) { let n = 0, max = 0, first = null
  for (let k = 0; k < A.d.length; k += 4) { const m = Math.max(Math.abs(A.d[k] - B.d[k]), Math.abs(A.d[k + 1] - B.d[k + 1]), Math.abs(A.d[k + 2] - B.d[k + 2])); if (m > 2) { n++; if (!first) first = [(k / 4) % A.w, Math.floor(k / 4 / A.w)] } if (m > max) max = m }
  return { n, max, first } }

/* ---------- in Chrome (the repo's headless shell, under ~/.cache/puppeteer; never `playwright install`) ---------- */
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function waitFor(fn, label, tries = 200, every = 100) { for (let i = 0; i < tries; i++) { try { const v = await fn(); if (v) return v } catch {} await sleep(every) } throw new Error('timed out waiting for ' + label) }
function findShell() { if (process.env.CHROME) return process.env.CHROME; const base = path.join(os.homedir(), '.cache/puppeteer/chrome-headless-shell'); if (!existsSync(base)) return null
  for (const v of readdirSync(base).sort().reverse()) { const p = path.join(base, v, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'); if (existsSync(p)) return p } return null }
class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.on = () => {}
    ws.onmessage = m => { const msg = JSON.parse(m.data); if (msg.id) { const p = this.pending.get(msg.id); this.pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result) } else this.on(msg) } }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })) }) }
  async eval(expression) { const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error('page threw: ' + (r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails))); return r.result.value } }

const shell = findShell()
if (!shell) { console.error('no chrome-headless-shell under ~/.cache/puppeteer'); process.exit(2) }
const HTTP = await freePort(), CDPP = await freePort(), PROFILE = mkdtempSync(path.join(os.tmpdir(), 's48-'))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain' }
const server = http.createServer((req, res) => { const u0 = decodeURIComponent(new URL(req.url, 'http://x').pathname), u = u0.endsWith('/') ? u0 + 'index.html' : u0
  const f = path.join(ROOT, u)
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[path.extname(u).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' })
  if (/^\/studies\/48\//.test(u) && /\.(html|js|json|css)$/.test(u)) return res.end(serve(u, readFileSync(f, 'utf8')))
  createReadStream(f).pipe(res) }).listen(HTTP, '127.0.0.1')
const chrome = spawn(shell, ['--headless', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--hide-scrollbars', `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${CDPP}`, 'about:blank'], { stdio: 'ignore' })
const cleanup = () => { try { chrome.kill() } catch {} try { server.close() } catch {} try { rmSync(PROFILE, { recursive: true, force: true }) } catch {} }
process.on('exit', cleanup); process.on('SIGINT', () => process.exit(130))
const BASE = `http://127.0.0.1:${HTTP}`, errors = []
let loads = 0, doorsN = 0, pages = 0, unreachable = 0

// the clock and the sky pinned, so a run is the same day each time (the pick follows both)
const PIN = Date.UTC(2026, 10, 10, 1, 40)
const SKY = { timezone: 'America/New_York', current: { cloud_cover: 40, wind_speed_10m: 14, precipitation: 0, rain: 0, showers: 0, snowfall: 0, temperature_2m: 11, is_day: 0, weather_code: 2 }, daily: { sunrise: ['2026-11-09T06:36'], sunset: ['2026-11-09T16:43'] } }
const SIZE = { desk: [1440, 900, false], phone: [390, 844, true], low: [844, 390, true] }

try {
  const targets = await waitFor(() => fetch(`http://127.0.0.1:${CDPP}/json`).then(r => r.json()), 'devtools')
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  const cdp = new CDP(ws)
  const base = msg => {
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text)
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map(a => a.value ?? a.description).join(' ')) }
  cdp.on = msg => { if (msg.method === 'Fetch.requestPaused') cdp.send('Fetch.fulfillRequest', { requestId: msg.params.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }, { name: 'access-control-allow-origin', value: '*' }], body: Buffer.from(JSON.stringify(SKY)).toString('base64') }).catch(() => {}); else base(msg) }
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable')
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'America/New_York' })
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const R = Date, real0 = R.now(), pin = ${PIN}; const now = () => pin + (R.now() - real0)
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(now()) } static now() { return now() } }; globalThis.Date = D; try { sessionStorage.clear() } catch {}
    window.__T = []; document.addEventListener('home:track', e => window.__T.push(JSON.parse(JSON.stringify(e.detail)))) })()` })
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*api.open-meteo.com*' }] })

  let VP
  const view = async ([w, h, mobile], reduce = false) => { VP = { w, h, mobile }
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 })
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] }) }
  const study = (v = 'new', q = '') => `/studies/48/index.html?v=${v}${q}`
  const open = async (url, still = true) => { loads++; await cdp.send('Page.navigate', { url: BASE + url })
    await waitFor(() => cdp.eval(`document.body.dataset.ready === 'yes' && document.fonts.status === 'loaded' && !!window.HOME && !!HOME.world && HOME.at === '${/[?&]w=/.test(url) ? 'world' : 'stone'}' && HOME.dealt`), 'page ' + url, 300)
    if (still) await cdp.eval('HOME.still = true')
    if (!VP.mobile) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: VP.w - 2, y: VP.h - 2 }) // the pointer parked off the stone
    await sleep(900) }
  const shotBuf = async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')
  const shot = async name => { const b = await shotBuf(); writeFileSync(path.join(SHOTS, name), b); return b }
  const tap = async ([x, y]) => {
    if (VP.mobile) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(40); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
    else { await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await sleep(40); await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }) }
    await sleep(120) }
  const KEYS = { Escape: 27, Enter: 13, Tab: 9, PageDown: 34 }
  const key = async (k, mods = 0) => { const text = k === 'Enter' ? '\r' : undefined
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: KEYS[k] || 0, modifiers: mods, text }); await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: KEYS[k] || 0, modifiers: mods }); await sleep(80) }
  const card = () => cdp.eval('HOME.card')
  const settle = async (label, isOpen = true) => waitFor(async () => { const c = await card(); return isOpen ? c.open && c.phase === 'open' : !c.open && c.phase === null && !c.on }, label + (isOpen ? ' to open' : ' to close'), 120)
  const liftDone = () => waitFor(async () => { const c = await card(); return !c.cue || !c.cue.lift || c.cue.lift.done }, 'the lift to end', 60)
  const quiet = async () => { let last = null; for (let i = 0; i < 40; i++) { const t = await cdp.eval(`HOME.card.scroll ? HOME.card.scroll.top : -1`); if (t === last) return t; last = t; await sleep(90) } return last }
  const scroller = `document.querySelector('.card-slot > *')`
  const rest = async () => { await waitFor(() => cdp.eval(`HOME.phase === 'resolved' || HOME.phase === 'none'`), 'the line resolved', 80)
    await cdp.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()')
    await cdp.eval(`HOME.lamp(innerWidth * .7, innerHeight * .2)`); await sleep(1300); await cdp.eval('HOME.ground()'); await sleep(250); return png(await shotBuf()) }

  /* ---------- rest: new at rest is live, pixel for pixel ---------- */
  if (GROUPS.has('rest')) for (const id of ['desk', 'phone', 'low']) { if (!SIZES.has(id)) continue
    await view(SIZE[id], true); await open(study('live')); const L = await rest(); writeFileSync(path.join(SHOTS, `rest-live-${id}.png`), await shotBuf())
    await open(study('new')); const S = await rest(); writeFileSync(path.join(SHOTS, `rest-new-${id}.png`), await shotBuf())
    const d = diff(L, S); check(d.n <= 40, `rest ${id}: at rest new is live, pixel for pixel`, `${d.n} pixels differ (max ${d.max}), first at ${d.first}`) }

  /* ---------- doors: every facet of his work crosses on its first tap to exactly its pair, nothing of the piece shown ---------- */
  const PIECE = `(() => { const KNOWN = '#read, #mat, #cap, #year, .vs, #why, #tools, #keys, #idea, #working, .under, noscript, script, style', out = [], on = !!document.querySelector('#card.on')
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = tw.nextNode());) { if (!n.data.trim()) continue; const p = n.parentElement; if (p.closest(KNOWN) || (!on && p.closest('#card'))) continue; out.push(n.data.trim().slice(0, 40)) }
    const c = HOME.card; return { foreign: out, card: !!(c.open || c.kind || on), el: !!document.querySelector('#piece, #back'), at: HOME.at, busy: HOME.busy, expect: HOME.expect, key: HOME.world && HOME.world.key } })()`
  async function doorsHold(id) {
    await open(study()); const plans = await cdp.eval('HOME.plans'), ids = plans.map((p, i) => p && p.to ? i : -1).filter(i => i >= 0).slice(0, LIMIT), wrong = [], shown = [], lands = [], dead = []; let shotDone = false
    for (const i of ids) { const want = plans[i].to; await open(study())
      const pt = await cdp.eval(`HOME.tapPoint(${i})`); if (!pt) { dead.push(i); unreachable++; continue } // wholly under door lines' rows: a touch there is the door's (v4, a fact of the stone)
      const from = await cdp.eval('HOME.world.key'), t0 = Date.now(); await tap(pt); doorsN++
      let first = null, last = null, bad = null
      while (Date.now() - t0 < 25000) { const s = await cdp.eval(PIECE); last = s
        if (!bad && (s.foreign.length || s.card || s.el)) bad = s
        if (!first && s.busy) first = { ...s, ms: Date.now() - t0 }
        if (first && !shotDone && Date.now() - t0 > first.ms + 700) { shotDone = true; await shot(`door-${id}-mid.png`) }
        if (!s.busy && s.at === 'world' && s.key !== from) break
        if (!first && Date.now() - t0 > 1500) break
        await sleep(40) }
      if (!first || first.expect !== want || first.ms > 1200) wrong.push(`#${i}: ${first ? 'crossed toward ' + first.expect + ' after ' + first.ms + 'ms' : 'did not cross'}, its pair ${want}`)
      else if (!last || last.key !== want) lands.push(`#${i}: ${last && last.busy ? 'still crossing after 25s' : 'came to rest on ' + (last && last.key + ' (' + last.at + ')')}, its pair ${want}`)
      if (bad) shown.push(`#${i}: ${bad.el ? 'a piece element' : bad.card ? 'a card' : 'text “' + bad.foreign[0] + '”'}`) }
    const n = ids.length - dead.length
    check(n > 0 && !wrong.length && !lands.length, `doors ${id}: each of ${n} facets of his work a finger can reach${dead.length ? ` (${dead.length} more lie under door lines' rows)` : ''}, tapped once from rest, crosses at once to exactly its plan's pair`, [...wrong, ...lands].slice(0, 4).join(' | '))
    check(n > 0 && !shown.length, `doors ${id}: and nothing of its piece is on the page, at the tap or through the crossing (no piece, no card, no text beyond the home's own)`, shown.slice(0, 4).join(' | '))
    // and from a world: the same door, by facetTap's crossing (desk only; the phones take it from home)
    if (id === 'desk') { const w0 = plans[ids[0]].to; await open(study('new', '&w=' + encodeURIComponent(w0))); await waitFor(() => cdp.eval('HOME.world.arrived'), 'arrival', 200); await sleep(600)
      const P = await cdp.eval('HOME.plans'), j = P.findIndex(p => p && p.to), pt = j >= 0 && await cdp.eval(`HOME.tapPoint(${j})`)
      if (pt) { const from = await cdp.eval('HOME.world.key'); await tap(pt); const s = await waitFor(async () => { const s = await cdp.eval(PIECE); return !s.busy && s.key !== from && s.at === 'world' ? s : null }, 'the crossing from a world', 250).catch(() => null)
        check(!!s && s.key === P[j].to, `doors desk, from a world: a facet of his work crosses on its first tap to its pair (${P[j].to})`, JSON.stringify(s)) } } }
  if (GROUPS.has('doors')) for (const id of ['desk', 'phone', 'low']) { if (!SIZES.has(id)) continue; await view(SIZE[id]); await doorsHold(id) }

  /* ---------- hold: the page held up between the press and the release; the events' own times still say tap ---------- */
  if (GROUPS.has('hold') && SIZES.has('desk')) { await view(SIZE.desk); await open(study())
    const plans = await cdp.eval('HOME.plans'), i = plans.findIndex(p => p && p.to), pt = await cdp.eval(`HOME.tapPoint(${i})`), want = plans[i].to, from = await cdp.eval('HOME.world.key')
    await cdp.eval(`addEventListener('pointerdown', () => setTimeout(() => { const t = performance.now(); while (performance.now() - t < 700); }, 0), { once: true }); true`) // after the press, a world being made holds the page 700ms
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt[0], y: pt[1] }); await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt[0], y: pt[1], button: 'left', buttons: 1, clickCount: 1 })
    await sleep(40); await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt[0], y: pt[1], button: 'left', buttons: 0, clickCount: 1 })
    const s = await waitFor(async () => { const s = await cdp.eval(PIECE); return !s.busy && (s.at === 'world' || s.at === 'stone') && (s.key !== from || s.at === 'stone') ? s : null }, 'the tap to land or come back', 250).catch(() => null)
    check(!!s && s.at === 'world' && s.key === want, `hold desk: a 40ms tap with the page held 700ms between its press and release still crosses to its pair (told by the events' own times)`, JSON.stringify(s)) }

  /* ---------- drag: a finger dragged up from a door facet moves the page and never crosses ---------- */
  if (GROUPS.has('drag')) for (const id of ['phone', 'low']) { if (!SIZES.has(id)) continue
    await view(SIZE[id]); await open(study()); const plans = await cdp.eval('HOME.plans'), ids = plans.map((p, i) => p && p.to ? i : -1).filter(i => i >= 0)
    let i = -1, pt = null; for (const k of ids) { const p = await cdp.eval(`HOME.tapPoint(${k})`); if (p && p[1] > 120) { i = k; pt = p; break } }
    if (!pt) { check(false, `drag ${id}: a door facet a finger can reach, low enough to drag up from`); continue }
    for (const rests of [0, 400]) { await open(study())
      const d0 = await cdp.eval(`({ seq: HOME.seq, key: HOME.world.key, y: scrollY })`), far = Math.min(200, pt[1] - 20)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt[0], y: pt[1] }] }); if (rests) await sleep(rests)
      for (let k = 1; k <= 10; k++) { await sleep(14); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt[0], y: pt[1] - far * k / 10 }] }) }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(3000)
      const d1 = await cdp.eval(`({ y: Math.round(scrollY), at: HOME.at, seq: HOME.seq, key: HOME.world.key, busy: HOME.busy, card: HOME.card.open, verses: document.querySelectorAll('.verse').length })`)
      check(d1.y > far / 3 && d1.at === 'stone' && d1.key === d0.key && !d1.busy && !d1.card && d1.verses === 1, `drag ${id}: a finger ${rests ? `that rests ${rests}ms on` : 'put on'} door facet #${i} and dragged ${Math.round(far)}px up moves the page (${d1.y}px); nothing crosses, nothing opens`, JSON.stringify({ d0, d1 }))
      await cdp.eval('scrollTo(0, 0)'); await sleep(250) } }

  /* ---------- cards: ideas and the chain still open; the cue and the lift on a phone ---------- */
  async function wholeLines() { return cdp.eval(`(() => { const e = ${scroller}, top = e.getBoundingClientRect().top, st = e.scrollTop, room = e.clientHeight, L = []
    const walk = n => { if (n.nodeType === 3 && n.textContent.trim()) { const r = document.createRange(); r.selectNodeContents(n); for (const q of r.getClientRects()) if (q.height) L.push([q.top - top + st, q.bottom - top + st]) } else n.childNodes.forEach(walk) }
    walk(e); const vis = L.filter(([t, b]) => b > st + .5 && t < st + room - .5), last = L.reduce((m, [, b]) => Math.max(m, b), 0)
    return { st, room, more: last - st - room > 1, sliced: vis.filter(([t, b]) => t < st - 1 || b > st + room + 1).length, first: vis.length ? Math.min(...vis.map(([t]) => t)) : null, firstUnseen: (L.filter(([t, b]) => b > st + room + .5).sort((a, b) => a[0] - b[0])[0] || [null])[0] } })()`) }
  const cueNow = () => cdp.eval(`(() => { const g = document.querySelector('#card g.cue'), b = document.querySelector('#card .card-more'); if (!b) return { drawn: g ? g.childElementCount : 0, btn: false }; const r = b.getBoundingClientRect(); return { drawn: g ? g.childElementCount : 0, btn: !b.hidden && r.width > 0, w: r.width, h: r.height, label: b.getAttribute('aria-label'), words: b.textContent.trim() } })()`)
  async function opener(kind, k) {
    if (kind === 'idea') { const x = await cdp.eval(`HOME.tapIdea(${k})`); return x.pt }
    return cdp.eval(`(() => { const r = document.querySelector('#where').getBoundingClientRect(); return [r.left + Math.min(60, r.width / 2), r.top + r.height / 2] })()`) }
  async function cardHold(id, v, reduce) {
    await view(SIZE[id], reduce); await open(study(v)); await cdp.eval('HOME.whyReady().then(() => HOME.hereFor()).then(() => true)'); await sleep(300)
    const names = await cdp.eval('HOME.ideas.map(I => I.name)'), kinds = [...names.map((n, k) => ['idea', k, n]), ['chain', 0, 'the chain']]
    let lifted = 0, withMore = 0
    for (const [kind, k, name] of kinds) { const label = `cards ${id}${reduce ? ' reduced motion' : ''} ${v === 'live' ? 'live ' : ''}${name}`, lifts0 = await cdp.eval('HOME.cueLifts || 0')
      await tap(await opener(kind, k))
      if (!SIZE[id][2]) { // a desk: no card, the panel or the chain as on live
        const o = await waitFor(() => cdp.eval(kind === 'idea' ? `document.querySelector('#tools').classList.contains('on') && !document.querySelector('#card.on')` : `document.body.classList.contains('why') && !document.querySelector('#card.on')`), label, 60).catch(() => false)
        check(!!o, `${label}: opens ${kind === 'idea' ? 'its panel' : 'the chain'} as on live, no card`); await key('Escape'); await sleep(600); continue }
      const ok = await settle(label).then(() => true).catch(() => false); check(ok, `${label}: opens as the card`); if (!ok) continue
      if (kind === 'chain') await sleep(3200)
      await liftDone(); const c = await card(), lift = c.cue && c.cue.lift
      await cdp.eval('HOME.cardResnap && HOME.cardResnap()'); await sleep(200); const w0 = await wholeLines(), q0 = await cueNow(), lifts1 = await cdp.eval('HOME.cueLifts || 0')
      if (w0.more) withMore++; if (lift) lifted++
      if (v === 'live') { check(!q0.drawn && !q0.btn, `${label}: live has no cue`); await key('Escape'); await settle(label, false); continue }
      if (reduce) check(!lift && lifts1 === lifts0, `${label}: under reduced motion the words do not lift`, JSON.stringify(lift))
      else check(w0.more ? !!lift && lift.peak >= 8 && lift.done === true && c.scroll.top === 0 && lifts1 - lifts0 === 1 : !lift && lifts1 === lifts0, `${label}: ${w0.more ? `its words lifted once as it opened (by ${lift && lift.peak}px) and settled back at the start; a re-measure lifts nothing` : 'everything is in view: no lift'}`, JSON.stringify({ more: w0.more, lift, top: c.scroll.top, lifts: lifts1 - lifts0 }))
      check(w0.more ? q0.drawn > 0 && q0.btn && q0.w >= 44 && q0.h >= 44 && !!q0.label && !q0.words : !q0.drawn && !q0.btn, `${label}: ${w0.more ? `words lie below: its point is a lit facet, a ${q0.w}x${q0.h}px button without words` : 'everything is in view: no cue'}`, JSON.stringify(q0))
      if (w0.more && !reduce) { if (k === 0 || kind === 'chain') await shot(`card-${id}-${kind}-${k}.png`)
        let n = 0, bad = ''; for (; n < 30; n++) { const a = await wholeLines(); if (!a.more) break; pages++
          const b = await cdp.eval(`(() => { const r = document.querySelector('#card .card-more').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`); await tap(b); await sleep(150); await quiet()
          const z = await wholeLines(); if (z.st <= a.st + 1) { bad = `page ${n + 1} did not move`; break } if (z.sliced) { bad = `page ${n + 1}: ${z.sliced} line(s) sliced`; break }
          if (a.firstUnseen != null && Math.abs(z.first - a.firstUnseen) > 1.5) { bad = `page ${n + 1}: the top ${z.first} is not the first line unseen before, ${a.firstUnseen} (${JSON.stringify({ a, z, max: await cdp.eval(`(() => { const e = ${scroller}; return [e.scrollHeight, e.clientHeight, e.style.paddingBottom] })()`) })})`; break } }
        const qe = await cueNow(), we = await wholeLines()
        check(!bad && n > 0 && !we.more && !qe.drawn && !qe.btn, `${label}: each touch on it turns one whole-line screenful (${n}), and at the end the cue is gone`, bad || JSON.stringify({ n, more: we.more, cue: qe }))
        if (k === 0 || kind === 'chain') await shot(`card-${id}-${kind}-${k}-end.png`) }
      await key('Escape'); await settle(label, false) }
    if (v === 'new' && !reduce && SIZE[id][2]) check(lifted === withMore, `cards ${id}: ${lifted} lifts for ${withMore} cards with more, of ${kinds.length}`) }
  if (GROUPS.has('cards')) for (const id of ['phone', 'low', 'desk']) { if (!SIZES.has(id)) continue; await cardHold(id, 'new', false); if (id === 'phone') await cardHold(id, 'live', false) }
  if (GROUPS.has('reduce')) for (const id of ['phone', 'low']) { if (!SIZES.has(id)) continue; await cardHold(id, 'new', true) }

  check(!errors.length, 'no page errors', errors.slice(0, 3).join(' | '))
} catch (e) { failures++; console.log('FAIL ' + (e && e.stack || e)); if (errors.length) console.log('page errors: ' + errors.slice(0, 4).join(' | ')) }

if (MUT && !mutHit) { console.log(`FAIL MUTATE=${MUT} changed nothing it was meant to`); failures++ }
const line = `${oks} checks at ${[...SIZES].join(', ')}; ${loads} loads, ${doorsN} door facets tapped once${unreachable ? ` (${unreachable} under door lines' rows)` : ''}, ${pages} pages turned; screenshots in ${SHOTS}`
console.log(failures ? `FAIL study 48: ${failures} failing, ${line}` : `PASS study 48: ${line}`)
cleanup(); process.exit(failures ? 1 : 0)
