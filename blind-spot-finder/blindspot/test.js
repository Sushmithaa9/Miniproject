// End-to-end check: node test.js   (uses a temporary database, no network needed)
process.env.DB_FILE = require('os').tmpdir() + '/bsf-test-' + Date.now() + '.json';
const assert = require('assert'), { server, getDb, ready } = require('./server');
ready.then(() => server.listen(0, async () => {
  const base = 'http://localhost:' + server.address().port;
  const call = async (p, o = {}, tok) => { const r = await fetch(base + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    assert.equal((await call('/api/login', { method: 'POST', body: { username: 'asha1', password: 'bad' } })).s, 401);
    const a = (await call('/api/login', { method: 'POST', body: { username: 'asha1', password: 'asha123' } })).j.token;
    const o = (await call('/api/login', { method: 'POST', body: { username: 'officer1', password: 'officer123' } })).j.token;
    assert(a && o, 'login');
    assert.equal((await call('/api/analysis', {}, a)).s, 403, 'ASHA must not see analysis');
    assert.equal((await call('/api/reports', { method: 'POST', body: {} }, o)).s, 403, 'officials cannot submit reports');
    const vs = (await call('/api/villages', {}, a)).j;
    const today = new Date().toISOString().slice(0, 10);
    assert.equal((await call('/api/reports', { method: 'POST', body: { villageId: vs[0].id, date: today, symptom: 'Diarrhoea', cases: 3 } }, a)).s, 201);
    assert.equal((await call('/api/reports', { method: 'POST', body: { villageId: 9999, date: today, symptom: 'Diarrhoea', cases: 3 } }, a)).s, 400, 'unknown village');
    assert.equal((await call('/api/reports', { method: 'POST', body: { villageId: vs[0].id, date: '2001-01-01', symptom: 'Fever', cases: 3 } }, a)).s, 400, 'old date');
    assert.equal((await call('/api/reports/mine', {}, a)).j.length, 1);
    const an = (await call('/api/analysis', {}, o)).j;
    assert(an.clusters.length >= 2 && an.alerts.length >= 1, 'analysis finds clusters and alerts');
    console.log('clusters:', an.clusters.length, '| alerts:', an.alerts.map(x => x.lv).join(', '));
    await new Promise(r => setTimeout(r, 300));
    assert(getDb().outbox.length > 0, 'High alert auto-notified contacts');
    const ob = (await call('/api/outbox', {}, o)).j; console.log('outbox:', ob.length, '|', ob[0].status);
    assert.equal((await call('/api/users', { method: 'POST', body: { username: 'asha2', password: 'secret1', name: 'Test', channel: 'ASHA' } }, o)).s, 200);
    for (const [p, ty] of [['/manifest.webmanifest', 'manifest'], ['/sw.js', 'javascript'], ['/icons/icon-192.png', 'png'], ['/icons/icon-512.png', 'png']]) { const r = await fetch(base + p); assert.equal(r.status, 200, p); assert(r.headers.get('content-type').includes(ty), p + ' type'); }
    console.log('ALL TESTS PASSED');
  } catch (e) { console.error('FAILED:', e.message); process.exitCode = 1; }
  server.close(); process.exit();
}));
