// Evaluation harness: DBSCAN method vs space-time scan statistic (+ same coverage check) vs random placement.
const { analyze } = require('../analysis.js');
const iso = t => new Date(t).toISOString().slice(0, 10);
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gen(seed) {
  const R = rng(seed), V = [], pois = L => { const l = Math.exp(-L); let k = 0, p = 1; do { k++; p *= R(); } while (p > l); return k - 1; };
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
  return { villages: V.map(v => ({ id: v.id, name: v.name, lat: lat(v.y), lon: lon(v.x), pop: v.pop })), sensors: S.map((s, i) => ({ id: i + 1, name: 'Sensor ' + (i + 1), lat: lat(s.y), lon: lon(s.x) })),
    reports: Object.entries(M).map(([k, n], i) => { const [date, villageId, symptom, channel] = k.split('|'); return { id: i + 1, date, villageId: +villageId, symptom, channel, cases: n, by: 'x' }; }), alerts: {},
    truth: zs.map(z => ({ vid: z.v.id, name: z.v.name, startDate: iso(base + z.s * 864e5), start: z.s, base })) };
}
const TOL = 3, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) : 0; };

// ---- space-time scan statistic (discrete Poisson, cylinders centred on villages), Monte Carlo critical value
function scanClusters(db, r, nsim, seed) {
  const vil = r.vil, nv = vil.length, T = 60, d0 = Math.min(...db.reports.map(x => Date.parse(x.date))), vm = {}; vil.forEach((v, i) => vm[v.id] = i);
  const obs = vil.map(() => new Array(T).fill(0)); let C = 0;
  db.reports.forEach(x => { const d = Math.round((Date.parse(x.date) - d0) / 864e5), i = vm[x.villageId]; if (i != null && d >= 0 && d < T) { obs[i][d] += Math.min(200, x.cases); C += Math.min(200, x.cases); } });
  const P = vil.reduce((s, v) => s + v.pop, 0), E = vil.map(v => C * v.pop / (P * T));
  const pre = a => a.map(row => { const p = [0]; row.forEach(x => p.push(p[p.length - 1] + x)); return p; });
  const cyl = []; [1, 2, 3, 4].forEach(Rk => vil.forEach((c, i) => cyl.push({ i, Rk, m: vil.map((v, j) => dist(c, v) <= Rk ? j : -1).filter(j => j >= 0) })));
  const W = [3, 5, 7, 10, 14], llr = (c, mu) => (c > mu && c < C) ? c * Math.log(c / mu) + (C - c) * Math.log((C - c) / (C - mu)) : (c > mu ? c * Math.log(c / mu) : 0);
  function run(pr, keep) {
    let best = 0; const all = [];
    for (const cy of cyl) { const Esum = cy.m.reduce((s, j) => s + E[j], 0);
      for (const w of W) for (let e = w - 1; e < T; e++) { let c = 0; for (const j of cy.m) c += pr[j][e + 1] - pr[j][e + 1 - w];
        const L = llr(c, Esum * w); if (L > best) best = L; if (keep && L > 0) all.push({ L, cy, w, e, c }); } }
    return keep ? all : best;
  }
  const R = rng(seed + 12345), pois = L => { const l = Math.exp(-L); let k = 0, p = 1; do { k++; p *= R(); } while (p > l); return k - 1; };
  const sims = []; for (let s = 0; s < nsim; s++) sims.push(run(pre(E.map(e => Array.from({ length: T }, () => pois(e)))), false));
  sims.sort((a, b) => b - a); const crit = sims[0];       // 99 simulations: p < 0.01
  const all = run(pre(obs), true).filter(x => x.L > crit).sort((a, b) => b.L - a.L), used = new Set(), out = [];
  for (const a of all) { if (a.cy.m.some(j => used.has(j))) continue; a.cy.m.forEach(j => used.add(j));
    let sw = 0, sx = 0, sy = 0; a.cy.m.forEach(j => { let c = 0; for (let d = a.e - a.w + 1; d <= a.e; d++) c += obs[j][d]; sw += c; sx += c * vil[j].x; sy += c * vil[j].y; });
    if (sw > 0) out.push({ x: sx / sw, y: sy / sw, L: a.L, n: a.c }); if (out.length >= 10) break; }
  return out;
}
function evalOne(db, opt, stream, withScan) {
  const r = analyze(db, opt), vm = {}; r.vil.forEach(v => vm[v.id] = v);
  const zones = db.truth.map(t => ({ ...vm[t.vid], start: t.start, name: t.name })).map(z => ({ ...z, ns: Math.min(...r.sen.map(s => dist(s, z))) }));
  const blind = zones.filter(z => z.ns > r.P.rr), cands = r.clusters.filter(c => c.cand), k = Math.max(1, Math.min(5, cands.length)), top = cands.slice(0, k);
  const hit = blind.filter(z => top.some(c => dist(c, z) <= TOL)), loc = hit.map(z => Math.min(...top.filter(c => dist(c, z) <= TOL).map(c => dist(c, z))));
  const falseAl = cands.filter(c => !zones.some(z => dist(c, z) <= TOL)).length, prec = top.length ? top.filter(c => zones.some(z => dist(c, z) <= TOL)).length / top.length : null;
  const covered = zones.filter(z => z.ns <= r.P.rr), corrob = covered.filter(z => r.clusters.some(c => !c.cand && dist(c, z) <= TOL)).length;
  const R = rng(99); let tot = 0;
  for (let t = 0; t < 400; t++) { const pl = []; for (let i = 0; i < k; i++) pl.push({ x: R() * r.ext, y: R() * r.ext }); tot += blind.length ? blind.filter(z => pl.some(p => dist(p, z) <= TOL)).length / blind.length : 0; }
  const lead = [];
  if (stream) for (const z of hit) { for (let day = z.start; day < 60; day++) {
    const cut = iso(db.truth[0].base + day * 864e5), a = analyze({ ...db, reports: db.reports.filter(x => x.date <= cut) }, opt), v2 = {}; a.vil.forEach(v => v2[v.id] = v);
    const zz = v2[db.truth.find(t => t.name === z.name).vid]; if (a.clusters.filter(c => c.cand).slice(0, 5).some(c => dist(c, zz) <= TOL)) { lead.push(day - z.start); break; } } }
  const o = { blind: blind.length, hit: hit.length, loc, falseAl, prec, corrob, covered: covered.length, rnd: tot / 400, lead };
  if (withScan) {
    const sc = scanClusters(db, r, 99, 1), sc2 = sc.map(c => ({ ...c, ns: Math.min(...r.sen.map(s => dist(s, c))) })).filter(c => c.ns > r.P.rr), ks = Math.max(1, Math.min(5, sc2.length)), tops = sc2.slice(0, ks);
    const hitS = blind.filter(z => tops.some(c => dist(c, z) <= TOL));
    o.scan = { hit: hitS.length, loc: hitS.map(z => Math.min(...tops.filter(c => dist(c, z) <= TOL).map(c => dist(c, z)))), falseAl: sc2.filter(c => !zones.some(z => dist(c, z) <= TOL)).length,
      prec: tops.length ? tops.filter(c => zones.some(z => dist(c, z) <= TOL)).length / tops.length : null, n: sc.length };
  }
  return o;
}
const seeds = Array.from({ length: 100 }, (_, i) => i + 1), A = { rec: [], rnd: [], prec: [], loc: [], fa: [], lead: [], nb: 0, nh: 0, corrob: 0, cov: 0, srec: [], sprec: [], sloc: [], sfa: [], snh: 0 };
const t0 = Date.now();
for (const s of seeds) { const e = evalOne(gen(s), {}, true, true);
  if (e.blind) { A.rec.push(e.hit / e.blind); A.rnd.push(e.rnd); A.srec.push(e.scan.hit / e.blind); }
  if (e.prec != null) A.prec.push(e.prec); if (e.scan.prec != null) A.sprec.push(e.scan.prec);
  A.loc.push(...e.loc); A.sloc.push(...e.scan.loc); A.fa.push(e.falseAl); A.sfa.push(e.scan.falseAl); A.lead.push(...e.lead); A.nb += e.blind; A.nh += e.hit; A.snh += e.scan.hit; A.corrob += e.corrob; A.cov += e.covered; }
console.log(JSON.stringify({ secs: (Date.now() - t0) / 1000, n: seeds.length, blind: A.nb,
  dbscan: { hit: A.nh, rec: mean(A.rec), recSd: sd(A.rec), prec: mean(A.prec), loc: mean(A.loc), fa: mean(A.fa), lead: mean(A.lead), leadSd: sd(A.lead), corrob: A.corrob, cov: A.cov },
  scan: { hit: A.snh, rec: mean(A.srec), recSd: sd(A.srec), prec: mean(A.sprec), loc: mean(A.sloc), fa: mean(A.sfa) },
  random: { rec: mean(A.rnd) } }, null, 1));
