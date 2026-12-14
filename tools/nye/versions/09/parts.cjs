// Version 09, top of the bill: the tokens build.mjs cannot know. Every word is a copy key's; this only cuts them up.
//
// The opening is one string ("{{NAMES}}. New Year's. Our place. There's someone we want each of you to meet.").
// It is split into sentences before the names go in (so a name with a full stop cannot split it), and then:
//   - the sentence holding {{NAMES}} is the headline, printed black: the names, one line each, with whatever the
//     sentence puts around the token (its full stop) kept at the ends;
//   - the run of short sentences (three words or fewer) straight after it are the big blue lines;
//   - every other sentence, in order, is the someone-to-meet line.
// The hook is split the same way, a line per sentence. The plan rows (details_when, details_where, details_wear) are
// the copy with party.json's values in; a value that is null takes its comma with it ("Thursday 31 December,
// {{TIME}}" reads "Thursday 31 December"), and a row whose null value cannot be cut out cleanly, or that ends up
// empty, is left out. The same rule takes "Tell us by {{RSVP_BY}}." out of the answer until a date is set.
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

module.exports = ({ inv, C, P, two, c, esc, text, dials: D, parts }) => {
  const raw = sentences(c('opening'))
  const at = raw.findIndex((s) => s.includes('{{NAMES}}'))
  const head = at < 0 ? '{{NAMES}}' : raw[at]
  const [pre, post] = head.split('{{NAMES}}')
  const rest = raw.map((s, i) => [s, i]).filter(([, i]) => i !== at)
  const shouts = []
  for (const [s, i] of rest) { if (i === at + 1 + shouts.length && words(s) <= 3) shouts.push(s); else break }
  const meet = rest.filter(([s]) => !shouts.includes(s)).map(([s]) => text(s, { NAMES: inv.names.join(' and ') })).join(' ')

  const names = inv.names.map((n, i) => {
    const t = (i === 0 ? pre : '') + n + (i === inv.names.length - 1 ? post : '')
    return `<span class="fit nm" data-fit="name" style="--n: ${t.length}">${esc(t)}</span>`
  }).join(`<span class="and">${esc('and')}</span>`)

  const note = (inv.note || '').trim()
  const quote = note ? `<blockquote class="p2 quote">${note.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim())}</p>`).join('')}</blockquote>` : ''
  const hook = sentences(c('hook')).map((s) => `<span class="fit" data-fit="hook" style="--n: ${s.length}">${esc(s)}</span>`).join('')
  const plan = ['details_when', 'details_where', 'details_wear'].map((k) => fillOrDrop(C[k], P, esc)).filter(Boolean)
    .map((r, i) => `<p class="row${i ? '' : ' first'}">${r}</p>`).join('')
  const by = fillOrDrop(C.rsvp_by, P, esc)
  const rsvp = parts.RSVP.replace(/\n?\s*<p class="by">[\s\S]*?<\/p>/, by ? `\n    <p class="by">${by}</p>` : '')

  return {
    parts: {
      THEME: esc(D.paper), NAMES_HEAD: names, NAMES_CLASS: two ? ' two' : ' one',
      SHOUTS: shouts.map((s) => `<p class="p2 shout"><span class="fit" data-fit="shout" style="--n: ${s.length}">${esc(s)}</span></p>`).join(''),
      MEET: meet ? `<p class="p2 meet">${esc(meet)}</p>` : '', QUOTE: quote, HOOK_LINES: hook, PLAN: plan, RSVP: rsvp,
      PRINT_LABEL: esc(C.print_label), AND: esc('and'),
      OG_NAMES: names, OG_SHOUT: esc(shouts.join(' ')),
    },
    words: [C.print_label, 'and', ...plan.replace(/<[^>]+>/g, ' ').split(/\s+/), by || ''],
  }
}
