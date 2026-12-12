// Storage adapters. Default: a local JSON file. Cloud: any PostgREST table (Supabase) reached over HTTPS with fetch, no packages.
const fs = require('fs'), path = require('path');
function fileStore(file) {
  return { kind: 'local file',
    async load() { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; },
    async save(db) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(db)); fs.renameSync(file + '.tmp', file); } };
}
function restStore(url, key, table) {
 
const base = url.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '') + '/rest/v1/' + table, H = { apikey: key, 'Content-Type': 'application/json' };

  return { kind: 'cloud database (' + new URL(url).host + ')',
    async load() {
    console.log('Supabase request URL:', base + '?id=eq.1&select=data');
    const r = await fetch(base + '?id=eq.1&select=data', { headers: H, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('Cloud load failed: HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
      const rows = await r.json(); return rows.length ? rows[0].data : null;
    },
    async save(db) {
      console.log('Supabase request URL:', base + '?id=eq.1&select=data');
      const r = await fetch(base + '?on_conflict=id', { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify([{ id: 1, data: db, updated_at: new Date().toISOString() }]), signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('Cloud save failed: HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
    } };
}
function makeStore(file) {
  const u = process.env.SUPABASE_URL, k = process.env.SUPABASE_KEY;
  return u && k ? restStore(u, k, process.env.SUPABASE_TABLE || 'app_state') : fileStore(file);
}
module.exports = { makeStore, fileStore, restStore };
