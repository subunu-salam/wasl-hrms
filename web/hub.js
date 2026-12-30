// Screens that bring things together: Approvals (and "Clear my desk"), Home, Fine meter, Company tree, Policies,
// Leaving checklist, Switch to Wasl, Ask Wasl, and "Every dirham explained" on payslips.
import { helpAnswer } from './desk.js';
let C; // context from app.js
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const H = (s) => C.esc(s);
const HR = () => C.has('hr_admin');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const aed = (f, dec = 0) => (Math.abs(f || 0) / 100).toLocaleString('en-AE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const plainDates = (t) => String(t).replace(/\b\d{4}-\d\d-\d\d\b/g, (d) => C.day(d)).replace(/\b\d{4}-\d\d\b/g, (m) => C.month(m)).replace('My payslips', 'Payslips');
const wait = (text) => `<div class="loading">${text || ''}</div>`;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TYPE = { leave: ['Leave', 'leave'], claim: ['Claims', 'claims'], loan: ['Loans', 'loans'], ticket: ['Air tickets', 'air'], request: ['Letters & requests', 'requests'], correction: ['Attendance fixes', 'fix'], payroll: ['Payroll', 'pay'], job: ['Jobs', 'jobs'], insurance: ['Insurance', 'insure'], item: ['Equipment', 'gear'], trip: ['Trips', 'trips'], timesheet: ['Timesheets', 'timesheets'], payreview: ['Pay review', 'payrev'] };

// ======================================================================= Approvals
const yesLabel = (i) => i.yesLabel || 'Approve';
function itemMeta(i) {
  const when = i.from ? `${C.range(i.from, i.to)}${i.days ? ` · ${i.days} day${i.days > 1 ? 's' : ''}` : ''}` : i.due ? `Due ${C.day(i.due)}` : '';
  return [when, i.detail].filter(Boolean).map(H).join(' · ');
}
const notesHtml = (i) => `${i.urgent ? C.pill('p-bad', i.late ? 'Late' : 'Soon') : ''}${i.step ? C.pill('p-n', i.step) : ''}${i.notes.map((n) => C.pill('p-warn', n)).join('')}${i.own ? C.pill('p-n', 'Your own request') : ''}`;
async function decide(i, yes) {
  const done = await C.api(i.decide.path, { method: 'POST', body: yes ? i.decide.yes : i.decide.no });
  if (yes && i.type === 'request' && /^Letter/.test(i.title)) C.openPdf(`/letters/${i.id}/pdf`);
  return done?.message;
}
function review(i) { if (i.period) try { sessionStorage.setItem('wasl_period', i.period); } catch { /* private mode */ } C.go(i.review); }
async function approvals() {
  const d = await C.api('/approvals', { fresh: true }); let list = d.items; const picked = new Set();
  let type = sessionStorage.getItem('wasl_aptype') || ''; if (type && !d.counts[type]) type = '';
  const shown = () => list.filter((i) => !type || i.type === type);
  const paint = () => {
    const rows = shown(), safe = rows.filter((i) => i.safe && i.decide); const n = [...picked].filter((id) => rows.some((r) => r.id === id)).length;
    const counts = list.reduce((m, i) => ((m[i.type] = (m[i.type] || 0) + 1), m), {});
    C.V(`<div class="aphead"><div><h1>${H(C.t('approvals'))}</h1><p class="sub">${list.length ? `${list.length} waiting for you, most urgent first.` : 'Your desk is clear.'}</p></div>
      ${list.some((i) => i.decide) ? '<button class="btn pri" id="apFocus">Clear my desk</button>' : ''}</div>
      ${list.length ? `<div class="apbar"><div class="seg apseg" role="group" aria-label="Show"><button data-ty="" class="${type ? '' : 'on'}">All ${list.length}</button>${Object.keys(TYPE).filter((k) => counts[k]).map((k) => `<button data-ty="${k}" class="${type === k ? 'on' : ''}">${H(TYPE[k][0])} ${counts[k]}</button>`).join('')}</div>
        <div class="apbulk">${n ? `<button class="btn pri sm" id="apYes">Approve ${n}</button><button class="btn sm" id="apNone">Untick all</button>` : safe.length ? `<button class="btn sm" id="apSafe">Tick the ${safe.length} with nothing to check</button>` : ''}</div></div>
      <div class="panel aplist">${rows.map((i) => `<div class="aprow" data-id="${i.id}">
        <label class="aptick">${i.decide ? `<input type="checkbox" data-pick="${i.id}" ${picked.has(i.id) ? 'checked' : ''} aria-label="Select ${H(i.who)}, ${H(i.title)}">` : ''}</label>
        <span class="av">${H(C.ini(i.who || '?'))}</span>
        <div class="apmain"><b>${H(i.who)}</b> <span class="aptitle">${H(plainDates(i.title))}</span><small>${itemMeta(i)}</small><div class="apnotes">${notesHtml(i)}</div></div>
        ${i.amountFils ? `<div class="apamt num">AED ${aed(i.amountFils)}</div>` : '<div class="apamt"></div>'}
        <div class="apact">${i.receipt ? `<button class="btn sm" data-rec="${i.id}">Receipt</button>` : ''}${i.review ? `<button class="btn sm pri" data-rev="${i.id}">Review</button>` : i.decide ? `<button class="btn sm" data-no="${i.id}">Reject</button><button class="btn sm pri" data-yes="${i.id}">${H(yesLabel(i))}</button>` : '<span class="lbl">Someone else decides</span>'}</div></div>`).join('')}</div>`
      : `<div class="panel deskclear"><div class="dc-ic">${C.icon('M5 12l5 5 9-11', 40)}</div><h2>Nothing is waiting</h2><p>New requests show up here and on the Approvals badge.</p></div>`}`);
    if (REDUCE) return bind(); bind();
  };
  const drop = (id) => { list = list.filter((x) => x.id !== id); picked.delete(id); };
  const one = async (id, yes) => {
    const i = list.find((x) => x.id === id); const row = $(`.aprow[data-id="${id}"]`); row?.classList.add('busy');
    try { const say = await decide(i, yes); drop(id); C.toast(say || `${i.who}: ${yes ? 'approved' : 'rejected'}`); row?.classList.add('gone'); C.badges(); setTimeout(paint, REDUCE ? 0 : 260); } catch (e) { row?.classList.remove('busy'); C.fail(e); }
  };
  const bind = () => {
    const v = $('#view');
    $$('[data-ty]', v).forEach((b) => (b.onclick = () => { type = b.dataset.ty; sessionStorage.setItem('wasl_aptype', type); paint(); }));
    $$('[data-pick]', v).forEach((c) => (c.onchange = () => { c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); paint(); }));
    $$('[data-yes]', v).forEach((b) => (b.onclick = () => one(b.dataset.yes, true))); $$('[data-no]', v).forEach((b) => (b.onclick = () => one(b.dataset.no, false)));
    $$('[data-rev]', v).forEach((b) => (b.onclick = () => review(list.find((x) => x.id === b.dataset.rev)))); $$('[data-rec]', v).forEach((b) => (b.onclick = () => C.openFile(`/expenses/${b.dataset.rec}/receipt`)));
    if ($('#apSafe')) $('#apSafe').onclick = () => { shown().filter((i) => i.safe && i.decide).forEach((i) => picked.add(i.id)); paint(); };
    if ($('#apNone')) $('#apNone').onclick = () => { picked.clear(); paint(); };
    if ($('#apYes')) $('#apYes').onclick = async (e) => {
      e.target.disabled = true; let ok = 0; const bad = [];
      for (const i of list.filter((x) => picked.has(x.id))) { try { await decide({ ...i, type: 'bulk' }, true); drop(i.id); ok++; } catch (err) { bad.push(`${i.who}: ${err.message}`); } }
      C.toast(bad.length ? `${ok} approved. ${bad[0]}` : `${ok} approved`); C.badges(); paint();
    };
    if ($('#apFocus')) $('#apFocus').onclick = () => clearDesk(list.filter((i) => i.decide || i.review), () => approvals().catch(C.fail));
  };
  paint();
  if (sessionStorage.getItem('wasl_desk')) { sessionStorage.removeItem('wasl_desk'); if (list.some((i) => i.decide)) $('#apFocus')?.click(); }
}

/** One card at a time: A approve, R reject, → skip. Ends on an empty desk. */
function clearDesk(items, done) {
  const total = items.length; let queue = [...items], ok = 0, no = 0, skipped = 0, busy = false; const t0 = Date.now();
  const el = document.createElement('div'); el.className = 'desk'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Clear my desk'); document.body.appendChild(el);
  const close = () => { document.removeEventListener('keydown', key, true); el.remove(); done(); };
  const paint = (dir) => {
    const i = queue[0]; const at = total - queue.length;
    if (!i) {
      const s = Math.max(1, Math.round((Date.now() - t0) / 1000));
      el.innerHTML = `<div class="desk-in"><div class="desk-end"><div class="dc-ic">${C.icon('M5 12l5 5 9-11', 48)}</div><h2>${skipped ? 'Done for now' : 'Desk clear'}</h2><p>${[ok && `${ok} approved`, no && `${no} rejected`, skipped && `${skipped} left for later`].filter(Boolean).join(' · ')} in ${s < 90 ? `${s} seconds` : `${Math.round(s / 60)} minutes`}.</p><button class="btn pri big-btn" data-x>Close</button></div></div>`;
      C.translate(el); $('[data-x]', el).onclick = close; $('[data-x]', el).focus(); return;
    }
    el.innerHTML = `<div class="desk-in"><div class="desk-top"><div class="meter"><i style="width:${(at / total) * 100}%"></i></div><span class="num">${at + 1} of ${total}</span><button class="iconbtn" data-x aria-label="Close">${C.icon('M6 6l12 12M18 6L6 18', 18)}</button></div>
      <div class="panel desk-card ${dir || ''}"><div class="desk-who"><span class="av">${H(C.ini(i.who || '?'))}</span><div><b>${H(i.who)}</b><small>${H(i.team || TYPE[i.type]?.[0] || '')}</small></div></div>
        <h2>${H(plainDates(i.title))}</h2>${i.amountFils ? `<div class="desk-amt num">AED ${aed(i.amountFils)}</div>` : ''}<p>${itemMeta(i)}</p><div class="apnotes">${notesHtml(i) || C.pill('p-ok', 'Nothing to check')}</div></div>
      <div class="desk-act">${i.review ? '<button class="btn big-btn" data-k="skip">Later</button><button class="btn pri big-btn" data-k="rev">Review</button>' : `<button class="btn big-btn" data-k="no">Reject <kbd>R</kbd></button><button class="btn big-btn" data-k="skip">Later <kbd>→</kbd></button><button class="btn pri big-btn" data-k="yes">${H(yesLabel(i))} <kbd>A</kbd></button>`}</div></div>`;
    C.translate(el); $('[data-x]', el).onclick = close; $$('[data-k]', el).forEach((b) => (b.onclick = () => act(b.dataset.k))); $('[data-k="yes"],[data-k="rev"]', el)?.focus({ preventScroll: true });
  };
  const act = async (k) => {
    const i = queue[0]; if (busy || !i) return;
    if (k === 'rev') { close(); review(i); return; }
    if (k === 'skip') { skipped++; queue.shift(); paint('in'); return; }
    busy = true; $$('[data-k]', el).forEach((b) => (b.disabled = true));
    try { await decide({ ...i, type: 'desk' }, k === 'yes'); k === 'yes' ? ok++ : no++; queue.shift(); $('.desk-card', el)?.classList.add(k === 'yes' ? 'out-r' : 'out-l'); setTimeout(() => { busy = false; paint('in'); }, REDUCE ? 0 : 200); C.badges(); } catch (e) { busy = false; C.fail(e); paint(); }
  };
  function key(e) { if (document.querySelector('.sheet')) return; const k = { a: 'yes', r: 'no', arrowright: 'skip', escape: 'x' }[e.key.toLowerCase()]; if (!k) return; e.preventDefault(); e.stopPropagation(); if (k === 'x') close(); else if (!(queue[0]?.review && k !== 'skip')) act(k); }
  document.addEventListener('keydown', key, true); paint();
}

// ======================================================================= Home (staff): work first
/** One sentence that sums up the day, with a button to act on it. */
export function briefHtml(ap, d) {
  const n = ap?.total || 0, u = ap?.urgent || 0; const expiring = d.expiringCount || 0;
  const text = n ? `<b>${n} thing${n > 1 ? 's' : ''}</b> need${n > 1 ? '' : 's'} your yes${u ? `, <b>${u}</b> ${u > 1 ? 'are' : 'is'} urgent` : ''}.` : '<b>Your desk is clear.</b>';
  return `<div class="brief"><div class="brief-t"><p>${text}${expiring ? ` ${expiring} document${expiring > 1 ? 's need' : ' needs'} renewing within 30 days.` : ''}</p></div>
    <div class="brief-a">${n ? '<button class="btn pri" data-desk>Clear my desk</button><button class="btn" data-go="approvals">See the list</button>' : '<button class="btn" data-go="docs">See what expires next</button>'}</div></div>`;
}
export const fineCardHtml = (f) => `<button class="panel finecard" data-go="fines"><span class="lbl">Fine meter</span><div class="fc-v num ${f.nowFils ? 'bad' : ''}">AED ${aed(f.laterFils)}</div><small>${f.items.length ? `could build up in ${f.horizonDays} days if nothing is done` : 'Nothing at risk in the next 90 days'}</small><span class="fc-bar"><i style="width:${f.laterFils ? Math.max(4, (f.coveredFils / f.laterFils) * 100) : 100}%"></i></span><small>${f.laterFils ? `${Math.round((f.coveredFils / f.laterFils) * 100)}% already being handled` : 'All clear'}</small></button>`;
export function wireHome(root) {
  $$('[data-go]', root).forEach((b) => (b.onclick = () => C.go(b.dataset.go)));
  $$('[data-desk]', root).forEach((b) => (b.onclick = () => { sessionStorage.setItem('wasl_desk', '1'); sessionStorage.removeItem('wasl_aptype'); C.go('approvals'); }));
}

// ======================================================================= Fine meter
async function fines() {
  const days = Number(sessionStorage.getItem('wasl_finedays') || 90); const f = await C.api(`/fines?days=${days}`);
  const max = Math.max(1, ...f.items.map((i) => i.laterFils));
  C.V(`<div class="aphead"><div><h1>${H(C.t('fines'))}</h1><p class="sub">What late renewals and unfilled Emirati roles could cost, and what each step saves.</p></div>
    <div class="seg" role="group" aria-label="Look ahead">${[30, 90, 180].map((x) => `<button data-d="${x}" class="${x === days ? 'on' : ''}">${x} days</button>`).join('')}</div></div>
    <div class="panel finehero"><div><span class="lbl">If nothing is done in ${days} days</span><div class="fh-v num">AED ${aed(f.laterFils)}</div></div><div><span class="lbl">Already building up</span><div class="fh-s num ${f.nowFils ? 'bad' : ''}">AED ${aed(f.nowFils)}</div></div><div><span class="lbl">Already being handled</span><div class="fh-s num ok">AED ${aed(f.coveredFils)}</div></div></div>
    <div class="panel" style="margin-top:16px"><h2>Where it comes from</h2>${f.items.length ? f.items.map((i) => `<div class="finerow"><div class="fr-t"><b>${H(i.what)}</b><small>${H(i.who || '')} · ${i.nowFils ? 'building up now' : i.startsInDays ? `starts in ${i.startsInDays} day${i.startsInDays > 1 ? 's' : ''}` : 'starts now'}</small></div>
      <div class="fr-b"><i style="width:${(i.laterFils / max) * 100}%" class="${i.nowFils ? 'bad' : i.started ? 'ok' : ''}"></i></div><div class="fr-v num">AED ${aed(i.laterFils)}</div>
      ${i.kind === 'document' && !i.started && HR() ? `<button class="btn sm pri" data-renew="${i.id}">Start renewal</button>` : i.started ? C.pill('p-ok', 'Renewal started') : `<button class="btn sm" data-go="${i.go}">${H(i.kind === 'emiratisation' ? i.action : 'Open')}</button>`}</div>`).join('') : '<div class="empty">Nothing at risk in this period.</div>'}</div>
    <p class="note">${H(f.note)}</p>`);
  wireHome($('#view'));
  $$('#view [data-d]').forEach((b) => (b.onclick = () => { sessionStorage.setItem('wasl_finedays', b.dataset.d); fines().catch(C.fail); }));
  $$('#view [data-renew]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { await C.api(`/documents/${b.dataset.renew}/renewal`, { method: 'POST' }); C.toast('Renewal started'); fines(); } catch (e) { b.disabled = false; C.fail(e); } }));
}

// ======================================================================= Company tree
async function tree(self) {
  const d = await C.api(self ? '/me/tree' : '/people/tree'); const by = new Map(d.people.map((p) => [String(p._id), { ...p, kids: [] }])); const roots = [];
  for (const p of by.values()) { const m = p.managerId && by.get(String(p.managerId)); if (m) m.kids.push(p); else roots.push(p); }
  const size = (p) => p.kids.reduce((a, k) => a + 1 + size(k), 0); const mine = new Set(); if (d.me) for (let p = by.get(String(d.me)); p && !mine.has(String(p._id)); p = p.managerId && by.get(String(p.managerId))) mine.add(String(p._id));
  const heads = roots.filter((p) => p.kids.length).sort((a, b) => size(b) - size(a)), loose = roots.filter((p) => !p.kids.length);
  const node = (p, depth) => { const n = size(p), open = depth < 1 || mine.has(String(p._id)); return `<li>${n ? `<details ${open ? 'open' : ''}><summary>` : '<div class="tn">'}<span class="av">${H(C.ini(p.fullName))}</span><span class="tn-t"><b>${H(C.lang() === 'ar' && p.fullNameAr ? p.fullNameAr : p.fullName)}${String(p._id) === String(d.me) ? ` ${C.pill('p-g', 'You')}` : ''}</b><small>${H([p.jobTitle, p.department].filter(Boolean).join(' · '))}</small></span>${n ? `<span class="tn-n">${n}</span>` : ''}${d.canEdit ? `<button class="btn sm" data-mg="${p._id}">Change manager</button>` : ''}${n ? `</summary><ul>${p.kids.sort((a, b) => size(b) - size(a) || a.fullName.localeCompare(b.fullName)).map((k) => node(k, depth + 1)).join('')}</ul></details>` : '</div>'}</li>`; };
  C.V(`<div class="aphead"><div><h1>${H(C.t(self ? 'etree' : 'tree'))}</h1><p class="sub">${d.people.length} people. The number shows how many are below each manager.</p></div><div class="toolbar" style="margin:0"><div class="search">${C.icon('M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3', 18)}<input id="trQ" type="search" placeholder="Find someone" aria-label="Find someone"></div><button class="btn" id="trAll">Open all</button></div></div>
    <div class="panel orgtree">${heads.length ? `<ul>${heads.map((p) => node(p, 0)).join('')}</ul>` : '<div class="empty">No reporting lines yet. Choose a manager for each person to build the tree.</div>'}
    ${loose.length ? `<h2 style="margin-top:20px">No manager set (${loose.length})</h2><ul>${loose.map((p) => node(p, 9)).join('')}</ul>` : ''}</div>`);
  let all = false; $('#trAll').onclick = () => { all = !all; $$('.orgtree details').forEach((x) => (x.open = all)); $('#trAll').textContent = all ? 'Close all' : 'Open all'; };
  $('#trQ').oninput = (e) => { const q = e.target.value.trim().toLowerCase(); $$('.orgtree .hit').forEach((x) => x.classList.remove('hit')); if (q.length < 2) return; const hits = $$('.orgtree .tn-t').filter((x) => x.textContent.toLowerCase().includes(q)); hits.forEach((x) => { x.classList.add('hit'); for (let p = x.closest('ul')?.closest('details'); p; p = p.parentElement.closest('details')) p.open = true; }); hits[0]?.scrollIntoView({ block: 'center', behavior: REDUCE ? 'auto' : 'smooth' }); };
  $$('[data-mg]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); const p = by.get(b.dataset.mg); C.sheetForm(`Who does ${p.fullName} report to?`, `<div class="field"><label class="lbl" for="mgSel">Manager</label><select id="mgSel"><option value="">No one</option>${d.people.filter((x) => x._id !== p._id).map((x) => `<option value="${x._id}" ${String(x._id) === String(p.managerId) ? 'selected' : ''}>${H(x.fullName)} · ${H(x.jobTitle || '')}</option>`).join('')}</select></div>`, async (s) => { await C.api(`/employees/${p._id}/manager`, { method: 'PATCH', body: { managerId: $('#mgSel', s).value || null } }); C.toast('Manager changed'); tree(false); }, 'Save'); }));
}

// ======================================================================= Policies
const paras = (t) => String(t || '').split(/\n{2,}/).map((x) => `<p>${H(x).replace(/\n/g, '<br>')}</p>`).join('');
async function policies(self) {
  const list = await C.api(self ? '/me/policies' : '/policies', { fresh: true }); const ar = C.lang() === 'ar';
  const cats = [...new Set(list.map((p) => p.category))]; const todo = self ? list.filter((p) => p.mustConfirm && !p.confirmedAt).length : 0;
  C.V(`<div class="aphead"><div><h1>${H(C.t(self ? 'epolicies' : 'policies'))}</h1><p class="sub">${self ? (todo ? `${todo} to read and confirm.` : 'Company rules in plain words.') : 'Write each rule once. Staff read and confirm it in their app.'}</p></div>${!self && HR() ? '<button class="btn pri" id="plNew">New policy</button>' : ''}</div>
    ${list.length ? cats.map((c) => `<h2 class="plcat">${H(c)}</h2><div class="pllist">${list.filter((p) => p.category === c).map((p) => `<details class="panel plitem"><summary><b>${H(ar && p.titleAr ? p.titleAr : p.title)}</b>${self ? (p.mustConfirm ? C.pill(p.confirmedAt ? 'p-ok' : 'p-warn', p.confirmedAt ? 'Confirmed' : 'Please confirm') : '') : p.mustConfirm ? C.pill(p.confirmed >= p.total ? 'p-ok' : 'p-warn', `${p.confirmed} of ${p.total} confirmed`) : ''}</summary>
      <div class="plbody">${paras(ar && p.bodyAr ? p.bodyAr : p.body)}<small class="xmuted">Version ${p.version} · updated ${C.day(p.updatedAt)}</small>
      <div class="xrow" style="margin-top:12px">${self && p.mustConfirm && !p.confirmedAt ? `<button class="btn pri" data-ok="${p._id}">I have read this</button>` : ''}${!self && HR() ? `<button class="btn sm" data-ed="${p._id}">Edit</button><button class="btn sm" data-ar="${p._id}">Archive</button>` : ''}</div></div></details>`).join('')}</div>`).join('') : '<div class="panel empty">No policies yet.</div>'}`);
  const form = (p = {}) => C.sheetForm(p._id ? 'Edit policy' : 'New policy', `<div class="form"><div class="field"><label class="lbl" for="pT">Title</label><input id="pT" required minlength="3" value="${H(p.title || '')}"></div><div class="field"><label class="lbl" for="pC">Group</label><input id="pC" list="pCs" value="${H(p.category || 'General')}"><datalist id="pCs">${cats.map((c) => `<option value="${H(c)}">`).join('')}</datalist></div>
    <div class="field" style="grid-column:1/-1"><label class="lbl" for="pB">What people need to know</label><textarea id="pB" rows="8" required minlength="10">${H(p.body || '')}</textarea></div><div class="field"><label class="lbl" for="pTa">Title in Arabic (optional)</label><input id="pTa" dir="rtl" value="${H(p.titleAr || '')}"></div><div class="field" style="grid-column:1/-1"><label class="lbl" for="pBa">Text in Arabic (optional)</label><textarea id="pBa" dir="rtl" rows="4">${H(p.bodyAr || '')}</textarea></div>
    <label class="chkline" style="grid-column:1/-1"><input type="checkbox" id="pM" ${p.mustConfirm ? 'checked' : ''}> Ask everyone to confirm they have read it</label></div>${p._id ? '<p class="note">Changing the text makes a new version, so people are asked to confirm again.</p>' : ''}`, async (s) => {
    const g = (k) => $(k, s).value.trim(); const body = { title: g('#pT'), category: g('#pC') || 'General', body: g('#pB'), titleAr: g('#pTa') || undefined, bodyAr: g('#pBa') || undefined, mustConfirm: $('#pM', s).checked };
    await C.api(p._id ? `/policies/${p._id}` : '/policies', { method: p._id ? 'PATCH' : 'POST', body }); C.toast('Policy saved'); policies(false);
  }, 'Save');
  if ($('#plNew')) $('#plNew').onclick = () => form();
  $$('[data-ed]').forEach((b) => (b.onclick = () => form(list.find((p) => p._id === b.dataset.ed))));
  $$('[data-ar]').forEach((b) => (b.onclick = () => C.sheetForm('Archive policy', '<p>Staff will no longer see it. The history stays in the audit log.</p>', async () => { await C.api(`/policies/${b.dataset.ar}`, { method: 'PATCH', body: { archived: true } }); policies(false); }, 'Archive')));
  $$('[data-ok]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { await C.api(`/me/policies/${b.dataset.ok}/confirm`, { method: 'POST' }); C.toast('Thank you, that is recorded'); policies(true); } catch (e) { C.fail(e); } }));
}

// ======================================================================= Leaving checklist
async function leaving() {
  const [list, emps] = await Promise.all([C.api('/leaving', { fresh: true }), C.api('/employees?status=active')]);
  C.V(`<div class="aphead"><div><h1>${H(C.t('leaving'))}</h1><p class="sub">Steps tick themselves when the work is done in Wasl. You tick the two that only a person can know.</p></div><button class="btn pri" id="lvNew">Someone is leaving</button></div>
    ${list.length ? list.map((c) => `<div class="panel lvcard"><div class="lv-h"><span class="av">${H(C.ini(c.employee?.fullName || '?'))}</span><div style="flex:1;min-width:0"><b>${H(c.employee?.fullName || '')}</b><small>${H([c.employee?.jobTitle, c.reason].filter(Boolean).join(' · '))}</small></div><div class="lv-d"><b class="num">${c.daysLeft < 0 ? 'Left' : c.daysLeft}</b><small>${c.daysLeft < 0 ? C.day(c.lastDay) : `day${c.daysLeft === 1 ? '' : 's'} to ${C.day(c.lastDay)}`}</small></div></div>
      <div class="meter"><i style="width:${(c.done / c.steps.length) * 100}%"></i></div>
      <div class="lv-s">${c.steps.map((s) => `<div class="lvstep ${s.done ? 'done' : ''}">${s.auto ? `<span class="tk" aria-label="${s.done ? 'Done' : 'To do'}"></span>` : `<input type="checkbox" data-tick="${c._id}" data-key="${s.key}" ${s.done ? 'checked' : ''} aria-label="${H(s.name)}">`}<div><b>${H(s.name)}</b><small>${H([s.owner, s.detail].filter(Boolean).join(' · '))}</small></div>${!s.done && s.go ? `<button class="btn sm" data-go="${s.go}">Open</button>` : ''}</div>`).join('')}</div>
      <div class="xrow" style="margin-top:14px"><button class="btn sm pri" data-close="${c._id}" ${c.done === c.steps.length ? '' : 'disabled'}>${c.done === c.steps.length ? 'Finish' : `${c.steps.length - c.done} left to finish`}</button><button class="btn sm" data-cancel="${c._id}">They are staying</button></div></div>`).join('') : '<div class="panel empty">No one is leaving right now.</div>'}`);
  wireHome($('#view'));
  $('#lvNew').onclick = () => C.sheetForm('Someone is leaving', `<div class="form"><div class="field"><label class="lbl" for="lvE">Employee</label><select id="lvE" required>${emps.map((e) => `<option value="${e._id}">${H(e.fullName)} · ${H(e.employeeNo)}</option>`).join('')}</select></div><div class="field"><label class="lbl" for="lvD">Last working day</label><input id="lvD" type="date" required></div><div class="field" style="grid-column:1/-1"><label class="lbl" for="lvR">Reason</label><input id="lvR" placeholder="Resignation, end of contract…"></div></div>`, async (s) => { await C.api('/leaving', { method: 'POST', body: { employeeId: $('#lvE', s).value, lastDay: $('#lvD', s).value, reason: $('#lvR', s).value || undefined } }); C.toast('Checklist started'); leaving(); }, 'Start checklist');
  $$('[data-tick]').forEach((c) => (c.onchange = async () => { try { await C.api(`/leaving/${c.dataset.tick}/tick`, { method: 'POST', body: { key: c.dataset.key, done: c.checked } }); leaving(); } catch (e) { C.fail(e); } }));
  const end = (id, result) => C.api(`/leaving/${id}/close`, { method: 'POST', body: { result } }).then(() => { C.toast(result === 'done' ? 'All done' : 'Checklist closed'); leaving(); }).catch(C.fail);
  $$('[data-close]').forEach((b) => (b.onclick = () => end(b.dataset.close, 'done'))); $$('[data-cancel]').forEach((b) => (b.onclick = () => end(b.dataset.cancel, 'cancelled')));
}

// ======================================================================= Switch to Wasl
/** Reads the first sheet of an .xlsx file in the browser (nothing is uploaded until you press Check). */
async function xlsxToCsv(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder(); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This Excel file could not be read. Save it as CSV and try again.');
  const files = {}; let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0; n--) { const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true); files[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { method, size, at }; p += 46 + nl + xl + cl; }
  const read = async (name) => { const f = files[name]; if (!f) return null; const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true); const raw = u8.subarray(s, s + f.size); return dec.decode(f.method === 0 ? raw : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); };
  const xml = (t) => new DOMParser().parseFromString(t, 'application/xml'); const text = (n) => [...n.getElementsByTagName('t')].filter((t) => t.parentNode.nodeName !== 'rPh').map((t) => t.textContent).join('');
  const ss = await read('xl/sharedStrings.xml'); const shared = ss ? [...xml(ss).getElementsByTagName('si')].map(text) : [];
  const sheet = Object.keys(files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0])[0]; if (!sheet) throw new Error('No sheet found in this file.');
  const rows = [...xml(await read(sheet)).getElementsByTagName('row')].map((r) => { const out = []; for (const c of r.getElementsByTagName('c')) { const col = [...(c.getAttribute('r') || '').replace(/\d/g, '')].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1; const t = c.getAttribute('t'); const val = c.getElementsByTagName('v')[0]?.textContent ?? ''; out[col < 0 ? out.length : col] = t === 's' ? shared[+val] ?? '' : t === 'inlineStr' ? text(c) : val; } return Array.from(out, (x) => x ?? ''); });
  return rows.filter((r) => r.some((x) => String(x).trim())).map((r) => r.map((x) => (/[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x)).join(',')).join('\n');
}
async function switchDay() {
  const ests = C.ests().length ? C.ests() : await C.api('/establishments'); const last = new Date(); last.setUTCDate(1); last.setUTCMonth(last.getUTCMonth() - 1);
  let csv = '', name = '', plan = null, mapping = null; const S = { est: C.currentEst()?._id || ests[0]?._id, period: last.toISOString().slice(0, 7) };
  C.V(`<div class="aphead"><div><h1>${H(C.t('switch'))}</h1><p class="sub">Drop the staff list from your old system. Wasl matches the columns, then proves last month’s pay comes out the same.</p></div></div><div id="sw"></div>`);
  const box = $('#sw');
  const step = (n) => `<div class="steps">${['Your file', 'Match columns', 'Check pay', 'Done'].map((s, i) => `<span class="${i < n ? 'done' : i === n ? 'on' : ''}">${s}</span>`).join('')}</div>`;
  const start = () => {
    box.innerHTML = `${step(0)}<div class="grid g2"><label class="panel dropzone" id="drop"><input type="file" id="swF" accept=".csv,.xlsx,text/csv"><div class="dc-ic">${C.icon('M12 16V4M7 9l5-5 5 5M4 20h16', 34)}</div><b>Drop your file here, or click to choose</b><small>Excel (.xlsx) or CSV from Zoho People, Bayzat, greytHR or your own sheet</small></label>
      <div class="panel"><h2>About the file</h2><div class="form"><div class="field" style="grid-column:1/-1"><label class="lbl" for="swE">Add these people to</label><select id="swE">${ests.map((e) => `<option value="${e._id}" ${e._id === S.est ? 'selected' : ''}>${H(e.name)}</option>`).join('')}</select></div><div class="field" style="grid-column:1/-1"><label class="lbl" for="swP">The pay columns are for</label><input id="swP" type="month" value="${S.period}"></div></div>
      <p class="note">Add last month’s net pay to the file and Wasl compares it person by person. Nothing is saved until the last step.</p><button class="btn sm" id="swS">Try it with a sample file</button></div></div>`;
    C.translate(box); $('#swE').onchange = (e) => (S.est = e.target.value); $('#swP').onchange = (e) => (S.period = e.target.value);
    const take = async (f) => { if (!f) return; try { name = f.name; const buf = await f.arrayBuffer(); csv = /\.xlsx$/i.test(f.name) ? await xlsxToCsv(buf) : new TextDecoder().decode(buf); if (/\.xls$/i.test(f.name)) throw new Error('Old .xls files are not supported. Save it as .xlsx or CSV.'); mapping = null; await check(); } catch (e) { C.fail(e); start(); } };
    $('#swF').onchange = (e) => take(e.target.files[0]); const dz = $('#drop'); dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); take(e.dataTransfer.files[0]); };
    $('#swS').onclick = async () => { S.period = '2026-10'; const r = await fetch('/samples/old-system-sample.csv'); take(new File([await r.blob()], 'old-system-sample.csv')); };
  };
  const body = (x) => ({ csv, establishmentId: S.est, period: S.period || undefined, ...(mapping ? { mapping } : {}), ...x });
  const check = async () => { box.innerHTML = wait(); plan = await C.api('/import/switch/plan', { method: 'POST', body: body() }); mapping = plan.mapping; match(); };
  const match = () => {
    const at = Object.fromEntries(Object.entries(mapping).map(([k, i]) => [i, k])); const label = Object.fromEntries(plan.fields.map((f) => [f.key, f.label])); const n = Object.keys(mapping).length;
    box.innerHTML = `${step(1)}<div class="panel"><div class="xsec"><h2>${n} of ${plan.headers.length} columns matched</h2><span class="xmuted">${H(name)} · ${plan.rowCount} people</span></div>${plan.missing.length ? `<p class="err">Still needed: ${plan.missing.map((k) => H(label[k])).join(', ')}</p>` : ''}
      <div class="tw"><table class="nostack"><thead><tr><th>Column in your file</th><th>First value</th><th>In Wasl this is</th></tr></thead><tbody>${plan.headers.map((h, i) => `<tr><td><b>${H(h || `Column ${i + 1}`)}</b></td><td class="xmuted">${H(plan.sample[0]?.[i] || '')}</td><td><select data-col="${i}" aria-label="What is ${H(h)}"><option value="">Leave out</option>${plan.fields.map((f) => `<option value="${f.key}" ${at[i] === f.key ? 'selected' : ''}>${H(f.label)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      <div class="xrow" style="margin-top:14px"><button class="btn" id="swB">Choose another file</button><button class="btn pri" id="swN" ${plan.missing.length ? 'disabled' : ''}>Check pay</button></div></div>`;
    C.translate(box); $('#swB').onclick = start;
    $$('[data-col]', box).forEach((s) => (s.onchange = async () => { const i = +s.dataset.col; for (const k of Object.keys(mapping)) if (mapping[k] === i || k === s.value) delete mapping[k]; if (s.value) mapping[s.value] = i; try { plan = await C.api('/import/switch/plan', { method: 'POST', body: body() }); match(); } catch (e) { C.fail(e); } }));
    $('#swN').onclick = proof;
  };
  const proof = () => {
    const p = plan.parity, off = plan.people.filter((x) => x.pay?.diffFils); const rowsBad = new Set(plan.problems.map((x) => x.row)).size;
    box.innerHTML = `${step(2)}${p ? `<div class="panel parity ${p.equal === p.compared ? 'all' : ''}"><div class="pr-n"><b class="num" id="prN">${p.equal}</b><span>of ${p.compared} people get exactly the same pay, to the fils</span></div><div class="pr-t"><div><span class="lbl">Old system</span><b class="num">AED ${aed(p.oldTotalFils, 2)}</b></div><div><span class="lbl">Wasl</span><b class="num">AED ${aed(p.waslTotalFils, 2)}</b></div><div><span class="lbl">Difference</span><b class="num ${p.waslTotalFils !== p.oldTotalFils ? 'warn' : 'ok'}">AED ${aed(p.waslTotalFils - p.oldTotalFils, 2)}</b></div></div></div>` : '<div class="panel"><p style="margin:0">Match a “Net pay last month” column to compare pay before you switch.</p></div>'}
      ${off.length ? `<div class="panel" style="margin-top:16px"><h2>Why ${off.length} differ${off.length === 1 ? 's' : ''}</h2>${off.map((x) => `<div class="row"><div class="grow"><b>${H(x.fullName)}</b><small class="xmuted" style="display:block">${H(x.pay.reason)}</small></div><span class="num">AED ${aed(x.pay.oldFils, 2)} → ${aed(x.pay.waslFils, 2)}</span></div>`).join('')}</div>` : ''}
      ${plan.problems.length ? `<div class="panel" style="margin-top:16px"><h2>${rowsBad} row${rowsBad > 1 ? 's' : ''} to fix</h2>${plan.problems.slice(0, 40).map((x) => `<div class="row"><div class="grow"><b>${H(x.name || `Row ${x.row}`)}</b><small class="xmuted" style="display:block">Row ${x.row} · ${H(plan.fields.find((f) => f.key === x.field)?.label || cap(String(x.field).replace(/_/g, ' ')))}: ${H(x.msg)}</small></div></div>`).join('')}</div>` : ''}
      <div class="xrow" style="margin-top:16px"><button class="btn" id="swB">Back</button><button class="btn pri" id="swGo" ${plan.readyCount ? '' : 'disabled'}>Add ${plan.readyCount} ${plan.readyCount === 1 ? 'person' : 'people'} to Wasl</button>${plan.problems.length ? '<span class="xmuted">Rows to fix are left out. You can bring them in later.</span>' : ''}</div>`;
    C.translate(box); $('#swB').onclick = match;
    $('#swGo').onclick = async (e) => { e.target.disabled = true; try { const r = await C.api('/import/switch/run', { method: 'POST', body: body({ skipProblems: true }) }); box.innerHTML = `${step(4)}<div class="panel deskclear"><div class="dc-ic">${C.icon('M5 12l5 5 9-11', 40)}</div><h2>${r.created} people are in Wasl</h2><p>${[r.managersLinked && `${r.managersLinked} managers linked`, r.skipped && `${r.skipped} left out`].filter(Boolean).join(' · ')}</p><button class="btn pri" data-go="emp">See employees</button></div>`; C.translate(box); wireHome(box); } catch (err) { e.target.disabled = false; C.fail(err); } };
  };
  start();
}

// ======================================================================= Every dirham explained
const LANG = [['en', 'English', 'en-GB'], ['ar', 'العربية', 'ar-SA'], ['hi', 'हिन्दी', 'hi-IN'], ['ur', 'اردو', 'ur-PK'], ['ml', 'മലയാളം', 'ml-IN'], ['tl', 'Tagalog', 'fil-PH']];
const voiceFor = (code) => (window.speechSynthesis?.getVoices() || []).find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(code.slice(0, code.indexOf('-')).toLowerCase()));
export function explainSheet(runId, employeeId) {
  const el = document.createElement('div'); el.className = 'sheet'; document.body.appendChild(el); let lang = localStorage.getItem('wasl_explang') || (C.lang() === 'ar' ? 'ar' : 'en');
  const stop = () => window.speechSynthesis?.cancel(); const close = () => { stop(); document.removeEventListener('keydown', esc); el.remove(); }; const esc = (e) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', esc);
  const paint = async () => {
    stop(); let x; try { x = await C.api(employeeId ? `/payroll/runs/${runId}/explain/${employeeId}?lang=${lang}` : `/me/payslips/${runId}/explain?lang=${lang}`); } catch (e) { close(); return C.fail(e); }
    const max = Math.max(1, ...x.lines.map((l) => Math.abs(l.amountFils))); const rtl = ['ar', 'ur'].includes(lang);
    el.innerHTML = `<div class="sheet-card panel wide xpl" role="dialog" aria-modal="true" aria-label="Payslip explained"><div class="xpl-top"><span class="lbl">${H(C.month(x.period))}</span><button class="iconbtn" data-x aria-label="Close">${C.icon('M6 6l12 12M18 6L6 18', 18)}</button></div>
      <div dir="${rtl ? 'rtl' : 'ltr'}" lang="${lang}"><div class="xpl-net num" dir="ltr">AED ${aed(x.netFils, 2)}</div><p class="xpl-h">${H(x.headline)}</p>${x.reason ? `<p class="xpl-r">${H(x.reason)}</p>` : ''}
      ${x.lines.map((l) => `<div class="xpl-l"><div class="xpl-a"><b>${H(l.name)}</b><span class="num ${l.amountFils < 0 ? 'bad' : ''}" dir="ltr">${l.amountFils < 0 ? '−' : '+'}${aed(l.amountFils, 2)}</span></div><div class="xpl-b"><i class="${l.amountFils < 0 ? 'bad' : ''}" style="width:${Math.max(2, (Math.abs(l.amountFils) / max) * 100)}%"></i></div><small>${H(l.why)}</small></div>`).join('')}</div>
      <div class="xpl-foot"><div class="seg">${LANG.map(([k, n]) => `<button data-l="${k}" class="${k === lang ? 'on' : ''}" lang="${k}">${n}</button>`).join('')}</div>${window.speechSynthesis ? '<button class="btn pri" data-say>Listen</button>' : ''}</div></div>`;
    $('[data-x]', el).onclick = close; el.onclick = (e) => { if (e.target === el) close(); };
    $$('[data-l]', el).forEach((b) => (b.onclick = () => { lang = b.dataset.l; localStorage.setItem('wasl_explang', lang); paint(); }));
    const say = $('[data-say]', el); if (say) say.onclick = () => { if (speechSynthesis.speaking) { stop(); say.textContent = 'Listen'; return; } const code = LANG.find(([k]) => k === lang); const v = voiceFor(code[2]); if (!v) return C.toast(`This device has no ${code[1]} voice. You can read it here.`); const u = new SpeechSynthesisUtterance(x.speech); u.voice = v; u.lang = v.lang; u.rate = 0.95; u.onend = () => (say.textContent = 'Listen'); say.textContent = 'Stop'; speechSynthesis.speak(u); };
  };
  window.speechSynthesis?.getVoices(); paint();
}

// ======================================================================= Ask Wasl (employees): one place, typed or spoken
const talk = [];
async function ask() {
  C.V(`<h1>${H(C.t('eask'))}</h1><p class="sub">Type or talk in English, العربية, हिन्दी, മലയാളം, اردو or Tagalog. Wasl answers from your own records and can send leave and letter requests for you.</p>
    <div class="panel chat askwasl"><div id="chatLog" class="chat-log" aria-live="polite"></div><div class="chips" id="chatChips"></div>
    <form id="chatForm" class="askbar"><button type="button" class="mic sm" id="mic" aria-label="Talk">${C.icon('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', 20)}</button><label class="sr" for="chatIn">Your question</label><input id="chatIn" autocomplete="off" placeholder="e.g. 3 days annual leave from Monday"><button class="btn pri" type="submit">Ask</button></form><small class="xmuted" id="micMsg"></small></div>`);
  const log = $('#chatLog');
  const draw = () => {
    log.innerHTML = talk.length ? talk.map((m, k) => `<div class="msg ${m.me ? 'me' : ''}"><div class="bubble">${H(m.me ? m.text : plainDates(m.text))}</div>${m.pdf || m.run || m.acts?.length ? `<div class="msg-actions">${m.run ? `<button class="btn sm pri" data-exp="${m.run}">Explain every dirham</button>` : ''}${m.pdf ? `<button class="btn sm" data-pdf="${H(m.pdf)}">Download PDF</button>` : ''}${(m.acts || []).map((a) => `<button class="btn sm" data-go="${a.go}">${H(a.label)}</button>`).join('')}</div>` : ''}</div>`).join('') : '<div class="empty">Ask about your leave, pay, documents or shifts.</div>';
    log.scrollTop = log.scrollHeight; wireHome(log); $$('[data-pdf]', log).forEach((b) => (b.onclick = () => C.openFile(b.dataset.pdf))); $$('[data-exp]', log).forEach((b) => (b.onclick = () => explainSheet(b.dataset.exp)));
  };
  const answer = async (q, first) => { // an action or a direct answer first; general questions fall back to the records assistant
    let r = first; if (!r) r = await C.api('/me/copilot', { method: 'POST', body: { text: q } });
    if (['unknown', 'policy_question', 'blocked'].includes(r.intent)) { const a = await C.api('/me/assistant', { method: 'POST', body: { message: q } }).catch(() => null); const h = ['unknown', 'policy_question'].includes(r.intent) ? await helpAnswer(q).catch(() => null) : null; if (h) return { text: h }; if (a) return { text: a.reply, acts: (a.actions || []).map((x) => ({ ...x, go: C.old(x.go) })) }; }
    return { text: r.reply, pdf: r.pdfUrl?.replace('/api', ''), run: r.explain ? r.runId : null };
  };
  const send = async (q, first) => { talk.push({ me: true, text: q }); const bot = { text: '…' }; talk.push(bot); draw(); try { Object.assign(bot, await answer(q, first)); } catch (e) { bot.text = e.message; } draw(); };
  ['How many leave days do I have left?', 'Why is my salary different this month?', 'I need a salary certificate for Emirates NBD', 'When does my visa expire?', 'Next public holiday?'].forEach((c) => { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = c; b.onclick = () => send(c); $('#chatChips').appendChild(b); });
  $('#chatForm').onsubmit = (e) => { e.preventDefault(); const q = $('#chatIn').value.trim(); if (q.length < 2) return; $('#chatIn').value = ''; send(q); };
  let rec, chunks = [];
  $('#mic').onclick = async () => {
    const mic = $('#mic'), msg = $('#micMsg'); if (rec?.state === 'recording') return rec.stop();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { msg.textContent = 'Voice does not work in this browser. Please type instead.'; return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); chunks = []; rec = new MediaRecorder(stream); rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); mic.classList.remove('rec'); msg.textContent = 'Listening to your message…'; const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const b64 = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
        try { const r = await C.api('/me/copilot/voice', { method: 'POST', body: { audio: b64, mime: (blob.type || 'audio/webm').split(';')[0] } }); msg.textContent = ''; send(r.transcript, r); } catch (err) { msg.textContent = err.message; }
      };
      rec.start(); mic.classList.add('rec'); msg.textContent = 'Listening… tap again to send.'; setTimeout(() => rec?.state === 'recording' && rec.stop(), 60000);
    } catch { msg.textContent = 'Allow the microphone to talk to Wasl.'; }
  };
  draw(); const q = C.takeQuestion(); if (q) send(q);
}

export function installHub(ctx) {
  C = ctx;
  Object.assign(ctx.views, { approvals, fines, tree: () => tree(false), etree: () => tree(true), policies: () => policies(false), epolicies: () => policies(true), leaving, switch: switchDay, eask: ask });
}
