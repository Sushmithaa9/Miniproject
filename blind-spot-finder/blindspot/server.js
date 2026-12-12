// Blind-Spot Finder server. Zero dependencies: run with `node server.js` (Node 18+).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { makeStore } = require('./storage'), seedData = require('./seed'), { analyze, SYMPTOMS, CHANNELS } = require('./analysis');
const PORT = process.env.PORT || 3000, DBF = process.env.DB_FILE || path.join(__dirname, 'data', 'db.json'), PUB = path.join(__dirname, 'public'), PROD = process.env.NODE_ENV === 'production';
const store = makeStore(DBF);                       // local file, or a cloud database when SUPABASE_URL and SUPABASE_KEY are set
let db, dirty = false, saving = false, timer = null, lastSaved = null, lastError = null;
function save() { dirty = true; if (!timer) timer = setTimeout(flush, 200); }   // saves are batched, then written to the store
async function flush() {
  timer = null; if (saving || !dirty) { if (dirty && !timer) timer = setTimeout(flush, 500); return; }
  saving = true; dirty = false;
  try { await store.save(db); lastSaved = new Date().toISOString(); lastError = null; }
  catch (e) { dirty = true; lastError = e.message; console.error('Save failed, will retry:', e.message); timer = setTimeout(flush, 5000); }
  saving = false; if (dirty && !timer) timer = setTimeout(flush, 200);
}
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
function addUser(username, password, role, name, channel) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.users.push({ username, salt, hash: hash(password, salt), role, name, channel: channel || null });
}
async function init() {
  const loaded = await store.load();
  if (loaded) { db = loaded; console.log('Loaded data from ' + store.kind); return; }
  db = { ...seedData(), users: [], alerts: {}, outbox: [], secret: crypto.randomBytes(32).toString('hex'),
    contacts: [{ name: 'District Health Officer (sample)', role: 'Health', phone: '', email: 'dho@example.com' }] };
  const pw = process.env.OFFICER_PASSWORD || (PROD ? crypto.randomBytes(9).toString('base64url') : 'officer123');
  addUser('officer1', pw, 'official', 'District Officer');
  if (PROD) console.log('Created officer1. ' + (process.env.OFFICER_PASSWORD ? 'Password is the OFFICER_PASSWORD setting.' : 'Generated password (shown once): ' + pw) + ' Create field-worker accounts from the Admin tab.');
  else { addUser('asha1', 'asha123', 'asha', 'ASHA Worker 1', 'ASHA'); addUser('pharmacy1', 'pharmacy123', 'asha', 'Pharmacy 1', 'Pharmacy');
    console.log('Created new database with demo accounts: officer1/officer123, asha1/asha123, pharmacy1/pharmacy123. Change these passwords.'); }
  dirty = true; await flush(); if (lastError) throw new Error('Cannot save to ' + store.kind + ': ' + lastError);
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sig = s => crypto.createHmac('sha256', db.secret).update(s).digest('base64url');
const sign = p => { const s = b64({ ...p, exp: Date.now() + 12 * 36e5 }); return s + '.' + sig(s); };
function authed(req) {
  const [s, g] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (!s || !g || sig(s) !== g) return null;
  try { const p = JSON.parse(Buffer.from(s, 'base64url')); return p.exp > Date.now() ? db.users.find(u => u.username === p.u) : null; } catch (e) { return null; }
}
const send = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
const body = req => new Promise((ok, no) => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e6) { no(new Error('Too large')); req.destroy(); } }); req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { no(new Error('Bad JSON')); } }); });
const tries = {};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function serve(p, res) {
  let f = path.join(PUB, path.normalize(p === '/' ? '/index.html' : p));
  if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Cache-Control': f.endsWith('sw.js') ? 'no-cache' : 'public, max-age=300' });
  fs.createReadStream(f).pipe(res);
}
// Sends an alert to every contact. SMS via Twilio and/or a webhook (for email, WhatsApp, Slack) when configured; always logged in the outbox.
async function notify(a) {
  const E = process.env;
  for (const c of db.contacts) {
    let r = [];
    try {
      if (E.TWILIO_SID && E.TWILIO_TOKEN && E.TWILIO_FROM && c.phone) {
        const rs = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${E.TWILIO_SID}/Messages.json`, { method: 'POST',
          headers: { Authorization: 'Basic ' + Buffer.from(E.TWILIO_SID + ':' + E.TWILIO_TOKEN).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ To: c.phone, From: E.TWILIO_FROM, Body: a.msg }) });
        r.push(rs.ok ? 'SMS sent' : 'SMS failed ' + rs.status);
      }
      if (E.ALERT_WEBHOOK_URL) {
        const rs = await fetch(E.ALERT_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: c, level: a.lv, zone: a.rank, message: a.msg }) });
        r.push(rs.ok ? 'webhook ok' : 'webhook failed ' + rs.status);
      }
    } catch (e) { r.push('error: ' + e.message); }
    db.outbox.unshift({ t: new Date().toISOString(), to: c.name, phone: c.phone, email: c.email, level: a.lv, zone: (a.vn[0] || ''), status: r.join('; ') || 'logged only (no SMS or webhook configured)', text: a.msg });
  }
  db.outbox = db.outbox.slice(0, 200);
  db.alerts[a.key] = { ...(db.alerts[a.key] || {}), status: (db.alerts[a.key] || {}).status || 'Notified', notified: true, t: new Date().toLocaleString() };
  save();
}
async function autoAlert() { // runs after every new report: High alerts notify officials automatically, once per zone
  for (const a of analyze(db).alerts) if (a.lv === 'High' && !a.notified) await notify(a);
}
async function handle(req, res) {
  const u = new URL(req.url, 'http://x'), p = u.pathname, m = req.method;
  if (p === '/healthz') return send(res, 200, { ok: true, storage: store.kind, lastSaved });
  if (!p.startsWith('/api/')) return serve(p, res);
  try {
    if (p === '/api/login' && m === 'POST') {
      const ip = req.socket.remoteAddress, t = tries[ip] || { n: 0, t: Date.now() };
      if (Date.now() - t.t > 3e5) { t.n = 0; t.t = Date.now(); }
      if (t.n >= 10) return send(res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
      const b = await body(req), us = db.users.find(x => x.username === String(b.username || '').trim().toLowerCase());
      const ok = us && crypto.timingSafeEqual(Buffer.from(hash(String(b.password || ''), us.salt)), Buffer.from(us.hash));
      if (!ok) { t.n++; tries[ip] = t; return send(res, 401, { error: 'Wrong username or password' }); }
      return send(res, 200, { token: sign({ u: us.username }), user: { username: us.username, name: us.name, role: us.role, channel: us.channel } });
    }
    const me = authed(req); if (!me) return send(res, 401, { error: 'Please log in' });
    const need = r => me.role === r || (send(res, 403, { error: 'Not allowed for your role' }), false);
    if (p === '/api/villages') return send(res, 200, db.villages.map(v => ({ id: v.id, name: v.name })));
    if (p === '/api/reports' && m === 'POST') {
      if (!need('asha')) return;
      const b = await body(req), v = db.villages.find(x => x.id === +b.villageId), c = Math.round(+b.cases), t = Date.parse(b.date);
      if (!v) throw new Error('Choose a village');
      if (!SYMPTOMS.includes(b.symptom)) throw new Error('Choose a symptom');
      if (!(c >= 1 && c <= 200)) throw new Error('Cases must be 1 to 200');
      if (!isFinite(t) || t > Date.now() + 864e5 || t < Date.now() - 30 * 864e5) throw new Error('Date must be within the last 30 days');
      db.reports.push({ id: Math.max(0, ...db.reports.map(r => r.id)) + 1, date: String(b.date).slice(0, 10), villageId: v.id, symptom: b.symptom, channel: me.channel || 'ASHA', cases: c, by: me.username });
      save(); autoAlert().catch(e => console.error(e)); return send(res, 201, { ok: true });
    }
    if (p === '/api/reports/mine') {
      if (!need('asha')) return;
      const nm = {}; db.villages.forEach(v => nm[v.id] = v.name);
      return send(res, 200, db.reports.filter(r => r.by === me.username).slice(-15).reverse().map(r => ({ ...r, village: nm[r.villageId] })));
    }
    if (!need('official')) return;
    if (p === '/api/analysis') { const q = u.searchParams, g = (k, lo, hi) => { const x = +q.get(k); return isFinite(x) && q.get(k) !== null ? Math.min(hi, Math.max(lo, x)) : undefined; };
      return send(res, 200, analyze(db, JSON.parse(JSON.stringify({ es: g('es', .5, 4), et: g('et', 2, 15), mp: g('mp', 3, 15), rr: g('rr', 1, 5), hi: g('hi', 30, 95), md: g('md', 10, 90), days: g('days', 7, 120) })))); }
    if (p === '/api/alerts/status' && m === 'POST') { const b = await body(req); if (!/^-?\d+_-?\d+$/.test(b.key || '')) throw new Error('Bad key');
      db.alerts[b.key] = { ...(db.alerts[b.key] || {}), status: String(b.status).slice(0, 30), t: new Date().toLocaleString() }; save(); return send(res, 200, { ok: true }); }
    if (p === '/api/alerts/notify' && m === 'POST') { const b = await body(req), a = analyze(db, b.P || {}).alerts.find(x => x.key === b.key);
      if (!a) throw new Error('Alert not found at these settings'); await notify(a); return send(res, 200, { ok: true, sent: db.contacts.length }); }
    if (p === '/api/status') return send(res, 200, { storage: store.kind, lastSaved, lastError, reports: db.reports.length, production: PROD });
    if (p === '/api/outbox') return send(res, 200, db.outbox.slice(0, 50));
    if (p === '/api/contacts') {
      if (m === 'POST') { const b = await body(req); if (!String(b.name || '').trim() || !(b.phone || b.email)) throw new Error('Name and a phone or email are required');
        db.contacts.push({ name: String(b.name).slice(0, 60), role: String(b.role || '').slice(0, 40), phone: String(b.phone || '').slice(0, 20), email: String(b.email || '').slice(0, 80) }); save(); }
      return send(res, 200, db.contacts);
    }
    if (p.startsWith('/api/contacts/') && m === 'DELETE') { db.contacts.splice(+p.split('/')[3], 1); save(); return send(res, 200, db.contacts); }
    if (p === '/api/users') {
      if (m === 'POST') { const b = await body(req), un = String(b.username || '').trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(un) || String(b.password || '').length < 6) throw new Error('Username 3-20 letters/numbers, password at least 6 characters');
        if (!CHANNELS.includes(b.channel)) throw new Error('Choose a channel'); if (db.users.some(x => x.username === un)) throw new Error('Username taken');
        addUser(un, b.password, 'asha', String(b.name || un).slice(0, 60), b.channel); save(); }
      return send(res, 200, db.users.filter(x => x.role === 'asha').map(x => ({ username: x.username, name: x.name, channel: x.channel })));
    }
    if (p.startsWith('/api/users/') && m === 'DELETE') { const un = p.split('/')[3]; db.users = db.users.filter(x => !(x.username === un && x.role === 'asha')); save(); return send(res, 200, { ok: true }); }
    send(res, 404, { error: 'Not found' });
  } catch (e) { send(res, 400, { error: e.message }); }
}
const server = http.createServer(handle);
const ready = init().then(() => { if (require.main === module) server.listen(PORT, () => console.log(`Blind-Spot Finder running on port ${PORT} (storage: ${store.kind})`)); });
ready.catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
async function shutdown() { clearTimeout(timer); timer = null; for (let i = 0; i < 50 && saving; i++) await new Promise(r => setTimeout(r, 100)); dirty = true; await flush(); process.exit(0); }
if (require.main === module) { process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown); }
module.exports = { server, getDb: () => db, ready };
