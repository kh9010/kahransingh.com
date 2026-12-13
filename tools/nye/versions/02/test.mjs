#!/usr/bin/env node
// Version 02, the envelope, on the sample page at phone sizes: it arrives sealed and addressed, a tap turns it over,
// lifts the flap and lets the card rise out once (remembered); reduced motion fades; no script shows the card; RSVP.
//   node tools/nye/versions/02/test.mjs              checks only
//   SHOTS=<dir> node tools/nye/versions/02/test.mjs  also writes screenshots
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { launch, serve, waitFor } from '../../chrome.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const PAGE = '/nye/versions/02/'
const SHOTS = process.env.SHOTS
const file = path.join(ROOT, PAGE, 'index.html')
if (!existsSync(file)) { console.log('FAIL no sample page at ' + PAGE); process.exit(1) }
const data = JSON.parse(/<script type="application\/json" id="d">([\s\S]*?)<\/script>/.exec(readFileSync(file, 'utf8'))[1])
const dials = JSON.parse(readFileSync(path.join(HERE, 'defaults.json'), 'utf8'))
const total = ['turn-ms', 'beat-ms', 'flap-ms', 'beat-ms', 'rise-ms', 'beat-ms', 'drop-ms'].reduce((a, k) => a + parseFloat(dials[k]), 0)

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
  await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.getElementById('stage')`), 'the page')
  await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`), 'the font', 15000).catch(() => console.log('note: font did not load; fallback face'))
}
const angle = (sel) => `(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('${sel}')).transform); return Math.round(Math.atan2(-m.m13, m.m11) * 180 / Math.PI) })()`
const rect = (sel) => `JSON.parse(JSON.stringify(document.querySelector('${sel}').getBoundingClientRect()))`
const shown = (sel) => `(() => { const s = getComputedStyle(document.querySelector('${sel}')); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > .5 })()`

try {
  for (const [w, h] of [[390, 844], [360, 740]]) {
    await load(w, h, false); await cdp.eval(`localStorage.clear()`); await load(w, h, false)
    await sleep(1300)
    ok(await cdp.eval(`!document.getElementById('stage').classList.contains('open')`), `${w}x${h}: the envelope arrives sealed`)
    ok(await cdp.eval(`document.documentElement.scrollWidth <= innerWidth`), `${w}x${h}: nothing scrolls sideways`)
    const n = await cdp.eval(rect('.name')), f = await cdp.eval(rect('.front')), s = await cdp.eval(rect('.stamp'))
    ok(n.left >= f.left + 4 && n.right <= f.right - 4 && n.top >= f.top + 4 && n.bottom <= f.bottom - 4, `${w}x${h}: the name is written inside the envelope`)
    ok(n.top >= s.bottom - 4, `${w}x${h}: the name clears the stamp`)
    ok(f.bottom <= h && f.top > 0, `${w}x${h}: the sealed envelope is on the first screen`)
    await shot(`${w}x${h}-1-closed`)
    await cdp.eval(`document.querySelector('.front').click()`)
    await sleep(parseFloat(dials['turn-ms']) * .2)
    const mid = Math.abs(await cdp.eval(angle('.front')))
    ok(mid > 20 && mid < 160, `${w}x${h}: it turns over (mid-way ${mid}deg)`)
    await sleep((parseFloat(dials['turn-ms']) * .8 + parseFloat(dials['beat-ms']) + parseFloat(dials['flap-ms']) + parseFloat(dials['beat-ms']) + parseFloat(dials['rise-ms']) * .12))
    ok(await cdp.eval(`(() => { const s = getComputedStyle(document.querySelector('.flap .lining')); return s.opacity === '1' })()`), `${w}x${h}: the flap is up, its lining showing`)
    await shot(`${w}x${h}-2-opening`)
    await sleep(total)
    ok(!(await cdp.eval(shown('.pocket'))) && !(await cdp.eval(shown('.flap'))), `${w}x${h}: the envelope has fallen away`)
    const c = await cdp.eval(rect('#card')), o = await cdp.eval(rect('.overline'))
    ok(c.top >= o.bottom && c.bottom <= h + 1, `${w}x${h}: the card stands under the date, on the first screen (${Math.round(c.top)}–${Math.round(c.bottom)})`)
    ok(await cdp.eval(`(() => { const r = document.getElementById('card').getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e.closest('#card') })()`), `${w}x${h}: the card is in front, nothing over it`)
    await shot(`${w}x${h}-3-open`)
    await load(w, h, false); await sleep(300)
    ok(await cdp.eval(`document.getElementById('stage').classList.contains('open') && document.getElementById('stage').classList.contains('instant')`), `${w}x${h}: a second visit lands on the open card, no replay`)
    const c2 = await cdp.eval(rect('#card'))
    ok(Math.abs(c2.top - c.top) < 2, `${w}x${h}: and in the same place`)
    await shot(`${w}x${h}-4-page`, true)
  }

  await cdp.eval(`localStorage.clear()`); await load(390, 844, true); await sleep(400)
  await cdp.eval(`document.querySelector('.front').click()`); await sleep(60)
  const rmPocket = await cdp.eval(shown('.pocket')), rmBack = await cdp.eval(`getComputedStyle(document.querySelector('.back')).transform`)
  ok(!rmPocket && /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(rmBack), `reduced motion: open at once, no turn (envelope ${rmPocket ? 'still there' : 'gone'}, card face ${rmBack})`)
  ok(await cdp.eval(`document.getElementById('stage').getAnimations().some((a) => a.animationName === 'fadein')`), 'reduced motion: it fades instead')
  ok(await cdp.eval(`!document.querySelector('.front').getAnimations().length && !document.querySelector('.card').getAnimations().length`), 'reduced motion: nothing moves')

  await cdp.send('Emulation.setScriptExecutionDisabled', { value: true })
  await load(390, 844, false)
  ok(await cdp.eval(shown('#card')) && !(await cdp.eval(shown('.front'))), 'no script: the card shows, the envelope does not')
  ok(await cdp.eval(`(() => { const r = document.getElementById('card').getBoundingClientRect(); return r.width > 200 && r.top < innerHeight })()`), 'no script: the card is on the first screen')
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: false })

  await load(390, 844, false)
  const two = data.names.length > 1
  ok(await cdp.eval(`document.querySelectorAll('#rsvp [data-a]').length`) === (two ? 3 : 2), `RSVP: ${two ? 'three answers for a couple' : 'two answers'}`)
  ok(await cdp.eval(`[...document.querySelectorAll('#rsvp [data-a]')].every((a) => a.href.startsWith('https://wa.me/'))`), 'RSVP: every answer is a WhatsApp link without script too')
  await cdp.eval(`document.querySelector('[data-a="yes"]').click()`); await sleep(150)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'yes', 'RSVP: yes shows the question')
  navigated = []
  await cdp.eval(`(() => { const t = document.querySelectorAll('.st.yes textarea'); t[0].value = 'Old Hindi film songs'; document.querySelector('form.q').requestSubmit() })()`)
  await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
  const msg = decodeURIComponent(((navigated.find((u) => u.includes('wa.me')) || '').split('text=')[1] || '').replace(/\+/g, ' '))
  ok(msg.includes(data.label) && msg.includes(data.t.answer_yes) && msg.includes('Old Hindi film songs'), `RSVP: Send opens WhatsApp with names, answer and their line ("${msg.replace(/\n/g, ' / ')}")`)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done', 'RSVP: the page says thank you')
  await load(390, 844, false)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done', 'RSVP: a second visit remembers the answer')
  await cdp.eval(`localStorage.clear()`)
} catch (e) { console.log('FAIL ' + e.message); failed++ } finally { close(); server.close() }
process.exit(failed ? 1 : 0)
