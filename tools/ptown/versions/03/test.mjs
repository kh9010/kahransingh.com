#!/usr/bin/env node
// Version 03, the fortune machine, driven in headless Chrome at 390 and 360 wide.
//   node tools/ptown/versions/03/test.mjs                 the invented invites in fixture.json
//   FROM=private node tools/ptown/versions/03/test.mjs    the invites in the private folder
//   SHOTS=<dir> ...                                       also writes screenshots, closed, open, answered
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { launch, serve, waitFor } from '../../../nye/chrome.mjs'
import { render, sources } from '../../build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../../..')
const S = process.env.FROM === 'private' ? sources() : JSON.parse(readFileSync(path.join(HERE, '../../fixture.json'), 'utf8'))
const dials = JSON.parse(readFileSync(path.join(HERE, 'defaults.json'), 'utf8')), ms = (k) => parseFloat(dials[k])
const built = Object.fromEntries(S.invites.map((i) => [`/ptown/${i.slug}/`, render(i, S, '03').page]))
const SHOTS = process.env.SHOTS
let failed = 0
const ok = (cond, what) => { console.log((cond ? 'ok ' : 'FAIL ') + what); if (!cond) failed++ }
const sleep = (t) => new Promise((r) => setTimeout(r, t))
const { server, base } = await serve([ROOT], (req, rsp, u) => { if (!built[u.pathname]) return false; rsp.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); rsp.end(built[u.pathname]); return true })
const { cdp, close } = await launch()
let sent = []
cdp.handlers.push((m) => { if (m.method === 'Fetch.requestPaused') { if (m.params.request.url.includes('wa.me')) sent.push(m.params.request.url); cdp.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'Aborted' }).catch(() => {}) } })
await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*wa.me*' }, { urlPattern: '*googletagmanager*' }, { urlPattern: '*google-analytics*' }] })
const shot = async (name, full) => {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  const m = await cdp.send('Page.getLayoutMetrics')
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!full, ...(full ? { clip: { x: 0, y: 0, width: m.cssContentSize.width, height: m.cssContentSize.height, scale: 1 } } : {}) })
  writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'))
}
const load = async (at, w, h, { calm = false, script = true } = {}) => {
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: !script })
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }] })
  await cdp.send('Page.navigate', { url: base + at + '?' + Math.random() })
  await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.getElementById('sheet')`), 'the page')
  if (script) await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`), 'the font', 15000).catch(() => console.log('note: the font did not load; fallback face'))
  await sleep(150)
}
const fresh = async (...a) => { await load(...a); await cdp.eval('localStorage.clear()'); await load(...a) }
const shut = `document.documentElement.classList.contains('shut') && getComputedStyle(document.getElementById('booth')).display !== 'none'`
const openNow = `!document.documentElement.classList.contains('shut') && getComputedStyle(document.getElementById('booth')).display === 'none' && !document.getElementById('sheet').inert`
// body clips sideways overflow, so every piece of the card and the ask is measured against the window, and words against their own box
const fits = `(() => { const vw = document.documentElement.clientWidth, bad = [...document.querySelectorAll('.sheet *, .ask, .ask .btn, .ask h2, .ask p')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -.5 || r.right > vw + .5) })
  const c = document.querySelector('.rule').getBoundingClientRect(); for (const e of document.querySelectorAll('.fit, .one b, .luck i')) { const r = e.getBoundingClientRect(); if (r.left < c.left + 3 || r.right > c.right - 3) bad.push(e) }
  return bad.map((e) => (e.className.baseVal ?? e.className) + ':' + e.textContent.slice(0, 20)).join(', ') })()`
const answerState = `(() => ({ q: document.getElementById('q').hidden, done: document.getElementById('done').hidden, said: document.getElementById('said').textContent }))()`
const opened = ms('card-wait-ms') + ms('card-ms') + 300

try {
  for (const inv of S.invites) {
    const at = `/ptown/${inv.slug}/`, two = inv.names.length > 1, answers = two ? ['yes', 'one', 'no'] : ['yes', 'no']
    for (const [w, h] of [[390, 760], [360, 640]]) {
      const tag = `${inv.slug} at ${w}`
      await fresh(at, w, h)
      ok(await cdp.eval(shut), `${tag}: arrives with the machine closed`)
      const sign = await cdp.eval(`[...document.querySelectorAll('#nm .nm')].map((t) => { const r = t.getBoundingClientRect(), b = document.querySelector('#nm').ownerSVGElement.getScreenCTM().a; return { l: r.left, r: r.right, w: t.getComputedTextLength(), text: t.textContent } })`)
      ok(sign.length === inv.names.length && sign.every((s) => s.l >= 0 && s.r <= w && s.w <= ms('sign-room-px') + 1), `${tag}: the sign holds ${sign.map((s) => s.text).join(' and ')}`)
      const cue = await cdp.eval(`(() => { const r = document.querySelector('.cue').getBoundingClientRect(), c = document.querySelector('.coin').getBoundingClientRect(); return Math.max(r.bottom, c.bottom) <= innerHeight && r.left >= 0 && c.right <= innerWidth })()`)
      ok(cue, `${tag}: the cue and the coin are on the first screen`)
      await shot(`${inv.slug}-${w}-1-closed`)
      await cdp.eval(`document.getElementById('booth').click()`)
      if (SHOTS) { await sleep(ms('card-wait-ms') + ms('card-ms') * .45); await shot(`${inv.slug}-${w}-2-sliding`); await sleep(200) }
      await sleep(opened)
      ok(await cdp.eval(openNow), `${tag}: a tap brings the card out and the machine away`)
      const over = await cdp.eval(fits)
      ok(!over, `${tag}: nothing on the card or the buttons runs over its edge${over ? ' (' + over + ')' : ''}`)
      ok(await cdp.eval(`document.getAnimations().filter((a) => a.playState === 'running').length`) === 0, `${tag}: nothing moves once the card is out`)
      await shot(`${inv.slug}-${w}-3-open`); await shot(`${inv.slug}-${w}-4-page`, true)
    }
    for (const a of answers) {
      await fresh(at, 390, 760); await cdp.eval(`document.getElementById('booth').click()`); await sleep(opened)
      sent = []
      const href = await cdp.eval(`document.querySelector('[data-a="${a}"]').href`)
      await cdp.eval(`document.querySelector('[data-a="${a}"]').click()`); await sleep(250)
      ok(sent.length === 1 && sent[0].split('?')[1] === href.split('?')[1], `${inv.slug}: "${a}" opens WhatsApp once, with its message`)
      await load(at, 390, 760)
      const want = JSON.parse(/id="d">([\s\S]*?)<\/script>/.exec(built[at])[1]).after[a], st = await cdp.eval(answerState)
      ok(await cdp.eval(openNow) && st.q && !st.done && st.said === want, `${inv.slug}: after "${a}" and a reload, the card is out and the machine still says its line`)
      if (a === answers[0]) { await cdp.eval(`document.getElementById('ask').scrollIntoView({block:'end'})`); await shot(`${inv.slug}-390-5-answered`) }
      await cdp.eval(`document.getElementById('change').click()`); await load(at, 390, 760)
      const back = await cdp.eval(answerState)
      ok(!back.q && back.done, `${inv.slug}: "change" after "${a}" brings the question back`)
    }
  }
  const one = `/ptown/${(S.invites.find((i) => i.names.length > 1 && i.names.some((n) => n.length > 12)) || S.invites[0]).slug}/`
  await fresh(one, 390, 760, { calm: true })
  ok(await cdp.eval(shut), 'reduced motion: arrives closed')
  await cdp.eval(`document.getElementById('booth').click()`); await sleep(80)
  const moving = await cdp.eval(`document.getAnimations().filter((a) => a.playState === 'running' && !(a instanceof CSSTransition && a.transitionProperty === 'opacity')).length`)
  await sleep(ms('calm-fade-ms') + 200)
  ok(moving === 0 && await cdp.eval(openNow), 'reduced motion: the machine only fades')
  await fresh(one, 390, 760)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 500 }] })
  for (const y of [480, 440]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(opened)
  ok(await cdp.eval(openNow), 'a swipe opens it too')
  for (const w of [390, 360]) {
    await load(one, w, 760, { script: false })
    const n = await cdp.eval(`({ booth: getComputedStyle(document.getElementById('booth')).display, links: [...document.querySelectorAll('#q a')].filter((a) => a.href.startsWith('https://wa.me/') && a.getBoundingClientRect().height > 40).length, scroll: getComputedStyle(document.body).overflowY })`)
    const over = await cdp.eval(fits)
    ok(n.booth === 'none' && n.links === await cdp.eval(`document.querySelectorAll('#q a').length`) && n.links > 1 && n.scroll !== 'hidden' && !over, `no script at ${w}: the card is there to read, the reply links work, nothing runs over${over ? ' (' + over + ')' : ''}`)
    await shot(`noscript-${w}`, true)
  }
} catch (e) { ok(false, e.message) } finally { close(); server.close() }
process.exit(failed ? 1 : 0)
