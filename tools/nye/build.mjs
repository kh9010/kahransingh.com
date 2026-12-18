#!/usr/bin/env node
// The New Year's Eve invitations: one static page per invite at /nye/<slug>/, each with its own link preview.
//
//   node tools/nye/build.mjs            build every invite; the test guest into the repo, real guests into the private folder
//   node tools/nye/build.mjs --publish  real guests into the repo too (only once Kahran has read the copy)
//   node tools/nye/build.mjs --og       redraw every link-preview picture (otherwise only missing ones are drawn)
//   node tools/nye/build.mjs --check    exit 1 if a committed page differs from a fresh build (no writes)
//
// Sources, private first (NYE_DIR, default ~/Sync/pending-work/nye-2026), then the fallbacks beside this file:
//   guests.json  {invites: [{slug, names[], note, test?}]}       never in the repo; sample-guests.json holds the test guest
//   copy.json    the copy deck's words, {{PLACEHOLDERS}} filled here; copy.placeholder.json fills any missing key
//   party.json   time, address, rsvp_by, dress, host_whatsapp, google_form; null shows as a visible placeholder
// Nothing an invite reads is shared: its note, names and answers are inside its own page, never in a JSON beside it.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import { createRequire } from 'node:module'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const PRIVATE = process.env.NYE_DIR || path.join(os.homedir(), 'Sync/pending-work/nye-2026')
const BASE = (process.env.NYE_BASE || 'https://kahransingh.com').replace(/\/$/, '')
export const CURRENT = '10'
const args = new Set(process.argv.slice(2))
const CHECK = args.has('--check'), PUBLISH = args.has('--publish'), REDRAW = args.has('--og')

const readJSON = (f) => JSON.parse(readFileSync(f, 'utf8'))
const pick = (name, fallback) => { const p = path.join(PRIVATE, name); return existsSync(p) ? { data: readJSON(p), from: p } : { data: readJSON(path.join(HERE, fallback)), from: path.join(HERE, fallback) } }

export function sources() {
  const copy = pick('copy.json', 'copy.placeholder.json'), party = pick('party.json', 'party.placeholder.json'), guests = pick('guests.json', 'sample-guests.json')
  const fallbackCopy = readJSON(path.join(HERE, 'copy.placeholder.json')), fallbackParty = readJSON(path.join(HERE, 'party.placeholder.json'))
  return {
    copy: smartAll({ ...fallbackCopy, ...copy.data }), party: { ...fallbackParty, ...party.data, placeholders: fallbackParty.placeholders },
    invites: guests.data.invites.map((i) => ({ ...i, note: smart(i.note || '') })), from: { copy: copy.from, party: party.from, guests: guests.from },
  }
}

// Typographer's quotes and apostrophes for anything shown (Bodoni's straight quote is a wedge).
const smart = (s) => typeof s !== 'string' ? s : s.replace(/(\w)'(\w)/g, '$1\u2019$2').replace(/(^|[\s(\[{"\u201c])'/g, '$1\u2018').replace(/'/g, '\u2019').replace(/(^|[\s(\[{\u2018])"/g, '$1\u201c').replace(/"/g, '\u201d')
const smartAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, /^wa_|^og_/.test(k) ? v : smart(v)]))
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// {{KEY}} filling: text() for plain contexts (meta tags, WhatsApp), html() where a value may be a marked placeholder.
const text = (s, v) => String(s).replace(/\{\{(\w+)\}\}/g, (m, k) => (k in v ? v[k].text ?? v[k] : m))
const html = (s, v) => String(s).split(/(\{\{\w+\}\})/).map((p) => { const m = /^\{\{(\w+)\}\}$/.exec(p); return m && m[1] in v ? (v[m[1]].html ?? esc(v[m[1]])) : esc(p) }).join('')

export function render(inv, version, S) {
  const { copy: C, party: P } = S
  const dir = path.join(HERE, 'versions', version)
  const dials = readJSON(path.join(dir, 'defaults.json'))
  // A version may name its own faces: version.json "font", the css2 query's family= part(s); Bodoni Moda otherwise.
  const family = readJSON(path.join(dir, 'version.json')).font || 'family=Bodoni+Moda:ital,opsz,wght@0,6..96,400;1,6..96,400'
  const two = inv.names.length > 1
  const label = inv.names.join(' and ')
  const val = (k) => (P[k] == null || P[k] === '' ? { text: P.placeholders[k], html: `<span class="ph">${esc(P.placeholders[k])}</span>` } : { text: P[k], html: esc(P[k]) })
  const V = { NAMES: label, FIRST_NAME: inv.names[0], FIRST_NAMES: label, TIME: val('time'), ADDRESS: val('address'), RSVP_BY: val('rsvp_by'), DRESS: P.dress ? { text: P.dress, html: esc(P.dress) } : '', NAME_1: inv.names[0], NAME_2: inv.names[1] || '' }
  const c = (k) => C[two && C[k + '_couple'] ? k + '_couple' : k]
  const url = `${BASE}/nye/${inv.slug}/`
  const front = two ? `<span>${esc(inv.names[0])}</span><span class="amp">&amp;</span><span>${esc(inv.names[1])}</span>` : `<span>${esc(inv.names[0])}</span>`
  const fit = Math.max(4, ...inv.names.map((n) => n.length)) * (two ? 1 : 1.06)
  const note = (inv.note || '').trim()
  const noteHTML = note ? note.split(/\n\s*\n/).map((p) => `<p class="note">${esc(p.trim())}</p>`).join('') : ''
  const rows = [['details_when_label', 'details_when'], ['details_where_label', 'details_where']].concat(P.dress ? [['details_wear_label', 'details_wear']] : [])
  const details = rows.map(([l, v]) => `<dt>${esc(C[l])}</dt><dd>${html(C[v], V)}</dd>`).join('')
  const host = String(P.host_whatsapp || '').replace(/\D/g, '')
  const wa = (t) => 'https://wa.me/' + host + '?text=' + encodeURIComponent(text(C.wa_reply, { NAMES: label, ANSWER: t }))
  const yes = c('rsvp_yes'), no = c('rsvp_no')
  const T = {
    reply: C.wa_reply, reply_talk: C.wa_reply_talk, partial: C.wa_answer_partial,
    answer_yes: yes + '.', answer_no: no + '.',
    after_yes: text(C.after_yes, V), after_yes_couple: text(C.after_yes_couple, V), after_question: text(C.after_question, V), after_no: text(C.after_no, V),
  }
  const fields = inv.names.map((n) => `<div class="field" data-who="${esc(n)}">${two ? `<p class="who">${esc(n)}</p>` : ''}<textarea name="talk-${esc(n)}" rows="3" maxlength="400" aria-label="${esc(C.question_1)}${two ? ' ' + esc(n) : ''}"></textarea></div>`).join('')
  const rsvp = `<section class="rsvp" id="rsvp" data-state="ask">
  <div class="rule"></div>
  <div class="st ask">
    <h2>${esc(c('rsvp_ask'))}</h2>
    <p class="by">${html(C.rsvp_by, V)}</p>
    <div class="choices">
      <a class="choice" data-a="yes" href="${esc(wa(yes + '.'))}">${esc(yes)}</a>${two ? `
      <a class="choice alt" data-a="one" href="${esc(wa(C.rsvp_partial_couple + '.'))}">${esc(C.rsvp_partial_couple)}</a>` : ''}
      <a class="choice alt" data-a="no" href="${esc(wa(no + '.'))}">${esc(no)}</a>
    </div>
  </div>${two ? `
  <div class="st one" hidden>
    <p class="after">${html(C.after_partial, V)}</p>
    <div class="choices">${inv.names.map((n) => `<button class="choice" type="button" data-who-pick="${esc(n)}">${esc(n)}</button>`).join('')}</div>
  </div>` : ''}
  <div class="st yes" hidden>
    <p class="after"></p>
    <form class="q">
      <label>${esc(C.question_1)}</label>
      ${fields}
      <div class="row"><button class="choice" type="submit">${esc(C.question_send)}</button>${Number(version) >= 10 ? '' : `<button class="skip" type="button">${esc(C.question_skip)}</button>`}</div>
    </form>
  </div>
  <div class="st done" hidden>
    <p class="after"></p>
    <button class="change" type="button">${esc(C.change_answer)}</button>
  </div>
</section>`
  const data = { slug: inv.slug, names: inv.names, label, host, form: P.google_form && P.google_form.id ? P.google_form : null, t: T }
  const ogTitle = text(two ? C.og_title_couple : C.og_title, V), ogDesc = text(C.og_description, V)
  const parts = {
    TITLE: "New Year's Eve", OG_TITLE: esc(ogTitle), OG_DESC: esc(ogDesc), OG_URL: esc(url), OG_IMAGE: esc(url + 'og.jpg'),
    THEME: esc(dials.cloth), DIALS: Object.entries(dials).map(([k, v]) => `--${k}: ${v};`).join(' '), VERSION: version,
    OVERLINE: esc(C.overline), FIT: fit.toFixed(2), FRONT: front, OPENING: html(c('opening'), V), NOTE: noteHTML, SIGN: esc(C.note_signature),
    DOORS_CLASS: two ? ' two' : '', NAME_CLASS: two ? '' : ' one', NAME_A: esc(inv.names[0]), NAME_B: esc(inv.names[1] || ''), DOORS: two ? '<span class="door"></span><span class="door"></span>' : '<span class="door"></span>',
    HOOK: esc(c('hook')), IDEA: esc(c('idea')), DETAILS_LABEL: esc(C.details_label), DETAILS: details, RSVP: rsvp,
    DATA: JSON.stringify(data).replace(/</g, '\\u003c'),
  }
  // A version may add its own tokens and words for the font cut: versions/NN/parts.cjs, (ctx) => {parts, words}.
  // ctx.parts is the engine's own (read-only), so a version can reshape one (09 drops the RSVP's unset by-line).
  const own = path.join(dir, 'parts.cjs'), X = existsSync(own) ? createRequire(import.meta.url)(own)({ inv, C, P, V, two, c, esc, html, text, dials, parts: { ...parts } }) : {}
  Object.assign(parts, X.parts || {})
  // The font is cut to this page's own letters (Google Fonts' text=), so the first paint waits on a few KB, not a family.
  const words = [...(X.words || []), ogTitle, C.overline, label, '&', note, C.note_signature, text(c('opening'), V), c('hook'), c('idea'), C.details_label, ...rows.map(([l, v]) => C[l] + text(C[v], V)), c('rsvp_ask'), text(C.rsvp_by, V), yes, no, C.rsvp_partial_couple, text(C.after_partial, V), C.question_1, C.question_send, C.question_skip, C.change_answer, ...Object.values(T), "New Year's Eve", '0123456789']
  const chars = [...new Set(words.join('').replace(/\s/g, ''))].sort().join('') + ' '
  const font = 'https://fonts.googleapis.com/css2?' + family + '&display=swap&text=' + encodeURIComponent(chars)
  parts.FONT_URL = esc(font)
  const fillT = (tpl) => tpl.replace(/%%(\w+)%%/g, (m, k) => { if (!(k in parts)) throw new Error(`template token ${k} has no value`); return parts[k] })
  const page = fillT(readFileSync(path.join(dir, 'template.html'), 'utf8'))
  const og = fillT(readFileSync(path.join(dir, 'og.html'), 'utf8'))
  return { page, og, url, note: !!note, ogTitle, wa: text(two ? C.wa_couple : C.wa_single, { ...V, LINK: url }) }
}

export const versions = () => readdirSync(path.join(HERE, 'versions')).filter((d) => /^\d\d$/.test(d)).sort()
// Two kinds share the rail: an engine version (template, dials, faces, preview, test) and a board ("kind": "board"
// in version.json), which shows sketches side by side and is copied, not rendered. The per-version rules are an engine's.
const kindOf = (n) => readJSON(path.join(HERE, 'versions', n, 'version.json')).kind || 'version'
export const engines = () => versions().filter((n) => kindOf(n) === 'version')
export const boards = () => versions().filter((n) => kindOf(n) === 'board')

// A board's options: versions/NN/options/<letter>/{index.html, meta.json}; a letter with meta but no index.html is "coming".
export function boardOptions(n) {
  const dir = path.join(HERE, 'versions', n, 'options')
  return readdirSync(dir).filter((l) => /^[a-z]$/.test(l)).sort().map((l) => {
    const live = existsSync(path.join(dir, l, 'index.html')), m = existsSync(path.join(dir, l, 'meta.json')) ? readJSON(path.join(dir, l, 'meta.json')) : {}
    return { l, live: live && !!m.title, title: m.title || '', line: m.line || '' }
  })
}

// The sketches are copied as they are, with the two lines every page under nye/ carries put into their head.
const HEAD = `<meta name="robots" content="noindex, nofollow">\n<script async src="https://www.googletagmanager.com/gtag/js?id=G-H63H3KD6WQ"></script>\n<script>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', 'G-H63H3KD6WQ');</script>\n`
const stamp = (h) => (/name="robots"/.test(h) ? h : h.replace(/(<meta charset="[^"]*">\n?)/i, `$1${HEAD}`))

function board(n) {
  const src = path.join(HERE, 'versions', n), to = path.join(ROOT, 'nye', 'versions', n)
  const opts = boardOptions(n)
  // A board shows the versions before it only, so a later version leaves a frozen board as it was.
  const earlier = engines().filter((v) => v < n).map((v) => ({ v, t: readJSON(path.join(HERE, 'versions', v, 'version.json')).title })).map(({ v, t }) =>
    `<a href="../${v}/"><span class="mini"><iframe src="../${v}/" loading="lazy" tabindex="-1" title="${esc(t)}"></iframe></span><b>${v}</b><i>${esc(t)}</i></a>`).join('')
  const cards = opts.map((o) => `<section class="opt" data-letter="${o.l}">
  <h2><span>${o.l.toUpperCase()}</span>${esc(o.title || 'Coming')}</h2>
  <p>${esc(o.line)}</p>
  ${o.live ? `<div class="frame" id="f-${o.l}"><iframe data-src="${o.l}/" loading="lazy" title="${esc(o.title)}"></iframe></div>
  <div class="row"><button type="button" data-replay="${o.l}">replay</button><a href="${o.l}/">open full screen</a></div>` : '<div class="frame coming">coming</div>'}
</section>`).join('\n')
  const page = readFileSync(path.join(src, 'board.html'), 'utf8').replace('%%EARLIER%%', earlier).replace('%%OPTIONS%%', cards)
  return [{ file: path.join(to, 'index.html'), content: page, repo: true, kind: 'board', n },
    ...opts.filter((o) => o.live).map((o) => ({ file: path.join(to, o.l, 'index.html'), content: stamp(readFileSync(path.join(src, 'options', o.l, 'index.html'), 'utf8')), repo: true, kind: 'option', n }))]
}

function rail() {
  const vs = versions().reverse().map((n) => ({ ...readJSON(path.join(HERE, 'versions', n, 'version.json')) }))
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>New Year's Eve: versions</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-H63H3KD6WQ"></script>
<script>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', 'G-H63H3KD6WQ');</script>
<style>
* { box-sizing: border-box; margin: 0; }
body { display: grid; grid-template-columns: 230px 1fr; height: 100vh; background: #f6f7f8; font: 400 .78rem/1.4 "Space Grotesk", system-ui, sans-serif; color: #1a1a1a; }
aside { padding: 16px; display: grid; gap: 8px; align-content: start; overflow: auto; }
a { display: block; background: #fff; padding: 10px 12px; border-left: 3px solid transparent; border-radius: 6px; color: inherit; text-decoration: none; }
a[aria-current] { border-left-color: #1a1a1a; }
b { display: block; font-weight: 500; font-size: .86rem; } i { font-style: normal; color: #6e6e6e; display: block; }
iframe { width: 100%; height: 100%; border: 0; background: #fff; }
@media (max-width: 700px) { body { grid-template-columns: 1fr; grid-template-rows: auto 1fr; } aside { grid-auto-flow: column; grid-auto-columns: 80%; } }
</style></head><body>
<aside>${vs.map((v, i) => `<a href="${v.n}/" target="v"${i === 0 ? ' aria-current="page"' : ''}><b>${esc(v.n)} / ${esc(v.title)}</b><i>${esc(v.date)}</i><i>${esc(v.note)}</i></a>`).join('')}</aside>
<iframe name="v" src="${vs[0].n}/" title="${esc(vs[0].title)}"></iframe>
<script>for (const a of document.querySelectorAll('aside a')) a.addEventListener('click', () => { for (const b of document.querySelectorAll('aside a')) b.removeAttribute('aria-current'); a.setAttribute('aria-current', 'page') })</script>
</body></html>
`
}

// Every file this build would write: [path, content, kind]
export function plan(S = sources()) {
  const out = []
  const tests = S.invites.filter((i) => i.test)
  for (const inv of S.invites) {
    const r = render(inv, CURRENT, S)
    const inRepo = inv.test || PUBLISH
    const dir = inRepo ? path.join(ROOT, 'nye', inv.slug) : path.join(PRIVATE, 'site', 'nye', inv.slug)
    out.push({ file: path.join(dir, 'index.html'), content: r.page, inv, r, repo: inRepo, kind: 'page' })
  }
  if (tests.length) for (const n of engines()) {
    const r = render(tests[0], n, S)
    out.push({ file: path.join(ROOT, 'nye', 'versions', n, 'index.html'), content: r.page.replace(/<meta property="og:[^>]*>\n|<meta name="twitter:[^>]*>\n/g, ''), repo: true, kind: 'version', n, r })
  }
  for (const n of boards()) out.push(...board(n))
  out.push({ file: path.join(ROOT, 'nye', 'versions', 'index.html'), content: rail(), repo: true, kind: 'rail' })
  return out
}

async function drawPreviews(jobs) {
  if (!jobs.length) return
  const { launch, serve, waitFor } = await import('./chrome.mjs')
  let current = ''
  const { server, base } = await serve([ROOT], (req, rsp, u) => { if (u.pathname !== '/__og') return false; rsp.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); rsp.end(current); return true })
  const { cdp, close } = await launch()
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false })
    for (const j of jobs) {
      current = j.og
      await cdp.send('Page.navigate', { url: base + '/__og?' + Math.random() })
      await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.querySelector('.card')`), 'the preview')
      const fonts = await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`), 'the font', 15000).catch(() => false)
      if (!fonts) console.error(`  ${path.basename(path.dirname(j.file))}: the font did not load; drawn in the fallback face`)
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } })
      const buf = Buffer.from(shot.data, 'base64')
      if (buf.length > 300 * 1024) throw new Error(`${j.file} is ${buf.length} bytes; WhatsApp wants under 300 KB`)
      writeFileSync(j.file, buf)
      console.log(`  drew ${path.relative(ROOT, j.file).startsWith('..') ? j.file : path.relative(ROOT, j.file)} (${(buf.length / 1024).toFixed(0)} KB)`)
    }
  } finally { close(); server.close() }
}

async function main() {
  const S = sources()
  const files = plan(S)
  if (CHECK) {
    const stale = files.filter((f) => f.repo).filter((f) => !existsSync(f.file) || readFileSync(f.file, 'utf8') !== f.content)
    if (stale.length) { console.log('FAIL stale: ' + stale.map((f) => path.relative(ROOT, f.file)).join(', ')); process.exit(1) }
    console.log(`ok ${files.filter((f) => f.repo).length} committed pages equal a fresh build`); return
  }
  console.log(`copy  ${S.from.copy}\nparty ${S.from.party}\nguests ${S.from.guests}`)
  const draw = []
  for (const f of files) {
    mkdirSync(path.dirname(f.file), { recursive: true })
    const was = existsSync(f.file) ? readFileSync(f.file, 'utf8') : null
    if (was !== f.content) writeFileSync(f.file, f.content)
    if (f.kind === 'page') {
      const og = path.join(path.dirname(f.file), 'og.jpg')
      if (REDRAW || !existsSync(og)) draw.push({ file: og, og: f.r.og })
      if (!f.r.note) console.log(`  note missing: ${f.inv.names.join(' and ')}`)
    }
    // A version that is not current draws its own preview beside its sample (the current one's is the invite page's).
    if (f.kind === 'version' && f.n !== CURRENT) { const og = path.join(path.dirname(f.file), 'og.jpg'); if (REDRAW || !existsSync(og)) draw.push({ file: og, og: f.r.og }) }
  }
  await drawPreviews(draw)
  // The repo's own samples, mirrored into the private site folder so a tailnet server there shows them. Each of the repo's
  // version folders is copied over its namesake and nothing else is touched: that folder also holds private studies that
  // exist nowhere else (a whole-folder delete here lost them on 18 Dec), and its index.html is not ours to write.
  if (existsSync(PRIVATE)) { const to = path.join(PRIVATE, 'site', 'nye', 'versions'); for (const n of versions()) cpSync(path.join(ROOT, 'nye', 'versions', n), path.join(to, n), { recursive: true }); console.log(`  mirrored nye/versions/${versions().join(',')} to ${to}`) }
  // The send list: each invite's link and its WhatsApp message, for Kahran. Private; rewritten by every build.
  const lines = ['# NYE 2026: links and messages', '', '_Written by `tools/nye/build.mjs` on every build. Edit guests.json or copy.json, not this file._', '']
  for (const f of files.filter((f) => f.kind === 'page')) lines.push(`## ${f.inv.names.join(' and ')}${f.inv.test ? ' (test guest)' : ''}`, '', f.r.url, '', '> ' + f.r.wa, '', `Note: ${f.r.note ? 'written' : '**missing**'}. Page: ${f.repo ? 'in the repo' : 'private build only'}.`, '')
  if (existsSync(PRIVATE)) writeFileSync(path.join(PRIVATE, 'send-list.md'), lines.join('\n'))
  const repo = files.filter((f) => f.kind === 'page' && f.repo).length, priv = files.filter((f) => f.kind === 'page' && !f.repo).length
  console.log(`built ${repo} invite page(s) into the repo, ${priv} into ${path.join(PRIVATE, 'site')}; version ${CURRENT}; ${versions().length} version sample(s)`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1) })
