#!/usr/bin/env node
// Version 10, shutter's up: drives its sample (the test guest, a couple) and pages built on the fly (a long couple
// with a two-paragraph note, a long two-word name, a short single with no note, a plan with every value set) at phone
// sizes. The shutter arrives down with their names; a tap or a push up unlocks it and rolls it away, once, remembered;
// reduced motion and no script show the wall with it already up; nothing moves after; the rulings of 14 Dec hold (no
// ornamental "?", no idea line, unset plan rows absent and the time shown once set, an empty note leaves no note object
// and the signature on the signboard, a single has no "&" or "and", nothing scrolls sideways at 360); the answer
// composes the WhatsApp reply as 01's does.
//   node tools/nye/versions/10/test.mjs              checks only (its sample; NYE_PAGE=/nye/<slug>/ for an invite page)
//   SHOTS=<dir> node tools/nye/versions/10/test.mjs  also writes screenshots
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { launch, serve, waitFor } from '../../chrome.mjs'
import { render, sources } from '../../build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../../../..')
const SHOTS = process.env.SHOTS
const PAGE = process.env.NYE_PAGE || '/nye/versions/10/'
const sample = path.join(ROOT, PAGE, 'index.html')
if (!existsSync(sample)) { console.log('FAIL no sample at ' + PAGE); process.exit(1) }
const data = JSON.parse(/<script type="application\/json" id="d">([\s\S]*?)<\/script>/.exec(readFileSync(sample, 'utf8'))[1])
const dials = JSON.parse(readFileSync(path.join(HERE, 'defaults.json'), 'utf8'))
const S = sources(), C = S.copy
// Made-up names only: real guests never appear in the repo.
const built = {
  '/__long/': render({ slug: 'long-couple-000000', names: ['Bartholomew', 'Maximiliana'], note: 'A note long enough to wrap across several lines of the chit, to see that it keeps its measure and the signature sits under it.\n\nAnd a second paragraph.' }, '10', S).page,
  '/__wordy/': render({ slug: 'wordy-guest-000000', names: ['Anna Maria Christabel Fortescue'], note: '' }, '10', S).page,
  '/__single/': render({ slug: 'one-guest-000000', names: ['Al'], note: '' }, '10', S).page,
  '/__plan/': render({ slug: 'plan-set-000000', names: ['Al'], note: '' }, '10', { ...S, party: { ...S.party, time: '8pm onwards', address: 'Address follows on WhatsApp', rsvp_by: '26 December', dress: 'Something gold' } }).page,
  '/__notime/': render({ slug: 'no-time-000000', names: ['Al'], note: '' }, '10', { ...S, party: { ...S.party, time: null, address: null, rsvp_by: null, dress: null } }).page,
}
const nulls = ['time', 'address', 'rsvp_by', 'dress'].filter((k) => S.party[k] == null)

let failed = 0
const ok = (cond, what) => { console.log((cond ? 'ok ' : 'FAIL ') + what); if (!cond) failed++ }
const { server, base } = await serve([ROOT], (req, rsp, u) => { if (!built[u.pathname]) return false; rsp.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); rsp.end(built[u.pathname]); return true })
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

const load = async (w, h, { reduce = false, at = PAGE } = {}) => {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] })
  await cdp.send('Page.navigate', { url: base + at + '?' + Math.random() })
  await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.getElementById('wall')`), 'the page')
  await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`), 'the font', 15000).catch(() => console.log('note: font did not load; fallback face'))
  await sleep(120)
}
const fresh = async (w, h, o) => { await load(w, h, o); await cdp.eval(`localStorage.clear()`); await load(w, h, o) }
const down = `getComputedStyle(document.getElementById('shutter')).display !== 'none' && !document.documentElement.classList.contains('up')`
const up = `getComputedStyle(document.getElementById('shutter')).display === 'none' && document.documentElement.classList.contains('up')`
// html clips sideways overflow, so scrollWidth alone cannot see it: the wall must sit inside the window and every piece inside the window
const sideways = `(() => { const vw = document.documentElement.clientWidth, w = document.getElementById('wall').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && w.left >= 0 && w.right <= vw + .5 && [...document.querySelectorAll('#wall *, .shutter .fit')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -.5 && r.right <= vw + .5) }) })()`
const idle = `document.getAnimations().filter((a) => a.playState === 'running').length`
const roll = parseFloat(dials['unlock-ms']) + parseFloat(dials['roll-ms'])

// The rulings, read off whatever page is loaded.
const QS = [c => c.rsvp_ask, c => c.rsvp_ask_couple, c => c.question_1].map((f) => f(C)).filter(Boolean)
const noOrnamentQ = `(() => { let t = document.body.innerText; for (const q of ${JSON.stringify(QS)}) t = t.split(q).join(''); return !/[?？]/.test(t) && ![...document.querySelectorAll('body *')].some((e) => /^[?？]$/.test(getComputedStyle(e, '::before').content.replace(/"/g, '')) || /^[?？]$/.test(getComputedStyle(e, '::after').content.replace(/"/g, ''))) })()`
const ideas = [C.idea, C.idea_couple].filter(Boolean).flatMap((s) => s.split(/(?<=[.!?])\s+/)).map((s) => s.trim()).filter((s) => s.length > 8)
const noIdea = `(() => { const t = document.body.textContent; return !${JSON.stringify(ideas)}.some((s) => t.includes(s)) })()`
const planRows = `[...document.querySelectorAll('.plan .row')].map((r) => r.textContent)`
// the book ask: the plan's last row and its small line, every letter in the page's font cut (so it paints in Teko)
const bookLines = [C.book_line, C.book_fold].filter(Boolean)
const book = `(() => { const t = (s) => (document.querySelector(s)?.textContent || '').replace(/\\s+/g, ' ').trim(); const cut = new URL(document.querySelector('link[rel=stylesheet]').href).searchParams.get('text') || ''; const want = ${JSON.stringify(bookLines)}; return t('.plan .book') === want[0] && (want.length < 2 || t('.plan .fold') === want[1]) && [...want.join('').replace(/\\s/g, '')].every((ch) => cut.includes(ch)) && document.querySelector('.plan .book').getBoundingClientRect().height > 0 })()`
const blank = /\bnull\b|\bundefined\b|\[|\]|\{\{|\?|^\s*[-–—,]|[-–—,]\s*$|,\s*,/

try {
  // the sample, a couple, at both phone sizes
  for (const [w, h] of [[390, 844], [360, 740]]) {
    await fresh(w, h)
    ok(await cdp.eval(down), `${w}x${h}: it arrives with the shutter down`)
    const sh = await cdp.eval(`(() => { const r = document.getElementById('shutter').getBoundingClientRect(), l = document.getElementById('lock').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, lock: l.bottom, names: [...document.querySelectorAll('.shutter .nm')].map((e) => e.textContent) } })()`)
    ok(sh.top <= 0 && sh.bottom >= h - 1 && sh.lock <= h, `${w}x${h}: the shutter fills the window, its padlock on the first screen`)
    ok(JSON.stringify(sh.names) === JSON.stringify(data.names) && await cdp.eval(`document.querySelectorAll('.shutter .amp').length`) === data.names.length - 1, `${w}x${h}: the shutter carries their names, "&" between (${sh.names.join(' & ')})`)
    const sizes = await cdp.eval(`[...document.querySelectorAll('.shutter .nm')].map((e) => parseFloat(e.style.fontSize))`)
    ok(sizes.every((s) => s <= parseFloat(dials['name-max']) + .01 && s >= parseFloat(dials['name-min']) - .01) && Math.max(...sizes) <= Math.min(...sizes) * parseFloat(dials['name-pair-ratio']) + .01, `${w}x${h}: the names sit between floor and ceiling, as a pair (${sizes.map(Math.round).join(', ')}px)`)
    ok(await cdp.eval(`(() => { const s = document.getElementById('shutter').innerText.replace(/\\s+/g, ' ').trim(); return s === ${JSON.stringify(data.names.join(' & '))} })()`), `${w}x${h}: the shutter has no other words`)
    ok(await cdp.eval(sideways), `${w}x${h}: nothing scrolls sideways, everything inside the window`)
    ok(await cdp.eval(noOrnamentQ), `${w}x${h}: no "?" but the copy's own questions`)
    ok(await cdp.eval(noIdea), `${w}x${h}: the idea line is not on the page`)
    await shot(`${w}x${h}-1-closed`)
    await cdp.eval(`document.getElementById('shutter').click()`)
    await sleep(parseFloat(dials['unlock-ms']) + parseFloat(dials['roll-ms']) * .5)
    const mid = await cdp.eval(`new DOMMatrix(getComputedStyle(document.getElementById('shutter')).transform).m42`)
    ok(mid < -40 && mid > -h + 20, `${w}x${h}: the shutter rolls up (at ${Math.round(mid)}px)`)
    await shot(`${w}x${h}-2-rolling`)
    await sleep(roll * .5 + 250)
    ok(await cdp.eval(up) && await cdp.eval(`document.getElementById('shutter').getAttribute('aria-expanded') === 'true'`), `${w}x${h}: the shutter is up and gone`)
    ok(await cdp.eval(idle) === 0, `${w}x${h}: nothing moves once it is up`)
    ok(await cdp.eval(sideways), `${w}x${h}: nothing scrolls sideways once it is up`)
    ok(bookLines.length === 2 && await cdp.eval(book), `${w}x${h}: unanswered, the plan asks for a book ("${bookLines.join(' / ')}"), every letter in the font cut`)
    ok(await cdp.eval(`document.documentElement.scrollHeight > innerHeight && getComputedStyle(document.body).overflowY !== 'hidden'`), `${w}x${h}: the wall scrolls once it is up`)
    const order = await cdp.eval(`['.sign .sn', '.sign .shout', '.sign .meet', '.chit', '.hook', '.plan', '#rsvp'].map((s) => document.querySelector(s)?.getBoundingClientRect().top ?? -1)`)
    ok(order.every((y, i) => y >= 0 && (!i || y > order[i - 1])), `${w}x${h}: names, the red line, the meeting line, the note, the hook, the plan, the answer, in that order`)
    await shot(`${w}x${h}-3-open`)
    await load(w, h)
    ok(await cdp.eval(up) && await cdp.eval(idle) === 0, `${w}x${h}: a second visit lands on the wall, no replay`)
    await shot(`${w}x${h}-4-page`, true)
  }

  // a push upwards opens it too
  await fresh(390, 844)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 600 }] })
  for (const y of [560, 500, 440]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(roll + 250)
  ok(await cdp.eval(up), 'a push upwards on the shutter rolls it up')

  // the nudge: left alone, the padlock jiggles and the shutter lifts, twice, then nothing moves
  await fresh(390, 844)
  await sleep(parseFloat(dials['hint-ms']) + 200)
  ok(await cdp.eval(`document.getElementById('lock').classList.contains('hint') && document.getElementById('shutter').classList.contains('hint')`), 'left alone, the padlock and the shutter nudge')
  await sleep(parseFloat(dials['hint-gap-ms']) + parseFloat(dials['hint-dur-ms']) + 300)
  ok(await cdp.eval(idle) === 0 && await cdp.eval(down), 'after two nudges nothing moves and the shutter stays down')

  // a long couple with a note at the narrowest phone; a long two-word name; a short single without a note
  await fresh(360, 740, { at: '/__long/' })
  ok(await cdp.eval(sideways), 'long couple 360x740: nothing scrolls sideways')
  ok(await cdp.eval(`[...document.querySelectorAll('.fit')].every((e) => e.getClientRects().length === 1 && (parseFloat(e.style.fontSize) >= ({ name: ${parseFloat(dials['name-min'])}, sign: ${parseFloat(dials['sign-min'])} }[e.dataset.fit] || 0) - .01 || e.getBoundingClientRect().width >= e.parentElement.clientWidth * .9))`), 'long couple 360x740: each name on one line, at its floor or filling the measure')
  ok(await cdp.eval(`document.querySelectorAll('.chit p').length === 2 && document.querySelector('.chit .sig')?.textContent === ${JSON.stringify(C.note_signature)} && !document.querySelector('.sign .band')`), 'long couple: a two-paragraph note keeps both paragraphs, signed on the chit, no band on the signboard')
  await cdp.eval(`document.getElementById('shutter').click()`); await sleep(roll + 250)
  ok(await cdp.eval(sideways), 'long couple 360x740: nothing scrolls sideways once up')
  await shot('long-360x740', true)
  await fresh(360, 740, { at: '/__wordy/' })
  ok(await cdp.eval(`[...document.querySelectorAll('.nm, .bn')].every((e) => parseFloat(e.style.fontSize) >= ({ name: ${parseFloat(dials['name-min'])}, sign: ${parseFloat(dials['sign-min'])} }[e.dataset.fit]) - .01)`) && await cdp.eval(sideways), 'a long two-word name holds its floor and breaks between words')
  for (const [w, h] of [[390, 844], [360, 740]]) {
    await fresh(w, h, { at: '/__single/' })
    ok(await cdp.eval(`document.querySelectorAll('.shutter .nm').length === 1 && !document.querySelector('.shutter .amp, .shutter .amp-row') && document.querySelectorAll('.sign .bn').length === 1 && !document.querySelector('.sign .and')`), `single ${w}x${h}: one name, no "&" row, no "and"`)
    ok(await cdp.eval(`parseFloat(document.querySelector('.shutter .nm').style.fontSize) <= ${parseFloat(dials['name-max'])} + .01`), `single ${w}x${h}: a short name stops at the ceiling`)
    ok(await cdp.eval(`!document.querySelector('.chit, #note, blockquote') && !/[“”]/.test(document.getElementById('wall').textContent)`), `single ${w}x${h}: an empty note leaves no note object`)
    ok(await cdp.eval(`document.querySelector('.sign .band')?.textContent === ${JSON.stringify(C.note_signature)} && document.getElementById('wall').textContent.split(${JSON.stringify(C.note_signature)}).length === 2`), `single ${w}x${h}: signed once, in the signboard's foot band`)
    ok(await cdp.eval(`document.querySelectorAll('#rsvp [data-a]').length === 2`), `single ${w}x${h}: two answers`)
    ok(await cdp.eval(sideways), `single ${w}x${h}: nothing scrolls sideways`)
    ok(await cdp.eval(noOrnamentQ) && await cdp.eval(noIdea), `single ${w}x${h}: no ornamental "?", no idea line`)
    await cdp.eval(`document.getElementById('shutter').click()`); await sleep(roll + 250)
    ok(await cdp.eval(sideways), `single ${w}x${h}: nothing scrolls sideways once up`)
    await shot(`single-${w}x${h}`, true)
  }

  // the plan: unset values leave no row, blank, dash or bracket; set values arrive in the copy's own rows
  await load(390, 844)
  const rows = await cdp.eval(planRows)
  ok(rows.length >= 1 && rows.every((r) => r.trim() && !blank.test(r)) && !(await cdp.eval(`!!document.querySelector('.plan .ph, .rsvp .ph')`)), `plan with ${nulls.join(', ') || 'nothing'} unset: ${rows.length} finished row(s) (${rows.join(' / ')})`)
  if (!nulls.includes('time')) ok(rows[0].includes(S.party.time), `plan: the time shows once set (${S.party.time})`)
  if (nulls.includes('dress')) ok(rows.length === 2, 'plan: no dress set, no third row')
  if (nulls.includes('rsvp_by')) ok(!(await cdp.eval(`!!document.querySelector('#rsvp .by')`)), 'plan: no RSVP date set, no "tell us by" line')
  await load(390, 844, { at: '/__notime/' })
  const bare = await cdp.eval(planRows)
  ok(bare.length === 2 && bare.every((r) => r.trim() && !blank.test(r)) && !bare[0].includes(','), `plan with nothing set: ${bare.join(' / ')}`)
  await load(390, 844, { at: '/__plan/' })
  const set = await cdp.eval(planRows)
  ok(set.length === 3 && set[0].includes('8pm onwards') && set[1].includes('Address follows on WhatsApp') && set[2].includes('Something gold'), `plan with everything set: ${set.join(' / ')}`)
  ok((await cdp.eval(`document.querySelector('#rsvp .by')?.textContent || ''`)).includes('26 December'), 'plan: the RSVP date shows once set')

  // reduced motion: the wall at once, no shutter, nothing moves
  await fresh(390, 844, { reduce: true })
  ok(await cdp.eval(up), 'reduced motion: the shutter is already up')
  ok(await cdp.eval(idle) === 0, 'reduced motion: nothing moves')

  // no script: the wall, no shutter
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: true })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await cdp.send('Page.navigate', { url: base + PAGE + '?' + Math.random() })
  await waitFor(() => cdp.eval(`document.readyState === 'complete'`), 'the page'); await sleep(300)
  ok(await cdp.eval(`getComputedStyle(document.getElementById('shutter')).display === 'none' && getComputedStyle(document.body).overflowY !== 'hidden'`), 'no script: the wall, no shutter')
  ok(await cdp.eval(`document.documentElement.scrollWidth <= innerWidth`), 'no script: nothing scrolls sideways')
  await cdp.send('Emulation.setScriptExecutionDisabled', { value: false })

  // the answer: 01's engine, painted
  await fresh(390, 844)
  await cdp.eval(`document.getElementById('shutter').click()`); await sleep(roll + 250)
  const two = data.names.length > 1
  ok(await cdp.eval(`document.querySelectorAll('#rsvp [data-a]').length`) === (two ? 3 : 2), `RSVP: ${two ? 'three answers for a couple' : 'two answers'}`)
  ok(await cdp.eval(`[...document.querySelectorAll('#rsvp [data-a]')].every((a) => a.href.startsWith('https://wa.me/'))`), 'RSVP: every answer is a WhatsApp link without script too')
  await cdp.eval(`document.querySelector('[data-a="yes"]').click()`); await sleep(150)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'yes' && (await cdp.eval(`document.querySelector('.st.yes .after').textContent`)) === (two ? data.t.after_yes_couple : data.t.after_yes), 'RSVP: yes says the after-yes line and asks the one question')
  await cdp.eval(`document.getElementById('rsvp').scrollIntoView()`); await shot('390x844-5-question')
  navigated = []
  ok(await cdp.eval(`!document.querySelector('.skip')`), 'RSVP: a yes cannot skip the question')
  const stays = async (fill) => { await cdp.eval(`(() => { ${fill}; document.querySelector('form.q').requestSubmit() })()`); await sleep(300); return (await cdp.eval(`document.getElementById('rsvp').dataset.state`)) === 'yes' && !navigated.some((u) => u.includes('wa.me')) }
  ok(await stays(''), 'RSVP: Send with nothing written sends nothing')
  ok(await stays(`document.querySelectorAll('.st.yes textarea').forEach((t) => { t.value = '   ' })`), 'RSVP: Send with only spaces sends nothing')
  if (two) ok(await stays(`document.querySelectorAll('.st.yes textarea')[0].value = 'Old Hindi film songs'`), 'RSVP: a couple needs an answer each')
  await cdp.eval(`(() => { document.querySelectorAll('.st.yes textarea').forEach((t) => { t.value = 'Old Hindi film songs' }); document.querySelector('form.q').requestSubmit() })()`)
  await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
  const msg = decodeURIComponent(((navigated.find((u) => u.includes('wa.me')) || '').split('text=')[1] || '').replace(/\+/g, ' '))
  ok(msg.includes(data.label) && msg.includes(data.t.answer_yes) && msg.includes('Old Hindi film songs'), `RSVP: Send opens WhatsApp with names, answer and their line ("${msg.replace(/\n/g, ' / ')}")`)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done' && (await cdp.eval(`document.querySelector('.st.done .after').textContent`)) === data.t.after_question, 'RSVP: the page thanks them with the after-question line')
  await load(390, 844)
  ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'done', 'RSVP: a second visit remembers the answer')
  ok(await cdp.eval(book), 'RSVP: answered, the plan still asks for a book')
  await cdp.eval(`document.querySelector('.change').click()`); await sleep(100)
  navigated = []
  await cdp.eval(`document.querySelector('[data-a="no"]').click()`)
  await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
  ok((await cdp.eval(`document.querySelector('.st.done .after').textContent`)) === data.t.after_no && navigated.some((u) => decodeURIComponent(u).includes(data.t.answer_no)), 'RSVP: no sends the no and says the after-no line')
  if (two) {
    await cdp.eval(`document.querySelector('.change').click()`); await sleep(100)
    await cdp.eval(`document.querySelector('[data-a="one"]').click()`); await sleep(100)
    ok(await cdp.eval(`document.getElementById('rsvp').dataset.state`) === 'one' && await cdp.eval(`document.querySelectorAll('[data-who-pick]').length`) === 2, 'RSVP: "just one of us" asks which')
    await cdp.eval(`document.querySelectorAll('[data-who-pick]')[1].click()`); await sleep(100)
    ok(await cdp.eval(`[...document.querySelectorAll('.st.yes .field')].filter((f) => !f.hidden).length`) === 1, 'RSVP: and asks only that one the question')
    navigated = []
    await cdp.eval(`(() => { document.querySelectorAll('.st.yes textarea').forEach((t) => { t.value = '' }); document.querySelectorAll('.st.yes textarea')[1].value = 'Mountains'; document.querySelector('form.q').requestSubmit() })()`)
    await waitFor(() => navigated.find((u) => u.includes('wa.me')), 'the WhatsApp link', 5000).catch(() => null)
    ok(navigated.some((u) => decodeURIComponent(u).includes('Mountains')), 'RSVP: and one answer is enough to send for one person')
  }
  await cdp.eval(`localStorage.clear()`)

  // its own link preview
  const og = path.join(ROOT, PAGE, 'og.jpg')
  const b = existsSync(og) ? readFileSync(og) : Buffer.alloc(0)
  let i = 2, pw = 0, ph = 0
  while (i < b.length - 8) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { ph = b.readUInt16BE(i + 5); pw = b.readUInt16BE(i + 7); break } i += 2 + len }
  ok(pw === 1200 && ph === 630 && b.length < 300 * 1024, `its link preview is a 1200x630 JPEG under 300 KB (${Math.round(b.length / 1024)} KB)`)
} catch (e) { console.log('FAIL ' + e.message); failed++ } finally { close(); server.close() }
process.exit(failed ? 1 : 0)
