const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const iso = t => new Date(t - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
async function api(path, o = {}) {
  const r = await fetch('/api' + path, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('tok') || '') }, body: o.body ? JSON.stringify(o.body) : undefined });
  if (r.status === 401 && path !== '/login') { localStorage.clear(); location.href = '/'; }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j;
}
function guard(role) { let u = null; try { u = JSON.parse(localStorage.getItem('user')); } catch (e) {} if (!u || u.role !== role || !localStorage.getItem('tok')) { location.href = '/'; return null; } return u; }
function logout() { localStorage.removeItem('tok'); localStorage.removeItem('user'); location.href = '/'; }
function toast(t) { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => e.style.display = 'none', 3500); }
// Installable app: register the service worker and offer an Install button when the browser allows it.
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
let deferredInstall;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredInstall = e;
  const b = document.createElement('button'); b.textContent = 'Install app'; b.className = 'pri';
  b.style.cssText = 'position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:8;box-shadow:0 2px 8px #0004';
  b.onclick = () => { b.remove(); deferredInstall.prompt(); }; document.body.appendChild(b);
});
