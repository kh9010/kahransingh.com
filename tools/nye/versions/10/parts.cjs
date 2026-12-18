// Version 10, shutter's up: the tokens build.mjs cannot know. Every word is a copy key's; this only cuts them up.
//
// The shutter carries the names alone, one line each, an "&" row between a couple's (none for a single).
// The signboard behind it is the opening, cut as 09 cuts it: split into sentences before the names go in; the sentence
// holding {{NAMES}} is the name line (its full stop kept after the last name, "and" between a couple's); the run of
// short sentences (three words or fewer) straight after it is one red line ("New Year's. Our place."); every other
// sentence is the someone-to-meet line. The `idea` key is never rendered.
// The note is a taped chit signed note_signature; with no note there is no chit, and the signature is painted in the
// signboard's foot band instead. The hook is a painted board per sentence. The plan rows are details_when,
// details_where, details_wear with party.json's values in, then
// the book ask (book_line, book_fold) after one more diamond; a null value takes its comma with it, and a row whose null
// cannot be cut out cleanly, or that ends up empty, is left out. "Tell us by {{RSVP_BY}}." goes the same way.
const SENT = /(?<=[.!?][’”]?)\s+(?=\S)/
const sentences = (s) => String(s || '').trim().split(SENT).map((x) => x.trim()).filter(Boolean)
const words = (s) => s.split(/\s+/).filter(Boolean).length

function fillOrDrop(s, P, esc) {
  const keys = { TIME: 'time', ADDRESS: 'address', RSVP_BY: 'rsvp_by', DRESS: 'dress' }
  let out = String(s)
  for (const [T, k] of Object.entries(keys)) {
    if (!out.includes(`{{${T}}}`)) continue
    const v = P[k]
    if (v == null || String(v).trim() === '') {
      out = out.replace(new RegExp(`\\s*,\\s*\\{\\{${T}\\}\\}|\\{\\{${T}\\}\\}\\s*,\\s*`, 'g'), '')
      if (out.includes(`{{${T}}}`)) { out = out.replace(`{{${T}}}`, ''); if (out.trim()) return null }
    }
  }
  if (!out.trim()) return null
  return out.split(/(\{\{\w+\}\})/).map((p) => { const m = /^\{\{(\w+)\}\}$/.exec(p); return m && keys[m[1]] ? esc(P[keys[m[1]]]) : esc(p) }).join('')
}

const SWASH = '<svg class="swash" viewBox="0 0 92 30" aria-hidden="true"><path d="M90 15 C 70 15, 60 4, 44 6 C 28 8, 30 24, 42 22 C 52 20, 48 10, 38 12 M44 6 C 30 4, 16 14, 2 15" style="stroke: var(--cream)" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M2 15 l8 -5 l-1 10 z" style="fill: var(--red)"/></svg>'

module.exports = ({ inv, C, P, two, c, esc, text, dials: D, parts }) => {
  const raw = sentences(c('opening'))
  const at = raw.findIndex((s) => s.includes('{{NAMES}}'))
  const head = at < 0 ? '{{NAMES}}' : raw[at]
  const [pre, post] = head.split('{{NAMES}}')
  const rest = raw.map((s, i) => [s, i]).filter(([, i]) => i !== at)
  const shouts = []
  for (const [s, i] of rest) { if (i === at + 1 + shouts.length && words(s) <= 3) shouts.push(s); else break }
  const meet = rest.filter(([s]) => !shouts.includes(s)).map(([s]) => text(s, { NAMES: inv.names.join(' and ') })).join(' ')

  // the shutter: the names alone, fitted; a couple's joined by the painted "&" row
  const shutter = inv.names.map((n) => `<span class="fit nm" data-fit="name">${esc(n)}</span>`)
    .join(`<span class="amp-row" aria-hidden="true">${SWASH}<span class="amp">&amp;</span>${SWASH.replace('class="swash"', 'class="swash flip"')}</span>`)
  // the signboard: the opening's name line
  const board = inv.names.map((n, i) => {
    const t = (i === 0 ? pre : '') + n + (i === inv.names.length - 1 ? post : '')
    return `<span class="fit bn" data-fit="sign">${esc(t)}</span>`
  }).join(`<span class="and">${esc('and')}</span>`)

  const note = (inv.note || '').trim()
  const sign = esc(C.note_signature)
  const chit = note ? `<figure class="chit" id="note"><div class="tape" aria-hidden="true"></div>${note.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim())}</p>`).join('')}<figcaption class="sig">${sign}</figcaption></figure>` : ''
  const band = note ? '' : `<p class="band">${sign}</p>`
  const hook = sentences(c('hook')).map((s, i) => `<p class="hb hb${i % 2 ? 'b' : 'a'}"><span class="fit" data-fit="hook">${esc(s)}</span></p>`).join('')
  const plan = ['details_when', 'details_where', 'details_wear'].map((k) => fillOrDrop(C[k], P, esc)).filter(Boolean)
    .map((r) => `<p class="row">${r}</p>`).join('<span class="dot" aria-hidden="true"></span>')
  // the ask: a book, painted as the plan's last row after one more diamond, its small line under it (book_line, book_fold)
  const book = C.book_line ? `<span class="dot" aria-hidden="true"></span><p class="book">${esc(C.book_line)}</p>${C.book_fold ? `<p class="fold">${sentences(C.book_fold).map((x) => `<span>${esc(x)}</span>`).join(' ')}</p>` : ''}` : ''
  const by = fillOrDrop(C.rsvp_by, P, esc)
  const rsvp = parts.RSVP.replace(/\n?\s*<p class="by">[\s\S]*?<\/p>/, by ? `\n    <p class="by">${by}</p>` : '')

  return {
    parts: {
      THEME: esc(D.shutter), SLUG: esc(inv.slug), NAMES_CLASS: two ? ' two' : ' one',
      SHUTTER_NAMES: shutter, BOARD_NAMES: board,
      SHOUT: shouts.length ? `<p class="shout"><span class="fit" data-fit="shout">${esc(shouts.join(' '))}</span></p>` : '',
      MEET: meet ? `<p class="meet">${esc(meet)}</p>` : '', CHIT: chit, BAND: band, HOOK_BOARDS: hook, PLAN: plan + book, RSVP: rsvp,
      OG_NAMES: shutter,
    },
    words: ['and', '&', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', C.note_signature, ...plan.replace(/<[^>]+>/g, ' ').split(/\s+/), by || '', C.book_line || '', C.book_fold || ''],
  }
}
