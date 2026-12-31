#!/usr/bin/env node
// The Provincetown invitations (Kahran's 40th, Bear Week, 14-18 July 2027): boards of sketches, then one page per invite.
//
//   node tools/ptown/build.mjs              boards into ptown/versions/; every invite into the private preview folder
//   node tools/ptown/build.mjs --out <dir>  the invites into <dir>/ptown/<slug>/ instead (a folder in this repo is refused)
//   node tools/ptown/build.mjs --og         redraw every link-preview picture (otherwise only missing ones are drawn)
//   node tools/ptown/build.mjs --publish    real invites into the repo's ptown/<slug>/; only once Kahran has read every page.
//                                           Leaves samples out; refuses while any word is a [[placeholder]] or a note is missing
//   node tools/ptown/build.mjs --check      exit 1 if a committed page differs from a fresh build (no writes)
//
// Two kinds of version, by version.json "kind":
//   board   versions/NN/{board.html, options/<letter>/{index.html, meta.json}}: sketches side by side, copied as they are
//   invite  versions/NN/{template.html, og.html, art.js, *.svg, defaults.json}: the newest one renders the invites
// The invites' sources are private (PTOWN_DIR, default ~/Sync/pending-work/ptown-2027) and never enter the repo:
//   guests.json        {invites: [{slug, names[], note, sender?, sample?}]}
//   copy-fortune.json  every word on the page; a value is one string, or {single, couple} where the two differ
//   party.json         town, state, dates, sender, host_whatsapp, rsvp_by (absent: no reply-by line)
// A machine without that folder builds the boards only. fixture.json holds invented stand-ins for the checks.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const PRIVATE = process.env.PTOWN_DIR || path.join(os.homedir(), 'Sync/pending-work/ptown-2027')
const BASE = (process.env.PTOWN_BASE || 'https://kahransingh.com').replace(/\/$/, '')
const CHECK = process.argv.includes('--check'), PUBLISH = process.argv.includes('--publish'), REDRAW = process.argv.includes('--og')
const readJSON = (f) => JSON.parse(readFileSync(f, 'utf8'))
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const versions = () => readdirSync(path.join(HERE, 'versions')).filter((d) => /^\d\d$/.test(d)).sort()
export function boardOptions(n) {
  const dir = path.join(HERE, 'versions', n, 'options')
  return readdirSync(dir).filter((l) => /^[a-z]$/.test(l)).sort().map((l) => {
    const live = existsSync(path.join(dir, l, 'index.html')), m = existsSync(path.join(dir, l, 'meta.json')) ? readJSON(path.join(dir, l, 'meta.json')) : {}
    return { l, live: live && !!m.title, title: m.title || '', line: m.line || '' }
  })
}

// Every page under ptown/ is noindex and carries the Analytics tag; a sketch gets both put into its head.
const HEAD = `<meta name="robots" content="noindex, nofollow">\n<script async src="https://www.googletagmanager.com/gtag/js?id=G-H63H3KD6WQ"></script>\n<script>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', 'G-H63H3KD6WQ');</script>\n`
const stamp = (h) => (/name="robots"/.test(h) ? h : h.replace(/(<meta charset="[^"]*">\n?)/i, `$1${HEAD}`))

function board(n) {
  const src = path.join(HERE, 'versions', n), to = path.join(ROOT, 'ptown', 'versions', n)
  const opts = boardOptions(n)
  const cards = opts.map((o) => `<section class="opt" data-letter="${o.l}">
  <h2><span>${o.l.toUpperCase()}</span>${esc(o.title || 'Coming')}</h2>
  <p>${esc(o.line)}</p>
  ${o.live ? `<div class="frame" id="f-${o.l}"><iframe data-src="${o.l}/" loading="lazy" title="${esc(o.title)}"></iframe></div>
  <div class="row"><button type="button" data-replay="${o.l}">replay</button><a href="${o.l}/">open full screen</a></div>` : '<div class="frame coming">coming</div>'}
</section>`).join('\n')
  return [{ file: path.join(to, 'index.html'), content: readFileSync(path.join(src, 'board.html'), 'utf8').replace('%%OPTIONS%%', cards) },
    ...opts.filter((o) => o.live).map((o) => ({ file: path.join(to, o.l, 'index.html'), content: stamp(readFileSync(path.join(src, 'options', o.l, 'index.html'), 'utf8')) }))]
}

const kindOf = (n) => readJSON(path.join(HERE, 'versions', n, 'version.json')).kind
export function outputs() {
  const out = []
  for (const n of versions()) if (kindOf(n) === 'board') out.push(...board(n))
  return out
}

// ---- the invites ----
export const current = () => versions().filter((n) => kindOf(n) === 'invite').pop()
export function sources(dir = PRIVATE) {
  if (!existsSync(path.join(dir, 'guests.json'))) return null
  return { copy: readJSON(path.join(dir, 'copy-fortune.json')), party: readJSON(path.join(dir, 'party.json')), invites: readJSON(path.join(dir, 'guests.json')).invites }
}

// Typographer's quotes for anything shown on the page; messages and link previews keep the plain ones.
const smart = (s) => s.replace(/(\w)'(\w)/g, '$1\u2019$2').replace(/(^|[\s(\[{"\u201c])'/g, '$1\u2018').replace(/'/g, '\u2019').replace(/(^|[\s(\[{\u2018])"/g, '$1\u201c').replace(/"/g, '\u201d')
const fill = (s, v) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => { if (!(k in v)) throw new Error(`the copy asks for ${m}, which has no value`); return v[k] })
const isTodo = (s) => /\[\[.*?\]\]/s.test(s)

// The first prediction is one sentence in the copy; the place and the dates in it are set large, each with the
// punctuation that follows it. They are found by the party's own values, so the sentence is written plainly.
function headline(sentence, P) {
  let h = esc(smart(sentence))
  for (const [value, tag] of [[P.town, 'b'], [P.state, 'em'], [P.dates, 'strong']]) {
    if (!value) continue
    const at = h.indexOf(esc(smart(value))); if (at < 0) continue
    const end = at + esc(smart(value)).length, punct = /^[.,;:!]*/.exec(h.slice(end))[0]
    const shown = h.slice(at, end) + punct
    h = `${h.slice(0, at)}<${tag}>${tag === 'strong' ? shown.replace(/( to \S+)(.*)$/, (m, a, b) => a + b.replace(/ /g, '&nbsp;')) : shown}</${tag}>${h.slice(end + punct.length)}`
  }
  return h
}

export function render(inv, S, version = current()) {
  const { copy: C, party: P } = S, dir = path.join(HERE, 'versions', version)
  const part = (f) => readFileSync(path.join(dir, f), 'utf8')
  const dials = JSON.parse(part('defaults.json')), family = JSON.parse(part('version.json')).font
  if (!/^[a-z0-9-]+$/.test(inv.slug || '')) throw new Error(`a slug is lower case letters, digits and hyphens: ${inv.slug}`)
  if (!inv.names || inv.names.length < 1 || inv.names.length > 2) throw new Error(`${inv.slug}: the machine's sign holds one name or two`)
  const host = String(P.host_whatsapp || '').replace(/\D/g, '')
  if (!/^\d{8,15}$/.test(host)) throw new Error('party.json has no usable host_whatsapp')
  const two = inv.names.length > 1, todo = new Set()
  const raw = (v, k) => { const x = v && typeof v === 'object' ? v[two ? 'couple' : 'single'] : v; if (typeof x !== 'string') throw new Error(`the copy has no ${k} for ${two ? 'a couple' : 'one guest'}`); if (isTodo(x)) todo.add(k); return x }
  const names = inv.names.join(` ${raw(C.join, 'join')} `), sender = inv.sender || P.sender, url = `${BASE}/ptown/${inv.slug}/`
  const V = { NAMES: names, FIRST_NAMES: names, FIRST_NAME: inv.names[0], SENDER: sender, TOWN: P.town, STATE: P.state, DATES: P.dates, RSVP_BY: P.rsvp_by || '', LINK: url }
  const plain = (k) => fill(raw(C[k], k), V), shown = (k) => esc(smart(plain(k)))
  // the card's title, the names set in it
  const [before, after = ''] = raw(C.card_title, 'card_title').split('{{NAMES}}').map((s) => esc(smart(fill(s.trim(), V))))
  const who = inv.names.map((n) => `<span class="fit" style="--n:${n.length}">${esc(smart(n))}</span>`).join(` <i>${shown('join')}</i> `)
  const title = [before && `<span class="of">${before}</span>`, `<span class="who">${who}</span>`, after && `<span class="of">${after}</span>`].filter(Boolean).join(' ')
  const predictions = C.predictions.map((p, i) => { const s = fill(raw(p, `predictions[${i}]`), V); return s === '---' ? '<hr>' : i === 0 ? `<p class="one">${headline(s, P)}</p>` : `<p class="tell">${esc(smart(s))}</p>` }).join('\n  ')
  // "Lucky numbers: 14 15 16": the words, then each number in its ring
  const lucky = /^(.*?)\s*((?:\d+[\s,]*)+)$/.exec(plain('lucky')); if (!lucky) throw new Error('the copy\'s lucky line ends in its numbers')
  const answers = (two ? ['yes', 'one', 'no'] : ['yes', 'no'])
  const link = (a) => `https://wa.me/${host}?text=${encodeURIComponent(plain('wa_' + a))}`
  const data = { slug: inv.slug, after: Object.fromEntries(answers.map((a) => [a, smart(plain('after_' + a))])) }
  const note = (inv.note || '').trim(); if (isTodo(note)) todo.add('note')
  // one name or two on the sign, sized by art.js
  const sign = inv.names.map((n, i) => `    <text class="nm" x="194" y="${two ? [164, 266][i] : 235}" font-size="${two ? dials['sign-name-px'] : dials['sign-name-one-px']}">${esc(smart(n))}</text>`).join('\n')
  const og = { title: plain('og_title'), desc: plain('og_description') }
  const parts = {
    // the tab title goes to Analytics, so it never carries a name
    TITLE: esc(P.town), THEME: esc(dials.lemon), OG_TITLE: esc(og.title), OG_DESC: esc(og.desc), OG_URL: esc(url), OG_IMAGE: esc(url + 'og.jpg'),
    SLUG: inv.slug, VERSION: version, DIALS: Object.entries(dials).map(([k, v]) => `--${k}:${v}`).join(';'),
    DEFS: part('defs.svg'), ORB: part('orb.svg'), ART: part('art.js'), BOOTH: part('booth.svg'),
    SIGN_NAMES: sign, SIGN_AND: two ? `  <text x="195" y="201" text-anchor="middle" font-family="Besley,serif" font-weight="900" font-size="24" fill="#ffd95e">${shown('join')}</text>\n` : '',
    OPEN_LABEL: shown('open_label'), BOOTH_LABEL: `${esc(smart(names))}. ${shown('open_label')}`,
    CARD_TITLE: title, PREDICTIONS: predictions, LUCKY: `<p class="luck">${esc(smart(lucky[1]))} <span>${lucky[2].trim().split(/[\s,]+/).map((n) => `<i>${n}</i>`).join(' ')}</span></p>`,
    NOTE: note ? note.split(/\n\s*\n/).map((p) => `<p>${esc(smart(p.trim()))}</p>`).join('') : '', SIGNATURE: esc(smart(sender)),
    ASK: shown('ask'), REPLY_BY: P.rsvp_by ? `\n      <p class="by">${shown('reply_by')}</p>` : '', CHANGE: shown('change_answer'),
    ANSWERS: answers.map((a) => `<a class="btn ${{ yes: 'yes', one: 'half', no: 'no' }[a]}" data-a="${a}" href="${esc(link(a))}">${shown(a)}</a>`).join('\n      '),
    DATA: JSON.stringify(data).replace(/</g, '\\u003c'),
  }
  // The fonts are cut to this page's own letters (Google Fonts' text=), read off the words as they are shown.
  const words = [names, title, predictions, parts.LUCKY, parts.NOTE, parts.SIGNATURE, parts.ASK, parts.REPLY_BY, parts.CHANGE, parts.ANSWERS, parts.OPEN_LABEL].join(' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') + Object.values(data.after).join('')
  parts.FONT_URL = esc(`https://fonts.googleapis.com/css2?${family}&display=swap&text=${encodeURIComponent([...new Set(words.replace(/\s/g, ''))].sort().join('') + ' ')}`)
  // Values may hold tokens of their own (the booth holds the names), so filling runs twice, by function so "$" is safe.
  const set = (t) => t.replace(/%%(\w+)%%/g, (m, k) => { if (!(k in parts)) throw new Error(`template token ${k} has no value`); return parts[k] })
  return { page: set(set(part('template.html'))), og: set(set(part('og.html'))), url, send: plain('wa_send'), todo: [...todo], note: !!note }
}

export function invitePages(S, out) {
  const seen = new Set()
  return S.invites.map((inv) => {
    if (seen.has(inv.slug)) throw new Error(`two invites share the slug ${inv.slug}`); seen.add(inv.slug)
    const r = render(inv, S)
    return { inv, r, file: path.join(out, 'ptown', inv.slug, 'index.html'), content: r.page }
  })
}
// What the repo would hold after --publish: the real invites, all of them, or an error naming what is unfinished.
export function published(S) {
  const pages = invitePages({ ...S, invites: S.invites.filter((i) => !i.sample) }, ROOT)
  if (!pages.length) throw new Error('nothing to publish: guests.json holds only samples')
  const open = pages.flatMap((p) => [...p.r.todo.map((k) => `${p.inv.slug}: ${k} is a placeholder`), ...(p.r.note ? [] : [`${p.inv.slug}: no note`])])
  if (open.length) throw new Error('not publishing.\n  ' + open.join('\n  '))
  return pages
}
export const publishedSlugs = () => readdirSync(path.join(ROOT, 'ptown')).filter((d) => d !== 'versions' && existsSync(path.join(ROOT, 'ptown', d, 'index.html')))

async function drawPreviews(jobs) {
  if (!jobs.length) return
  const { launch, serve, waitFor } = await import('../nye/chrome.mjs')
  let html = ''
  const { server, base } = await serve([ROOT], (req, rsp, u) => { if (u.pathname !== '/__og') return false; rsp.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); rsp.end(html); return true })
  let chrome
  try {
    chrome = await launch(); const { cdp } = chrome
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false })
    for (const j of jobs) {
      html = j.html
      await cdp.send('Page.navigate', { url: base + '/__og?' + Math.random() })
      await waitFor(() => cdp.eval(`document.readyState === 'complete' && !!document.querySelector('.card #bulbs use')`), 'the preview')
      await waitFor(() => cdp.eval(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.family.includes('Shrikhand') && f.status === 'loaded'))`), 'the font', 15000).catch(() => console.error(`  ${j.file}: the font did not load; drawn in the fallback face`))
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 84, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } })
      const buf = Buffer.from(shot.data, 'base64')
      if (buf.length > 300 * 1024) throw new Error(`${j.file} is ${buf.length} bytes; WhatsApp wants under 300 KB`)
      writeFileSync(j.file, buf); console.log(`  drew ${j.file} (${(buf.length / 1024).toFixed(0)} KB)`)
    }
  } finally { chrome?.close(); server.close() }
}

async function main() {
  const S = sources(), at = process.argv.indexOf('--out')
  if (at > 0 && !process.argv[at + 1]) throw new Error('--out needs a folder')
  const out = at > 0 ? path.resolve(process.argv[at + 1]) : path.join(PRIVATE, 'preview')
  if (at > 0 && !path.relative(ROOT, out).startsWith('..')) throw new Error('--out is inside the repo; invite pages go there only through --publish')
  if (CHECK) {
    const want = [...outputs(), ...(S && publishedSlugs().length ? published(S) : [])]
    const stale = want.filter(({ file, content }) => !existsSync(file) || readFileSync(file, 'utf8') !== content)
    for (const { file } of stale) console.error('differs: ' + path.relative(ROOT, file))
    if (stale.length) process.exit(1)
    console.log(`ptown: ${want.length} committed pages equal a fresh build`); return
  }
  const write = ({ file, content }) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, content) }
  const pages = !S ? [] : PUBLISH ? published(S) : invitePages(S, out)
  const boards = outputs(); boards.forEach(write); pages.forEach(write)
  console.log(`ptown: wrote ${boards.length} board pages`)
  if (!S) { console.log(`no guests.json in ${PRIVATE}: no invites built`); return }
  await drawPreviews(pages.map((p) => ({ file: path.join(path.dirname(p.file), 'og.jpg'), html: p.r.og })).filter((j) => REDRAW || !existsSync(j.file)))
  for (const p of pages) if (p.r.todo.length || !p.r.note) console.log(`  ${p.inv.slug}: ${[...p.r.todo.map((k) => k + ' is a placeholder'), ...(p.r.note ? [] : ['no note'])].join(', ')}`)
  // Each invite's link and the message it goes out with, for Kahran. Rewritten by every build.
  writeFileSync(path.join(PRIVATE, 'send-list.md'), ['# Provincetown: links and messages', '', '_Written by `tools/ptown/build.mjs` on every build. Edit guests.json or copy-fortune.json, not this file._', '',
    ...pages.flatMap((p) => [`## ${p.inv.names.join(' and ')}${p.inv.sample ? ' (sample)' : ''}`, '', '> ' + p.r.send, ''])].join('\n'))
  console.log(`version ${current()}: ${pages.length} invite page(s) into ${PUBLISH ? path.join(ROOT, 'ptown') : path.join(out, 'ptown')}`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1) })
