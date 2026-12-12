// Loads villages/sensors/reports from data/*.csv if present, otherwise builds a synthetic demo.
const fs = require('fs'), path = require('path');
const iso = t => new Date(t).toISOString().slice(0, 10);
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function csv(f) {
  try {
    const L = fs.readFileSync(path.join(__dirname, 'data', f), 'utf8').trim().split(/\r?\n/).filter(x => x.trim());
    const h = L.shift().split(',').map(x => x.trim().toLowerCase());
    return L.map(l => { const c = l.split(','), o = {}; h.forEach((k, i) => o[k] = (c[i] || '').trim()); return o; });
  } catch (e) { return null; }
}
function demo() {
  const R = rng(7), V = [], pois = L => { const l = Math.exp(-L); let k = 0, p = 1; do { k++; p *= R(); } while (p > l); return k - 1; };
  for (let t = 0; t < 600 && V.length < 40; t++) { const v = { x: 1 + R() * 20, y: 1 + R() * 20, pop: Math.round(400 + R() * 2600) }; if (V.every(o => Math.hypot(o.x - v.x, o.y - v.y) > 1.9)) V.push(v); }
  V.forEach((v, i) => { v.id = i + 1; v.name = 'Hamlet ' + String(i + 1).padStart(2, '0'); });
  const S = []; while (S.length < 7) { const v = V[Math.floor(R() * V.length)]; S.push({ x: v.x + (R() - .5) * .8, y: v.y + (R() - .5) * .8 }); }
  const near = v => Math.min(...S.map(s => Math.hypot(s.x - v.x, s.y - v.y))), far = V.filter(v => near(v) > 5.5), cls = V.filter(v => near(v) < 1.8);
  const pk = a => a.splice(Math.floor(R() * a.length), 1)[0], Z = [];
  if (cls.length) Z.push(pk(cls)); while (Z.length < 3 && far.length) Z.push(pk(far)); while (Z.length < 3) Z.push(pk(V.slice()));
  const base = Date.now() - 59 * 864e5, zs = Z.map(v => ({ v, s: 8 + Math.floor(R() * 38) }));
  const sy = ['Diarrhoea', 'Diarrhoea', 'Vomiting', 'ORS/anti-diarrhoeal sales'], ch = ['PHC', 'ASHA', 'Pharmacy'], M = {};
  for (let d = 0; d < 60; d++) for (const v of V) {
    let L = v.pop / 1000 * .04;
    for (const z of zs) if (d >= z.s && d < z.s + 14 && Math.hypot(v.x - z.v.x, v.y - z.v.y) <= 2) L += v.pop / 1000;
    for (let n = pois(L); n > 0; n--) { const k = [iso(base + d * 864e5), v.id, sy[Math.floor(R() * 4)], ch[Math.floor(R() * 3)]].join('|'); M[k] = (M[k] || 0) + 1; }
  }
  const lat = y => +(13.2 - y / 110.57).toFixed(5), lon = x => +(80 + x / 108.4).toFixed(5);
  return {
    villages: V.map(v => ({ id: v.id, name: v.name, lat: lat(v.y), lon: lon(v.x), pop: v.pop })),
    sensors: S.map((s, i) => ({ id: i + 1, name: 'Sensor ' + (i + 1), lat: lat(s.y), lon: lon(s.x) })),
    reports: Object.entries(M).map(([k, n], i) => { const [date, villageId, symptom, channel] = k.split('|'); return { id: i + 1, date, villageId: +villageId, symptom, channel, cases: n, by: 'seed' }; })
  };
}
module.exports = function seedData() {
  const V = csv('villages.csv');
  if (!V) return demo();
  const villages = V.map((o, i) => ({ id: i + 1, name: o.village, lat: +o.lat, lon: +o.lon, pop: +o.population || 1000 }));
  const sensors = (csv('sensors.csv') || []).map((o, i) => ({ id: i + 1, name: o.sensor, lat: +o.lat, lon: +o.lon }));
  const vm = {}; villages.forEach(v => vm[v.name] = v);
  const reports = (csv('reports.csv') || []).filter(o => vm[o.village] && isFinite(Date.parse(o.date)))
    .map((o, i) => ({ id: i + 1, date: o.date.slice(0, 10), villageId: vm[o.village].id, symptom: o.symptom, channel: o.channel || 'PHC', cases: Math.max(1, Math.round(+o.cases || 1)), by: 'csv' }));
  return { villages, sensors, reports };
};
