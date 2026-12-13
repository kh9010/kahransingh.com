#!/usr/bin/env node
// Version 03, the table: drives its sample (the test guest, a couple) and a single built on the fly, at phone sizes.
// The cards set down, the blank card moves once and the note under it opens, remembered; reduced motion fades; no
// script shows it open; the answer composes the WhatsApp reply; its link preview is a 1200x630 JPEG under 300 KB.
//   node tools/nye/versions/03/test.mjs              checks only
//   SHOTS=<dir> node tools/nye/versions/03/test.mjs  also writes screenshots
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { launch, serve, waitFor } from '../../chrome.mjs'
import { render, sources } from '../../build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const SHOTS = process.env.SHOTS
const sample = path.join(ROOT, 'nye', 'versions', '03', 'index.html')
if (!existsSync(sample)) { console.log('FAIL no sample at nye/versions/03/'); process.exit(1) }
const data = JSON.parse(/<script type="application\/json" id="d">([\s\S]*?)<\/script>/.exec(readFileSync(sample, 'utf8'))[1])
const S = sources()
const single = render({ slug: 'one-guest-000000', names: [data.names[0]], note: 'A note for one guest, long enough to wrap across a few lines of the letter.' }, '03', S).page

let failed = 0
const ok = (cond, what) => { console.log((cond ? 'ok ' : 'FAIL ') + what); if (!cond) failed++ }
const { server, base } = await serve([ROOT], (req, rsp, u) => { if (u.pathname !== '/__single/') return false; rsp.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); rsp.end(single); return true })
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

const load = async (w, h, { reduce = false, at = '/nye/versions/03/' } = {}) => {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] })
  await cdp.send('Page.navigate', { url: base + at + '?' + Math.random() })
  await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.getElementById('key')`), 'the page')
  await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`), 'the font', 15000).catch(() => console.log('note: font did not load; fallback face'))
}
const fresh = async (w, h, o) => { await load(w, h, o); await cdp.eval(`localStorage.clear()`); await load(w, h, o) }
// how far the blank card has travelled toward where the tap puts it: 0 at rest, 1 moved aside
const moved = `(() => { const r = parseFloat(getComputedStyle(document.querySelector('.key .pc')).rotate) || 0, end = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--slide-turn')); return Math.round(r / end * 100) / 100 })()`
const told = `document.getElementById('m').classList.contains('told')`
const sheetShown = `(() => { const s = document.querySelector('.sheet'), l = document.getElementById('letter'); return getComputedStyle(s).opacity === '1' && l.getBoundingClientRect().height > s.offsetHeight * .9 })()`
const namesFit = `[...document.querySelectorAll('.pc.mine')].filter((c) => c.offsetParent).every((c) => { const n = c.querySelector('.nm').getBoundingClientRect(), f = c.getBoundingClientRect(); return n.width > 10 && n.left >= f.left + 4 && n.right <= f.right - 4 && n.top >= f.top && n.bottom <= f.bottom })`

try {
  for (const [w, h] of [[390, 844], [360, 740]]) {
    await fresh(w, h)
    await sleep(1700)
    ok(!(await cdp.eval(told)), `${w}x${h}: the table arrives with the note still under the blank card`)
    ok(await cdp.eval(`document.documentElement.scrollWidth <= innerWidth`), `${w}x${h}: nothing scrolls sideways`)
    ok(await cdp.eval(`document.querySelectorAll('.pc.mine').length === 2 && [...document.querySelectorAll('.pc.mine .nm')].map((n) => n.textContent).sort().join() === ${JSON.stringify(data.names.slice().sort().join())}`), `${w}x${h}: a couple's table sets two places with their names`)
    ok(await cdp.eval(`[...document.querySelectorAll('.pc.blank')].filter((c) => c.offsetParent).length === 2 && [...document.querySelectorAll('.pc.blank')].every((c) => !c.textContent.trim())`), `${w}x${h}: and two places with blank cards`)
    ok(await cdp.eval(namesFit), `${w}x${h}: each name sits inside its card's frame`)
    ok(await cdp.eval(`document.getElementById('table').getBoundingClientRect().bottom <= innerHeight`), `${w}x${h}: the whole table is on the first screen`)
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.sheet')).opacity === '0' && document.getElementById('letter').getBoundingClientRect().height < 2`), `${w}x${h}: the letter is not shown before the tap`)
    await shot(`${w}x${h}-1-before`)
    await cdp.eval(`document.getElementById('key').click()`)
    await sleep(280)
    const mid = await cdp.eval(moved)
    ok(mid > .1 && mid < .95, `${w}x${h}: the blank card moves aside (mid-way ${mid})`)
    await sleep(520)
    await shot(`${w}x${h}-2-during`)
    await sleep(1600)
    ok(await cdp.eval(told) && (await cdp.eval(moved)) === 1, `${w}x${h}: the card lies moved aside`)
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.tuck')).opacity === '0'`), `${w}x${h}: the tucked note is lifted away`)
    ok(await cdp.eval(sheetShown), `${w}x${h}: the letter is open`)
    ok(await cdp.eval(`document.querySelector('.sheet').getBoundingClientRect().top < innerHeight - 80`), `${w}x${h}: the letter opens on the first screen`)
    ok(await cdp.eval(`document.getElementById('key').getAttribute('aria-expanded') === 'true'`), `${w}x${h}: the button says it is open`)
    await shot(`${w}x${h}-3-after`)
    await load(w, h)
    await sleep(200)
    ok(await cdp.eval(`${told} && document.getElementById('table').classList.contains('instant')`), `${w}x${h}: a second visit lands on it open, no replay`)
    ok(await cdp.eval(`document.documentElement.scrollWidth <= innerWidth`), `${w}x${h}: nothing scrolls sideways once open`)
    await shot(`${w}x${h}-4-page`, true)
  }

  // a single: one place with their name, one blank
  for (const [w, h] of [[390, 844], [360, 740]]) {
    await fresh(w, h, { at: '/__single/' }); await sleep(1700)
    ok(await cdp.eval(`[...document.querySelectorAll('.pc.mine')].filter((c) => c.offsetParent).length === 1 && [...document.querySelectorAll('.pc.blank')].filter((c) => c.offsetParent).length === 1`), `single ${w}x${h}: one place named, one blank`)
    ok(await cdp.eval(namesFit), `single ${w}x${h}: the name sits inside its card's frame`)
    await shot(`single-${w}x${h}-1-before`)
    await cdp.eval(`document.getElementById('key').click()`); await sleep(2400)
    ok(await cdp.eval(sheetShown), `single ${w}x${h}: the tap opens the letter`)
    await shot(`single-${w}x${h}-4-page`, true)
  }

  // reduced motion: no slide, no nudge; the letter is there at once and fades in
  await fresh(390, 844, { reduce: true }); await sleep(300)
  ok(await cdp.eval(`document.querySelector('.key .pc').getAnimations().every((a) => a.animationName === 'fadein')`), 'reduced motion: the blank card fades in, never drops or nudges')
  await cdp.eval(`document.getElementById('key').click()`); await sleep(60)
  ok((await cdp.eval(moved)) === 1, 'reduced motion: the card is aside at once, no slide')
  ok(await cdp.eval(`getComputedStyle(document.querySelector('.letter')).gridTemplateRows !== '0px'`) && await cdp.eval(`document.getElementById('letter').getBoundingClientRect().height > 50`), 'reduced motion: the letter is open at once')
  ok(await cdp.eval(`document.querySelector('.sheet').getAnimations().some((a) => a.animationName === 'fadein')`), 'reduced motion: it fades in instead')

  // no script: the page reads whole, the letter open
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: true })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await cdp.send('Page.navigate', { url: base + '/nye/versions/03/?' + Math.random() })
  await waitFor(() => cdp.eval(`document.readyState === 'complete'`), 'the page'); await sleep(300)
  ok(await cdp.eval(`!document.documentElement.classList.contains('js') && getComputedStyle(document.querySelector('.sheet')).opacity === '1' && document.getElementById('letter').getBoundingClientRect().height > 50`), 'no script: the letter shows open')
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: false })

  // the answer: yes asks the one question, Send opens WhatsApp with the reply
  await load(390, 844)
  ok(await cdp.eval(`[...document.querySelectorAll('#rsvp [data-a]')].length === ${data.names.length > 1 ? 3 : 2} && [...document.querySelectorAll('#rsvp [data-a]')].every((a) => a.href.startsWith('https://wa.me/'))`), 'RSVP: every answer is a WhatsApp link without script too')
  await cdp.eval(`localStorage.removeItem('nye26:${data.slug}:reply')`); await load(390, 844)
  await cdp.eval(`document.querySelector('[data-a="yes"]').click()`); await sleep(150)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'yes', 'RSVP: yes shows the question')
  await cdp.eval(`document.getElementById('rsvp').scrollIntoView()`); await shot('390x844-5-question')
  navigated = []
  await cdp.eval(`(() => { document.querySelectorAll('.st.yes textarea')[0].value = 'Old Hindi film songs'; document.querySelector('form.q').requestSubmit() })()`)
  await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
  const msg = decodeURIComponent(((navigated.find((u) => u.includes('wa.me')) || '').split('text=')[1] || '').replace(/\+/g, ' '))
  ok(msg.includes(data.label) && msg.includes(data.t.answer_yes) && msg.includes('Old Hindi film songs'), `RSVP: Send opens WhatsApp with names, answer and their line ("${msg.replace(/\n/g, ' / ')}")`)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done', 'RSVP: the page says thank you')
  await cdp.eval(`document.getElementById('rsvp').scrollIntoView()`); await shot('390x844-6-done')
  await cdp.eval(`localStorage.clear()`)

  // its own link preview
  const og = path.join(ROOT, 'nye', 'versions', '03', 'og.jpg')
  const b = existsSync(og) ? readFileSync(og) : Buffer.alloc(0)
  let i = 2, pw = 0, ph = 0
  while (i < b.length - 8) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { ph = b.readUInt16BE(i + 5); pw = b.readUInt16BE(i + 7); break } i += 2 + len }
  ok(b.length > 0 && b.length < 300 * 1024 && pw === 1200 && ph === 630, `link preview: nye/versions/03/og.jpg ${pw}x${ph}, ${(b.length / 1024).toFixed(0)} KB`)
} catch (e) { console.log('FAIL ' + e.message); failed++ } finally { close(); server.close() }
process.exit(failed ? 1 : 0)
