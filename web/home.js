// Home for HR, managers and employees: small cards for what needs you, then a page of widgets each person arranges.
import { quickList, runQuick } from './shell.js';
import { signSheet, postSheet, thumb } from './community.js';
import { explainSheet } from './hub.js';
let C;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const H = (s) => C.esc(s);
const user = (s) => `<span lang="und" dir="auto">${H(s)}</span>`;
const pick = (x, k) => (C.lang() === 'ar' && x[`${k}Ar`] ? x[`${k}Ar`] : x[k]);
const put = (path, body, method = 'PUT') => C.api(path, { method, body });
const X = 'M6 6l12 12M18 6L6 18', GRIP = 'M9 5v.01M15 5v.01M9 12v.01M15 12v.01M9 19v.01M15 19v.01', PREV = 'M15 5l-7 7 7 7', NEXT = 'M9 5l7 7-7 7';
let prefs = { widgets: null, hidden: [], actions: null, seen: [] };
export const loadPrefs = async () => { prefs = await C.api('/me/home-prefs', { fresh: true }).catch(() => prefs); return prefs; };
const seen = (id) => { prefs.seen.push(id); return C.api('/me/home-prefs/seen', { method: 'POST', body: { id } }).catch(() => {}); };

// ======================================================================= Cards: one thing per card
const week = () => { const d = new Date(Date.now() + 4 * 3600e3); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const due = (d) => (d ? Math.round((Date.parse(d) - Date.parse(new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10))) / 864e5) : null);
const dueWords = (n) => (n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'Due today' : n <= 14 ? `Due in ${n} day${n > 1 ? 's' : ''}` : '');
const I = { pay: 'M4 6h16v13H4zM4 10h16M8 15h4', sign: 'M4 20h16M5 15l9-9 3 3-9 9H5zM13 7l3 3', news: 'M3 10v4h4l6 4V6L7 10zM17 9a4 4 0 0 1 0 6', learn: 'M3 9l9-5 9 5-9 5zM7 11.5V16c0 1.5 2.2 3 5 3s5-1.5 5-3v-4.5', ask: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', join: 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l4 4-4 4M13 12H3', heart: 'M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z', face: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1M15 9v1M9.5 16a4 4 0 0 0 5 0' };
/** Everything that needs this person, most urgent first. `close` = the card can be closed and stays closed. */
async function gather({ payslips = [], pulse } = {}) {
  const staff = C.has('hr_admin', 'manager', 'payroll_maker', 'payroll_checker'); const get = (p) => C.api(p).catch(() => null);
  const [forms, posts, courses, tickets, join, face] = await Promise.all([get('/me/community/acks'), get('/me/community/posts'), get('/me/courses'), get('/me/help/tickets'), staff ? null : get('/me/joining'), staff ? null : get('/me/face')]);
  const out = []; const add = (rank, card) => out.push({ rank, ...card }); const gone = new Set(prefs.seen);
  const slip = [...payslips].reverse().find((p) => p.at && Date.now() - new Date(p.at) < 40 * 864e5); // the newest one, for 40 days
  if (slip && !gone.has(`pay:${slip.runId}`)) add(1, { id: `pay:${slip.runId}`, tone: 'ok', icon: I.pay, label: 'Payslip', title: `Your ${C.month(slip.period)} payslip is ready`, act: 'Open', run: async () => { seen(`pay:${slip.runId}`); await C.openFile(`/me/payslips/${slip.runId}/pdf`); }, more: 'Explain it', runMore: () => { seen(`pay:${slip.runId}`); explainSheet(slip.runId); }, close: true });
  for (const p of (posts || []).filter((p) => p.urgent && !p.read && p.forMe && !p.scheduled)) add(0, { tone: 'bad', icon: I.news, label: 'Urgent news', title: user(pick(p, 'title')), raw: true, act: 'Read', run: () => postSheet(p._id, C.redraw) });
  for (const f of (forms || []).filter((f) => !f.signed)) { const n = due(f.dueDate); add(n != null && n <= 3 ? 1 : 2, { tone: n != null && n < 0 ? 'bad' : n != null && n <= 3 ? 'warn' : '', icon: I.sign, label: f.mode === 'sign' ? 'Please sign' : 'Please confirm', title: user(pick(f, 'title')), raw: true, meta: n != null ? dueWords(n) : '', act: f.mode === 'sign' ? 'Read and sign' : 'Read', run: () => signSheet(f, C.redraw) }); }
  for (const t of (tickets || []).filter((t) => t.status === 'answered')) add(2, { icon: I.ask, label: 'Your question has an answer', title: user(t.subject), raw: true, act: 'Open', run: () => C.go('help') });
  if (join) { const left = join.steps.filter((s) => !s.done).length; if (left) add(1, { icon: I.join, label: 'Welcome!', title: 'Your first steps', meta: `${left} left to do`, act: 'Open', run: () => C.go('ejoin') }); }
  for (const c of (courses || []).filter((c) => c.state !== 'done' && !c.closed)) add(3, { icon: I.learn, label: 'Training to finish', title: user(pick(c, 'title')), raw: true, act: 'Start', run: () => C.go('training') });
  if (pulse && !gone.has(`pulse:${week()}`)) add(4, { id: `pulse:${week()}`, icon: I.heart, label: 'How are you this week?', title: 'Private. It takes 20 seconds.', act: 'Answer', run: () => C.go('ereflect'), close: true });
  if (face && !face.enrolled && (face.required || !gone.has('face'))) add(face.required ? 1 : 4, { id: 'face', icon: I.face, label: 'Face ID', title: face.required ? 'Set up Face ID to clock in' : 'Clock in with Face ID', meta: 'Takes about 20 seconds', act: 'Set up', run: async () => { if (await window.waslFace?.enroll()) { C.toast('Face ID saved'); C.redraw(); } }, close: !face.required });
  return out.sort((a, b) => a.rank - b.rank);
}
const FIRST = 6; let showAll = false;
async function cards(slot, opts) {
  const list = await gather(opts); if (!slot.isConnected) return; const paint = () => {
    const shown = showAll ? list : list.slice(0, FIRST); if (!list.length) { slot.innerHTML = ''; return; }
    slot.innerHTML = `<section class="hc-box" aria-label="For you"><div class="hc-l">${shown.map((c, i) => `<article class="panel hc ${c.tone || ''}"><header><span class="hc-ic">${C.icon(c.icon, 18)}</span><span class="hc-lb">${c.label}</span>${c.close ? `<button class="iconbtn" data-x="${i}" aria-label="Close this card">${C.icon(X, 14)}</button>` : ''}</header><b class="hc-t">${c.title}</b><footer><span class="hc-m">${c.meta || ''}</span>${c.more ? `<button class="linkbtn" data-m="${i}">${c.more}</button>` : ''}<button class="btn sm pri" data-a="${i}">${c.act}</button></footer></article>`).join('')}</div>${list.length > FIRST ? `<button class="linkbtn hc-all">${showAll ? 'Show fewer' : `Show all ${list.length}`}</button>` : ''}</section>`; C.translate(slot);
    const wait = (fn) => async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (err) { C.fail(err); } finally { b.disabled = false; } };
    $$('[data-a]', slot).forEach((b) => (b.onclick = wait(shown[b.dataset.a].run))); $$('[data-m]', slot).forEach((b) => (b.onclick = wait(shown[b.dataset.m].runMore)));
    $$('[data-x]', slot).forEach((b) => (b.onclick = () => { const c = shown[b.dataset.x]; seen(c.id); list.splice(list.indexOf(c), 1); paint(); })); if ($('.hc-all', slot)) $('.hc-all', slot).onclick = () => { showAll = !showAll; paint(); };
  }; paint();
}

// ======================================================================= Widgets every Home has
export const newsWidget = { id: 'news', name: 'Announcements', size: 8, sizes: [4, 6, 8, 12], html: () => '<div class="panel nw"><div class="xsec"><h2>Announcements</h2><button class="linkbtn" data-all>See all</button></div><div class="nw-l"></div></div>', wire: async (el) => {
  $('[data-all]', el).onclick = () => C.go('community'); const list = (await C.api('/me/community/posts').catch(() => [])).filter((p) => p.forMe && !p.scheduled); if (!el.isConnected) return; const box = $('.nw-l', el);
  const show = [...list].sort((a, b) => a.read - b.read || new Date(b.at) - new Date(a.at)).slice(0, 4); const fresh = list.filter((p) => !p.read).length; if (fresh) $('h2', el).insertAdjacentHTML('afterend', `<span class="cm-new">${fresh} new</span>`);
  box.innerHTML = show.map((p) => `<button type="button" class="nw-i ${p.read ? '' : 'new'}" data-p="${p._id}">${thumb(p)}<span class="nw-t"><b lang="und" dir="auto">${H(pick(p, 'title'))}</b><span class="nw-b" lang="und" dir="auto">${H((pick(p, 'body') || '').replace(/\s+/g, ' ').slice(0, 110))}</span><small><span>${H(p.by)}</span> · <span>${C.day(p.at)}</span>${p.comments.length ? ` · <span>${p.comments.length} ${p.comments.length === 1 ? 'comment' : 'comments'}</span>` : ''}</small></span>${p.read ? '' : '<span class="nw-dot" aria-label="New"></span>'}</button>`).join('') || '<div class="empty">Nothing new right now.</div>'; C.translate(el); C.wireFiles(box);
  $$('[data-p]', box).forEach((b) => (b.onclick = () => postSheet(b.dataset.p, C.redraw)));
} };
const START = { staff: ['a:emp.waslNewEmployee', 'a:community.waslNewPost', 'a:approvals.waslDesk', 'a:pay', 'a:docs.waslUpload', 'p:yearly', 'a:shifts', 'a:aprules.waslStandIn', 'p:talks'], emp: ['a:eleave', 'a:ereq', 'a:eclaims', 'p:epay', 'p:eshift', 'a:help.waslAsk', 'p:etag', 'p:eask'] };
const chosen = () => { const all = new Map(quickList().map((a) => [a.id, a])); const mine = prefs.actions?.map((id) => all.get(id)).filter(Boolean); return mine || START[C.staff() ? 'staff' : 'emp'].map((id) => all.get(id)).filter(Boolean).slice(0, C.staff() ? 6 : 8); };
export const actionsWidget = { id: 'actions', name: 'Quick actions', size: 4, sizes: [4, 6, 8, 12], html: () => `<div class="panel qw"><div class="xsec"><h2>Quick actions</h2><button class="linkbtn" data-ch>Change</button></div><div class="qa">${chosen().map((a) => `<button class="qa-btn" data-qa="${a.id}">${C.icon(C.ICONS[a.m], 22)}<span>${H(a.l)}</span></button>`).join('') || '<p class="xmuted">Press Change to add your first one.</p>'}</div></div>`, wire: (el) => { const all = new Map(quickList().map((a) => [a.id, a])); $$('[data-qa]', el).forEach((b) => (b.onclick = () => runQuick(all.get(b.dataset.qa)))); $('[data-ch]', el).onclick = chooseActions; } };
function chooseActions() {
  const all = quickList(); let mine = chosen().map((a) => a.id); const by = new Map(all.map((a) => [a.id, a])); let q = '';
  const s = C.sheetForm('Choose quick actions', '<p class="xmuted" style="margin-top:0">Up to 12. The first one is highlighted.</p><div data-mine class="qc-l"></div><h3 class="wk-h">Add</h3><input type="search" data-q placeholder="Find an action or page" aria-label="Find an action or page"><div data-add class="qc-a"></div>', async () => { await put('/me/home-prefs', { actions: mine }); C.redraw(); }, 'Save'); s.classList.add('cm-sheet');
  const paint = (focus) => {
    $('[data-mine]', s).innerHTML = mine.map((id, i) => { const a = by.get(id); return `<div class="qc-i" data-id="${id}">${C.icon(C.ICONS[a.m], 18)}<span class="grow">${H(a.l)}</span><button type="button" class="iconbtn" data-up aria-label="Move up" ${i ? '' : 'disabled'}>${C.icon('M6 15l6-6 6 6', 16)}</button><button type="button" class="iconbtn" data-dn aria-label="Move down" ${i < mine.length - 1 ? '' : 'disabled'}>${C.icon('M6 9l6 6 6-6', 16)}</button><button type="button" class="iconbtn" data-rm aria-label="Remove">${C.icon(X, 14)}</button></div>`; }).join('') || '<p class="xmuted">Nothing chosen yet.</p>';
    const rest = all.filter((a) => !mine.includes(a.id) && (!q || `${a.l} ${C.tr(a.l)} ${a.also || ''}`.toLowerCase().includes(q))); $('[data-add]', s).innerHTML = rest.map((a) => `<button type="button" class="qc-c" data-id="${a.id}" ${mine.length >= 12 ? 'disabled' : ''}>${C.icon('M12 5v14M5 12h14', 14)}<span>${H(a.l)}</span></button>`).join('') || '<p class="xmuted">Nothing found. Try another word.</p>'; C.translate(s);
    const swap = (i, j) => { [mine[i], mine[j]] = [mine[j], mine[i]]; };
    $$('.qc-i', s).forEach((r, i) => { $('[data-up]', r).onclick = () => { swap(i, i - 1); paint([r.dataset.id, 'up']); }; $('[data-dn]', r).onclick = () => { swap(i, i + 1); paint([r.dataset.id, 'dn']); }; $('[data-rm]', r).onclick = () => { mine.splice(i, 1); paint(); }; }); $$('.qc-c', s).forEach((b) => (b.onclick = () => { mine.push(b.dataset.id); paint(); }));
    if (focus) { const r = $(`.qc-i[data-id="${focus[0]}"]`, s); const b = $(`[data-${focus[1]}]`, r); (b.disabled ? $(`[data-${focus[1] === 'up' ? 'dn' : 'up'}]`, r) : b).focus(); }
  };
  $('[data-q]', s).oninput = (e) => { q = e.target.value.trim().toLowerCase(); paint(); }; paint();
}

// ======================================================================= The page
/** The person's own order. Widgets added to Wasl later appear next to the one they follow in the standard layout. */
export function arrange(all, p) {
  const by = new Map(all.map((w) => [w.id, w])); const std = (w) => ({ ...w, size: w.size }); if (!p.widgets) return { on: all.filter((w) => !p.hidden.includes(w.id)).map(std), off: all.filter((w) => p.hidden.includes(w.id)) };
  const on = p.widgets.filter((x) => by.has(x.id)).map((x) => ({ ...by.get(x.id), size: (by.get(x.id).sizes || [3, 4, 6]).includes(x.size) ? x.size : by.get(x.id).size }));
  all.forEach((w, i) => { if (on.some((x) => x.id === w.id) || p.hidden.includes(w.id)) return; const before = all.slice(0, i).reverse().find((x) => on.some((y) => y.id === x.id)); on.splice(before ? on.findIndex((y) => y.id === before.id) + 1 : 0, 0, std(w)); });
  return { on, off: all.filter((w) => p.hidden.includes(w.id)) };
}
const item = (w) => `<div class="hw-i" data-w="${w.id}" data-s="${w.size}">${w.html()}</div>`;
function colour(root) { $$('.hw-i:not([hidden])>.stat', root).forEach((s, i) => { s.classList.toggle('hi', i === 0); s.classList.toggle('mid', i === 1); }); }
/** Draws Home. top = greeting and summary, widgets = [{id, name, size, sizes, html, wire}], redraw = open the page again. */
export function drawHome({ top, widgets, redraw, forYou }) {
  C.redraw = () => { if ($('#hw')) redraw(); }; const { on, off } = arrange(widgets, prefs);
  C.V(`<div class="hw-top"><div class="grow">${top}</div><button class="btn sm" id="hwE">${C.icon('M4 20h4L19 9l-4-4L4 16zM13 7l4 4', 15)}<span>Arrange my Home</span></button></div><div id="hcSlot"></div><div id="phoneSlot"></div><div class="hw" id="hw">${on.map(item).join('')}</div>`);
  const box = $('#hw'); colour(box); for (const w of on) Promise.resolve(w.wire?.($(`[data-w="${w.id}"]`, box))).then(() => colour(box)).catch(C.fail);
  cards($('#hcSlot'), forYou).catch(() => {}); $('#hwE').onclick = () => edit(box, widgets, off);
}
const SIZE = { 3: 'Small', 4: 'Small', 6: 'Medium', 8: 'Large', 12: 'Full width' };
function edit(box, all, off) {
  const by = new Map(all.map((w) => [w.id, w])); const cur = (id) => $(`[data-w="${id}"]`, box); document.body.classList.add('hw-editing'); box.classList.add('edit'); $('#hwE').hidden = true; $('#hcSlot').hidden = true; let out = off.map((w) => w.id);
  const bar = document.createElement('div'); bar.className = 'panel hw-bar'; box.before(bar); const live = document.createElement('div'); live.className = 'sr'; live.setAttribute('aria-live', 'polite'); bar.before(live);
  const sizes = (id) => by.get(id).sizes || [3, 4, 6];
  const paintBar = () => {
    bar.innerHTML = `<div class="grow"><b>Arrange my Home</b><small class="xmuted">Drag a card by its dots, or use the arrows. Only you see this layout.</small></div><div class="hw-act"><button class="linkbtn" data-reset>Standard layout</button><button class="btn sm" data-cancel>Cancel</button><button class="btn sm pri" data-done>Done</button></div>${out.length ? `<div class="hw-add"><span class="lbl">Add a card</span>${out.map((id) => `<button class="qc-c" data-add="${id}">${C.icon('M12 5v14M5 12h14', 14)}<span>${by.get(id).name}</span></button>`).join('')}</div>` : ''}`; C.translate(bar);
    $$('[data-add]', bar).forEach((b) => (b.onclick = () => { const id = b.dataset.add; out = out.filter((x) => x !== id); box.insertAdjacentHTML('beforeend', item(by.get(id))); dress(cur(id)); C.translate(cur(id)); colour(box); paintBar(); cur(id).scrollIntoView({ block: 'center' }); }));
    $('[data-cancel]', bar).onclick = () => leave(); $('[data-reset]', bar).onclick = async () => { try { await C.api('/me/home-prefs', { method: 'DELETE' }); await leave(); C.toast('Standard layout is back'); } catch (e) { C.fail(e); } };
    $('[data-done]', bar).onclick = async (e) => { e.target.disabled = true; try { await put('/me/home-prefs', { widgets: $$('.hw-i', box).map((x) => ({ id: x.dataset.w, size: Number(x.dataset.s) })), hidden: out }); await leave(); C.toast('Your Home is saved'); } catch (err) { e.target.disabled = false; C.fail(err); } };
  };
  const leave = async () => { document.body.classList.remove('hw-editing'); await loadPrefs(); C.redraw(); };
  const moved = (el) => { const l = $$('.hw-i', box); live.textContent = `${C.tr(by.get(el.dataset.w).name)}: ${l.indexOf(el) + 1} / ${l.length}`; colour(box); };
  const dress = (el) => {
    el.hidden = false; const id = el.dataset.w; const t = document.createElement('div'); t.className = 'hw-t'; const B = (k, label, d) => `<button type="button" class="iconbtn" data-${k} aria-label="${label}" title="${label}">${C.icon(d, 15)}</button>`; if (!el.textContent.trim()) el.innerHTML = `<div class="panel"><h2>${by.get(id).name}</h2><p class="xmuted">Nothing to show right now.</p></div>`;
    t.innerHTML = `${B('grip', 'Drag to move', GRIP)}<b>${by.get(id).name}</b>${B('prev', 'Move earlier', PREV)}${B('next', 'Move later', NEXT)}${sizes(id).length > 1 ? '<button type="button" class="btn sm" data-size></button>' : ''}${B('hide', 'Remove from Home', X)}`; el.prepend(t); $$(':scope>:not(.hw-t)', el).forEach((x) => { x.inert = true; });
    const lab = () => { const b = $('[data-size]', t); if (b) { b.textContent = SIZE[el.dataset.s]; b.title = 'Change size'; C.translate(t); } }; lab();
    $('[data-prev]', t).onclick = (e) => { const p = el.previousElementSibling; if (p) { p.before(el); moved(el); e.currentTarget.focus(); } }; $('[data-next]', t).onclick = (e) => { const n = el.nextElementSibling; if (n) { n.after(el); moved(el); e.currentTarget.focus(); } };
    if ($('[data-size]', t)) $('[data-size]', t).onclick = () => { const s = sizes(id); el.dataset.s = s[(s.indexOf(Number(el.dataset.s)) + 1) % s.length]; lab(); }; $('[data-hide]', t).onclick = () => { out.push(id); el.remove(); colour(box); paintBar(); };
    const g = $('[data-grip]', t); g.onpointerdown = (e) => {
      e.preventDefault(); g.setPointerCapture(e.pointerId); el.classList.add('drag'); let last = null;
      g.onpointermove = (m) => { if (m.clientY < 90) scrollBy(0, -14); else if (m.clientY > innerHeight - 90) scrollBy(0, 14); const over = document.elementFromPoint(m.clientX, m.clientY)?.closest('.hw-i'); if (!over || over === el) { last = null; return; } if (over === last) return; last = over; const l = $$('.hw-i', box); const i = l.indexOf(el), j = l.indexOf(over); j > i ? el.before(...l.slice(i + 1, j + 1)) : el.after(...l.slice(j, i)); colour(box); }; // the others move around it: moving the held card itself would end the drag
      const end = () => { el.classList.remove('drag'); g.onpointermove = null; moved(el); }; g.onpointerup = end; g.onpointercancel = end;
    };
  };
  $$('.hw-i', box).forEach(dress); paintBar(); bar.scrollIntoView({ block: 'start' }); scrollBy(0, -90);
}
export function installHome(ctx) { C = ctx; C.redraw = () => {}; window.waslHome = () => C.redraw(); addEventListener('hashchange', () => document.body.classList.remove('hw-editing')); }
