// Wasl HRMS — professional staff shell: grouped top navigation with drop-down menus and a sliding
// active pill, a floating tool rail, breadcrumbs + live clock, a command palette and a profile menu with
// appearance controls. Ideas inspired by modern ERP dashboards; all code here is original.
import { THEMES, applyTheme } from './ext.js';
import { MARK } from './brand.js';
import { MENU, SETTINGS, EMP_MENU, PHONE, groupOf, familyOf, findPages, allPages } from './nav.js';


const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };
let S; // context

const name = (ctx, m) => ctx.t(m);
const title = (ctx, g) => (ctx.lang() === 'ar' ? g.labelAr : g.label);
/** Groups this person can use. Each family of pages shows once, as its first page they may open. */
function menuFor(ctx, withSettings) {
  const allowed = new Set(ctx.mods());
  return (ctx.isStaff() ? (withSettings ? [...MENU, SETTINGS] : MENU) : EMP_MENU).map((g) => ({ ...g, heads: g.items.map((f) => f.filter((m) => allowed.has(m))).filter((f) => f.length).map((f) => ({ id: f[0], pages: f })) })).filter((g) => g.heads.length);
}
export const settingsHead = (ctx) => SETTINGS.items[0].find((m) => ctx.mods().includes(m));
/** Tabs for pages that share one menu item. */
export function familyHtml(ctx) {
  const fam = familyOf(ctx.cur).filter((m) => ctx.mods().includes(m)); if (fam.length < 2) return '';
  return `<nav class="tabs famtabs" aria-label="${ctx.esc(name(ctx, fam[0]))}">${fam.map((m) => `<button data-fam="${m}" class="${m === ctx.cur ? 'on' : ''}" ${m === ctx.cur ? 'aria-current="page"' : ''}>${ctx.esc(name(ctx, m))}<span class="gbadge sm" data-badge="m:${m}" hidden></span></button>`).join('')}</nav>`;
}

/** Top navigation markup. Only groups with at least one module the user may open are shown. */
export function navHtml(ctx) {
  S = ctx; const cg = groupOf(ctx.cur)?.key;
  return `<nav class="gnav" id="gnav" aria-label="Main"><span class="gpill" aria-hidden="true"></span>${menuFor(ctx).map((g) => {
    const single = g.heads.length === 1; const on = g.key === cg;
    return `<div class="gitem" data-g="${g.key}"><button class="gbtn ${on ? 'on' : ''}" ${on ? 'aria-current="true"' : ''} ${single ? `data-m="${g.heads[0].id}"` : `data-open="${g.key}" aria-haspopup="true" aria-expanded="false"`}>${ctx.esc(title(ctx, g))}<span class="gbadge" data-badge="${g.key}" hidden></span>${single ? '' : '<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'}</button>
      ${single ? '' : `<div class="gmenu" role="menu" hidden>${g.heads.map(({ id, pages }) => `<button role="menuitem" class="gmi ${pages.includes(ctx.cur) ? 'on' : ''}" data-m="${id}"><span class="gmi-ic">${ctx.icon(ctx.ICONS[id], 18)}</span><span><b>${ctx.esc(name(ctx, id))}</b><small>${ctx.esc(allPages[id].d)}</small></span><span class="gbadge sm" data-badge="m:${id}" hidden></span></button>`).join('')}</div>`}</div>`;
  }).join('')}</nav>`;
}

// ---------------------------------------------------------------- phones & tablets: grouped drawer + bottom tab bar
/** Slide-out drawer used below 961px for HR and employees: every module, grouped like the desktop menus. */
export function drawerHtml(ctx) {
  const ar = ctx.lang() === 'ar'; const groups = menuFor(ctx, true);
  const tool = (id, label, d) => `<button class="sn-tool" id="${id}" type="button">${ctx.icon(d, 18)}<span>${label}</span></button>`;
  const dark = document.documentElement.dataset.mode === 'dark';
  return `<aside class="sidenav" id="sidenav" aria-label="Main" role="dialog" aria-modal="true">
    <div class="sn-head">${MARK}<div><b>Wasl</b><small>${ctx.isStaff() ? ctx.esc(ctx.estName() || 'HR workspace') : 'Employee app'}</small></div><button class="iconbtn sn-close" id="snClose" aria-label="Close menu">${ctx.icon('M6 6l12 12M18 6L6 18', 18)}</button></div>
    <div class="sn-who"><span class="av">${ctx.esc(ctx.ini(ctx.me().name))}</span><div style="min-width:0"><b>${ctx.esc(ctx.me().name)}</b><small>${ctx.esc(ctx.isStaff() ? ctx.me().roles.map((r) => r.replace('_', ' ')).join(', ') : 'Employee')}</small></div></div>
    <div class="sn-tools">
      ${tool('dSearch', 'Search', 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4')}
      ${ctx.isStaff() ? tool('dAdd', 'Create', 'M12 5v14M5 12h14') : tool('dTag', 'ID card', 'M4 6h16v12H4zM8 10h3M8 14h5M15 10h2v4h-2z')}
      ${tool('dMode', dark ? 'Light' : 'Dark', dark ? 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M2 12h2M20 12h2' : 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z')}
      ${tool('dLang', ar ? 'English' : 'عربي', 'M4 5h8M8 3v2M5 13c2-2 4-5 5-8M7 9c1 2 3 4 5 5M13 21l4-9 4 9M14.5 18h5')}
    </div>
    <nav class="sn-nav">${groups.map((g) => `<div class="sn-group"><div class="sn-gl">${ctx.esc(title(ctx, g))}<span class="gbadge" data-badge="${g.key}" hidden></span></div>${g.heads.map(({ id, pages }) => `<button class="nav ${pages.includes(ctx.cur) ? 'on' : ''}" data-m="${id}" ${pages.includes(ctx.cur) ? 'aria-current="page"' : ''}><span class="nav-ic">${ctx.icon(ctx.ICONS[id], 19)}</span><span class="nav-t"><b>${ctx.esc(name(ctx, id))}</b><small>${ctx.esc(allPages[id].d)}</small></span><span class="gbadge sm" data-badge="m:${id}" hidden></span></button>`).join('')}</div>`).join('')}</nav>
    <div class="sn-foot"><button class="btn" id="so2" style="width:100%">${ctx.t('signout')}</button><div class="powered"><span>POWERED BY</span><img src="devx-logo-dark.png" alt="DevX Technologies"></div></div>
  </aside><div class="scrim" id="scrim" hidden></div>`;
}

/** Bottom tab bar on phones: four primary destinations plus "Menu" that opens the full drawer. */
export function tabbarHtml(ctx) {
  const set = new Set(ctx.mods()); const staff = ctx.isStaff();
  const prim = PHONE[staff ? 'staff' : 'emp'].filter((m) => set.has(m)).slice(0, 4); const here = (m) => familyOf(m).includes(ctx.cur); const inPrim = prim.some(here);
  const label = (m) => (m === 'eclock' ? (ctx.lang() === 'ar' ? 'الحضور' : 'Clock in') : m === 'epay' ? (ctx.lang() === 'ar' ? 'راتبي' : 'Pay') : m === 'emp' ? (ctx.lang() === 'ar' ? 'الموظفون' : 'People') : m === 'community' ? (ctx.lang() === 'ar' ? 'المجتمع' : 'Community') : name(ctx, m));
  return `<nav class="tabbar ${staff ? '' : 'emp'}" id="tabbar" aria-label="Quick navigation">${prim.map((m) => `<button class="tb ${here(m) ? 'on' : ''} ${m === 'eclock' ? 'mid' : ''}" data-m="${m}" ${here(m) ? 'aria-current="page"' : ''}>${ctx.icon(ctx.ICONS[m], 22)}<span>${ctx.esc(label(m))}</span><span class="gbadge sm" data-badge="m:${m}" hidden></span></button>`).join('')}
    <button class="tb ${inPrim ? '' : 'on'}" id="tbMenu" aria-controls="sidenav" aria-expanded="false">${ctx.icon('M4 7h16M4 12h16M4 17h10', 22)}<span>${ctx.lang() === 'ar' ? 'المزيد' : 'More'}</span></button></nav>`;
}

/** Drawer open/close, focus handling and the quick tools inside it. */
function wireDrawer(ctx) {
  const $ = (id) => document.getElementById(id);
  const sn = $('sidenav'), scrim = $('scrim'); if (!sn) return;
  const triggers = [$('menuBtn'), $('tbMenu')].filter(Boolean);
  let opener = null;
  const setOpen = (o) => {
    document.body.classList.toggle('navopen', o); scrim.hidden = !o; triggers.forEach((t) => t.setAttribute('aria-expanded', String(o)));
    if (o) { opener = document.activeElement; const on = sn.querySelector('.nav.on'); on?.scrollIntoView({ block: 'center' }); (on || sn.querySelector('.nav'))?.focus({ preventScroll: true }); } else opener?.focus?.({ preventScroll: true });
  };
  triggers.forEach((t) => (t.onclick = (e) => { e.stopPropagation(); setOpen(!document.body.classList.contains('navopen')); }));
  $('snClose').onclick = () => setOpen(false); scrim.onclick = () => setOpen(false);
  sn.onkeydown = (ev) => {
    if (ev.key === 'Escape') setOpen(false);
    if (ev.key === 'Tab') { const f = [...sn.querySelectorAll('button')].filter((b) => b.offsetParent); const a = f[0], z = f.at(-1); if (ev.shiftKey && document.activeElement === a) { z.focus(); ev.preventDefault(); } else if (!ev.shiftKey && document.activeElement === z) { a.focus(); ev.preventDefault(); } }
  };
  sn.querySelectorAll('.nav[data-m]').forEach((b) => (b.onclick = () => { document.body.classList.remove('navopen'); ctx.go(b.dataset.m); }));
  // swipe the drawer closed
  let x0 = null; sn.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  sn.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; const rtl = document.documentElement.dir === 'rtl'; if ((rtl ? dx : -dx) > 70) setOpen(false); x0 = null; }, { passive: true });
  if ($('dSearch')) $('dSearch').onclick = () => { setOpen(false); palette(ctx, 'search'); };
  if ($('dAdd')) $('dAdd').onclick = () => { setOpen(false); palette(ctx, 'add'); };
  if ($('dTag')) $('dTag').onclick = () => { setOpen(false); ctx.go('etag'); };
  if ($('dMode')) $('dMode').onclick = () => { const dark = document.documentElement.dataset.mode === 'dark'; store.set('wasl_mode', dark ? 'light' : 'dark'); applyTheme(); syncThemeUi(ctx); const d2 = !dark; $('dMode').innerHTML = `${ctx.icon(d2 ? 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M2 12h2M20 12h2' : 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', 18)}<span>${d2 ? 'Light' : 'Dark'}</span>`; };
  if ($('dLang')) $('dLang').onclick = () => { document.body.classList.remove('navopen'); ctx.toggleLang(); };
  document.body.classList.remove('navopen');
}

// ---------------------------------------------------------------- sliding pill (edges move at different speeds)
const ease = { out: (t) => 1 - (1 - t) ** 3, inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2) };
const pillState = { l: 0, r: 0, t: 0, b: 0, ready: false, raf: 0 };
function placePill(animate) {
  const nav = document.getElementById('gnav'); const pill = nav?.querySelector('.gpill'); const target = nav?.querySelector('.gbtn.on');
  if (!pill) return;
  if (!target) { pill.style.opacity = '0'; return; }
  pill.style.opacity = '1';
  const W = nav.clientWidth, H = nav.clientHeight;
  const nr = nav.getBoundingClientRect(), tr = target.getBoundingClientRect(); const bl = nav.clientLeft, bt = nav.clientTop; // measure against the nav, not the item wrapper
  const x = tr.left - nr.left - bl + nav.scrollLeft, y = tr.top - nr.top - bt;
  const to = { l: x, t: y, r: W - (x + tr.width), b: H - (y + tr.height) };
  const draw = (s) => { pill.style.clipPath = `inset(${s.t}px ${s.r}px ${s.b}px ${s.l}px round 999px)`; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!animate || !pillState.ready || reduce) { if (!animate && pillState.raf) return; Object.assign(pillState, to, { ready: true }); draw(pillState); return; }
  const from = { ...pillState }; const fwd = to.l > from.l; const [lead, trail] = fwd ? ['r', 'l'] : ['l', 'r'];
  const t0 = performance.now(); cancelAnimationFrame(pillState.raf);
  const step = (now) => {
    const a = Math.min(1, (now - t0) / 360), b = Math.min(1, (now - t0) / 550);
    pillState[lead] = from[lead] + (to[lead] - from[lead]) * ease.out(a); // leading edge goes first and faster
    pillState[trail] = from[trail] + (to[trail] - from[trail]) * ease.inOut(b); // trailing edge follows
    pillState.t = to.t; pillState.b = to.b; draw(pillState);
    if (b < 1) pillState.raf = requestAnimationFrame(step); else { pillState.raf = 0; placePill(false); }
  };
  pillState.raf = requestAnimationFrame(step);
}

// ---------------------------------------------------------------- rail, page head, menus, palette
export function railHtml(ctx) {
  const dark = document.documentElement.dataset.mode === 'dark';
  const b = (id, label, d, i) => `<button class="rbtn" id="${id}" data-label="${label}" aria-label="${label}" style="--i:${i}">${ctx.icon(d, 21)}</button>`;
  return `<aside class="rail" id="rail" aria-label="Tools"><span class="rhl" aria-hidden="true"></span>
    ${b('rSearch', 'Search  ·  Ctrl K', 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', 0)}
    ${b('rAdd', 'Quick create  ·  N', 'M12 5v14M5 12h14', 1)}
    ${b('rTheme', 'Colours & appearance', 'M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.5-1.1-.3-.3-.5-.7-.5-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3zM7.5 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM10.5 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM15 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2z', 2)}
    ${b('rMode', dark ? 'Light mode  ·  Shift D' : 'Dark mode  ·  Shift D', dark ? 'M12 4V2M12 22v-2M4.9 4.9L3.5 3.5M20.5 20.5l-1.4-1.4M4 12H2M22 12h-2M4.9 19.1l-1.4 1.4M20.5 3.5l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z' : 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', 3)}
    <i class="rsep"></i>
    ${b('rHelp', 'Shortcuts & help', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16v.01M12 13a2.5 2.5 0 1 0-2.5-2.5', 4)}
    ${b('rSet', ctx.isStaff() ? 'Settings' : 'My ID card', ctx.isStaff() ? 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4' : 'M4 6h16v12H4zM8 10h3M8 14h5M15 10h2v4h-2z', 5)}
    <div class="rpop panel" id="rPop" hidden></div></aside>`;
}
function themePanel(ctx) {
  const t = store.get('wasl_theme', 'classic'), m = store.get('wasl_mode', 'light');
  return `<h4>Colour theme</h4><div class="rsw">${THEMES.map(([k, l, p, a]) => `<button class="rsw-b ${k === t ? 'on' : ''}" data-theme="${k}" aria-pressed="${k === t}"><i style="background:linear-gradient(135deg,${p} 55%,${a} 55%)"></i><span>${l}</span></button>`).join('')}</div>
    <h4>Appearance</h4><div class="seg rseg" role="group" aria-label="Appearance">${[['light', 'Light'], ['dark', 'Dark'], ['auto', 'System']].map(([k, l]) => `<button data-mode="${k}" class="${k === m ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
export function pageHeadHtml(ctx) {
  const g = groupOf(ctx.cur); const est = ctx.isStaff() ? ctx.estName() || 'Wasl' : 'Wasl';
  const lbl = g ? title(ctx, g) : '';
  return `<div class="phead"><nav class="crumbs" aria-label="Breadcrumb"><span id="crumbEst">${ctx.esc(est)}</span>${g && lbl !== name(ctx, ctx.cur) ? `<i>›</i><span>${ctx.esc(lbl)}</span>` : ''}<i>›</i><b>${ctx.esc(name(ctx, ctx.cur))}</b></nav>
    <div class="livepill" id="livePill"><span class="ldot"></span><b id="liveClock">--:--</b><span class="lsep"></span><span id="liveTxt" class="xmuted">Gulf Standard Time</span><span class="lbar"><i id="liveBar" style="width:0"></i></span></div></div>`;
}
export function profileMenuHtml(ctx) {
  const t = store.get('wasl_theme', 'classic'), m = store.get('wasl_mode', 'light');
  const it = (id, label, d, extra = '') => `<button class="pmi" ${id} role="menuitem">${ctx.icon(d, 16)}<span>${label}</span>${extra}</button>`;
  const check = '<svg class="ck" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12l5 5 9-10"/></svg>';
  return `<div class="pm-head"><span class="av">${ctx.esc(ctx.ini(ctx.me().name))}</span><div><b>${ctx.esc(ctx.me().name)}</b><small>${ctx.esc(ctx.me().email || '')}</small></div></div>
    ${ctx.isStaff() ? (settingsHead(ctx) ? it(`data-go="${settingsHead(ctx)}"`, 'Settings', 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4') : '') : it('data-go="etag"', 'My ID card', 'M4 6h16v12H4zM8 10h3M8 14h5M15 10h2v4h-2z')}
    ${ctx.isStaff() ? '' : it('data-pm="face"', 'Face ID', 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1M15 9v1M12 9v4h-1M9.5 16a4 4 0 0 0 5 0')}
    ${ctx.isStaff() ? '' : it('data-go="eclock"', 'Attendance', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2')}
    ${it('data-pm="phone"', 'Wasl on your phone', 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2')}
    ${it('data-pm="keys"', 'Keyboard shortcuts', 'M4 6h16v12H4zM8 10h.01M12 10h.01M16 10h.01M8 14h8')}
    <i class="pm-sep"></i>
    ${[['light', 'Light', 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M2 12h2M20 12h2'], ['dark', 'Dark', 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'], ['auto', 'Match system', 'M7 3h10v18H7zM11 18h2']].map(([k, l, d]) => it(`data-mode="${k}"`, l, d, k === m ? check : '')).join('')}
    <div class="pm-sw">${THEMES.map(([k, l, p, a]) => `<button class="pm-dot ${k === t ? 'on' : ''}" data-theme="${k}" title="${l}" aria-label="${l} colours" style="background:${p};--sw-acc:${a}"></button>`).join('')}</div>
    <i class="pm-sep"></i>
    ${it('data-pm="lang"', ctx.t('lang'), 'M4 5h8M8 3v2M5 13c2-2 4-5 5-8M7 9c1 2 3 4 5 5M13 21l4-9 4 9M14.5 18h5')}
    ${it('data-pm="out" class="pmi danger"', ctx.t('signout'), 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11')}`;
}

const ACTIONS = [
  ['New announcement', 'community', 'waslNewPost', 'post, news, broadcast, tell everyone', 'HR only'], ['Ask people to sign something', 'acks', 'waslNewForm', 'acknowledgement, signature, consent, policy', 'HR only'], ['Message someone', 'chat', 'waslNewChat', 'chat, dm, talk, text', 'HMPCE'], ['Ask a question', 'help', 'waslAsk', 'help, ticket, support, it problem', 'HMPCE'], ['Start a course', 'training', 'waslNewCourse', 'new training, lms, quiz, certificate', 'HR only'], ['Choose a stand-in', 'aprules', 'waslStandIn', 'delegate, out of office, cover for me', 'HMPC'], ['Plan a business trip', 'trips', 'waslNewTrip', 'travel request, flight, advance', 'HMPCE'], ['Someone is joining', 'joining', 'waslJoin', 'onboarding, new joiner checklist', 'HR only'],
  ['New employee', 'emp', 'waslNewEmployee', 'add staff, hire, create employee', 'H'], ['Clear my desk', 'approvals', 'waslDesk', 'approve all, inbox', 'HMPC'], ['Calculate payroll', 'pay', '', 'run payroll, compute, salary', 'HP'], ['Someone is leaving', 'leaving', '', 'resignation, offboarding, termination', 'H'], ['Upload a document', 'docs', 'waslUpload', 'visa copy, passport scan', 'H'],
  ['New loan or fine', 'loans', '', 'salary advance', 'HP'], ['Move staff from another system', 'switch', '', 'import, zoho, excel, csv', 'H'], ['Open the Face ID tablet link', 'facecfg', '', 'kiosk, look and verify', 'H'], ['Plan a hire with AI', 'aihire', '', 'hiring agent', 'H'], ['Plan the shifts', 'shifts', '', 'roster, rota', 'HM'], ['Export a report', 'rep', '', 'csv, excel', 'HMPC'],
  ['Clock in', 'eclock', '', 'check-in, punch', 'E'], ['Ask for leave', 'eleave', '', 'sick, vacation, time off, holiday', 'E'], ['New expense claim', 'eclaims', '', 'receipt, reimbursement', 'E'], ['Ask for a letter', 'ereq', '', 'salary certificate, noc', 'E'], ['See why my pay changed', 'epay', 'waslExplainLast', 'salary less, payslip, explain', 'E'], ['Fix a missed clock-in', 'efix', '', 'regularization, forgot, correction', 'E'], ['Thank a colleague', 'ethanks', '', 'kudos', 'E'],
];
const TRY = ['Hire Omar Al-Maktoum as Senior Engineer, AED 22,000, start 1 Feb', 'Ahmed Khan wants 3 days annual leave from 26 Jan', 'Salary certificate for Priya Menon addressed to Emirates NBD'];
/** What a person can put under Quick actions: things to do first, then pages. */
export function quickList() {
  const can = new Set(S.mods()); const acts = ACTIONS.filter(([, m, , , who]) => can.has(m) && (who !== 'HR only' || S.has('hr_admin'))).map(([l, m, fn, also]) => ({ id: `a:${m}${fn ? `.${fn}` : ''}`, l, m, fn, also }));
  return [...acts, ...[...can].filter((m) => !['dash', 'ehome'].includes(m)).map((m) => ({ id: `p:${m}`, l: name(S, m), m, also: `${allPages[m].en} ${allPages[m].ar} ${allPages[m].also}` }))];
}
export function runQuick(x) { if (x.fn === 'waslDesk') sessionStorage.setItem('wasl_desk', '1'); S.go(x.m); if (x.fn) later(x.fn); }
const later = (fn, tries = 12) => setTimeout(() => { if (window[fn]?.() === false && tries) later(fn, tries - 1); }, 300); // waits for the page to finish loading
/** One box for everything: people, pages, actions, other systems' words, and plain requests for Wasl to carry out. */
export function palette(ctx, mode = 'search', preset = '') {
  document.querySelector('.cpal-wrap')?.remove();
  const allowed = ctx.mods(); const can = new Set(allowed); const staff = ctx.isStaff();
  const actions = ACTIONS.filter(([, m, , , who]) => can.has(m) && (who !== 'HR only' || ctx.has('hr_admin'))).map(([l, m, fn, also]) => ({ kind: 'act', l, m, fn, also, d: name(ctx, m) }));
  let people = []; if (staff && mode === 'search') ctx.api('/employees').then((l) => { people = l; paint(); }).catch(() => {});
  const el = document.createElement('div'); el.className = 'sheet cpal-wrap';
  el.innerHTML = `<div class="cpal panel" role="dialog" aria-modal="true" aria-label="${mode === 'add' ? 'Create' : 'Search'}"><div class="cpal-in">${ctx.icon(mode === 'add' ? 'M12 5v14M5 12h14' : 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', 18)}<input id="cpQ" role="combobox" aria-expanded="true" aria-controls="cpL" placeholder="${mode === 'add' ? 'What do you want to do?' : 'Find a person or page, or tell Wasl what to do'}" autocomplete="off"><kbd>Esc</kbd></div><div class="cpal-list" id="cpL" role="listbox"></div></div>`;
  document.body.appendChild(el);
  let sel = 0, rows = []; const q = el.querySelector('#cpQ'); const list = el.querySelector('#cpL'); q.value = preset;
  const close = () => { el.remove(); };
  const find = () => {
    const raw = q.value.trim(), s = raw.toLowerCase(); if (mode === 'add') return actions.filter((a) => !s || `${a.l} ${a.d} ${a.also}`.toLowerCase().includes(s));
    if (!s) return [...actions.slice(0, 5), ...(staff && can.has('emp') ? TRY.map((l) => ({ kind: 'ask', l, text: l, d: 'Wasl shows a plan first. Nothing happens until you approve.' })) : [])];
    const who = s.length > 1 ? people.filter((e) => [e.fullName, e.fullNameAr, e.employeeNo, e.email].some((x) => String(x || '').toLowerCase().includes(s))).slice(0, 5).map((e) => ({ kind: 'person', l: e.fullName, id: e._id, d: [e.jobTitle, e.department, e.employeeNo].filter(Boolean).join(' · ') })) : [];
    const pages = findPages(raw, allowed).slice(0, 6).map((x) => ({ kind: 'page', l: name(ctx, x.id), m: x.id, d: x.via ? `Also called “${x.via}”` : allPages[x.id].d }));
    const acts = actions.filter((a) => a.l.toLowerCase().includes(s) || a.also.split(', ').some((w) => w.startsWith(s) || (s.length > 3 && w.includes(s)))).slice(0, 4);
    const ask = raw.length > 2 ? [{ kind: 'ask', l: `Ask Wasl: “${raw}”`, text: raw, d: staff ? 'Wasl shows a plan first. Nothing happens until you approve.' : 'Answers from your own records' }] : [];
    const sentence = raw.split(/\s+/).length > 3; return sentence ? [...ask, ...who, ...pages, ...acts] : [...who, ...pages, ...acts, ...ask];
  };
  const run = (x) => { close(); if (x.kind === 'person') return ctx.openEmployee(x.id); if (x.kind === 'ask') return ctx.ask(x.text); if (x.fn === 'waslDesk') sessionStorage.setItem('wasl_desk', '1'); ctx.go(x.m); if (x.fn) later(x.fn); };
  function paint() {
    rows = find(); sel = Math.min(sel, Math.max(0, rows.length - 1));
    list.innerHTML = rows.map((x, i) => `<button class="cpal-row ${i === sel ? 'on' : ''}" role="option" aria-selected="${i === sel}" data-i="${i}">${x.kind === 'person' ? `<span class="av">${ctx.esc(ctx.ini(x.l))}</span>` : `<span class="cp-ic">${ctx.icon(x.kind === 'ask' ? allPages.eask.icon : x.kind === 'act' ? 'M5 12h14M13 6l6 6-6 6' : ctx.ICONS[x.m], 17)}</span>`}<span><b>${ctx.esc(x.l)}</b><small>${ctx.esc(x.d)}</small></span></button>`).join('') || '<div class="empty">Nothing found. Try another word.</div>';
    ctx.translate(list); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }
  list.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) run(rows[+b.dataset.i]); };
  q.oninput = () => { sel = 0; paint(); };
  q.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, rows.length - 1); paint(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); paint(); e.preventDefault(); } else if (e.key === 'Enter' && rows[sel]) { e.preventDefault(); run(rows[sel]); } else if (e.key === 'Escape') close();
  };
  el.onclick = (e) => { if (e.target === el) close(); };
  paint(); ctx.translate(el); q.focus();
}
function shortcuts(ctx) {
  ctx.sheetForm('Keyboard shortcuts', `<dl class="kv">${[['Ctrl / ⌘ + K or /', 'Search, or tell Wasl what to do'], ['N', 'Create something new'], ['G then H', 'Go to Home'], ['G then C', 'Go to Chat'], ...(ctx.isStaff() ? [['G then A', 'Go to Approvals'], ['G then P', 'Go to Payroll'], ['G then E', 'Go to Employees'], ['A / R / →', 'Approve, reject or skip while clearing your desk']] : [['G then L', 'Go to Leave'], ['G then P', 'Go to Payslips']]), ['Shift + D', 'Toggle light / dark'], ['Esc', 'Close menus and dialogs']].map(([k, v]) => `<div><dt><kbd>${k}</kbd></dt><dd>${v}</dd></div>`).join('')}</dl>`, async () => {}, 'Close');
}

// ---------------------------------------------------------------- wiring
let keysBound = false, clockTimer = 0;
export function wireShell(ctx) {
  S = ctx;
  wireDrawer(ctx);
  const nav = document.getElementById('gnav');
  const closeMenus = () => nav?.querySelectorAll('.gmenu').forEach((m) => { m.hidden = true; delete m.dataset.pinned; m.previousElementSibling.setAttribute('aria-expanded', 'false'); });
  if (nav) {
    nav.addEventListener('click', (e) => {
      const go = e.target.closest('[data-m]'); if (go) { closeMenus(); ctx.go(go.dataset.m); return; }
      const op = e.target.closest('[data-open]'); if (!op) return;
      e.stopPropagation(); const menu = op.nextElementSibling; const close = menu.dataset.pinned === '1'; closeMenus(); // hovering only previews; the first click keeps it open
      if (!close) { menu.hidden = false; menu.dataset.pinned = '1'; op.setAttribute('aria-expanded', 'true'); if (e.detail === 0) menu.querySelector('.gmi')?.focus({ preventScroll: true }); }
    });
    nav.addEventListener('keydown', (e) => {
      const items = [...(e.target.closest('.gmenu')?.querySelectorAll('.gmi') || [])]; const i = items.indexOf(e.target);
      if (e.key === 'ArrowDown' && items.length) { items[(i + 1) % items.length].focus(); e.preventDefault(); }
      if (e.key === 'ArrowUp' && items.length) { items[(i - 1 + items.length) % items.length].focus(); e.preventDefault(); }
      if (e.key === 'Escape') { const btn = e.target.closest('.gitem')?.querySelector('.gbtn'); closeMenus(); btn?.focus(); }
    });
    // hover-open on desktop pointers
    nav.querySelectorAll('.gitem').forEach((it) => {
      let tmo; const btn = it.querySelector('[data-open]'); if (!btn) return;
      it.onmouseenter = () => { if (!matchMedia('(hover:hover)').matches) return; clearTimeout(tmo); if (!it.querySelector('.gmenu').hidden) return; closeMenus(); it.querySelector('.gmenu').hidden = false; btn.setAttribute('aria-expanded', 'true'); };
      it.onmouseleave = () => { if (it.querySelector('.gmenu').dataset.pinned) return; tmo = setTimeout(() => { it.querySelector('.gmenu').hidden = true; btn.setAttribute('aria-expanded', 'false'); }, 160); };
    });
    document.addEventListener('click', closeMenus);
    requestAnimationFrame(() => placePill(true));
    // badges and web fonts change button widths after the first paint: keep the pill glued to the active item
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (!document.body.contains(nav)) return ro.disconnect(); placePill(false); }); nav.querySelectorAll('.gbtn').forEach((x) => ro.observe(x)); }
    document.fonts?.ready.then(() => placePill(false));
    if (!window.__pillResize) { window.__pillResize = true; addEventListener('resize', () => placePill(false)); }
  }
  document.querySelectorAll('[data-fam]').forEach((b) => (b.onclick = () => ctx.go(b.dataset.fam)));
  // rail
  const $ = (id) => document.getElementById(id);
  if ($('rSearch')) {
    $('rSearch').onclick = () => palette(ctx, 'search'); $('rAdd').onclick = () => palette(ctx, 'add');
    $('rMode').onclick = () => { const dark = document.documentElement.dataset.mode === 'dark'; store.set('wasl_mode', dark ? 'light' : 'dark'); applyTheme(); syncThemeUi(ctx); };
    $('rHelp').onclick = () => shortcuts(ctx); $('rSet').onclick = () => ctx.go(ctx.isStaff() ? settingsHead(ctx) || 'dash' : 'etag'); if (ctx.isStaff() && !settingsHead(ctx)) $('rSet').hidden = true;
    const pop = $('rPop'); const paintPop = () => { pop.innerHTML = themePanel(ctx); };
    $('rTheme').onclick = (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; if (!pop.hidden) paintPop(); };
    pop.onclick = (e) => {
      e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.theme) store.set('wasl_theme', b.dataset.theme);
      if (b.dataset.mode) store.set('wasl_mode', b.dataset.mode);
      applyTheme(); paintPop(); syncThemeUi(ctx);
    };
    document.addEventListener('click', () => { if (pop) pop.hidden = true; });
    const rail = $('rail'); const hl = rail.querySelector('.rhl');
    rail.querySelectorAll('.rbtn').forEach((x) => { x.onmouseenter = () => { hl.style.transform = `translateY(${x.offsetTop}px)`; hl.style.opacity = '1'; }; x.onfocus = x.onmouseenter; });
    rail.onmouseleave = () => { hl.style.opacity = '0'; };
  }
  // profile menu
  const pm = $('whoMenu');
  if (pm) {
    pm.onclick = (e) => {
      e.stopPropagation();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.go) { pm.hidden = true; ctx.go(b.dataset.go); }
      if (b.dataset.mode) { store.set('wasl_mode', b.dataset.mode); applyTheme(); pm.innerHTML = profileMenuHtml(ctx); syncThemeUi(ctx); }
      if (b.dataset.theme) { store.set('wasl_theme', b.dataset.theme); applyTheme(); pm.innerHTML = profileMenuHtml(ctx); syncThemeUi(ctx); }
      if (b.dataset.pm === 'phone') { pm.hidden = true; window.waslPhone?.(); }
      if (b.dataset.pm === 'keys') { pm.hidden = true; shortcuts(ctx); }
      if (b.dataset.pm === 'face') { pm.hidden = true; window.waslFace?.enroll().then((ok) => ok && ctx.toast('Face ID saved')); }
      if (b.dataset.pm === 'lang') ctx.toggleLang();
      if (b.dataset.pm === 'out') ctx.signOut();
    };
  }
  // live clock pill (Dubai time + who is on shift today)
  clearInterval(clockTimer);
  const tick = () => { const c = $('liveClock'); if (!c) return clearInterval(clockTimer); c.textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }); };
  tick(); clockTimer = setInterval(tick, 15000);
  if (ctx.has('hr_admin', 'manager', 'payroll_maker')) ctx.api('/attendance').then((d) => {
    const c = d?.counts; if (!c?.total || !$('liveTxt')) return;
    const on = c.in + c.out; const ok = Math.max(0, on - c.late);
    $('liveTxt').innerHTML = `<b style="color:var(--ink)">${on} of ${c.total} at work</b><small>${ok} on time · ${c.late} late · ${c.leave} on leave</small>`;
    $('liveBar').style.width = `${Math.round((on / c.total) * 100)}%`;
  }).catch(() => {});
  const mine = () => ctx.api('/me/attendance/today', { fresh: true }).then((d) => {
    const r = d?.record; if (!$('liveTxt')) return;
    const fmt = (x) => new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
    const first = r?.sessions?.[0]?.clockIn?.at || r?.clockIn?.at;
    $('liveTxt').innerHTML = first ? `<b style="color:var(--ink)">${r.open ? 'On shift' : 'Shift complete'}</b><small>In at ${fmt(first)}${r.lateMinutes ? ` · ${r.lateMinutes} min late` : ' · on time'}</small>` : '<b style="color:var(--ink)">Not clocked in</b><small>Tap Clock in to start</small>';
    const worked = r?.minutesWorked || 0; $('liveBar').style.width = `${Math.min(100, Math.round((worked / 480) * 100))}%`;
  }).catch(() => {});
  window.waslRefreshLive = ctx.isStaff() ? null : mine; if (!ctx.isStaff()) mine();
  loadBadges(ctx);
  // keyboard shortcuts
  if (!keysBound) {
    keysBound = true; let gPrefix = 0;
    document.addEventListener('keydown', (e) => {
      if (!S) return;
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(S, 'search'); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.sheet,.desk')) return;
      if (e.key === '/' && !(S.cur === 'emp' && document.getElementById('empQ'))) { e.preventDefault(); palette(S, 'search'); }
      else if (e.key === 'n') { e.preventDefault(); palette(S, 'add'); }
      else if (e.key === 'D' && e.shiftKey) document.getElementById('rMode')?.click();
      else if (e.key === 'g') gPrefix = Date.now();
      else if (Date.now() - gPrefix < 900) { const m = (S.isStaff() ? { p: 'pay', e: 'emp', h: 'dash', d: 'dash', l: 'leave', a: 'approvals', t: 'attendance', c: 'chat' } : { p: 'epay', h: 'ehome', d: 'ehome', l: 'eleave', a: 'eclock', c: 'chat' })[e.key]; if (m && S.mods().includes(m)) S.go(m); gPrefix = 0; }
    });
  }
}

export async function loadBadges(ctx) {
  const set = (key, n) => document.querySelectorAll(`[data-badge="${key}"]`).forEach((b) => { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; });
  const safe = (p) => ctx.api(p, { fresh: true }).catch(() => null);
  if (!ctx.isStaff()) {
    const [sv, rv, pl] = await Promise.all([safe('/me/surveys'), safe('/me/reviews'), safe('/me/policies')]); const count = (a, f) => (Array.isArray(a) ? a.filter(f).length : 0);
    const s1 = count(sv, (x) => !x.answered), f1 = count(rv, (x) => !x.submitted), p1 = count(pl, (x) => x.mustConfirm && !x.confirmedAt);
    window.waslPulse?.(); set('m:esurveys', s1); set('m:efeed', f1); set('growth', s1 + f1); set('m:epolicies', p1); set('req', p1); return;
  }
  window.waslPulse?.(); const a = await safe('/approvals?count=1'); set('approvals', a?.total || 0); set('m:approvals', a?.total || 0);
}

/** After a theme change: swap the rail's mode icon/label and repaint canvas-based visuals (no page reload needed). */
function syncThemeUi(ctx) {
  const dark = document.documentElement.dataset.mode === 'dark'; const b = document.getElementById('rMode');
  if (b) { b.innerHTML = ctx.icon(dark ? 'M12 4V2M12 22v-2M4.9 4.9L3.5 3.5M20.5 20.5l-1.4-1.4M4 12H2M22 12h-2M4.9 19.1l-1.4 1.4M20.5 3.5l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z' : 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', 21); const l = dark ? 'Light mode  ·  Shift D' : 'Dark mode  ·  Shift D'; b.dataset.label = l; b.setAttribute('aria-label', l); }
  requestAnimationFrame(() => placePill(false));
}
