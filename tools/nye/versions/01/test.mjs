#!/usr/bin/env node
// Drives the test guest's page in headless Chrome at phone sizes: the card unfolds once (and at once under reduced
// motion), the unfold is remembered, the RSVP tap composes the right WhatsApp reply, nothing scrolls sideways.
//   node tools/nye/versions/01/test.mjs              checks only (its sample; NYE_PAGE=/nye/<slug>/ for an invite page)
//   SHOTS=<dir> node tools/nye/versions/01/test.mjs  also writes screenshots
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { launch, serve, waitFor } from '../../chrome.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const SHOTS = process.env.SHOTS
const PAGE = process.env.NYE_PAGE || '/nye/versions/01/'
if (!existsSync(path.join(ROOT, PAGE, 'index.html'))) { console.log('FAIL no page at ' + PAGE); process.exit(1) }
const data = JSON.parse(/<script type="application\/json" id="d">([\s\S]*?)<\/script>/.exec(readFileSync(path.join(ROOT, PAGE, 'index.html'), 'utf8'))[1])

let failed = 0
const ok = (cond, what) => { console.log((cond ? 'ok ' : 'FAIL ') + what); if (!cond) failed++ }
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
  await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.getElementById('card')`), 'the page')
  await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`), 'the font', 15000).catch(() => console.log('note: font did not load; fallback face'))
}
const leafAngle = `(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.leaf')).transform); return Math.round(Math.atan2(m.m23, m.m22) * 180 / Math.PI) })()`

try {
  for (const [w, h] of [[390, 844], [360, 740]]) {
    await cdp.eval(`localStorage.clear()`).catch(() => {})
    await load(w, h, false)
    await cdp.eval(`localStorage.clear()`)
    await load(w, h, false)
    await sleep(1400)
    ok(await cdp.eval(`!document.getElementById('card').classList.contains('open')`), `${w}x${h}: the card arrives closed`)
    ok(await cdp.eval(`document.documentElement.scrollWidth <= innerWidth`), `${w}x${h}: nothing scrolls sideways`)
    const nameFits = await cdp.eval(`(() => { const n = document.querySelector('.name').getBoundingClientRect(), f = document.querySelector('.front').getBoundingClientRect(); return n.left >= f.left + 8 && n.right <= f.right - 8 && n.top >= f.top + 8 && n.bottom <= f.bottom - 8 })()`)
    ok(nameFits, `${w}x${h}: the name sits inside the card's frame`)
    ok(await cdp.eval(`document.getElementById('card').getBoundingClientRect().bottom <= innerHeight`), `${w}x${h}: the closed card is on the first screen`)
    await shot(`${w}x${h}-1-closed`)
    await cdp.eval(`document.querySelector('.leaf').click()`)
    await sleep(250)
    const mid = await cdp.eval(leafAngle)
    ok(Math.abs(mid) > 5 && Math.abs(mid) < 175, `${w}x${h}: the leaf turns (mid-way ${mid}deg)`)
    await sleep(2000)
    ok(Math.abs(await cdp.eval(leafAngle)) === 180, `${w}x${h}: the leaf lies open`)
    const openFits = await cdp.eval(`(() => { const c = document.getElementById('card').getBoundingClientRect(), o = document.querySelector('.overline').getBoundingClientRect(); return c.top >= o.bottom && c.bottom <= innerHeight + 1 })()`)
    ok(openFits, `${w}x${h}: the open card fits under the date, on the first screen`)
    ok(await cdp.eval(`getComputedStyle(document.querySelector('.inside .note')).opacity === '1'`), `${w}x${h}: the note shows once open`)
    await shot(`${w}x${h}-2-open`)
    await load(w, h, false)
    await sleep(300)
    ok(await cdp.eval(`document.getElementById('card').classList.contains('open') && document.getElementById('card').classList.contains('instant')`), `${w}x${h}: a second visit opens on the unfolded card, no replay`)
    await shot(`${w}x${h}-3-page`, true)
  }

  // reduced motion: no turn, a fade; the leaf is at 180 at once
  await cdp.eval(`localStorage.clear()`); await load(390, 844, true); await sleep(400)
  await cdp.eval(`document.querySelector('.leaf').click()`); await sleep(60)
  ok(Math.abs(await cdp.eval(leafAngle)) === 180, 'reduced motion: the card is open at once, no turn')
  ok(await cdp.eval(`document.getElementById('card').getAnimations().some((a) => a.animationName === 'fadein')`), 'reduced motion: it fades instead')
  ok(await cdp.eval(`!document.querySelector('.leaf').getAnimations().length`), 'reduced motion: no peek, no turn animation on the leaf')

  // the RSVP: yes asks the one question, Send opens WhatsApp with the reply and the answer
  await load(390, 844, false)
  const two = data.names.length > 1
  ok(await cdp.eval(`document.querySelectorAll('#rsvp [data-a]').length`) === (two ? 3 : 2), `RSVP: ${two ? 'three answers for a couple' : 'two answers'}`)
  ok(await cdp.eval(`[...document.querySelectorAll('#rsvp [data-a]')].every((a) => a.href.startsWith('https://wa.me/'))`), 'RSVP: every answer is a WhatsApp link without script too')
  await cdp.eval(`document.querySelector('[data-a="yes"]').click()`); await sleep(150)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'yes', 'RSVP: yes shows the question')
  await cdp.eval(`document.getElementById('rsvp').scrollIntoView()`); await shot('390x844-4-question')
  navigated = []
  await cdp.eval(`(() => { const t = document.querySelectorAll('.st.yes textarea'); t[0].value = 'Old Hindi film songs'; document.querySelector('form.q').requestSubmit() })()`)
  await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
  const wa = navigated.find((u) => u.includes('wa.me')) || ''
  const msg = decodeURIComponent((wa.split('text=')[1] || '').replace(/\+/g, ' '))
  ok(msg.includes(data.label) && msg.includes(data.t.answer_yes) && msg.includes('Old Hindi film songs'), `RSVP: Send opens WhatsApp with names, answer and their line ("${msg.replace(/\n/g, ' / ')}")`)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done', 'RSVP: the page says thank you')
  await cdp.eval(`document.getElementById('rsvp').scrollIntoView()`); await shot('390x844-5-done')
  await load(390, 844, false)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done', 'RSVP: a second visit remembers the answer')
  if (two) {
    await cdp.eval(`document.querySelector('.change').click()`); await sleep(100)
    await cdp.eval(`document.querySelector('[data-a="one"]').click()`); await sleep(100)
    ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'one', 'RSVP: "just one of us" asks which')
    await cdp.eval(`document.querySelector('[data-who-pick]').click()`); await sleep(100)
    ok(await cdp.eval(`[...document.querySelectorAll('.st.yes .field')].filter((f) => !f.hidden).length`) === 1, 'RSVP: then one question, for that one')
    navigated = []
    await cdp.eval(`document.querySelector('.skip').click()`)
    await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
    const m2 = decodeURIComponent(((navigated.find((u) => u.includes('wa.me')) || '').split('text=')[1] || ''))
    ok(m2.includes(data.names[0]) && /Just/.test(m2), `RSVP: Skip sends who is coming ("${m2.replace(/\n/g, ' / ')}")`)
  }
} catch (e) { console.log('FAIL ' + e.message); failed++ } finally { close(); server.close() }
process.exit(failed ? 1 : 0)
