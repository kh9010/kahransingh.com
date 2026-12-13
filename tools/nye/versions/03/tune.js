// ?tune on localhost only (the page loads this file only then): one control per dial in defaults.json, applied live
// to :root, saved through tools/nye/tune-server.cjs, which writes defaults.json and rebuilds the pages.
(async () => {
  const v = document.currentScript.src.match(/versions\/(\d\d)\//)[1], root = document.documentElement
  const d = await (await fetch(`/tools/nye/versions/${v}/defaults.json`, { cache: 'no-store' })).json()
  const apply = () => { for (const [k, x] of Object.entries(d)) root.style.setProperty('--' + k, String(x)) }
  const panel = document.createElement('form')
  panel.style.cssText = 'position:fixed;top:0;right:0;bottom:0;width:250px;z-index:99;background:#fff;border-left:1px solid #e0ddd8;padding:16px;font:400 .78rem/1.4 "Space Grotesk",system-ui,sans-serif;color:#1a1a1a;overflow:auto;display:grid;grid-template-columns:1fr 96px;gap:6px 8px;align-content:start;font-variant-numeric:tabular-nums'
  let t
  const save = () => { clearTimeout(t); t = setTimeout(() => fetch('/__tune?nye=' + v, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) }).catch(() => {}), 300) }
  const card = document.getElementById('table')
  for (const k of Object.keys(d)) {
    const label = document.createElement('label'); label.textContent = k.replace(/-/g, ' ')
    const m = /^(-?[\d.]+)([a-z%]*)$/.exec(String(d[k])), input = document.createElement('input')
    if (m) { input.type = 'number'; input.value = m[1]; input.step = /\./.test(m[1]) ? '0.01' : (m[2] === 'ms' ? '50' : '1') }
    else if (/^#[0-9a-f]{6}$/i.test(String(d[k]))) { input.type = 'color'; input.value = d[k] }
    else { input.type = 'text'; input.value = d[k] }
    input.style.cssText = 'width:100%;font:inherit;border:1px solid #e0ddd8;border-radius:4px;padding:2px 4px'
    input.oninput = () => { d[k] = m ? input.value + m[2] : input.value; apply(); save() }
    panel.append(label, input)
  }
  const replay = document.createElement('button'); replay.type = 'button'; replay.textContent = 'replay'
  replay.style.cssText = 'grid-column:1/-1;font:inherit;padding:4px;border:1px solid #e0ddd8;border-radius:4px;background:#fafaf8'
  replay.onclick = () => { try { localStorage.clear() } catch {} location.reload() }
  panel.append(replay)
  document.body.append(panel)
})()
