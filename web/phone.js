// Wasl as an app on the phone: put it on the home screen, and get notifications for approvals, answers, forms and messages.
let C, ask = null, reg = null;
const $ = (s, el = document) => el.querySelector(s);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const bytes = (b64) => Uint8Array.from(atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const current = async () => (canPush() && reg ? (await (await navigator.serviceWorker.ready).pushManager.getSubscription()) : null);

async function turnOn() {
  if (!canPush()) throw new Error(iOS() && !standalone() ? 'On iPhone, add Wasl to the home screen first, then open it from there.' : 'This browser does not support notifications.');
  const p = await Notification.requestPermission(); if (p !== 'granted') throw new Error('Notifications are blocked. Allow them for Wasl in your browser settings.');
  const { key } = await C.api('/me/push', { fresh: true }); const r = await navigator.serviceWorker.ready; let sub = await r.pushManager.getSubscription(); const same = sub && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey || []))) === btoa(String.fromCharCode(...bytes(key)));
  if (sub && !same) { await sub.unsubscribe(); sub = null; } sub ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }); const j = sub.toJSON(); await C.api('/me/push', { method: 'POST', body: { endpoint: j.endpoint, keys: j.keys } });
}
/** Turns this phone's notifications off. Also used when signing out, so the next person never sees them. */
export async function phoneOff() { const s = await current().catch(() => null); if (!s) return; await C.api('/me/push/off', { method: 'POST', body: { endpoint: s.endpoint } }).catch(() => {}); await s.unsubscribe().catch(() => {}); }

export async function phoneSheet() {
  const on = !!(await current().catch(() => null)); const s = C.sheetForm('Wasl on your phone', `<div class="ph-s"><h3>1. Add Wasl to your home screen</h3>${standalone() ? '<p>Done. You are using the app.</p>' : ask ? '<button type="button" class="btn pri" id="phI">Install Wasl</button>' : iOS() ? '<p>In Safari, tap the Share button, then “Add to Home Screen”.</p>' : '<p>In your browser menu, choose “Install app” or “Add to Home screen”.</p>'}</div>
    <div class="ph-s"><h3>2. Get notifications</h3><p class="xmuted">Approvals, answers, forms and private messages. Only a short title shows, never pay or message text.</p>${on ? '<div class="xrow"><button type="button" class="btn sm" id="phT">Send a test</button><button type="button" class="btn sm" id="phX">Turn off on this device</button></div>' : '<button type="button" class="btn pri" id="phN">Turn on notifications</button>'}<div class="err" id="phE"></div></div>`, async () => {}, 'Close');
  const run = (id, fn, then) => { const b = $(id, s); if (b) b.onclick = async () => { b.disabled = true; $('#phE', s).textContent = ''; try { await fn(); then?.(); } catch (e) { $('#phE', s).textContent = e.message; C.translate($('#phE', s)); b.disabled = false; } }; }; const again = () => { s.remove(); phoneSheet(); };
  run('#phI', install, again); run('#phN', turnOn, () => { C.toast('Notifications are on'); again(); }); run('#phX', phoneOff, () => { C.toast('Notifications are off'); again(); }); run('#phT', () => C.api('/me/push/test', { method: 'POST' }), () => { C.toast('Test sent'); $('#phT', s).disabled = false; });
}
async function install() { if (!ask) return; ask.prompt(); const r = await ask.userChoice; if (r.outcome !== 'accepted') throw new Error('Not installed. You can try again any time.'); ask = null; }
/** A small, closable hint on Home for people on a phone. */
export async function phoneCard(slot) {
  if (!slot || innerWidth > 760 || store.get('wasl_phonehint') === '1') return; if (standalone() && (await current().catch(() => null))) return;
  slot.innerHTML = `<div class="panel ph-c"><span class="cm-fic">${C.icon('M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2', 20)}</span><div class="grow"><b>Use Wasl like an app</b><small>Add it to your home screen and get notifications.</small></div><button class="btn sm pri" id="pcO">Show me</button><button class="iconbtn" id="pcX" aria-label="Hide">${C.icon('M6 6l12 12M18 6L6 18', 16)}</button></div>`; C.translate(slot); $('#pcO', slot).onclick = () => phoneSheet().catch(C.fail); $('#pcX', slot).onclick = () => { store.set('wasl_phonehint', '1'); slot.innerHTML = ''; };
}
export function installPhone(ctx) {
  C = ctx; if (/^\/employee\/?$/.test(location.pathname)) $('#manifest')?.setAttribute('href', '/manifest-employee.webmanifest'); window.waslPhone = () => { phoneSheet().catch(C.fail); };
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; }); window.addEventListener('appinstalled', () => { ask = null; });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').then((r) => { reg = r; }).catch(() => { /* not on https: the app still works in the browser */ });
  navigator.serviceWorker?.addEventListener?.('message', (e) => { if (e.data?.go && C.signedIn()) location.hash = e.data.go; });
}
