#!/usr/bin/env node
// The Provincetown invitations (Kahran's 40th, Bear Week, 14-18 July 2027).
//
//   node tools/ptown/build.mjs          write the boards under ptown/versions/
//   node tools/ptown/build.mjs --check  exit 1 if a committed page differs from a fresh build (no writes)
//
// Today this builds boards only: versions/NN/{version.json "kind": "board", board.html, options/<letter>/{index.html, meta.json}}.
// A picked sketch becomes an engine version with one page per invite, the way tools/nye/build.mjs does it;
// the guest list, notes and copy live in ~/Sync/pending-work/ptown-2027/ and never enter the repo.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const CHECK = process.argv.includes('--check')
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

export function outputs() {
  const out = []
  for (const n of versions()) if (readJSON(path.join(HERE, 'versions', n, 'version.json')).kind === 'board') out.push(...board(n))
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let stale = 0
  for (const { file, content } of outputs()) {
    if (CHECK) { if (!existsSync(file) || readFileSync(file, 'utf8') !== content) { stale++; console.error('differs: ' + path.relative(ROOT, file)) } continue }
    mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, content)
  }
  if (CHECK && stale) process.exit(1)
  console.log(CHECK ? 'ptown: committed pages equal a fresh build' : `ptown: wrote ${outputs().length} pages`)
}
