// The Provincetown invitations' rulings, as checks verify.mjs runs one by one (each returns its PASS detail or throws).
// The invite template is checked on fixture.json (invented names), so these run on a machine without the private folder.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { current, render, sources, versions, boardOptions, publishedSlugs } from './build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..'), PTOWN = path.join(ROOT, 'ptown')
const readJSON = (f) => JSON.parse(readFileSync(f, 'utf8'))
const pages = (d = PTOWN) => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? pages(p) : f.endsWith('.html') ? [p] : [] })
// tracked files and the ones about to be: a leak is caught before its commit
const files = () => spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n').filter((f) => f && existsSync(path.join(ROOT, f)))
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
const meta = (h, name) => unesc((new RegExp(`<meta property="${name}" content="([^"]*)"`).exec(h) || [])[1] || '')
const F = readJSON(path.join(HERE, 'fixture.json'))
const built = (S = F) => S.invites.map((inv) => ({ inv, two: inv.names.length > 1, ...render(inv, S) }))
const NOINDEX = /<meta name="robots" content="noindex, ?nofollow">/, TAG = /googletagmanager\.com\/gtag\/js\?id=G-H63H3KD6WQ[\s\S]*gtag\('config', 'G-H63H3KD6WQ'\)/

export const checks = {
  'PTOWN: the committed boards equal a fresh build': () => {
    const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--check'], { cwd: ROOT, encoding: 'utf8' })
    if (r.status !== 0) throw new Error((r.stdout + r.stderr).trim().split('\n').join('; '))
    for (const n of versions().filter((n) => readJSON(path.join(HERE, 'versions', n, 'version.json')).kind === 'board')) {
      const have = boardOptions(n).filter((o) => o.live).map((o) => o.l).join(''), made = readdirSync(path.join(PTOWN, 'versions', n)).filter((d) => /^[a-z]$/.test(d)).join('')
      if (have !== made) throw new Error(`board ${n}: built pages [${made}], sketches [${have}]`)
    }
    return r.stdout.trim().replace(/^ptown: /, '')
  },

  'PTOWN: every page is noindex, and an invitation carries the Analytics tag with no name in its title': () => {
    const all = pages()
    for (const p of all) if (!NOINDEX.test(readFileSync(p, 'utf8'))) throw new Error(`${path.relative(ROOT, p)} is not noindex, nofollow`)
    const made = [...built(), ...publishedSlugs().map((slug) => ({ inv: { slug }, page: readFileSync(path.join(PTOWN, slug, 'index.html'), 'utf8') }))]
    for (const { inv, page } of made) {
      if (!NOINDEX.test(page)) throw new Error(`${inv.slug} is not noindex, nofollow`)
      if (!TAG.test(page)) throw new Error(`${inv.slug} has no Analytics tag`)
      const title = (/<title>([^<]+)<\/title>/.exec(page) || [])[1]
      if (!title || (inv.names || []).some((n) => title.includes(n))) throw new Error(`${inv.slug}: the tab title is "${title}" (it is sent to Analytics, so it names nobody)`)
    }
    return `${all.length} pages under ptown/, ${made.length} built from the template`
  },

  'PTOWN: a built invitation has every word filled, the right one for one guest or two, and its own preview': () => {
    const all = built(), order = ['yes', 'one', 'no']
    for (const { inv, two, page, og, url } of all) {
      for (const [what, h] of [['page', page], ['preview', og]]) {
        const left = h.match(/\{\{[^}]*\}\}|%%\w+%%|\[\[[^\]]*\]\]|\bundefined\b|\[object /); if (left) throw new Error(`${inv.slug}: the ${what} still holds ${left[0]}`)
      }
      // every fixture line that differs says "solo" or "duo"
      const text = unesc(page.replace(/<style>[\s\S]*?<\/style>/g, '')) + decodeURIComponent((page.match(/wa\.me\/[^"]*/g) || []).join(' '))
      const wrong = text.match(two ? /[^.<>]*\bsolo\b/ : /[^.<>]*\bduo\b/); if (wrong) throw new Error(`${inv.slug}: carries the other variant, "${wrong[0].trim()}"`)
      for (const k of ['Headline', 'Line three', 'Ask', 'Yes', 'After yes']) if (!text.includes(`${k} ${two ? 'duo' : 'solo'}`)) throw new Error(`${inv.slug}: "${k}" is not in its ${two ? 'couple' : 'single'} wording`)
      for (const [tag, v] of [['b', F.party.town], ['em', F.party.state], ['strong', F.party.dates]]) if (!unesc((new RegExp(`<p class="one">.*<${tag}>(.*?)</${tag}>`).exec(page) || [])[1] || '').startsWith(v)) throw new Error(`${inv.slug}: ${v} is not set large in the first prediction`)
      const names = [...page.matchAll(/<span class="fit"[^>]*>([^<]*)</g)].map((m) => unesc(m[1])), sign = [...page.matchAll(/<text class="nm"[^>]*>([^<]*)</g)].map((m) => unesc(m[1]))
      if (names.join() !== inv.names.join() || sign.join() !== inv.names.join()) throw new Error(`${inv.slug}: the card says ${names}, the sign ${sign}`)
      const a = [...page.matchAll(/data-a="(\w+)"/g)].map((m) => m[1]); if (a.join() !== order.filter((x) => two || x !== 'one').join()) throw new Error(`${inv.slug}: answers are ${a}`)
      if (!inv.names.every((n) => meta(page, 'og:title').includes(n)) || !meta(page, 'og:description').endsWith(two ? 'duo' : 'solo') || meta(page, 'og:url') !== url || !url.endsWith(`/ptown/${inv.slug}/`) || meta(page, 'og:image') !== url + 'og.jpg') throw new Error(`${inv.slug}: its link preview is not its own`)
    }
    if (all.some((b) => /class="by"/.test(b.page) || /Reply by/.test(b.page))) throw new Error('a reply-by line shows with no date set')
    if (!built({ ...F, party: { ...F.party, rsvp_by: '1 April' } }).every((b) => b.page.includes('Reply by 1 April.'))) throw new Error('the reply-by line is missing once a date is set')
    return `${all.length} fixture invites, ${all.filter((b) => b.two).length} of them couples; no reply-by line until party.json has a date`
  },

  'PTOWN: every answer is a WhatsApp link to the host with its own message': () => {
    let n = 0
    for (const { inv, two, page } of built()) for (const m of page.matchAll(/<a class="btn[^"]*" data-a="(\w+)" href="([^"]*)"/g)) {
      const raw = unesc(m[2]), u = new URL(raw), c = F.copy['wa_' + m[1]], names = inv.names.join(` ${F.copy.join} `)
      const want = (typeof c === 'string' ? c : c[two ? 'couple' : 'single']).replace(/\{\{FIRST_NAMES?\}\}/, names)
      if (u.origin + u.pathname !== 'https://wa.me/' + F.party.host_whatsapp) throw new Error(`${inv.slug}: "${m[1]}" goes to ${u.origin + u.pathname}`)
      if ([...u.searchParams.keys()].join() !== 'text' || u.searchParams.get('text') !== want || /\s/.test(raw)) throw new Error(`${inv.slug}: "${m[1]}" sends "${u.searchParams.get('text')}", not "${want}"`)
      n++
    }
    if (n !== F.invites.reduce((t, i) => t + (i.names.length > 1 ? 3 : 2), 0)) throw new Error(`${n} reply links`)
    return `${n} links`
  },

  'PTOWN: guests, their notes, the copy and the host\'s number stay out of the repo': () => {
    const mine = files().filter((f) => /^(ptown|tools\/ptown)\//.test(f))
    const bad = mine.filter((f) => /(^|\/)(guests|party|copy[^/]*)\.json$/.test(f) || (f.startsWith('ptown/') && f.endsWith('.json'))); if (bad.length) throw new Error('in the repo: ' + bad.join(', '))
    const where = /\/Users\/|pending-work|Sync\//
    for (const { inv, page, og } of built()) if (where.test(page + og)) throw new Error(`${inv.slug}: the page names a private folder`)
    for (const f of mine.filter((f) => f.startsWith('ptown/') && /\.html$/.test(f))) if (where.test(readFileSync(path.join(ROOT, f), 'utf8'))) throw new Error(`${f} names a private folder`)
    const S = sources(); if (!S) return `${mine.length} files; private folder not on this machine, so no names to sweep for`
    const out = new Set(publishedSlugs()), secret = [[String(S.party.host_whatsapp).replace(/\D/g, ''), 'the host\'s number', true]]
    for (const i of S.invites) if (!out.has(i.slug)) { secret.push([i.slug, 'an unpublished invite\'s link']); if (!i.sample && (i.note || '').trim().length > 12) secret.push([i.note.trim(), 'an unpublished invite\'s note']) }
    for (const f of files().filter((f) => /\.(html|js|mjs|cjs|json|md|txt|xml|svg)$/.test(f))) {
      const own = /^(ptown|tools\/ptown)\//.test(f), page = own && out.has(f.split('/')[1]), t = readFileSync(path.join(ROOT, f), 'utf8')
      for (const [s, what, ptownOnly] of secret) if (s && t.includes(s) && !(ptownOnly && (!own || page))) throw new Error(`${f} carries ${what}`)
    }
    return `${mine.length} files under ptown/ and tools/ptown/; ${S.invites.length} private invites swept for, ${out.size} published`
  },

  'PTOWN: nothing on the site leads to /ptown/, and it is not in the sitemap': () => {
    const hits = files().filter((f) => !/^(ptown|tools\/ptown)\//.test(f) && f !== 'HANDOFF.md' && /\.(html|js|xml|txt|json)$/.test(f) && /["'(]\/ptown\/|kahransingh\.com\/ptown/.test(readFileSync(path.join(ROOT, f), 'utf8')))
    if (hits.length) throw new Error('links to /ptown/ from ' + hits.join(', '))
    for (const f of ['sitemap.xml', 'robots.txt']) if (/ptown/i.test(readFileSync(path.join(ROOT, f), 'utf8'))) throw new Error(`${f} names ptown`)
    return 'no page, script, sitemap or robots entry outside ptown/ points at it'
  },

  'PTOWN: every dial is read, and the machine is gone by the time the card has landed': () => {
    const dir = path.join(HERE, 'versions', current()), d = readJSON(path.join(dir, 'defaults.json')), src = ['template.html', 'og.html', 'art.js', 'defs.svg', 'booth.svg', 'orb.svg'].map((f) => readFileSync(path.join(dir, f), 'utf8')).join('')
    for (const k of Object.keys(d)) if (!src.includes(`var(--${k})`) && !src.includes(`ms('${k}')`)) throw new Error(`dial ${k} is read nowhere`)
    for (const [, k] of src.matchAll(/(?:var\(--|ms\(')([a-z][a-z-]*)/g)) if (!(k in d) && !['i', 'n', 'c', 'fg'].includes(k)) throw new Error(`${k} is read but is not a dial`)
    const v = (k) => parseFloat(d[k])
    if (v('booth-fade-wait-ms') + v('booth-fade-ms') > v('card-wait-ms') + v('card-ms')) throw new Error('the machine is still fading after the card has landed')
    return `${Object.keys(d).length} dials`
  },

  'PTOWN: the machine opens, answers and remembers, at 390 and 360, with long names, reduced motion and no script': () => {
    const r = spawnSync(process.execPath, [path.join(HERE, 'versions', current(), 'test.mjs')], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, SHOTS: '', FROM: '' } })
    if (r.status !== 0) throw new Error(r.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join(' | ') || (r.stdout + r.stderr).trim())
    return `version ${current()}, ${(r.stdout.match(/^ok /gm) || []).length} checks`
  },
}
