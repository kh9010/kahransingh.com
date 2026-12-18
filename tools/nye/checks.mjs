// The New Year's Eve invitations' rulings, as checks verify.mjs runs one by one (each returns its PASS detail or throws).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import { CURRENT, engines, boards, boardOptions } from './build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const NYE = path.join(ROOT, 'nye')
const PRIVATE = process.env.NYE_DIR || path.join(os.homedir(), 'Sync/pending-work/nye-2026')
const pages = (d = NYE) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? pages(p) : f.endsWith('.html') ? [p] : [] })
const invitePages = () => readdirSync(NYE).filter((d) => d !== 'versions' && existsSync(path.join(NYE, d, 'index.html')))
const tracked = () => spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
const meta = (h, attr, name) => (new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`).exec(h) || [])[1]
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

export const checks = {
  // 18 Dec: the mirror step rmSync'd the whole private versions folder and took private studies with it.
  'NYE: the build deletes nothing, so it cannot remove private work': () => {
    const src = readFileSync(path.join(HERE, 'build.mjs'), 'utf8')
    const del = src.split('\n').map((l, i) => [l, i + 1]).filter(([l]) => /\b(rmSync|rmdirSync|unlinkSync|rm|rmdir|unlink)\s*\(/.test(l.replace(/\/\/.*$/, '')))
    if (del.length) throw new Error('build.mjs deletes: ' + del.map(([l, n]) => `line ${n}: ${l.trim().slice(0, 120)}`).join('; '))
    return 'no rmSync, rmdirSync or unlinkSync in tools/nye/build.mjs; the mirror copies the repo\'s own version folders over their namesakes'
  },

  'NYE: every invitation page is noindex, nofollow and carries the Analytics tag': () => {
    const all = pages()
    for (const p of all) {
      const h = readFileSync(p, 'utf8')
      if (!/<meta name="robots" content="noindex, nofollow">/.test(h)) throw new Error(`${path.relative(ROOT, p)} has no noindex, nofollow`)
      if (!/G-H63H3KD6WQ/.test(h)) throw new Error(`${path.relative(ROOT, p)} has no Analytics tag`)
    }
    return `${all.length} pages under nye/`
  },

  'NYE: the guest list stays out of the repo, and no guest can fetch another\'s': () => {
    const files = tracked()
    const bad = files.filter((f) => /(^|\/)(guests|party|copy)\.json$/.test(f) || (f.startsWith('nye/') && /\.json$/.test(f)))
    if (bad.length) throw new Error('tracked: ' + bad.join(', '))
    if (readdirSync(NYE).some((f) => /\.json$/.test(f))) throw new Error('a JSON under nye/')
    const shared = pages().flatMap((p) => [...readFileSync(p, 'utf8').matchAll(/(?:src|href)="(\/nye\/[^"]*\.(?:json|js))"/g)].map((m) => m[1]))
    if (shared.length) throw new Error('a page loads a shared file: ' + shared.join(', '))
    let real = 0, held = 0
    const gp = path.join(PRIVATE, 'guests.json')
    if (existsSync(gp)) {
      const invites = JSON.parse(readFileSync(gp, 'utf8')).invites
      const secret = invites.filter((i) => !i.test)
      const text = files.filter((f) => /\.(html|js|mjs|cjs|json|md|txt|xml)$/.test(f) && existsSync(path.join(ROOT, f))).map((f) => [f, readFileSync(path.join(ROOT, f), 'utf8')])
      for (const i of secret) {
        const inRepo = existsSync(path.join(NYE, i.slug))
        if (inRepo && !(i.note || '').trim()) throw new Error(`a real invite's page is in the repo before its note is written (${i.slug.replace(/-[a-z0-9]{6}$/, '-…')})`)
        if (inRepo) { real++; continue }
        held++
        for (const [f, t] of text) if (t.includes(i.slug)) throw new Error(`${f} carries an unpublished invite's link`)
      }
    }
    return `no guests, party or copy JSON tracked, no JSON under nye/, no page loads a shared file; ${invitePages().length} invite page(s) in the repo (${real} real), ${held} real invite(s) held back${existsSync(gp) ? '' : ' (private guest list not on this machine: slug sweep skipped)'}`
  },

  'NYE: each invitation carries its own link preview': () => {
    const names = invitePages()
    if (!names.length) throw new Error('no invite page under nye/')
    for (const slug of names) {
      const h = readFileSync(path.join(NYE, slug, 'index.html'), 'utf8')
      const d = JSON.parse(/<script type="application\/json" id="d">([\s\S]*?)<\/script>/.exec(h)[1])
      const t = unesc(meta(h, 'property', 'og:title') || ''), desc = meta(h, 'property', 'og:description'), img = meta(h, 'property', 'og:image'), url = meta(h, 'property', 'og:url')
      if (!d.names.every((n) => t.includes(n))) throw new Error(`${slug}: og:title "${t}" does not name ${d.label}`)
      if (!desc) throw new Error(`${slug}: no og:description`)
      if (!url || !url.endsWith(`/nye/${slug}/`)) throw new Error(`${slug}: og:url is ${url}`)
      if (img !== url + 'og.jpg' || !/^https:\/\//.test(img)) throw new Error(`${slug}: og:image is ${img}`)
      const f = path.join(NYE, slug, 'og.jpg')
      if (!existsSync(f)) throw new Error(`${slug}: og.jpg missing`)
      const b = readFileSync(f)
      if (b.length >= 300 * 1024) throw new Error(`${slug}: og.jpg is ${b.length} bytes, over 300 KB`)
      let i = 2, w = 0, hgt = 0
      while (i < b.length) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { hgt = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break } i += 2 + len }
      if (w !== 1200 || hgt !== 630) throw new Error(`${slug}: og.jpg is ${w}x${hgt}, not 1200x630`)
      const title = (/<title>([^<]*)<\/title>/.exec(h) || [])[1] || ''
      if (d.names.some((n) => title.includes(n))) throw new Error(`${slug}: the tab title names the guest (it is sent to Analytics)`)
    }
    return `${names.length} invite page(s): og:title names the guests, og:description, og:url, og:image a 1200x630 JPEG under 300 KB beside it`
  },

  'NYE: nothing on the site leads to /nye/, and it is not in the sitemap': () => {
    const hits = tracked().filter((f) => !f.startsWith('nye/') && !f.startsWith('tools/nye/') && f !== 'HANDOFF.md' && /\.(html|js|xml|txt|json)$/.test(f) && existsSync(path.join(ROOT, f)) && /["'(]\/nye\/|kahransingh\.com\/nye/.test(readFileSync(path.join(ROOT, f), 'utf8')))
    if (hits.length) throw new Error('links to /nye/ from ' + hits.join(', '))
    if (/\/nye/.test(readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8'))) throw new Error('sitemap.xml lists /nye/')
    if (/nye/i.test(readFileSync(path.join(ROOT, 'robots.txt'), 'utf8'))) throw new Error('robots.txt names nye (a Disallow would hide the noindex)')
    return 'no page, script or sitemap entry outside nye/ points at it; robots.txt leaves it to the noindex'
  },

  'NYE: the committed pages are the build\'s, and every dial is read': () => {
    // The pages are built from the private folder; without it (another machine) a rebuild would use the fallbacks and differ.
    const own = existsSync(path.join(PRIVATE, 'guests.json'))
    const r = own ? spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--check'], { cwd: ROOT, encoding: 'utf8' }) : { status: 0, stdout: '' }
    if (r.status !== 0) throw new Error((r.stdout + r.stderr).trim().split('\n').pop())
    let dials = 0
    for (const v of engines()) {
      const d = JSON.parse(readFileSync(path.join(HERE, 'versions', v, 'defaults.json'), 'utf8'))
      const tpl = readFileSync(path.join(HERE, 'versions', v, 'template.html'), 'utf8') + readFileSync(path.join(HERE, 'versions', v, 'og.html'), 'utf8')
      const js = /<script>\n\(\(\) => \{[\s\S]*?<\/script>/.exec(tpl)?.[0] || ''
      for (const k of Object.keys(d)) {
        const own = existsSync(path.join(HERE, 'versions', v, 'parts.cjs')) ? readFileSync(path.join(HERE, 'versions', v, 'parts.cjs'), 'utf8') : ''
        if (!tpl.includes(`var(--${k})`) && !js.includes(`ms('${k}')`) && !own.includes(`D['${k}']`)) throw new Error(`version ${v}: dial ${k} is read nowhere`)
        dials++
      }
      const sample = readFileSync(path.join(NYE, 'versions', v, 'index.html'), 'utf8')
      for (const [k, x] of Object.entries(d)) if (!sample.includes(`--${k}: ${x};`)) throw new Error(`version ${v}: the sample page does not carry ${k} = ${x}`)
      if (/\b\d{3,4}ms\b|setTimeout\([^,]+,\s*\d{3,}/.test(js)) throw new Error(`version ${v}: a timing in the script that is not a dial`)
    }
    return `${own ? (r.stdout.trim().match(/ok (\d+)/) || [])[1] + ' committed pages equal a fresh build' : 'rebuild comparison skipped (private folder not on this machine)'}; ${dials} dials, each read by the page and carried by its sample`
  },

  // The current version's own test, driven against the invite page itself rather than its sample.
  'NYE: the test guest\'s page opens once, honours reduced motion, and answers on WhatsApp': () => {
    const slug = invitePages()[0]
    if (!slug) throw new Error('no invite page under nye/')
    const r = spawnSync(process.execPath, [path.join(HERE, 'versions', CURRENT, 'test.mjs')], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, SHOTS: '', NYE_PAGE: `/nye/${slug}/` } })
    const oks = (r.stdout.match(/^ok /gm) || []).length
    if (r.status !== 0) throw new Error(r.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join(' | ') || (r.stdout + r.stderr).trim())
    return `version ${CURRENT}, ${oks} checks at 390x844 and 360x740`
  },

  // Versions share no files: each carries its own test.mjs, and every version but the current
  // one draws its own preview beside its sample (the current one's preview is the invite page's, checked above).
  'NYE: every study loads its own faces, has its own 1200x630 preview and passes its own test': () => {
    const out = []
    for (const v of engines()) {
      const bits = []
      // Each face the version's CSS asks for first (a font-family or a --_face variable) is in the font its sample requests.
      const css = readFileSync(path.join(HERE, 'versions', v, 'template.html'), 'utf8') + readFileSync(path.join(HERE, 'versions', v, 'og.html'), 'utf8')
      const faces = [...new Set([...css.matchAll(/(?:font-family|--_\w+):\s*'([^']+)'/g)].map((m) => m[1]))]
      const sample = readFileSync(path.join(NYE, 'versions', v, 'index.html'), 'utf8')
      const asked = unesc((/href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]*)"/.exec(sample) || [])[1] || '')
      const missing = faces.filter((f) => !asked.includes('family=' + f.replace(/ /g, '+')))
      if (!faces.length || missing.length) throw new Error(`version ${v}: its sample does not load ${missing.join(', ') || 'any face of its own'}`)
      bits.push(faces.join(' + '))
      if (v !== CURRENT) {
        const f = path.join(NYE, 'versions', v, 'og.jpg')
        if (!existsSync(f)) throw new Error(`version ${v}: no og.jpg beside its sample`)
        const b = readFileSync(f)
        if (b.length >= 300 * 1024) throw new Error(`version ${v}: og.jpg is ${b.length} bytes, over 300 KB`)
        let i = 2, w = 0, hgt = 0
        while (i < b.length) { const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { hgt = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break } i += 2 + len }
        if (w !== 1200 || hgt !== 630) throw new Error(`version ${v}: og.jpg is ${w}x${hgt}, not 1200x630`)
        bits.push(`preview ${Math.round(b.length / 1024)} KB`)
      }
      const t = path.join(HERE, 'versions', v, 'test.mjs')
      if (existsSync(t)) {
        const r = spawnSync(process.execPath, [t], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, SHOTS: '' } })
        if (r.status !== 0) throw new Error(`version ${v}: ` + (r.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join(' | ') || (r.stdout + r.stderr).trim()))
        bits.push(`${(r.stdout.match(/^ok /gm) || []).length} checks`)
      } else if (v !== CURRENT) throw new Error(`version ${v}: no test.mjs of its own`)
      if (bits.length) out.push(`${v}: ${bits.join(', ')}`)
    }
    return out.join('; ') || 'no study yet'
  },

  // A board ("kind": "board") shows sketches side by side; it is not an engine version, so the rules above skip it.
  'NYE: every board shows exactly the sketches it has, each with its page and its words, and is noindex': () => {
    const out = []
    for (const v of boards()) {
      const opts = boardOptions(v), src = path.join(HERE, 'versions', v, 'options'), built = path.join(NYE, 'versions', v)
      for (const o of opts.filter((o) => o.live)) {
        if (!existsSync(path.join(src, o.l, 'meta.json')) || !o.line) throw new Error(`board ${v}: option ${o.l} has no meta.json with a title and a line`)
        if (!existsSync(path.join(built, o.l, 'index.html'))) throw new Error(`board ${v}: option ${o.l} has no built page`)
      }
      const h = readFileSync(path.join(built, 'index.html'), 'utf8')
      if (!/<meta name="robots" content="noindex, nofollow">/.test(h)) throw new Error(`board ${v}: no noindex, nofollow`)
      const shown = [...h.matchAll(/<iframe data-src="([a-z])\/"/g)].map((m) => m[1]).join('')
      const have = opts.filter((o) => o.live).map((o) => o.l).join('')
      if (shown !== have) throw new Error(`board ${v}: shows [${shown}], has [${have}]`)
      const pages = readdirSync(built).filter((d) => /^[a-z]$/.test(d)).join('')
      if (pages !== have) throw new Error(`board ${v}: built pages [${pages}], options [${have}]`)
      for (const o of opts.filter((o) => o.live)) if (!h.includes(`</span>${o.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</h2>`)) throw new Error(`board ${v}: option ${o.l}'s title is not on the board`)
      const coming = opts.filter((o) => !o.live).map((o) => o.l)
      out.push(`${v}: ${have.length} live${coming.length ? `, coming ${coming.join('')}` : ''}`)
    }
    return out.join('; ') || 'no board'
  },
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const only = process.env.ONLY || ''
  for (const [name, fn] of Object.entries(checks)) { if (only && !name.includes(only)) continue; try { console.log(`PASS ${name}: ${fn()}`) } catch (e) { console.log(`FAIL ${name}: ${e.message}`); process.exitCode = 1 } }
}
