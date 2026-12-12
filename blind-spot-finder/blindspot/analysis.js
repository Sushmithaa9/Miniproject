// Space-time DBSCAN, population normalisation, sensor-coverage check, severity ranking and alert text.
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), iso = t => new Date(t).toISOString().slice(0, 10);
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const cnt = (m, f) => { const o = {}; m.forEach(p => o[p[f]] = (o[p[f]] || 0) + 1); return o; };
const fmt = o => Object.entries(o).map(([a, b]) => a + ' ' + b).join(', ');

function analyze(db, opt = {}) {
  const P = { es: 2, et: 6, mp: 6, rr: 2.5, hi: 60, md: 35, days: 60, ...opt };
  const geo = [...db.villages, ...db.sensors];
  if (!db.villages.length) return { P, vil: [], sen: [], pts: [], clusters: [], alerts: [], ext: 1, stats: { reports: 0, cases: 0 } };
  const lat1 = Math.max(...geo.map(o => o.lat)), lat0 = Math.min(...geo.map(o => o.lat)), lon0 = Math.min(...geo.map(o => o.lon)), f = 111.32 * Math.cos(lat0 * Math.PI / 180);
  const xy = o => ({ x: (o.lon - lon0) * f, y: (lat1 - o.lat) * 110.57 });
  const vil = db.villages.map(v => ({ ...v, ...xy(v) })), sen = db.sensors.map(s => ({ ...s, ...xy(s) })), vm = {};
  vil.forEach(v => vm[v.id] = v);
  const cut = Date.now() - P.days * 864e5, rep = db.reports.filter(r => Date.parse(r.date) >= cut && vm[r.villageId]);
  const d0 = rep.length ? Math.min(...rep.map(r => Date.parse(r.date))) : cut, C = [];
  rep.forEach(r => { const v = vm[r.villageId], R = rng(r.id * 7 + 1), d = Math.round((Date.parse(r.date) - d0) / 864e5);
    for (let n = Math.min(200, r.cases); n > 0; n--) C.push({ x: v.x + (R() - .5) * .8, y: v.y + (R() - .5) * .8, d, sy: r.symptom, ch: r.channel }); });
  const n = C.length, lab = new Array(n).fill(-2);
  const nb = i => { const a = []; for (let j = 0; j < n; j++) { const dx = C[i].x - C[j].x, dy = C[i].y - C[j].y, dt = C[i].d - C[j].d; if ((dx * dx + dy * dy) / (P.es * P.es) + dt * dt / (P.et * P.et) <= 1) a.push(j); } return a; };
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (lab[i] !== -2) continue; const N = nb(i); if (N.length < P.mp) { lab[i] = -1; continue; }
    lab[i] = k; const q = [...N];
    for (let h = 0; h < q.length; h++) { const j = q[h]; if (lab[j] === -1) lab[j] = k; if (lab[j] !== -2) continue; lab[j] = k; const M = nb(j); if (M.length >= P.mp) for (const m of M) if (lab[m] < 0) q.push(m); }
    k++;
  }
  const clusters = [];
  for (let c = 0; c < k; c++) {
    const m = C.filter((_, i) => lab[i] === c), x = m.reduce((s, p) => s + p.x, 0) / m.length, y = m.reduce((s, p) => s + p.y, 0) / m.length, o = { x, y };
    const days = m.map(p => p.d).sort((a, b) => a - b), md = days.reduce((s, d) => s + d, 0) / days.length, sd = Math.sqrt(days.reduce((s, d) => s + (d - md) ** 2, 0) / days.length);
    const nv = vil.filter(v => dist(v, o) <= 2).sort((a, b) => dist(a, o) - dist(b, o)), pop = nv.reduce((s, v) => s + v.pop, 0) || 1, ns = sen.length ? Math.min(...sen.map(s => dist(s, o))) : 99;
    const dens = m.length / pop * 1000, tight = 1 / (1 + sd / 4);
    clusters.push({ x, y, n: m.length, pop, dens, span: days[days.length - 1] - days[0], tight, ns, cand: ns > P.rr,
      spread: Math.sqrt(m.reduce((s, p) => s + (p.x - x) ** 2 + (p.y - y) ** 2, 0) / m.length),
      sev: 100 * (.4 * Math.min(1, m.length / 40) + .35 * Math.min(1, dens / 30) + .25 * tight),
      sy: cnt(m, 'sy'), ch: cnt(m, 'ch'), vn: nv.slice(0, 3).map(v => v.name), key: Math.round(x) + '_' + Math.round(y), start: iso(d0 + days[0] * 864e5),
      lat: +(lat1 - y / 110.57).toFixed(4), lon: +(lon0 + x / f).toFixed(4) });
  }
  clusters.sort((a, b) => (b.cand - a.cand) || b.sev - a.sev);
  let r = 0; clusters.forEach(c => { if (c.cand) c.rank = ++r; });
  const alerts = clusters.filter(c => c.cand).map(c => {
    const lv = c.sev >= P.hi ? 'High' : c.sev >= P.md ? 'Medium' : 'Watch', s = (db.alerts || {})[c.key] || {};
    const msg = `WATER RISK ALERT (${lv}) - Zone ${c.rank}\nPossible contamination near ${c.vn.join(', ') || 'unlisted area'} (${c.lat}, ${c.lon}).\n${c.n} illness reports in ${c.span + 1} days from ${c.start}, ${c.dens.toFixed(1)} per 1,000 residents. Main symptoms: ${fmt(c.sy)}.\nNearest water sensor is ${c.ns.toFixed(1)} km away, so this area is not monitored.\nAction: send a field team to collect water samples. This is a signal, not confirmed contamination.\nMap: https://maps.google.com/?q=${c.lat},${c.lon}`;
    return { key: c.key, lv, rank: c.rank, vn: c.vn, sev: c.sev, n: c.n, msg, status: s.status || 'New', t: s.t || null, notified: !!s.notified };
  });
  return { P, vil: vil.map(v => ({ id: v.id, name: v.name, pop: v.pop, x: v.x, y: v.y })), sen: sen.map(s => ({ name: s.name, x: s.x, y: s.y })),
    pts: C.map(p => [+p.x.toFixed(2), +p.y.toFixed(2)]), clusters, alerts,
    ext: Math.max(1, ...vil.map(v => v.x), ...vil.map(v => v.y), ...sen.map(s => s.x), ...sen.map(s => s.y)), stats: { reports: rep.length, cases: n } };
}
module.exports = { analyze, SYMPTOMS: ['Diarrhoea', 'Vomiting', 'Fever', 'ORS/anti-diarrhoeal sales'], CHANNELS: ['ASHA', 'PHC', 'Pharmacy'] };
