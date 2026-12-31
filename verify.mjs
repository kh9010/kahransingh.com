#!/usr/bin/env node
// verify.mjs — the checks that pin this site's rulings, one PASS line each.
// The expected block lives in HANDOFF.md under Verification.
//
// Run: node verify.mjs            (exits 1 on the first FAIL, naming it)
// Needs python3 and, for the home-page ruling, Chrome for Testing's headless
// shell under ~/.cache/puppeteer (tools/test_photo_stays.mjs says how).

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TOOLS = path.join(ROOT, "tools");

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout || "") + (r.stderr || "") };
}

// ONLY=<words> runs just the checks whose name contains them (for watching one check go red);
// a full pass is always `node verify.mjs` with no ONLY.
const ONLY = process.env.ONLY || "";
function checkNow(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  let msg;
  try { msg = fn(); } catch (e) { console.log(`FAIL ${name}: ${e.message}`); process.exit(1); }
  console.log(`PASS ${name}: ${msg}`);
}

function unittest(mod) {
  const r = run("python3", ["-m", "unittest", mod], TOOLS);
  const ran = /Ran (\d+) tests?/.exec(r.out);
  if (!r.ok || !ran) throw new Error(r.out.trim().split("\n").slice(-6).join(" | "));
  return `${ran[1]} tests`;
}

checkNow("daily pick follows the weather, then the archive, then the date hash", () => unittest("test_daily_pick"));
checkNow("place feed", () => unittest("test_place_feed"));
checkNow("adding photographs", () => unittest("test_add_photos"));
checkNow("About and Photos entry points", () => unittest("test_about_photos"));
checkNow("Lately feed layer", () => unittest("test_lately_feed"));

checkNow("pick.js agrees with daily_pick.py", () => {
  const r = run("node", ["tools/test_pick_js.mjs"], ROOT);
  if (!r.ok) throw new Error(r.out.trim().split("\n").slice(-6).join(" | "));
  return r.out.trim().split("\n").pop();
});

checkNow("the photography walk goes on under a resting pointer and holds under a moving one", () => {
  const r = run("node", ["tools/test_photo_autoscroll.mjs"], ROOT);
  const oks = (r.out.match(/^ok /gm) || []).length;
  if (!r.ok) throw new Error(r.out.trim().split("\n").filter((l) => l.startsWith("FAIL")).join(" | ") || r.out.trim());
  return `${oks} checks at 1200x800`;
});

checkNow("the photograph never re-crops when the poem comes forward", () => {
  const r = run("node", ["tools/test_photo_stays.mjs"], ROOT);
  const oks = (r.out.match(/^ok /gm) || []).length;
  if (!r.ok) throw new Error(r.out.trim().split("\n").filter((l) => l.startsWith("FAIL")).join(" | ") || r.out.trim());
  return `${oks} checks at 1200x800`;
});

checkNow("no picture is ever stretched, on any of six screens", () => {
  const r = run("node", ["tools/test_photo_aspect.mjs"], ROOT);
  const oks = (r.out.match(/^ok /gm) || []).length;
  if (!r.ok) throw new Error(r.out.trim().split("\n").filter((l) => l.startsWith("FAIL")).join(" | ") || r.out.trim());
  return `${oks} page-and-screen checks; ` + r.out.trim().split("\n").pop();
});

// ── studies rail checks (this branch): run after the site checks above, in one async pass ──
// Starts its own study server on a free port with a throwaway picks file, drives headless Chrome over the DevTools protocol.
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const S = p => path.join(ROOT, 'studies', p)
const read = p => fs.readFileSync(p, 'utf8')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const checks = []
const check = (name, fn) => checks.push([name, fn])
// the study 01 clips are gitignored third-party media that live on one machine; where they are absent, say so and go on
const NO_MEDIA = !fs.existsSync(S('01/media')) && 'studies/01/media is not on this machine (it lives in the MacBook worktree)'
const skipIf = (why, name, fn) => checks.push([name, fn, why])

const NOINDEX = /<meta name="robots" content="noindex, nofollow">/

check('studies are noindexed', () => {
  const pages = ['index.html', '01/index.html', '01/live.html', '02/live.html', '02/index.html']
  for (const p of pages) assert.match(read(S(p)), NOINDEX, `studies/${p} must carry the noindex meta`)
  assert.doesNotMatch(read(path.join(ROOT, 'robots.txt')), /Disallow:\s*\/studies/, 'no robots Disallow for studies: it hides the noindex')
  return `${pages.length} pages carry noindex, nofollow; robots.txt leaves them crawlable so the tag is read`
})

check('the rail matches the studies', () => {
  const dirs = fs.readdirSync(S('')).filter(d => /^\d\d$/.test(d)).sort()
  const rail = [...read(S('index.html')).matchAll(/<a href="(\d\d)\/"[^>]*data-n="(\d\d)"/g)].map(m => m[1])
  assert.deepEqual(rail, dirs.slice().reverse(), 'rail entries, newest first, must equal the numbered study folders')
  dirs.forEach((d, i) => { assert.equal(d, String(i + 1).padStart(2, '0'), 'studies are numbered 01..N'); assert(fs.existsSync(S(d + '/index.html')), d + ' must open') })
  assert.match(read(S('index.html')), new RegExp(`<iframe[^>]*src="${dirs.at(-1)}/"`), 'the rail opens on the newest study')
  assert.match(read(S('index.html')), new RegExp(`href="${dirs.at(-1)}/"[^>]*aria-current`), 'the newest entry is current')
  return `${dirs.length} study listed, opens on ${dirs.at(-1)}`
})

check('study 03: the board holds every keep in his words, four directions, all noindexed and on the rail', () => {
  const pages = ['index.html', 'a.html', 'b.html', 'c.html', 'd.html']
  for (const p of pages) assert.match(read(S('03/' + p)), NOINDEX, `studies/03/${p} must carry the noindex meta`)
  assert.match(read(S('index.html')), /<a href="03\/"[^>]*data-n="03"/, '03 is on the rail')
  const board = read(S('03/index.html')), esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  let n = 0
  for (const s of ['01', '02']) for (const [id, p] of Object.entries(JSON.parse(read(S(s + '/picks.json'))))) {
    if (p.v !== 'keep') continue; n++
    assert.match(board, new RegExp(`data-id="${id}"`), `kept ${id} (study ${s}) is on the board`)
    if (p.note) assert(board.includes(esc(p.note)), `kept ${id}: his note, verbatim, is on the board`)
  }
  for (const d of 'abcd') assert.match(board, new RegExp(`href="${d}.html"`), `the board links direction ${d}`)
  return `${n} keeps on the board with their notes verbatim; 4 directions linked; ${pages.length} pages noindexed`
})

check('no instruction text', () => {
  const html = read(S('01/index.html'))
  assert.doesNotMatch(html, /<p[\s>]/, 'no <p> in the study')
  const body = html.split('<body>')[1].split('<script>')[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const words = body.split(' ').filter(Boolean)
  assert(words.length < 40, 'the study chrome is labels only: ' + words.length + ' words')
  return `0 <p>; ${words.length} words of chrome, all labels`
})

const pile = JSON.parse(read(S('01/pile.json')))
skipIf(NO_MEDIA, 'the pile is whole', () => {
  const ids = new Set()
  for (const p of pile.items) {
    assert(p.id && p.url && p.name && p.source, 'every card has id, url, name, source')
    assert(/^[0-9a-f]{8}$/.test(p.id), 'ids are opaque hashes, never a name')
    assert(!ids.has(p.id), 'ids are unique'); ids.add(p.id)
    for (const k of ['.jpg', '.mp4']) assert(fs.existsSync(S('01/media/' + p.id + k)), 'media for ' + p.id + k)
    if (p.phone) { assert(/^phones-\d\d\.jpg$/.test(p.phone[0]) && fs.existsSync(S('01/media/' + p.phone[0])), 'phone sheet for ' + p.id); assert(p.phone[1] < p.phone[2], 'phone slot inside its sheet') }
  }
  assert(pile.items.length >= 80, 'at least 80 candidates survive')
  assert(Number.isInteger(pile.seed), 'the shuffle has a fixed seed')
  const bytes = fs.readdirSync(S('01/media')).reduce((a, f) => a + fs.statSync(S('01/media/' + f)).size, 0)
  const src = {}; pile.items.forEach(p => { src[p.source] = (src[p.source] || 0) + 1 })
  const files = fs.readdirSync(S('01/media')).length
  assert(files + 2 <= 511, 'media, page and pile fit the artifact file cap of 511')
  return `${pile.items.length} cards from ${Object.entries(src).map(([k, v]) => k + ' ' + v).join(', ')}; ${pile.items.filter(p => p.phone).length} with a phone still; media ${files} files, ${(bytes / 1e6).toFixed(1)} MB`
})

// ── browser checks ──
function chromePath() {
  if (process.env.CHROME) return process.env.CHROME
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright')
  // a Playwright cache can exist with its headless shell garbage-collected away, so fall back on either
  const d = fs.existsSync(base) && fs.readdirSync(base).filter(x => x.startsWith('chromium_headless_shell-')).sort().at(-1)
  if (d) return path.join(base, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')
  // Chrome for Testing's headless shell, as tools/test_photo_stays.mjs finds it
  const cft = path.join(os.homedir(), '.cache/puppeteer/chrome-headless-shell')
  return path.join(cft, fs.readdirSync(cft).sort().at(-1), 'chrome-headless-shell-mac-arm64/chrome-headless-shell')
}
async function startServer(picksFile) {
  const p = spawn(process.execPath, [S('server.cjs')], { env: { ...process.env, PORT: '0', PICKS: picksFile } })
  const url = await new Promise((res, rej) => { p.stdout.on('data', d => { const m = /http:\/\/[^\s]+/.exec(String(d)); if (m) res(m[0]) }); p.on('exit', () => rej(new Error('server exited'))) })
  return { proc: p, base: url.replace(/\/studies\/$/, '') }
}
async function startChrome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-chrome-'))
  // the two flags keep macOS from raising a keychain prompt at Kahran
  const p = spawn(chromePath(), ['--headless', '--use-mock-keychain', '--password-store=basic', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--autoplay-policy=no-user-gesture-required', '--window-size=1280,800', 'about:blank'])
  const ws = await new Promise((res, rej) => { let buf = ''; p.stderr.on('data', d => { buf += d; const m = /ws:\/\/[^\s]+/.exec(buf); if (m) res(m[0]) }); p.on('exit', () => rej(new Error('chrome exited'))) })
  const port = new URL(ws).port
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const sock = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
  await new Promise(r => sock.addEventListener('open', r))
  let n = 0; const pending = new Map()
  const errors = []
  sock.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '))
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text + ' ' + (m.params.entry.url || '')) })
  const send = (method, params = {}) => new Promise(r => { const id = ++n; pending.set(id, r); sock.send(JSON.stringify({ id, method, params })) })
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text); return r.result?.result?.value }
  const key = async k => { const code = { ArrowRight: 39, ArrowLeft: 37 }[k] || k.toUpperCase().charCodeAt(0); for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, windowsVirtualKeyCode: code, text: type === 'keyDown' && k.length === 1 ? k : undefined }) }
  const go = async url => { await send('Page.enable'); await send('Page.navigate', { url }); for (let i = 0; i < 100; i++) { await sleep(100); if (await ev(`document.readyState === 'complete' && /\\d+ \\/ [1-9]/.test(document.querySelector('#count')?.textContent || '')`).catch(() => false)) return } throw new Error('page did not load ' + url) }
  // open a page fresh and collect what it throws or logs as an error
  const open = async url => { await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Page.navigate', { url: 'about:blank' }); await sleep(200); errors.length = 0; await send('Page.navigate', { url }); for (let i = 0; i < 100; i++) { await sleep(100); if (await ev(`document.readyState === 'complete'`).catch(() => false)) break } }
  return { ev, send, key, go, open, errors, close: () => { sock.close(); p.kill(); try { fs.rmSync(dir, { recursive: true, force: true }) } catch {} } }
}

let srv, chrome, picksFile
async function boot() { // one server and one browser for every check below, started by whichever runs first
  if (srv) return
  picksFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'verify-picks-')), 'picks.json')
  fs.writeFileSync(picksFile, '{}')
  srv = await startServer(picksFile); chrome = await startChrome()
}
skipIf(NO_MEDIA, 'cards render blind', async () => {
  await boot()
  await chrome.go(srv.base + '/studies/01/index.html')
  const dom = await chrome.ev(`(() => { const parts = []; for (const el of document.querySelectorAll('body *')) { if (el.tagName === 'SCRIPT') continue; for (const a of el.attributes) parts.push(a.value); if (!el.children.length) parts.push(el.textContent) } return parts.join(' \\n ').toLowerCase() })()`)
  const shown = (await chrome.ev(`document.querySelector('#clip').getAttribute('src')`)).slice(6, 14)
  const leaks = []
  for (const p of pile.items) {
    const host = p.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '').toLowerCase()
    if (dom.includes(host)) leaks.push(host)
    // the card on screen: its name at any length; the rest of the pile: names long enough not to collide with labels
    if ((p.id === shown || p.name.length >= 5) && dom.includes(p.name.toLowerCase())) leaks.push(p.name)
  }
  assert.deepEqual(leaks, [], 'no name or address in the DOM before a verdict')
  const src = await chrome.ev(`document.querySelector('#clip').getAttribute('src')`)
  assert.match(src, /^media\/[0-9a-f]{8}\.mp4$/, 'the clip is addressed by an opaque id')
  return `${pile.items.length} names and addresses checked against the DOM, 0 present; the clip plays from ${src.replace(/[0-9a-f]{8}/, '<id>')}`
})

skipIf(NO_MEDIA, 'a pick round-trips to storage', async () => {
  const first = await chrome.ev(`document.querySelector('#clip').getAttribute('src').slice(6, 14)`)
  await chrome.key('ArrowRight'); await sleep(400)
  await chrome.key('1'); await sleep(400)
  let stored = JSON.parse(read(picksFile))
  assert.equal(stored[first]?.v, 'keep', 'keep is written to the picks file')
  assert.deepEqual(stored[first].tags, ['mechanical'], 'a tag on the kept card is written')
  const name = pile.items.find(p => p.id === first).name
  assert(await chrome.ev(`document.querySelector('#reveal').textContent.includes(${JSON.stringify(name)})`), 'the name is revealed after the verdict')
  await chrome.go(srv.base + '/studies/01/index.html')
  const count = await chrome.ev(`document.querySelector('#count').textContent`)
  assert.equal(count, `1 / ${pile.items.length}`, 'a reload resumes from storage')
  const now = await chrome.ev(`document.querySelector('#clip').getAttribute('src').slice(6, 14)`)
  assert.notEqual(now, first, 'the judged card does not come back')
  await chrome.key('z'); await sleep(400)
  stored = JSON.parse(read(picksFile))
  assert.equal(stored[first], undefined, 'undo removes the pick from storage')
  return `keep + tag written, name revealed after, reload resumes at 1 / ${pile.items.length}, undo deletes it`
})

check('the server keeps the picks file clean', async () => {
  const post = (body, headers = {}) => fetch(srv.base + '/api/study-01/pick', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(r => r.status)
  const id = pile.items[0].id
  const codes = [
    await post({ id: 'deadbeef', rec: { v: 'keep', tags: [] } }),
    await post({ id, rec: { v: 'love', tags: [] } }),
    await post({ id, rec: { v: 'keep', tags: ['vibes'] } }),
    await post({ id, rec: { v: 'keep', tags: [], note: 'x'.repeat(501) } }),
    await post({ id, rec: { v: 'keep', tags: [] } }, { origin: 'https://evil.example' }),
  ]
  assert.deepEqual(codes, [400, 400, 400, 400, 403], 'unknown card, bad verdict, bad tag, long note refused; foreign origin 403')
  assert.equal(read(picksFile).trim(), '{}', 'refused writes leave the file untouched')
  return '4 malformed writes 400, foreign origin 403, file untouched'
})

check('live: notes do not fire shortcuts, a keep with a note round-trips, blocked sites get no iframe', async () => {
  fs.writeFileSync(picksFile, '{}')
  const L = srv.base + '/studies/01/'
  assert.match(await (await fetch(L)).text(), /id="site"/, '/studies/01/ serves live.html')
  await chrome.go(L)
  const cnt = () => chrome.ev(`document.querySelector('#count').textContent`)
  const id = () => chrome.ev(`document.body.dataset.id`)
  assert(await chrome.ev(`document.activeElement.id === 'note'`), 'the note field has focus on load')
  for (const c of 'jkxz1') await chrome.key(c)
  await sleep(300)
  assert.equal(await cnt(), `0 / ${pile.items.length}`, 'typing j k x z in the note triggers nothing')
  assert.equal(await chrome.ev(`document.querySelector('#note').value`), 'jkxz1', 'the letters land in the note')
  await chrome.ev(`document.querySelector('#note').value = 'a dictated sentence'`)
  const first = await id()
  await chrome.key('Enter'); await sleep(500)
  const rec = JSON.parse(read(picksFile))[first]
  assert.equal(rec?.v, 'keep', 'Enter in the note keeps'); assert.equal(rec.note, 'a dictated sentence', 'the note is saved with it')
  await chrome.go(L); assert.equal(await cnt(), `1 / ${pile.items.length}`, 'a reload resumes')
  let sawBlocked = false, sawFramed = false
  for (let i = 0; i < 30 && !(sawBlocked && sawFramed); i++) {
    const cid = await id(), c = pile.items.find(p => p.id === cid), has = await chrome.ev(`!document.querySelector('#site').hidden && !!document.querySelector('#site').getAttribute('src')`)
    assert.equal(has, c.frames !== false, 'iframe present exactly when the site allows frames')
    c.frames === false ? sawBlocked = true : sawFramed = true
    await chrome.ev(`document.querySelector('#skip').click()`); await sleep(150)
  }
  assert(sawBlocked && sawFramed, 'saw one blocked and one framed card')
  return 'note typing inert, Enter keeps with its note, resume works, blocked cards get no iframe'
})

check('study 04: three gems, noindexed, on the rail, each loads clean with his content on its faces', async () => {
  const pages = ['index.html', 'a.html', 'b.html', 'c.html']
  for (const p of pages) assert.match(read(S('04/' + p)), NOINDEX, `studies/04/${p} must carry the noindex meta`)
  assert.match(read(S('index.html')), /<a href="04\/"[^>]*data-n="04"/, '04 is on the rail')
  // each take: no exception or console error, the floor is there, and the faces carry real content
  const filled = { 'a.html': `typeof items !== 'undefined' && items.length >= 17 && !!document.querySelector('canvas')`,
    'b.html': `typeof dealt !== 'undefined' && dealt >= 80 && face.some(f => f.kind === 'photo') && face.some(f => f.kind === 'poem')`,
    'c.html': `document.querySelectorAll('.cube .f').length === 6 && document.querySelectorAll('.cube video').length === 2 && !!document.querySelector('.cube img')` }
  const out = []
  for (const p of ['a.html', 'b.html', 'c.html']) {
    await chrome.open(srv.base + '/studies/04/' + p)
    let ok = false; for (let i = 0; i < 80 && !ok; i++) { await sleep(100); ok = await chrome.ev(filled[p]).catch(() => false) }
    await sleep(800)
    assert(ok, `04/${p}: the faces are filled from his real content`)
    assert.deepEqual(chrome.errors.filter(e => !/favicon|api\.open-meteo\.com/.test(e)) /* the live sky is allowed to be down: shared.js falls back */, [], `04/${p} loads without console errors`)
    assert(await chrome.ev(`/kahran singh/.test(document.querySelector('h1')?.textContent) && ['/poetry.html', '/photography.html', '/context/'].every(h => document.querySelector('header a[href="' + h + '"]')) && /^draws on: .+ · his words: “/.test(document.querySelector('.cap').textContent)`), `04/${p}: name, the way in to poems, photographs and tools, and the draws-on caption`)
    out.push(p[0])
  }
  return `${pages.length} pages noindexed; on the rail; ${out.join(', ')} load with 0 console errors, faces filled, floor and caption present`
})

check('study 05: four beautiful gems, noindexed, on the rail, each loads clean', async () => {
  const pages = ['index.html', 'a.html', 'b.html', 'c.html', 'd.html']
  for (const p of pages) assert.match(read(S('05/' + p)), NOINDEX, `studies/05/${p} must carry the noindex meta`)
  assert.match(read(S('index.html')), /<a href="05\/"[^>]*data-n="05"/, '05 is on the rail')
  for (const p of pages.slice(1)) {
    await chrome.open(srv.base + "/studies/05/" + p); await sleep(5000) // past S03.load: up to 3 s for the sky, then paint
    assert.deepEqual(chrome.errors.filter(e => !/favicon|api\.open-meteo\.com/.test(e)), [], `05/${p} loads without console errors`)
  }
  return `${pages.length} pages noindexed; on the rail; a–d load with 0 console errors`
})

let failed = false
// ── Studies 09–12 (2026-10-27): the About desk, Keeping track, a nav for the home, the walk with dials ──
const IDEAS_SRC = read(path.join(ROOT, 'v2/home.js'))
const ideaParts = name => JSON.parse(new RegExp(`name:\\s*'${name}'[\\s\\S]*?parts:\\s*(\\[[^\\]]*\\])`).exec(IDEAS_SRC)[1].replace(/'/g, '"'))
const plain = h => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ').replace(/\s+/g, ' ').trim()

check('study 09: every line on the desk is a verbatim draft from 06, 07 or 08, the preview is the picks, and a rebuild changes nothing', () => {
  const lines = JSON.parse(read(S('09/lines.json')))
  const src = Object.fromEntries(['06', '07', '08'].map(n => [n, plain(/<main>([\s\S]*?)<\/main>/.exec(read(S(n + '/index.html')))[1])]))
  let options = 0
  for (const l of lines) for (const o of l.options) {
    for (const piece of plain(o.html).split(/(?<=\.)\s+(?=[A-Z0-9])/)) assert(src[o.from].includes(piece), `line ${l.id}: "${piece.slice(0, 50)}…" is not in study ${o.from}`)
    options++
  }
  const picks = JSON.parse(read(S('09/picks.json')))
  const html = read(S('09/index.html')), preview = plain(/<aside class="preview">([\s\S]*?)<\/aside>/.exec(html)[1])
  let picked = 0
  for (const l of lines) {
    const p = picks[l.id]; if (!p) continue
    const t = typeof p.edit === 'string' ? p.edit : plain(l.options[p.i].html)
    assert(preview.includes(t.replace(/\s+/g, ' ').trim()), `line ${l.id}: the picked text is not in the preview`); picked++
  }
  const before = read(S('09/index.html')) + read(S('09/about-draft.html')) + read(S('09/lines.json'))
  const r = spawnSync(process.execPath, [S('09/build.mjs'), '--about'], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr)
  assert.equal(read(S('09/index.html')) + read(S('09/about-draft.html')) + read(S('09/lines.json')), before, 'the committed desk is the build of the committed picks')
  return `${lines.length} lines, ${options} options all verbatim; ${picked} picked and present in the preview and about-draft; rebuild is a no-op`
})

check('study 09: the desk server takes a pick, refuses a malformed one and a foreign origin, and the file stays clean', async () => {
  const tmp = path.join(os.tmpdir(), 'ks-desk-' + process.pid + '.json'); fs.writeFileSync(tmp, '{}\n')
  const srv = spawn(process.execPath, [S('server.cjs')], { env: { ...process.env, PORT: '0', PICKS: tmp }, stdio: ['ignore', 'pipe', 'ignore'] })
  try {
    const port = await new Promise(res => srv.stdout.on('data', d => { const m = /:(\d+)\//.exec(String(d)); if (m) res(+m[1]) }))
    const post = (body, origin) => fetch(`http://127.0.0.1:${port}/api/study-09/pick`, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body })
    assert.equal((await post(JSON.stringify({ line: 'opening', pick: { from: '06', i: 1 } }))).status, 204)
    assert.equal((await post(JSON.stringify({ line: 'close', pick: { edit: 'Write to me.' } }))).status, 204)
    assert.deepEqual(JSON.parse(read(tmp)), { opening: { from: '06', i: 1 }, close: { edit: 'Write to me.' } })
    const bad = ['{nope', JSON.stringify({ line: 'nope', pick: null }), JSON.stringify({ line: 'opening', pick: { from: '06', i: 9 } }), JSON.stringify({ line: 'opening', pick: { from: '08', i: 1 } }), JSON.stringify({ line: 'years', pick: { edit: 'x' } }), JSON.stringify({ line: 'close', pick: { edit: 'x'.repeat(2001) } })]
    for (const b of bad) assert.equal((await post(b)).status, 400, 'refused: ' + b.slice(0, 40))
    assert.equal((await post(JSON.stringify({ line: 'opening', pick: null }), 'http://evil.example')).status, 403)
    assert.deepEqual(JSON.parse(read(tmp)), { opening: { from: '06', i: 1 }, close: { edit: 'Write to me.' } }, 'nothing refused reached the file')
    assert.equal((await post(JSON.stringify({ line: 'opening', pick: null }))).status, 204)
    assert.deepEqual(JSON.parse(read(tmp)), { close: { edit: 'Write to me.' } })
    assert.equal(read(S('09/index.html')).length > 0 && fs.statSync(S('09/index.html')).mtimeMs < Date.now(), true)
    return `2 picks and a clear written, ${bad.length} malformed writes 400, foreign origin 403, file untouched by them`
  } finally { srv.kill(); fs.rmSync(tmp, { force: true }) }
})

check('study 10: Keeping track is a mechanism page like /context/: same meta set, no script, the four tools it was cut against, each still a Keeping track part by name, no place and no person', () => {
  const ctx = read(path.join(ROOT, 'context/index.html')), s10 = read(S('10/index.html'))
  for (const re of [/<title>[^<]+ — Kahran Singh<\/title>/, /<meta name="description" content="[^"]{40,}">/, /<link rel="canonical" href="https:\/\/kahransingh\.com\/[a-z-]+\/">/, /<meta name="theme-color" content="#fafaf8"/, /<meta name="theme-color" content="#171613"/, /<meta property="og:title"/, /<meta property="og:description"/, /<meta property="og:type" content="article">/, /<meta property="og:url"/, /<meta property="og:image"/, /<meta name="twitter:card" content="summary_large_image">/, /<meta name="twitter:title"/, /<meta name="twitter:description"/, /<meta name="twitter:image"/])
    assert(re.test(ctx) && re.test(s10), 'both pages carry ' + re.source.slice(0, 40))
  assert.match(s10, NOINDEX, 'a study is noindexed')
  assert.doesNotMatch(s10, /<script/, 'no JS on a mechanism page')
  // Study 10 was cut against the five-idea wall (four Keeping track tools); the six-idea re-cut
  // (2026-10-27) added meeting follow-ups (and a groomer, retired again 2026-10-28). A study stays as it was drawn, so its
  // sections must still be Keeping track parts by name, in IDEAS order, not all of them.
  const parts = ideaParts('Keeping track'), h2s = [...s10.matchAll(/<h2 id="h-[a-z]+">([^<]+)<\/h2>/g)].map(m => m[1])
  assert.deepEqual(h2s, parts.filter(p => h2s.includes(p)), 'the sections are IDEAS parts, by name and in order')
  assert.equal(h2s.length, 4, 'the study holds the four tools it was cut against')
  const text = plain(/<body>([\s\S]*)<\/body>/.exec(s10)[1])
  for (const place of ['New York', 'Bangalore', 'Seattle', 'Manhattan', 'Provincetown', 'Jaisalmer', 'Telluride', 'Boulder']) assert(!text.includes(place), 'never a location: ' + place)
  const PUBLIC = ['index.html', 'v2/index.html', 'context/index.html', 'v2/about.html', 'cv.html', 'v2/home.js'].map(f => read(path.join(ROOT, f))).join(' ').replace(/<[^>]+>/g, ' ').toLowerCase()
  const dict = new Set(read('/usr/share/dict/words').split('\n').map(w => w.toLowerCase()))
  let names = 0
  for (const m of text.matchAll(/\b([A-Z][A-Za-z]+)\b/g)) { const w = m[1].toLowerCase(); if (dict.has(w) || dict.has(w.replace(/s$/, ''))) continue; assert(PUBLIC.includes(m[1].toLowerCase()), `names "${m[1]}", which no public page does`); names++ }
  return `14 meta rules shared with /context/, 0 scripts, sections ${h2s.join(' · ')}, ${names} proper names all already public, 0 places`
})

check('study 11: the home with the eight-word nav, in about.html\'s order, and the photograph still never re-crops', () => {
  const nav = h => [...(/<nav[^>]*class="rail-nav"[\s\S]*?<\/nav>|<nav>[\s\S]*?<\/nav>/.exec(h) || [''])[0].matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(m => m[1] + ' ' + m[2]).filter(x => !/nav-name|v1\//.test(x) && !x.endsWith(' kahran'))
  const want = nav(read(path.join(ROOT, 'about.html'))).filter(x => !x.startsWith('/v1/') && !x.startsWith('/poem-films.html')), got = nav(read(S('11/index.html'))) // films joined the site's nav on 24 Nov; the study is of the eight it was drawn with
  assert.deepEqual(got, want, 'the study nav is about.html\'s nav')
  assert.equal(got.length, 8)
  const r = spawnSync(process.execPath, ['tools/test_photo_stays.mjs'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PAGE: '/studies/11/' } })
  const oks = (r.stdout.match(/^ok /gm) || []).length
  assert.equal(r.status, 0, (r.stdout + r.stderr).split('\n').filter(l => l.startsWith('FAIL')).join(' | '))
  return `8 links in about.html's order; photograph ruling ${oks} checks at 1200x800 on the study`
})

check('study 12: the walk reads its numbers from the dials and pictures take their room before they load', () => {
  const h = read(S('12/index.html')), d = JSON.parse(read(S('12/defaults.json')))
  for (const k of ['start-ms', 'hold-ms', 'pace-ms-per-px', 'pace-cap-ms', 'manual-pause-ms', 'hover-still-ms']) assert(k in d, 'dial ' + k)
  const script = h.slice(h.lastIndexOf('const allPhotos'))
  assert.doesNotMatch(script, /\}, \d{4,5}\);/, 'no timer literal left in the walk')
  assert.doesNotMatch(script, /HOVER_STILL_MS = \d/, 'the hover let-go is a dial')
  assert.doesNotMatch(script, /\* 8, 8000\)/, 'the pace is a dial')
  const r = spawnSync(process.execPath, ['tools/test_photo_autoscroll.mjs'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PAGE: '/studies/12/', STABLE_HEIGHT: '1' } })
  const oks = (r.stdout.match(/^ok /gm) || []).length
  assert.equal(r.status, 0, (r.stdout + r.stderr).split('\n').filter(l => l.startsWith('FAIL')).join(' | '))
  return `${Object.keys(d).length} dials, 0 timing literals in the script; walk + height ruling ${oks} checks at 1200x800`
})

check('study 13: the walk as a chain, each picture answering the one before, every step named or honestly left blank', () => {
  const h = read(S('13/index.html')), d = JSON.parse(read(S('13/defaults.json')))
  assert.match(h, NOINDEX, 'study 13 is noindexed')
  const f = spawnSync('python3', [S('13/features.py'), '--check'], { encoding: 'utf8' })
  assert.equal(f.status, 0, 'features.json and the thumbs match the live catalogue and the files: ' + (f.stdout + f.stderr).trim())
  const Chain = createRequire(import.meta.url)(S('13/chain.js'))
  const P = JSON.parse(read(S('13/features.json'))).photos
  const live = [...read(path.join(ROOT, 'photography.html')).matchAll(/\{ f: '([^']+)'/g)].map(m => m[1])
  assert.deepEqual(P.map(p => p.f), live, 'the study walks exactly the live catalogue, nothing added or dropped')
  // what is in the frame comes from the site's photo scoring (v2/scores-photos.json); the study's own file only fills its gaps
  const base = new Set(Object.keys(JSON.parse(read(path.join(ROOT, 'v2/scores-photos.json'))).photos).map(k => k.split('/').pop()))
  const extra = Object.keys(JSON.parse(read(S('13/scores-study.json'))).photos).map(k => k.split('/').pop())
  assert.deepEqual(extra.filter(f => base.has(f)), [], 'the study scores only pictures the site scoring lacks')
  assert.deepEqual(P.filter(p => !p.scored).map(p => p.f), [], 'every picture in the walk is scored')
  const M = Chain.model(P), linkMin = +d['link-min']
  const sets = Chain.sets(k => d[k])
  let rnd = 1; const rand = () => (rnd = (rnd * 1664525 + 1013904223) >>> 0) / 4294967296
  const out = []
  for (const [name, w] of Object.entries(sets)) {
    const o = Chain.path(M, w)
    assert.deepEqual(o.slice().sort((a, b) => a - b), P.map((_, i) => i), name + ' visits every picture once')
    assert.deepEqual(Chain.path(M, w), o, name + ' is the same every time')
    let shuf = 0
    for (let t = 0; t < 40; t++) { const s = P.map((_, i) => i); for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [s[i], s[j]] = [s[j], s[i]] } shuf += Chain.cost(M, w, s) / 40 }
    const c = Chain.cost(M, w, o), named = o.slice(1).filter((j, k) => Chain.link(M, w, o[k], j, linkMin).word).length
    assert(c < shuf * 0.75, `${name}: neighbours ${(c / 70).toFixed(2)} apart, a shuffle ${(shuf / 70).toFixed(2)}; a chain must be clearly closer than chance`)
    assert(named >= 56, `${name}: only ${named} of 70 steps have a reason to show`)
    out.push(`${name} ${(c / 70).toFixed(2)} vs shuffle ${(shuf / 70).toFixed(2)}, ${named}/70 named`)
  }
  assert.match(h, /: 'colour';/, 'colour is the study\'s default order')
  return `${P.filter(p => base.has(p.f)).length} of ${P.length} scored by the site, ${extra.length} by the study; ` + out.join('; ')
})

// Kahran, 2026-10-28: "I want it by color. I love the mid tone transitions."
check('study 13: the colour order favours mid-tone transitions and keeps the pale pictures together, against the weights it had before', () => {
  const d = JSON.parse(read(S('13/defaults.json')))
  for (const k of ['mid-weight', 'l-step', 'c-step', 'mid-lo', 'mid-hi', 'edge-max']) assert(k in d, 'dial ' + k)
  const Chain = createRequire(import.meta.url)(S('13/chain.js'))
  const M = Chain.model(JSON.parse(read(S('13/features.json'))).photos)
  const lo = +d['mid-lo'], hi = +d['mid-hi']
  const now = Chain.colourStats(M, Chain.path(M, Chain.sets(k => d[k]).colour), lo, hi)
  const old = Chain.colourStats(M, Chain.path(M, Chain.sets(k => ({ 'mid-weight': 0, 'l-step': 0, 'c-step': 0 })[k] ?? d[k]).colour), lo, hi)
  const s = (x) => `${x.midSteps} mid-tone steps, ${x.paleRuns} pale runs, ${x.jumps} jumps, mean step L ${x.dL.toFixed(1)} C ${x.dC.toFixed(1)}`
  assert(now.midSteps >= old.midSteps + 8, `mid-tone steps ${now.midSteps}, before ${old.midSteps}`)
  assert(now.paleRuns < old.paleRuns, `the ${now.pale} pale pictures fall in ${now.paleRuns} runs, before ${old.paleRuns}`)
  assert(now.jumps <= old.jumps && now.dL < old.dL, `lightness steps ${now.dL.toFixed(1)} (${now.jumps} jumps), before ${old.dL.toFixed(1)} (${old.jumps})`)
  return `now ${s(now)}; before ${s(old)}`
})

check('study 13: the graph shows every picture once, placed by colour, with the walk through them, at 1280 and 390', async () => {
  await boot()
  const P = JSON.parse(read(S('13/features.json'))).photos
  const out = []
  for (const w of [1280, 390]) {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 })
    await chrome.open(srv.base + '/studies/13/?view=graph')
    let ok = false; for (let i = 0; i < 80 && !ok; i++) { await sleep(100); ok = await chrome.ev(`document.querySelectorAll('.graph .node').length > 0`).catch(() => false) }
    const g = await chrome.ev(`(() => { const ns = [...document.querySelectorAll('.graph .node')], files = ns.map(n => n.querySelector('image').getAttribute('href').replace('thumbs/', ''));
      const svg = document.querySelector('.graph svg').getBoundingClientRect();
      const walk = (document.querySelector('.graph .walk').getAttribute('d').match(/[ML]/g) || []).length;
      ns[3].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const lit = document.querySelectorAll('.graph .node.on').length, word = document.querySelectorAll('.graph text.word').length, read = document.querySelector('.graph-read').textContent;
      return { files, walk, lit, word, read, edges: document.querySelectorAll('.graph .edge').length, right: svg.right, sw: document.documentElement.scrollWidth } })()`)
    assert.deepEqual(g.files.slice().sort(), P.map(p => p.f).sort(), `${w}: one node per picture in the catalogue (${g.files.length} of ${P.length})`)
    assert.equal(g.walk, P.length, `${w}: the walk passes through every node`)
    assert(g.lit >= 2 && g.word >= 1 && g.read.includes('→'), `${w}: a tap lights the neighbours and shows the joining word (${g.lit} lit, ${g.word} words, "${g.read}")`)
    assert(g.sw <= w && g.right <= w, `${w}: no horizontal scroll (page ${g.sw}, graph to ${Math.round(g.right)})`)
    assert.deepEqual(chrome.errors.filter(e => !/favicon|googletagmanager/.test(e)), [], `${w}: no console errors`)
    out.push(`${w}: ${g.files.length} nodes, ${g.edges} edges, ${g.lit} lit on a tap`)
  }
  await chrome.send('Emulation.clearDeviceMetricsOverride')
  const r1 = spawnSync(process.execPath, ['tools/test_photo_autoscroll.mjs'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PAGE: '/studies/13/?order=blend' } })
  assert.equal(r1.status, 0, 'walk on the study: ' + (r1.stdout + r1.stderr).split('\n').filter(l => l.startsWith('FAIL')).join(' | '))
  const a = spawnSync(process.execPath, ['tools/test_photo_aspect.mjs'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PAGES: '/studies/13/,/studies/13/?order=line&view=thread' } })
  assert.equal(a.status, 0, 'no stretched picture on the study: ' + (a.stdout + a.stderr).split('\n').filter(l => l.startsWith('FAIL')).join(' | '))
  return out.join('; ') + '; walk rules hold; no picture stretched at six screens'
})

for (const [name, fn, skip] of checks) {
  if (ONLY && !name.includes(ONLY)) continue
  if (skip) { console.log(`SKIP ${name}: ${skip}`); continue }
  try { await boot(); console.log(`PASS ${name}: ${await fn()}`) }
  catch (e) { console.log(`FAIL ${name}: ${e.message}`); failed = true; break }
}
chrome?.close(); srv?.proc.kill()
if (failed) process.exit(1)

// ── About studies (studies/06–08): the rulings of 2026-10-26; run after the studies pass above ──
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";

const STUDIES = readdirSync(path.join(ROOT, "studies")).filter((d) => /^\d\d$/.test(d)).sort();
const SINCE06 = STUDIES.filter((n) => n >= "06"); // 01–05 are the inspiration and gem studies, checked above
const ABOUT = ["06", "07", "08"];                      // the About pages proper; 09 is their desk
const TUNED = SINCE06.filter((n) => n !== "10" && n !== "15"); // 10 is a mechanism page like /context/: no JS, so no ?tune (its dials arrive with its promotion); 15 is the doors data, judged by reading, no look or timing to tune
const studyHtml = (n) => readFileSync(path.join(ROOT, "studies", n, "index.html"), "utf8");

checkNow("the rail matches the studies and opens on the newest", () => {
  const rail = readFileSync(path.join(ROOT, "studies", "index.html"), "utf8");
  const listed = [...rail.matchAll(/data-n="(\d\d)"/g)].map((m) => m[1]);
  if (listed.join() !== [...STUDIES].reverse().join()) throw new Error(`rail lists ${listed.join(",")}, studies on disk ${STUDIES.join(",")}`);
  const opens = /<iframe[^>]+src="(\d\d)\/"/.exec(rail)?.[1];
  if (opens !== STUDIES.at(-1)) throw new Error(`opens on ${opens}, newest is ${STUDIES.at(-1)}`);
  if (!/aria-current="page" data-n="(\d\d)"/.test(rail) || /aria-current="page" data-n="(\d\d)"/.exec(rail)[1] !== opens) throw new Error("current entry is not the one that opens");
  for (const n of STUDIES) if (!existsSync(path.join(ROOT, "studies", n, "index.html"))) throw new Error(`studies/${n}/index.html missing`);
  return `${STUDIES.length} studies (${STUDIES.join(", ")}), opens on ${opens}`;
});

checkNow("a study is a site page: noindex, title, description, the site nav with about current, and it reads without JS", () => {
  let words = 0;
  for (const n of ABOUT) {
    const h = studyHtml(n);
    for (const [label, re] of [["noindex", /<meta name="robots" content="noindex, nofollow">/], ["title", /<title>About — Kahran Singh<\/title>/], ["description", /<meta name="description" content="[^"]{20,}">/], ["site stylesheet", /href="\/style\.css"/], ["nav with about current", /<a href="\/about\.html" class="active" aria-current="page">about<\/a>/], ["mobile header", /class="mobile-header"/]])
      if (!re.test(h)) throw new Error(`study ${n} lacks ${label}`);
    const main = /<main>([\s\S]*?)<\/main>/.exec(h)?.[1] || "";
    const text = main.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (text.split(" ").length < 120) throw new Error(`study ${n}: main holds ${text.split(" ").length} words of static text; the page must read without JS`);
    words += text.split(" ").length;
  }
  return `${ABOUT.length} pages, ${words} words of static copy`;
});

checkNow("no instruction text and nothing a mock would not carry", () => {
  const banned = /\b(click|tap|hover|scroll|swipe|proposed|study|placeholder|lorem|todo|tbd)\b/i;
  for (const n of SINCE06) {
    const main = /<main>([\s\S]*?)<\/main>/.exec(studyHtml(n))?.[1] || "";
    const text = main.replace(/<[^>]+>/g, " ");
    const m = banned.exec(text);
    if (m) throw new Error(`study ${n} says "${m[0]}"`);
  }
  return `${SINCE06.length} pages, 0 hits`;
});

checkNow("every name and year on a study is already on the site", () => {
  // Public-safe by construction: a study may only say what the public pages already say.
  const PUBLIC = ["cv.html", "projects.html", "working-with-me.html", "speaking.html", "archive.html", "poetry.html", "photography.html", "index.html", "v2/index.html", "v1/index.html", "wedding-celebration.html", "elopement/index.html", "context/index.html", "v2/home.js", "v2/data.json"];
  const corpus = PUBLIC.map((f) => readFileSync(path.join(ROOT, f), "utf8")).join(" ").replace(/<[^>]+>/g, " ").toLowerCase();
  const dict = new Set(readFileSync("/usr/share/dict/words", "utf8").split("\n").map((w) => w.toLowerCase()));
  let names = 0, years = 0;
  // 27 (the About) also shows the year each poem was written by: a year and a short how, the only things its private
  // evidence lets onto the page, reviewed and committed in studies/27/poem-years.json (9 Nov)
  const poemYears = new Set(Object.values(JSON.parse(readFileSync(path.join(ROOT, "studies", "27", "poem-years.json"), "utf8")).poems).map((e) => String(e.year)));
  for (const n of SINCE06) {
    const main = /<main>([\s\S]*?)<\/main>/.exec(studyHtml(n))?.[1] || "";
    const text = main.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ");
    for (const m of text.matchAll(/\b([A-Z][A-Za-z]+)\b/g)) {
      const w = m[1];
      if (dict.has(w.toLowerCase())) continue; // plain English, capitalised by position
      if (!corpus.includes(w.toLowerCase())) throw new Error(`study ${n} names "${w}", which no public page does`);
      names++;
    }
    for (const m of text.matchAll(/\b(19|20)\d\d\b/g)) {
      if (!corpus.includes(m[0]) && !(n === "27" && poemYears.has(m[0]))) throw new Error(`study ${n} says ${m[0]}, a year no public page carries`);
      years++;
    }
  }
  return `${names} names and ${years} years checked against ${PUBLIC.length} public pages`;
});

checkNow("v2/about.html is his desk picks as a site page: full meta set, the nav, only the pile and whispers as page JS, every name and year already public, links resolve", () => {
  // Picked 2026-10-28 from Study 09 and live at about.html until 9 Nov, when 27 a took that address; the letter lives on
  // at /v2/about.html beside the v2 home, as the first About lives on at /v1/about.html.
  const h = readFileSync(path.join(ROOT, "v2", "about.html"), "utf8");
  const meta = [["title", /<title>About — Kahran Singh<\/title>/], ["description", /<meta name="description" content="[^"]{40,}">/], ["canonical", /<link rel="canonical" href="https:\/\/kahransingh\.com\/v2\/about\.html">/], ["og:title", /<meta property="og:title" content="[^"]+">/], ["og:description", /<meta property="og:description" content="[^"]{40,}">/], ["og:type", /<meta property="og:type" content="website">/], ["og:url", /<meta property="og:url" content="https:\/\/kahransingh\.com\/v2\/about\.html">/], ["og:image", /<meta property="og:image" content="https:\/\/kahransingh\.com\/[^"]+">/], ["twitter:card", /<meta name="twitter:card" content="summary_large_image">/], ["twitter:title", /<meta name="twitter:title" content="[^"]+">/], ["twitter:description", /<meta name="twitter:description" content="[^"]{40,}">/], ["twitter:image", /<meta name="twitter:image" content="https:\/\/kahransingh\.com\/[^"]+">/], ["site stylesheet", /href="\/style\.css"/], ["nav with about current", /<a href="\/v2\/about\.html" class="active" aria-current="page">about<\/a>/], ["nav name to the v2 home", /<a href="\/v2\/" class="nav-name">kahran<\/a>/], ["v1 in the nav", /<a href="\/v1\/">v1<\/a>/], ["mobile header", /class="mobile-header"/], ["16px phone gutters", /@media \(max-width: 768px\) \{ main\.about \{ padding-left: 16px; padding-right: 16px; \} \}/]];
  for (const [label, re] of meta) if (!re.test(h)) throw new Error(`v2/about.html lacks ${label}`);
  for (const k of ["og:image", "twitter:image"]) {
    const u = new RegExp(`(?:property|name)="${k}" content="https://kahransingh\\.com(/[^"]+)"`).exec(h)[1];
    if (!existsSync(path.join(ROOT, u))) throw new Error(`v2/about.html ${k} ${u} is not on disk`);
  }
  // Scripts: the analytics, and since 28 Oct (Kahran: "I do kind of miss the word pile … the poem whispers should stay")
  // the GSAP word pile and the shared poem whispers (the live poem count was cut on 28 Oct). Nothing else; the lenticular stays out.
  const scripts = [...h.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  // /track.js is analytics too: the clicks that open something, sent as events (3 Nov).
  const allowed = (attrs, body) => /googletagmanager\.com/.test(attrs) || /gtag\('config'/.test(body) || attrs.includes('src="/track.js"') || attrs.includes('src="https://cdn.jsdelivr.net/npm/gsap@3/dist/gsap.min.js"') || attrs.includes('src="/poem-whisper.js"') || /^\s*\/\/ Word pile/.test(body) ;
  for (const [, attrs, body] of scripts) if (!allowed(attrs, body)) throw new Error(`v2/about.html carries a script beyond analytics (with /track.js), the word pile and the whispers: <script${attrs}>`);
  for (const [label, re] of [["the word pile", /<div class="word-pile" id="word-pile">\s*<p class="quote-fallback">Sometimes I smile at myself \(in the mirror\)/], ["the poem whispers", /<script src="\/poem-whisper\.js"><\/script>/], ["the GSAP the old About used", /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@3\/dist\/gsap\.min\.js"><\/script>/]]) if (!re.test(h)) throw new Error(`v2/about.html lacks ${label}`);
  if (/lenticular|NVP_KAHRANXGOURAV_WEDDING-1377/.test(h)) throw new Error("the lenticular wedding photograph is back on the desk About; Kahran let it go on 28 Oct");
  const quotes = (/var quotes = \[([\s\S]*?)\];/.exec(h) || [, ""])[1].match(/'[^']+'/g) || [];
  if (quotes.length !== 6) throw new Error(`the word pile has ${quotes.length} quotes, not the old About's six`);
  const main = /<main[^>]*>([\s\S]*?)<\/main>/.exec(h)?.[1] || "";
  // A link closing before punctuation leaves "Telluride , in": close that gap so an edited (link-free) pick still matches.
  const plain = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ([,.;:])/g, "$1").trim();
  // The page is the desk's picks: every paragraph and year line of about-draft.html, verbatim.
  const draft = readFileSync(path.join(ROOT, "studies", "09", "about-draft.html"), "utf8");
  const pieces = [...draft.matchAll(/<p class="(?:lede|para|close)">([\s\S]*?)<\/p>|<span class="t">([\s\S]*?)<\/span><\/li>/g)].map((m) => plain(m[1] || m[2]));
  const mainText = plain(main);
  for (const p of pieces) if (!mainText.includes(p)) throw new Error(`v2/about.html drops the picked line "${p.slice(0, 50)}…"`);
  // Public-safe by construction, as for the studies: the old About counts as public, the new one does not vouch for itself.
  const PUBLIC = ["cv.html", "projects.html", "working-with-me.html", "speaking.html", "archive.html", "poetry.html", "photography.html", "index.html", "v2/index.html", "v1/index.html", "v1/about.html", "wedding-celebration.html", "elopement/index.html", "context/index.html", "v2/home.js", "v2/data.json"];
  const corpus = PUBLIC.map((f) => readFileSync(path.join(ROOT, f), "utf8")).join(" ").replace(/<[^>]+>/g, " ").toLowerCase();
  const dict = new Set(readFileSync("/usr/share/dict/words", "utf8").split("\n").map((w) => w.toLowerCase()));
  const text = main.replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ");
  let names = 0, years = 0, links = 0;
  for (const m of text.matchAll(/\b([A-Z][A-Za-z]+)\b/g)) {
    if (dict.has(m[1].toLowerCase())) continue;
    if (!corpus.includes(m[1].toLowerCase())) throw new Error(`v2/about.html names "${m[1]}", which no other public page does`);
    names++;
  }
  for (const m of text.matchAll(/\b(19|20)\d\d\b/g)) {
    if (!corpus.includes(m[0])) throw new Error(`v2/about.html says ${m[0]}, a year no other public page carries`);
    years++;
  }
  for (const m of h.matchAll(/(?:href|src)="([^"#?]+)/g)) {
    const u = m[1];
    if (/^(https?:|mailto:)/.test(u)) continue;
    let p = path.join(ROOT, u);
    if (u.endsWith("/")) p = path.join(p, "index.html");
    if (!existsSync(p)) throw new Error(`v2/about.html: ${u} does not resolve`);
    links++;
  }
  if (!existsSync(path.join(ROOT, "v1", "about.html"))) throw new Error("the old About is gone from /v1/about.html");
  return `${meta.length} page rules, ${pieces.length} picked lines verbatim, ${names} names and ${years} years against ${PUBLIC.length} public pages, ${links} internal links on disk, first About at /v1/about.html`;
});

checkNow("about.html is 27 a as a site page: every fact of 27's word for word in its year, every poem in its evidenced year or in the one undated line and no row holding more than a third of the poems, readable without JS, full meta set, the nav, no switcher or tune, links resolve, and the stone's year facet opens it", () => {
  // Kahran picked 27 a on 8 Nov ("It's nice. It just feels nice. I think it's easy."); it became about.html on 9 Nov, built from
  // the study's committed page by `node studies/27/build.mjs --about` (about.html, and about.js = kin.js). Hand edits get overwritten.
  const h = readFileSync(path.join(ROOT, "about.html"), "utf8"), study = readFileSync(path.join(ROOT, "studies", "27", "index.html"), "utf8");
  const r = spawnSync(process.execPath, [path.join(ROOT, "studies", "27", "build.mjs"), "--about", "--check"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error((r.stdout + r.stderr).trim() + " (run node studies/27/build.mjs --about)");
  const meta = [["title", /<title>About — Kahran Singh<\/title>/], ["description", /<meta name="description" content="[^"]{40,}">/], ["canonical", /<link rel="canonical" href="https:\/\/kahransingh\.com\/about\.html">/], ["og:title", /<meta property="og:title" content="About — Kahran Singh">/], ["og:description", /<meta property="og:description" content="[^"]{40,}">/], ["og:type", /<meta property="og:type" content="website">/], ["og:url", /<meta property="og:url" content="https:\/\/kahransingh\.com\/about\.html">/], ["og:image", /<meta property="og:image" content="https:\/\/kahransingh\.com\/[^"]+">/], ["twitter:card", /<meta name="twitter:card" content="summary_large_image">/], ["twitter:title", /<meta name="twitter:title" content="[^"]+">/], ["twitter:description", /<meta name="twitter:description" content="[^"]{40,}">/], ["twitter:image", /<meta name="twitter:image" content="https:\/\/kahransingh\.com\/[^"]+">/], ["site stylesheet", /href="\/style\.css"/], ["version a, set without JS", /<html lang="en" data-v="a">/], ["nav with about current", /<a href="\/about\.html" class="active" aria-current="page">about<\/a>/], ["nav name to the current home", /<a href="\/" class="nav-name">kahran<\/a>/], ["no way to an earlier version (23 Nov: the main sections are reached without going back through one)", /^(?![\s\S]*<a href="\/v[123]\/)/], ["mobile header", /<a href="\/" class="mobile-header">kahran<\/a>/]];
  for (const [label, re] of meta) if (!re.test(h)) throw new Error(`about.html lacks ${label}`);
  if (/<meta name="robots"/.test(h)) throw new Error("about.html carries a robots meta; the live About is indexable");
  for (const k of ["og:image", "twitter:image"]) { const u = new RegExp(`(?:property|name)="${k}" content="https://kahransingh\\.com(/[^"]+)"`).exec(h)[1]; if (!existsSync(path.join(ROOT, u))) throw new Error(`about.html ${k} ${u} is not on disk`); }
  // only version a: no other variant, no switcher, no ask header, no tune
  if (/class="v v-[bcd]"|<header class="ask"|tune\.js|[?&]tune\b|href="\?v=/.test(h)) throw new Error("about.html carries a version switcher, another variant or the tune panel");
  const scripts = [...h.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  const allowed = (attrs, body) => /googletagmanager\.com/.test(attrs) || /gtag\('config'/.test(body) || attrs.includes('id="units"') || attrs.includes('src="/about.js"') || attrs.includes('src="/track.js"');
  for (const [, attrs] of scripts.filter(([, a, b]) => !allowed(a, b))) throw new Error(`about.html carries a script beyond analytics, its facts and /about.js: <script${attrs}>`);
  if (readFileSync(path.join(ROOT, "about.js"), "utf8") !== readFileSync(path.join(ROOT, "studies", "27", "kin.js"), "utf8")) throw new Error("about.js is not 27's kin.js byte for byte");
  // every fact: once, its markup word for word 27 a's (the flow view's link moved to /v2/#flow), inside the row years.json gives it
  const L = JSON.parse(readFileSync(path.join(ROOT, "studies", "27", "links.json"), "utf8")), Y = JSON.parse(readFileSync(path.join(ROOT, "studies", "27", "years.json"), "utf8"));
  const main = /<main>([\s\S]*?)<\/main>/.exec(h)?.[1] || "", a27 = /<div class="v v-a" data-v="a">([\s\S]*?)<div class="v v-b"/.exec(study)[1].replaceAll('"/#flow"', '"/v2/#flow"');
  const spans = new Map([...a27.matchAll(/<span class="f" data-id="([^"]+)">[\s\S]*?<\/span>/g)].map((m) => [m[1], m[0]]));
  const ids = [...main.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]);
  if (ids.length !== L.facts.length || new Set(ids).size !== L.facts.length) throw new Error(`about.html holds ${ids.length} facts (${new Set(ids).size} distinct); 27 has ${L.facts.length}`);
  for (const [id, sp] of spans) if (!main.includes(sp)) throw new Error(`about.html: ${id} is not 27 a's, word for word`);
  // Beyond the facts, version a is carried whole, with exactly two recorded changes: /#flow is /v2/#flow, and the tools caption,
  // 07's "the five ideas on the home page" (written for the five-idea wall), counts the ideas from IDEAS in /v2/home.js.
  const homeJs = readFileSync(path.join(ROOT, "v2", "home.js"), "utf8");
  const nIdeas = new Function(homeJs.slice(homeJs.indexOf("var IDEAS"), homeJs.indexOf("];", homeJs.indexOf("var IDEAS")) + 2) + "; return IDEAS")().length;
  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const OLD = '<span data-t="p" class="from">the five ideas on the <a href="/">home page</a>';
  const listed = (a27.slice(a27.indexOf('data-id="lift:tools"'), a27.indexOf(OLD)).match(/data-id="item:/g) || []).length;
  const NEW = `<span data-t="p" class="from">${listed === nIdeas ? "the " + NUM[nIdeas] : NUM[listed] + " of the " + NUM[nIdeas]} ideas on the <a href="/">home page</a>`;
  if (a27.split(OLD).length !== 2) throw new Error("27 a's tools caption is no longer 07's \"the five ideas on the home page\"; look again at the recorded change");
  const aboutA = /<div class="v v-a" data-v="a">([\s\S]*?)<\/main>/.exec(h)?.[1].replace(/\n$/, "") ?? "";
  if (aboutA !== a27.replace(OLD, NEW).replace(/\n$/, "")) throw new Error("about.html's version a is not 27 a with only its two recorded changes (the flow link, the ideas count)");
  if (/\bfive ideas\b/.test(h) && nIdeas !== 5) throw new Error(`about.html says "five ideas"; the home has ${nIdeas}`);
  const rows = [...main.matchAll(/<div class="yr( empty)?" data-y="([^"]+)">([\s\S]*?)(?=<div class="yr|<\/div><\/div>\s*<p class="close">)/g)];
  if (rows.map((x) => x[2]).join() !== Y.rows.join()) throw new Error(`about.html's years are ${rows.map((x) => x[2]).join()}, 27's ${Y.rows.join()}`);
  const place = Object.fromEntries(Y.facts.map((f) => [f.id, f.row]));
  for (const [, , row, inner] of rows) for (const m of inner.matchAll(/data-id="([^"]+)"/g)) if (place[m[1]] !== row) throw new Error(`about.html: ${m[1]} sits in ${row}, 27 puts it in ${place[m[1]]}`);
  // the poems (Kahran, 9 Nov: "I'm confused why all the poems were at the beginning. I thought things were broken up by year."):
  // each in the year studies/27/poem-years.json evidences; the ones with no evidence one line in now, not a wall of titles
  const PY = JSON.parse(readFileSync(path.join(ROOT, "studies", "27", "poem-years.json"), "utf8")), poems = JSON.parse(readFileSync(path.join(ROOT, "v2", "data.json"), "utf8")).poems;
  const rowHas = Object.fromEntries(rows.map(([, , row, inner]) => [row, [...inner.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1])]));
  const where = (id) => Object.keys(rowHas).find((r) => rowHas[r].includes(id));
  for (const p of poems) {
    const e = PY.poems[p.slug], u = PY.undated[p.slug];
    if (!e === !u) throw new Error(`poem ${p.slug} is in ${e ? "both" : "neither"} of poem-years.json's poems and undated`);
    const at = where(`poem:${p.slug}`);
    if (e && at !== (e.year >= 2026 ? "now" : String(e.year))) throw new Error(`about.html: ${p.slug} sits in ${at}; its evidence (${e.how}) says ${e.year}`);
    if (u && at) throw new Error(`about.html: ${p.slug} has no evidenced year but sits in ${at} on its own`);
  }
  const nU = Object.keys(PY.undated).length;
  if (nU && (where("more:poems") !== "now" || !main.includes(`<a class="u" href="/poetry.html">and ${nU} more poems</a>`))) throw new Error(`about.html: the ${nU} undated poems are not the one line "and ${nU} more poems" in now`);
  const perRow = Object.entries(rowHas).map(([r, ids]) => [r, ids.filter((id) => id.startsWith("poem:")).length]).sort((a, b) => b[1] - a[1]), capP = Math.ceil(poems.length / 3);
  if (rowHas.now.some((id) => id.startsWith("poem:"))) throw new Error("about.html: now holds poem titles; a poem goes in its year or in the undated line");
  if (perRow[0][1] > capP) throw new Error(`about.html: ${perRow[0][0]} holds ${perRow[0][1]} poem titles, more than a third of the ${poems.length} poems`);
  // without JS: every fact's words are in the page's own markup
  const ENT = { amp: "&", middot: "·", rsquo: "’", mdash: "—", ndash: "–", nbsp: " ", rarr: "→", quot: '"' };
  const text = main.replace(/<img [^>]*alt="([^"]*)"[^>]*>/g, " $1 ").replace(/<[^>]+>/g, " ").replace(/&([a-z]+);/g, (m, e) => ENT[e] ?? m).replace(/\s+/g, " ");
  const missing = L.facts.filter((f) => f.text && f.text.split(" / ").some((t) => !text.includes(t.replace(/\s+/g, " ").trim())));
  if (missing.length) throw new Error(`without JS, about.html lacks "${missing[0].text.slice(0, 50)}" (${missing.length} facts)`);
  let links = 0;
  if (/"\/#flow"/.test(h)) throw new Error("about.html still links /#flow; the flow view is /v2/#flow");
  for (const m of h.matchAll(/(?:href|src)="([^"#?]+)/g)) {
    const u = m[1]; if (/^(https?:|mailto:)/.test(u)) continue;
    let p = path.join(ROOT, u); if (u.endsWith("/")) p = path.join(p, "index.html");
    if (!existsSync(p)) throw new Error(`about.html: ${u} does not resolve`); links++;
  }
  for (const m of h.matchAll(/"h":"(\/[^"#?]*)/g)) { let p = path.join(ROOT, m[1]); if (m[1].endsWith("/")) p = path.join(p, "index.html"); if (!existsSync(p)) throw new Error(`about.html: a fact opens ${m[1]}, not on disk`); links++; }
  const YEARS = /const YEARS = '([^']+)'/.exec(readFileSync(path.join(ROOT, "v4", "stone.js"), "utf8"))?.[1];
  if (YEARS !== "/about.html") throw new Error(`the stone's year facet opens ${YEARS}, not /about.html`);
  return `${meta.length} page rules, ${L.facts.length} facts word for word in ${Y.rows.length} years, ${poems.length - nU} poems in their evidenced years (at most ${perRow[0][1]} in a row, in ${perRow[0][0]}) and ${nU} as one undated line, version a whole but for the flow link and the ideas count (${NUM[listed]} of ${NUM[nIdeas]}), ${L.facts.length - missing.length} readable without JS, ${links} internal links on disk, a rebuild is a no-op, the stone's YEARS is /about.html`;
});

/* Studies 14 on are canvas/script pieces (the stone, the crossing): a dial is
   read by CSS (its fallback must equal defaults.json) or by script (the key
   quoted in one of the study's own .html/.js files). Every dial is read
   somewhere; the study loads tune.js. 06–13 keep the CSS-only rule above. */
function scriptDials(n) {
  const dir = path.join(ROOT, "studies", n);
  const f = path.join(dir, "defaults.json");
  if (!existsSync(f)) throw new Error(`study ${n} has no defaults.json`);
  const d = JSON.parse(readFileSync(f, "utf8"));
  const src = readdirSync(dir).filter((x) => /\.(html|js|mjs)$/.test(x) && x !== "check.mjs" && x !== "tune.js")
    .map((x) => readFileSync(path.join(dir, x), "utf8")).join("\n");
  const css = new Map([...src.matchAll(/var\(--([a-z0-9-]+),\s*([^)]+)\)/g)].map((m) => [m[1], m[2].trim()]));
  for (const [k, v] of Object.entries(d)) {
    if (css.has(k)) { if (Number(css.get(k)) !== Number(v) && css.get(k) !== String(v)) throw new Error(`study ${n}: "${k}" falls back to ${css.get(k)} in CSS, defaults.json says ${v}`); continue; }
    if (src.includes(`var(--${k})`)) continue; // no fallback: the value only ever comes from defaults.json via tune.js
    const decl = new RegExp(`--${k}:\\s*([^;]+);`).exec(src);
    if (decl) { if (Number(decl[1]) !== Number(v) && decl[1].trim() !== String(v)) throw new Error(`study ${n}: --${k} is ${decl[1].trim()} in CSS, defaults.json says ${v}`); continue; }
    if (!new RegExp(`['"\`]${k.replace(/[-]/g, "\\-")}['"\`]`).test(src)) throw new Error(`study ${n}: "${k}" is in defaults.json but nothing reads it`);
  }
  if (!/<script[^>]+src="[^"]*tune\.js"/.test(src)) throw new Error(`study ${n} does not load tune.js`);
  return Object.keys(d).length;
}

checkNow("tune: every dial lives in defaults.json and the CSS fallback equals it", () => {
  let dials = 0;
  for (const n of TUNED) {
    if (n >= "14") { dials += scriptDials(n); continue; }
    const f = path.join(ROOT, "studies", n, "defaults.json");
    if (!existsSync(f)) throw new Error(`study ${n} has no defaults.json`);
    const d = JSON.parse(readFileSync(f, "utf8"));
    const h = studyHtml(n);
    const used = new Map([...h.matchAll(/var\(--([a-z0-9-]+),\s*([^)]+)\)/g)].map((m) => [m[1], m[2].trim()]));
    for (const [k, v] of Object.entries(d)) {
      if (!used.has(k)) throw new Error(`study ${n}: "${k}" is in defaults.json but the CSS never reads it`);
      if (used.get(k) !== String(v)) throw new Error(`study ${n}: "${k}" falls back to ${used.get(k)} in CSS, defaults.json says ${v}`);
      dials++;
    }
    for (const k of used.keys()) if (!(k in d)) throw new Error(`study ${n}: CSS reads --${k}, not in defaults.json`);
    if (!/<script src="tune\.js"><\/script>/.test(h)) throw new Error(`study ${n} does not load tune.js`);
  }
  return `${dials} dials across ${TUNED.length} studies, fallbacks match`;
});

checkNow("every link out of a study resolves", () => {
  let n_int = 0, n_ext = 0;
  for (const n of SINCE06) {
    for (const m of studyHtml(n).matchAll(/(?:href|src)="([^"#?]+)/g)) {
      const u = m[1];
      if (u.includes("${")) continue; // a template literal in the page's script, built at run time, not a link on disk
      if (/^(https?:|mailto:|data:)/.test(u)) { n_ext++; continue; }
      let p = u.startsWith("/") ? path.join(ROOT, u) : path.join(ROOT, "studies", n, u);
      if (p.endsWith("/")) p = path.join(p, "index.html");
      if (!existsSync(p)) throw new Error(`study ${n}: ${u} does not resolve`);
      n_int++;
    }
  }
  return `${n_int} internal targets exist on disk, ${n_ext} external left to the link audit`;
});

// Kahran, 7 Nov 2026: poems out for submission come off the site; a study built before that
// carried one back in its door data (26, merged 8 Nov). Every poem a study's data can reach must
// still be a page on the site.
checkNow("no study reaches a poem that is off the site", () => {
  const live = new Set(readdirSync(path.join(ROOT, "poems")).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5)));
  let n = 0, files = 0;
  const walk = (x, where) => {
    if (Array.isArray(x)) return x.forEach((v) => walk(v, where));
    if (!x || typeof x !== "object") return;
    for (const [k, v] of Object.entries(x)) {
      const slugs = k === "poems" && Array.isArray(v) ? v.filter((s) => typeof s === "string") : (k === "poem" || k === "slug") && typeof v === "string" ? [v] : [];
      for (const s of slugs) { if (s.includes("/") || s.includes(" ")) continue; n++; if (!live.has(s)) throw new Error(`${where}: "${s}" is not a poem on the site`); }
      walk(v, where);
    }
  };
  for (const n2 of SINCE06) {
    const dir = path.join(ROOT, "studies", n2);
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) { files++; walk(JSON.parse(readFileSync(path.join(dir, f), "utf8")), `studies/${n2}/${f}`); }
  }
  return `${n} poem references in ${files} study data files, all pages on the site`;
});

checkNow("the wall is six ideas with Home the sixth, the noscript copy agrees, and the system's working name never shows (the wall's home, /v2/)", () => {
  const r = run("node", ["tools/test_wall.mjs"], ROOT);
  const oks = (r.out.match(/^ok /gm) || []).length;
  if (!r.ok) throw new Error(r.out.trim().split("\n").filter((l) => l.startsWith("FAIL")).join(" | ") || r.out.trim());
  return `${oks} checks, rendered at 1200x800 and 390x844`;
});

checkNow("Right now (on /v2/ only): the tools line still opens the wall; each line after it opens a short note whose link lives in v2/right-now.json", () => {
  const r = run("node", ["tools/test_right_now.mjs"], ROOT);
  const oks = (r.out.match(/^ok /gm) || []).length;
  if (!r.ok) throw new Error(r.out.trim().split("\n").filter((l) => l.startsWith("FAIL")).join(" | ") || r.out.trim());
  return `${oks} checks, rendered at 1200x800 and 390x844`;
});

checkNow("the home is the stone: every facet yields and nothing lies over the poem, the crossing lands on the next masses cut, the line and the chain recounted, the six ideas opened on this world and the years reached", () => {
  const r = run("node", ["tools/test_home.mjs"], ROOT);
  if (!r.ok) throw new Error(r.out.trim().split("\n").filter((l) => l.startsWith("FAIL")).slice(0, 4).join(" | ") || r.out.trim().split("\n").slice(-4).join(" | "));
  return r.out.trim().split("\n").filter((l) => l.startsWith("PASS the home")).map((l) => l.replace(/^PASS the home: /, "")).join("; ");
});

checkNow("idea details: coverage, audited graph, public provenance", () => {
  const r = run("node", ["tools/test_idea_details.mjs"], ROOT);
  if (!r.ok) throw new Error(r.out.trim().split("\n").slice(-6).join(" | "));
  return r.out.trim().split("\n").filter((l) => l.startsWith("PASS")).map((l) => l.replace(/^PASS /, "")).join("; ");
});

checkNow("every page carries the Analytics tag, and track.js still finds what it counts", () => {
  // Page views need the gtag snippet on every page a visitor can land on. Exempt, each for a reason:
  //   studies/NN/  working drafts, opened inside the studies rail (which is tagged), so a tag there would count twice;
  //   redirect stubs (meta refresh) hand the visitor on to a tagged page;
  //   lately/record/  tools/weekly_record.py rewrites it each week from its template, which carries the tag, and refuses
  //                   to overwrite a hand edit, so it picks the tag up on the next run rather than by hand.
  // Not walked: what _config.yml's `exclude` keeps out of the Pages (Jekyll) build, so never served (tools/ holds build
  // sources such as the NYE templates). Read from the file itself, so taking a path out of `exclude` brings it back here.
  const EXCLUDED = (/^exclude:\n((?:[ \t]+-[^\n]*\n?)+)/m.exec(readFileSync(path.join(ROOT, "_config.yml"), "utf8")) || [, ""])[1]
    .split("\n").map((l) => l.replace(/^\s*-\s*/, "").replace(/\/$/, "").trim()).filter(Boolean);
  if (!EXCLUDED.includes("tools")) throw new Error("_config.yml no longer excludes tools/ (its build sources would be served untagged)");
  const TAG = /googletagmanager\.com\/gtag\/js\?id=G-H63H3KD6WQ[\s\S]*gtag\('config', 'G-H63H3KD6WQ'\)/;
  const pages = [];
  (function walk(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const p = path.join(dir, e.name);
      if (EXCLUDED.includes(path.relative(ROOT, p))) continue;
      if (e.isDirectory()) walk(p); else if (e.name.endsWith(".html")) pages.push(path.relative(ROOT, p));
    }
  })(ROOT);
  let tagged = 0, exempt = 0;
  for (const rel of pages) {
    const h = readFileSync(path.join(ROOT, rel), "utf8");
    if (/^studies\/\d/.test(rel) || /http-equiv=["']refresh/i.test(h) || rel === "lately/record/index.html") { exempt++; continue; }
    if (!TAG.test(h)) throw new Error(`${rel} has no Google Analytics tag (G-H63H3KD6WQ)`);
    tagged++;
  }
  if (!/G-H63H3KD6WQ/.test(readFileSync(path.join(TOOLS, "weekly_record.py"), "utf8"))) throw new Error("tools/weekly_record.py's page template lost the Analytics tag");
  // track.js reads the markup rather than hooking the page scripts, so a renamed class would silently stop counting.
  const has = (f, needle, what) => { if (!readFileSync(path.join(ROOT, f), "utf8").includes(needle)) throw new Error(`${f} no longer has ${what}, which track.js counts`); };
  has("v2/home.js", "'idea-trigger'", "the tile button .idea-trigger");
  has("v2/home.js", "'idea-detail ", "the panel .idea-detail");
  has("v2/index.html", 'id="doing-tools"', "the flow view's line #doing-tools");
  has("v2/index.html", 'class="doing-item" data-line=', "the Right now notes .doing-item[data-line]");
  has("v4/stone.js", "new CustomEvent('home:track'", "the stone's home:track events");
  has("v4/work.js", "new CustomEvent('home:track'", "the working's home:track event");
  has("v3/stone.js", "new CustomEvent('home:track'", "the earlier stone's home:track events (/v3/)");
  has("v2/about.html", 'id="word-pile"', "the quote pile #word-pile");
  has("v1/about.html", 'id="word-pile"', "the quote pile #word-pile");
  has("poems/related.js", "'stanza explore-slide'", "the related poems .explore-slide");
  has("photography.html", 'id="lightbox"', "the lightbox #lightbox");
  has("photography.html", 'id="lightbox-img"', "the lightbox picture #lightbox-img");
  has("photography.html", "lightbox.classList.add('active')", "the lightbox's open state .active");
  for (const f of ["index.html", "v3/index.html", "v2/index.html", "about.html", "v2/about.html", "v1/about.html", "photography.html"]) has(f, '<script src="/track.js"></script>', "<script src=\"/track.js\">");
  has("poems/related.js", "s.src = '/track.js'", "the line that loads /track.js on every poem");
  return `${tagged} pages tagged, ${exempt} exempt (study drafts, redirects, the weekly record copy); track.js loaded on the home (the stone, /v3/ and /v2/), the three Abouts, the photography page and every poem`;
});

// The New Year's Eve invitations (/nye/, built by tools/nye/build.mjs): noindex, no guest list in the repo, a preview per invite.
{ const { checks } = await import("./tools/nye/checks.mjs"); for (const [name, fn] of Object.entries(checks)) checkNow(name, fn); }

// The Provincetown invitations (/ptown/, built by tools/ptown/build.mjs): boards equal a build, the invite template on invented guests.
{ const { checks } = await import("./tools/ptown/checks.mjs"); for (const [name, fn] of Object.entries(checks)) checkNow(name, fn); }

process.exit(0)
