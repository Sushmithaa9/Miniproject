// Cloud storage test: runs the server against a local stand-in for a Supabase (PostgREST) table.
// Checks: data is saved to the cloud table, survives a restart, production mode has no demo accounts, and a wrong key is refused.
const http = require('http'), { spawn } = require('child_process'), assert = require('assert');
let row = null; const calls = { get: 0, post: 0 };
const mock = http.createServer((req, res) => {
  if (req.headers.apikey !== 'test-key' || req.headers.authorization !== 'Bearer test-key') { res.writeHead(401); return res.end('{"message":"Invalid API key"}'); }
  if (req.method === 'GET' && req.url.startsWith('/rest/v1/app_state?id=eq.1')) { calls.get++; res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(row ? [{ data: row }] : [])); }
  if (req.method === 'POST' && req.url.startsWith('/rest/v1/app_state?on_conflict=id')) { let d = ''; req.on('data', c => d += c); req.on('end', () => { row = JSON.parse(d)[0].data; calls.post++; res.writeHead(201); res.end(); }); return; }
  res.writeHead(404); res.end();
});
const wait = ms => new Promise(r => setTimeout(r, ms));
function start(env) {
  const p = spawn('node', ['server.js'], { cwd: __dirname, env: { ...process.env, NODE_ENV: 'production', OFFICER_PASSWORD: 'S3cretPass!', PORT: '3401', ...env } });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  return new Promise(ok => { const t = setInterval(() => { if (out.includes('running on port') || p.exitCode !== null) { clearInterval(t); ok({ p, out: () => out }); } }, 100); });
}
const stop = s => new Promise(ok => { s.p.on('exit', ok); s.p.kill('SIGTERM'); });
const call = async (p, o = {}, tok) => { const r = await fetch('http://localhost:3401' + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
mock.listen(0, async () => {
  const url = 'http://localhost:' + mock.address().port, env = { SUPABASE_URL: url, SUPABASE_KEY: 'test-key' };
  try {
    let s = await start(env); assert(s.p.exitCode === null, 'server 1 started: ' + s.out());
    const h = (await call('/healthz')).j; assert(h.storage.includes('cloud database'), 'uses cloud storage'); console.log('1. started with storage:', h.storage);
    assert.equal((await call('/api/login', { method: 'POST', body: { username: 'asha1', password: 'asha123' } })).s, 401); console.log('2. production mode: no demo accounts');
    const off = (await call('/api/login', { method: 'POST', body: { username: 'officer1', password: 'S3cretPass!' } })).j.token; assert(off);
    assert.equal((await call('/api/users', { method: 'POST', body: { username: 'field1', password: 'fieldpass1', name: 'Field 1', channel: 'ASHA' } }, off)).s, 200);
    const fw = (await call('/api/login', { method: 'POST', body: { username: 'field1', password: 'fieldpass1' } })).j.token;
    const vs = (await call('/api/villages', {}, fw)).j, today = new Date().toISOString().slice(0, 10);
    assert.equal((await call('/api/reports', { method: 'POST', body: { villageId: vs[0].id, date: today, symptom: 'Fever', cases: 7 } }, fw)).s, 201);
    await wait(900); assert(calls.post >= 1, 'saved to cloud table'); assert(row.reports.some(r => r.by === 'field1' && r.cases === 7), 'report is in the cloud row');
    console.log('3. report saved to the cloud table (' + calls.post + ' writes, ' + row.reports.length + ' report rows)');
    await stop(s); s = await start(env); assert(s.out().includes('Loaded data from cloud database'), 'reloaded from cloud: ' + s.out());
    const fw2 = (await call('/api/login', { method: 'POST', body: { username: 'field1', password: 'fieldpass1' } })).j.token; assert(fw2, 'account survived restart');
    const mine = (await call('/api/reports/mine', {}, fw2)).j; assert.equal(mine.length, 1); assert.equal(mine[0].cases, 7);
    console.log('4. after a restart the account and the report were loaded back from the cloud');
    const st = (await call('/api/status', {}, (await call('/api/login', { method: 'POST', body: { username: 'officer1', password: 'S3cretPass!' } })).j.token)).j; assert(st.storage.includes('cloud') && st.production); console.log('5. status endpoint:', st.storage);
    await stop(s);
    const bad = await start({ SUPABASE_URL: url, SUPABASE_KEY: 'wrong-key' }); await wait(400); assert(bad.p.exitCode === 1 && bad.out().includes('HTTP 401'), 'wrong key stops the server: ' + bad.out());
    console.log('6. a wrong cloud key stops the server with a clear error');
    console.log('ALL CLOUD TESTS PASSED');
  } catch (e) { console.error('FAILED:', e.message); process.exitCode = 1; }
  mock.close(); process.exit();
});
