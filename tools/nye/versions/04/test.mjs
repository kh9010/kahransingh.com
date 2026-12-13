#!/usr/bin/env node
// Version 04, the other half, driven at phone sizes on its sample page (/nye/versions/04/, the test guest):
// two matched guests get the same edge, the ticket arrives whole and tears once, each half ends at the screen's
// edge where its match's will meet it, the tear is remembered, reduced motion fades, no script shows it torn,
// and the answer still goes out on WhatsApp.
//   node tools/nye/versions/04/test.mjs              checks only
//   SHOTS=<dir> node tools/nye/versions/04/test.mjs  also writes screenshots
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { launch, serve, waitFor } from '../../chrome.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const SHOTS = process.env.SHOTS
const PAGE = '/nye/versions/04/'
const html = readFileSync(path.join(ROOT, PAGE, 'index.html'), 'utf8')
const data = JSON.parse(/<script type="application\/json" id="d">([\s\S]*?)<\/script>/.exec(html)[1])

let failed = 0
const ok = (cond, what) => { console.log((cond ? 'ok ' : 'FAIL ') + what); if (!cond) failed++ }

// The pair: two invites carrying the same pair, one on each side, get the same torn edge and the same paper.
{
  const parts = createRequire(import.meta.url)(path.join(HERE, 'parts.cjs'))
  const dials = JSON.parse(readFileSync(path.join(HERE, 'defaults.json'), 'utf8'))
  const esc = (s) => String(s), c = (k) => k
  const one = (names, halves) => parts({ inv: { slug: 'x-000000', names, halves }, C: {}, two: names.length > 1, c, esc, dials }).parts.TICKETS
  const a = one(['Meera'], [{ pair: 'p7', side: 'a' }]), b = one(['Dev'], [{ pair: 'p7', side: 'b' }]), z = one(['Kiran'], [{ pair: 'q2', side: 'b' }])
  const edgeOf = (t) => (/class="piece mine"><span class="lip"[^>]*><\/span><span class="paper" style="clip-path: polygon\(([^)]*)\)/.exec(t) || [])[1].split(', ').filter((p) => !/^(0|100%) (0|100%)$/.test(p)).sort().join()
  const hueOf = (t) => /data-hue="(\d)"/.exec(t)[1]
  ok(edgeOf(a) === edgeOf(b) && hueOf(a) === hueOf(b), 'pair: matched guests hold the same edge, mirrored, on the same paper')
  ok(edgeOf(a) !== edgeOf(z), 'pair: another pair tears differently')
  ok(/side-a/.test(a) && /side-b/.test(b), 'pair: one holds the left half, the other the right')
}

const { server, base } = await serve([ROOT])
const { cdp, close } = await launch()
const shot = async (name, full) => {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  const m = await cdp.send('Page.getLayoutMetrics')
  const clip = full ? { x: 0, y: 0, width: m.cssContentSize.width, height: m.cssContentSize.height, scale: 1 } : undefined
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!full, ...(clip ? { clip } : {}) })
  writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'))
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let navigated = []
cdp.handlers.push((m) => { if (m.method === 'Fetch.requestPaused') { navigated.push(m.params.request.url); cdp.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'Aborted' }).catch(() => {}) } })
await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*wa.me*' }, { urlPattern: '*googletagmanager*' }, { urlPattern: '*google-analytics*' }] })

const load = async (w, h, reduce) => {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] })
  await cdp.send('Page.navigate', { url: base + PAGE + '?' + Math.random() })
  await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.getElementById('tickets')`), 'the page')
  await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`), 'the font', 15000).catch(() => console.log('note: font did not load; fallback face'))
}
const opacity = (sel) => `parseFloat(getComputedStyle(document.querySelector('${sel}')).opacity)`
// Where each kept half's torn edge ends up, against the side of the screen its match's half will come from.
const edges = `[...document.querySelectorAll('.ticket')].map((t) => { const r = t.querySelector('.mine').getBoundingClientRect(), reach = parseFloat(t.style.getPropertyValue('--reach')), a = t.classList.contains('side-a'); return a ? Math.round(innerWidth - (r.right - r.width * reach)) : Math.round(r.left + r.width * reach) })`

try {
  for (const [w, h] of [[390, 844], [360, 740]]) {
    await load(w, h, false)
    await cdp.eval(`localStorage.clear()`)
    await load(w, h, false)
    await sleep(1200)
    ok(await cdp.eval(`!document.getElementById('tickets').classList.contains('torn')`), `${w}x${h}: the ticket arrives whole`)
    ok(await cdp.eval(`${opacity('.reveal')} === 0`), `${w}x${h}: the hook waits for the tear`)
    ok(await cdp.eval(`document.documentElement.scrollWidth <= innerWidth`), `${w}x${h}: nothing scrolls sideways`)
    const fits = await cdp.eval(`[...document.querySelectorAll('.mine')].every((m) => { const n = m.querySelector('.name').getBoundingClientRect(), s = m.querySelector('.spot').getBoundingClientRect(); return n.left >= s.left && n.right <= s.right && n.top >= s.top && n.bottom <= s.bottom })`)
    ok(fits, `${w}x${h}: each name sits on its own half, clear of the tear`)
    ok(await cdp.eval(`document.getElementById('tickets').getBoundingClientRect().bottom <= innerHeight`), `${w}x${h}: the whole ticket is on the first screen`)
    await shot(`${w}x${h}-1-whole`)
    await sleep(2400)
    await shot(`${w}x${h}-2-peek`)
    await cdp.eval(`localStorage.clear(); location.reload()`); await sleep(400)
    await waitFor(() => cdp.eval(`!!document.getElementById('tickets')`), 'reload')
    await sleep(900)
    await cdp.eval(`document.getElementById('tickets').click()`)
    await sleep(380)
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.gone')).transform !== 'none'`), `${w}x${h}: the far half comes away along the line`)
    await shot(`${w}x${h}-3-tearing`)
    await sleep(2600)
    ok(await cdp.eval(`[...document.querySelectorAll('.gone')].every((g) => parseFloat(getComputedStyle(g).opacity) === 0)`), `${w}x${h}: the other half is gone`)
    const e = await cdp.eval(edges)
    ok(await cdp.eval(`innerWidth`) === w && e.every((d) => Math.abs(d) <= 1), `${w}x${h}: each kept half's torn edge meets the screen's edge (${e.join(', ')}px off)`)
    ok(await cdp.eval(`${opacity('.reveal')} === 1`), `${w}x${h}: the hook shows once torn`)
    ok(await cdp.eval(`document.getElementById('reveal').getBoundingClientRect().bottom <= innerHeight`), `${w}x${h}: the hook is on the first screen`)
    ok(await cdp.eval(`document.documentElement.scrollWidth <= innerWidth`), `${w}x${h}: the moved halves do not scroll the page sideways`)
    await shot(`${w}x${h}-4-torn`)
    await load(w, h, false); await sleep(300)
    ok(await cdp.eval(`(() => { const t = document.getElementById('tickets'); return t.classList.contains('torn') && t.classList.contains('instant') })()`), `${w}x${h}: a second visit lands on the torn ticket, no replay`)
    await shot(`${w}x${h}-5-page`, true)
  }

  await cdp.eval(`localStorage.clear()`); await load(390, 844, true); await sleep(400)
  await cdp.eval(`document.getElementById('tickets').click()`); await sleep(60)
  ok(await cdp.eval(`document.querySelector('.gone').getAnimations().some((a) => a.animationName === 'fadeout')`), 'reduced motion: the other half fades')
  ok(await cdp.eval(`!document.querySelector('.gone').getAnimations().some((a) => a.animationName === 'rip')`), 'reduced motion: no rip')
  ok(await cdp.eval(`!document.querySelector('.mine').getAnimations().length`), 'reduced motion: the kept half does not glide')

  await cdp.send('Emulation.setScriptExecutionDisabled', { value: true })
  await load(390, 844, false); await sleep(300)
  ok(await cdp.eval(`getComputedStyle(document.querySelector('.gone')).display === 'none' && ${opacity('.reveal')} === 1`), 'no script: the ticket shows torn, the hook shown')
  await shot('390x844-6-noscript')
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: false })

  await cdp.eval(`localStorage.clear()`); await load(390, 844, false)
  const two = data.names.length > 1
  ok(await cdp.eval(`document.querySelectorAll('.ticket').length`) === data.names.length, `a ticket for each name (${data.names.length})`)
  ok(await cdp.eval(`[...document.querySelectorAll('#rsvp [data-a]')].every((a) => a.href.startsWith('https://wa.me/'))`), 'RSVP: every answer is a WhatsApp link without script too')
  await cdp.eval(`document.querySelector('[data-a="yes"]').click()`); await sleep(150)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'yes', 'RSVP: yes shows the question')
  await cdp.eval(`document.getElementById('rsvp').scrollIntoView()`); await shot('390x844-7-question')
  navigated = []
  await cdp.eval(`(() => { const t = document.querySelectorAll('.st.yes textarea'); t[0].value = 'Old Hindi film songs'; document.querySelector('form.q').requestSubmit() })()`)
  await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
  const msg = decodeURIComponent(((navigated.find((u) => u.includes('wa.me')) || '').split('text=')[1] || '').replace(/\+/g, ' '))
  ok(msg.includes(data.label) && msg.includes(data.t.answer_yes) && msg.includes('Old Hindi film songs'), `RSVP: Send opens WhatsApp with names, answer and their line ("${msg.replace(/\n/g, ' / ')}")`)
  await cdp.eval(`document.getElementById('rsvp').scrollIntoView()`); await shot('390x844-8-done')
  await load(390, 844, false)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done', 'RSVP: a second visit remembers the answer')
  if (two) {
    await cdp.eval(`document.querySelector('.change').click()`); await sleep(100)
    await cdp.eval(`document.querySelector('[data-a="one"]').click()`); await sleep(100)
    ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'one', 'RSVP: "just one of us" asks which')
  }
} catch (e) { console.log('FAIL ' + e.message); failed++ } finally { close(); server.close() }
process.exit(failed ? 1 : 0)
