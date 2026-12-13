// Version 04, the other half: the tokens build.mjs cannot know. Each name gets a ticket torn in two along an edge
// drawn from its pair's seed; the person matched with them gets the same seed, so the same edge, mirrored, and the
// same paper. guests.json may carry, per invite, halves: [{pair, side: 'a'|'b', hue?: 1-6}] in the order of names;
// without it the seed is the slug and the name's place, and the sides alternate (the test guest shows both).
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) } return h >>> 0 }
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const HUES = 6
const pc = (n) => +n.toFixed(2) + '%'

// The edge: a slow wander plus a fine jag, top to bottom, as x in percent of the ticket's width.
function edge(pair, D, at) {
  const r = rng(hash(pair)), wander = parseFloat(D['tear-wander']), jag = parseFloat(D['tear-jag'])
  const steps = Math.round(parseFloat(D['tear-steps'])), p1 = r() * 6.28, p2 = r() * 6.28, f2 = 2 + r() * 2
  const pts = []
  for (let i = 0; i <= steps; i++) {
    const y = (i / steps) * 100
    const x = at + wander * (0.65 * Math.sin(p1 + (y / 100) * 3.1) + 0.35 * Math.sin(p2 + (y / 100) * 3.1 * f2)) + (i && i < steps ? (r() - 0.5) * 2 * jag : 0)
    pts.push([x, y])
  }
  return pts
}
const lip = (pts, dx, r, jag) => pts.map(([x, y], i) => [x + dx + (i && i < pts.length - 1 ? (r() - 0.25) * jag * Math.sign(dx) : 0), y])
const leftPoly = (pts) => `polygon(0 0, ${pts.map(([x, y]) => pc(x) + ' ' + pc(y)).join(', ')}, 0 100%)`
const rightPoly = (pts) => `polygon(${pts.map(([x, y]) => pc(x) + ' ' + pc(y)).join(', ')}, 100% 100%, 100% 0)`

module.exports = ({ inv, C, two, c, esc, dials: D }) => {
  const tickets = inv.names.map((name, i) => {
    const h = (inv.halves || [])[i] || {}
    const pair = h.pair || inv.slug + ':' + i
    const side = h.side === 'a' || h.side === 'b' ? h.side : i % 2 ? 'b' : 'a'
    const hue = h.hue >= 1 && h.hue <= HUES ? h.hue : (hash(pair + '#hue') % HUES) + 1
    const at = parseFloat(D['tear-at']), pts = edge(pair, D, at), r = rng(hash(pair + '#lip')), fibre = parseFloat(D['lip-width'])
    const left = leftPoly(pts), right = rightPoly(pts)
    const leftLip = leftPoly(lip(pts, fibre, r, fibre)), rightLip = rightPoly(lip(pts, -fibre, r, fibre))
    const xs = pts.map(([x]) => x), reach = side === 'a' ? (100 - Math.max(...xs)) / 100 : Math.min(...xs) / 100
    const mine = side === 'a' ? { clip: left, lip: leftLip } : { clip: right, lip: rightLip }
    const gone = side === 'a' ? { clip: right, lip: rightLip } : { clip: left, lip: leftLip }
    const n = Math.max(4, name.length)
    const line = pts.map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ')
    return `<div class="ticket side-${side}" data-hue="${hue}" style="--at: ${at}; --reach: ${reach.toFixed(4)}; --n: ${n}">
    <div class="piece gone" aria-hidden="true"><span class="lip" style="clip-path: ${gone.lip}"></span><span class="paper" style="clip-path: ${gone.clip}"><span class="spot"><span class="amp">&amp;</span><span class="blank"></span></span></span></div>
    <div class="piece mine"><span class="lip" style="clip-path: ${mine.lip}"></span><span class="paper" style="clip-path: ${mine.clip}"><span class="spot"><span class="name">${esc(name)}</span></span></span></div>
    <svg class="pen" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}" /></svg>
  </div>`
  }).join('\n  ')
  return {
    parts: {
      THEME: esc(D.night), TICKETS: tickets, TICKETS_CLASS: two ? ' two' : ' one',
      HALF_LINE: esc(c('half_line')), TEAR_LABEL: esc(c('tear_label')),
    },
    words: [c('half_line'), '&'],
    family: 'Instrument+Serif:ital@0;1',
  }
}
