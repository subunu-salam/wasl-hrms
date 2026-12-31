// Mentions, forms at sign-in, Home settings, payslip messages and the yearly report against a real MongoDB.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const URI = process.env.MONGO_URI_TEST ? process.env.MONGO_URI_TEST.replace(/\/([^/?]+)(\?|$)/, '/$1_home$2') : null;
const skip = !URI && 'MONGO_URI_TEST not set';
let server, base, mongoose, M, X, tenant, ctx, ids = {}, users = {}; const tokens = {};
async function call(as, path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[as]}` }, body: body ? JSON.stringify(body) : undefined }); const type = res.headers.get('content-type') || '';
  return { status: res.status, type, body: type.includes('json') ? await res.json().catch(() => ({})) : Buffer.from(await res.arrayBuffer()) };
}
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.body).slice(0, 300)); return r.body; };
const inside = (fn) => ctx.runWithTenant({ tenantId: tenant }, fn);
const year = Number(new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 4));
before(async () => {
  if (skip) return;
  Object.assign(process.env, { MONGO_URI: URI, JWT_SECRET: 'test-secret', JOBS_ENABLED: 'false', FIELD_ENCRYPTION_KEY: 'c'.repeat(64), STORAGE_DIR: '/tmp/wasl-test-storage' });
  mongoose = (await import('mongoose')).default; const bcrypt = (await import('bcryptjs')).default; M = await import('../../src/models/index.js'); X = await import('../../src/ext/models.js'); ctx = await import('../../src/lib/tenantContext.js'); const { createApp } = await import('../../src/app.js');
  await mongoose.connect(URI); await mongoose.connection.dropDatabase(); const hash = await bcrypt.hash('pw', 4); tenant = String((await M.Tenant.create({ name: 'Home' }))._id);
  await inside(async () => {
    const est = await M.Establishment.create({ name: 'Est', jurisdiction: 'MAINLAND', mohreId: '1000000000019', wps: { agentRoutingCode: '302620122' } }); ids.est = est._id;
    const mk = (employeeNo, fullName, department, managerId, more = {}) => M.Employee.create({ establishmentId: est._id, employeeNo, fullName, department, managerId, status: 'active', nationality: 'India', joinDate: new Date('2021-01-01'), compensation: { basicFils: 500000, housingFils: 0, transportFils: 0, allowances: [] }, bank: { iban: 'AE070331234567890123456' }, ...more });
    const h = await mk('H-1', 'Hana HR', 'HR'), m = await mk('H-2', 'Max Lead', 'Ops', h._id), a = await mk('H-3', 'Ann Ops', 'Ops', m._id), c = await mk('H-4', 'Cat Sales', 'Sales', h._id); await mk('H-5', 'Lee Gone', 'Ops', m._id, { status: 'exited', exitDate: new Date(`${year}-01-01T00:00:00Z`) }); Object.assign(ids, { hr: h._id, max: m._id, ann: a._id, cat: c._id });
    for (const [n, roles, e] of [['hr', ['hr_admin'], h], ['pay', ['payroll_checker'], null], ['max', ['manager'], m], ['ann', ['employee'], a], ['cat', ['employee'], c]]) users[n] = String((await M.User.create({ email: `${n}@h.test`, name: e?.fullName || n, passwordHash: hash, roles, employeeId: e?._id }))._id);
  });
  server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}/api`;
  for (const n of Object.keys(users)) tokens[n] = (await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${n}@h.test`, password: 'pw' }) })).json()).token;
});
after(async () => { if (skip) return; server?.close(); await mongoose.disconnect(); });

test('mentions: only people who can see the post, told once, and linked to it', { skip }, async () => {
  const p = ok(await call('hr', '/community/posts', { title: 'Ops only', body: 'Hi', audience: 'department', departments: ['Ops'] }), 201);
  assert.deepEqual(ok(await call('ann', `/me/community/posts/${p._id}/people`)).map((x) => x.name), ['Hana HR', 'Max Lead']); assert.equal((await call('cat', `/me/community/posts/${p._id}/people`)).status, 404);
  const r = ok(await call('ann', `/me/community/posts/${p._id}/comments`, { text: 'Hello @Max Lead and @Cat Sales', tags: [users.max, users.cat] }), 201); assert.deepEqual(r.comments[0].tags, [{ name: 'Max Lead', me: false }]);
  const told = ok(await call('max', '/notifications')).filter((n) => /mentioned you/.test(n.title)); assert.equal(told.length, 1); assert.equal(told[0].link, `#community/${p._id}`); assert.equal(ok(await call('cat', '/notifications')).filter((n) => /mentioned you/.test(n.title)).length, 0);
  assert.equal(ok(await call('max', '/me/community/posts')).find((x) => x._id === p._id).comments[0].tags[0].me, true);
  ok(await call('ann', `/me/community/posts/${p._id}/comments`, { text: 'No name written', tags: [users.max] }), 201); assert.equal(ok(await call('max', '/notifications')).filter((n) => /mentioned you/.test(n.title)).length, 1);
});
test('a form stays pending until it is answered', { skip }, async () => {
  const f = ok(await call('hr', '/community/acks', { title: 'Phone rules', body: 'No phones while driving.', mode: 'tick', audience: 'people', employeeIds: [String(ids.ann)] }), 201); const open = async () => ok(await call('ann', '/me/community/acks')).filter((x) => !x.signed);
  const [one] = await open(); assert.equal(one._id, f._id); assert.equal((await open()).length, 1); assert.equal((await call('cat', `/me/community/acks/${one._id}/sign`, { hash: one.hash, agree: true })).status, 404); ok(await call('ann', `/me/community/acks/${one._id}/sign`, { hash: one.hash, agree: true }), 201); assert.equal((await open()).length, 0);
});
test('Home: each person has their own layout, and bad ones are refused', { skip }, async () => {
  assert.deepEqual(ok(await call('ann', '/me/home-prefs')), { widgets: null, hidden: [], actions: null, seen: [] }); const mine = { widgets: [{ id: 'news', size: 12 }, { id: 'clock', size: 6 }], hidden: ['party'], actions: ['a:eleave', 'p:epay'] };
  ok(await call('ann', '/me/home-prefs', mine, 'PUT')); const got = ok(await call('ann', '/me/home-prefs')); assert.deepEqual([got.widgets, got.hidden, got.actions], [mine.widgets, mine.hidden, mine.actions]); assert.equal(ok(await call('cat', '/me/home-prefs')).widgets, null);
  for (const bad of [{ widgets: [{ id: 'news', size: 5 }] }, { widgets: [{ id: 'news', size: 4 }, { id: 'news', size: 4 }] }, { actions: ['<b>'] }, { userId: users.cat }, {}]) assert.equal((await call('ann', '/me/home-prefs', bad, 'PUT')).status, 400);
  ok(await call('ann', '/me/home-prefs/seen', { id: 'pay:abc' })); ok(await call('ann', '/me/home-prefs', undefined, 'DELETE')); const back = ok(await call('ann', '/me/home-prefs')); assert.equal(back.widgets, null); assert.deepEqual(back.seen, ['pay:abc']);
});
test('payslips: approving payroll tells everyone once, and sending again adds nothing', { skip }, async () => {
  const period = `${year}-01`; const line = (id, name, n) => ({ employeeId: id, employeeName: name, fixedFils: n, variableFils: 0, grossFils: n, deductionsFils: 0, netFils: n }); const { payslipsReady } = await import('../../src/lib/notify.js');
  const run = await inside(() => M.PayrollRun.create({ establishmentId: ids.est, period, status: 'approved', approvedAt: new Date(), lines: [line(ids.ann, 'Ann Ops', 500000), { ...line(ids.cat, 'Cat Sales', 300000), held: true }], totals: { grossFils: 800000, netFils: 800000, heldFils: 0 } }));
  assert.equal(await inside(() => payslipsReady(run)), 1); assert.equal(await inside(() => payslipsReady(run)), 0); ok(await call('hr', `/payroll/runs/${run._id}/payslips/send`, {})); const notes = ok(await call('ann', '/notifications')).filter((n) => /payslip/.test(n.title)); assert.equal(notes.length, 1); assert.match(notes[0].title, new RegExp(`January ${year}`));
  const slip = ok(await call('ann', '/me/home')).payslips.at(-1); assert.equal(slip.period, period); assert.ok(slip.at);
});
test('yearly report: whole company with pay for HR, own team without pay for a manager', { skip }, async () => {
  const d = ok(await call('hr', '/yearly')); assert.equal(d.year, year); assert.equal(d.people.start, 5); assert.equal(d.people.left, 1); assert.equal(d.pay.netFils, 800000); assert.ok(d.more.applicants != null); assert.equal(d.more.signed, 1);
  const m = ok(await call('max', '/yearly')); assert.equal(m.scope, 'team'); assert.equal(m.pay, null); assert.equal(m.more.applicants, null); assert.equal(m.people.end, 1 + (new Date().toISOString().slice(5, 10) === '01-01' ? 1 : 0)); assert.ok(!JSON.stringify(m).includes('netFils'));
  assert.equal((await call('ann', '/yearly')).status, 403); assert.equal((await call('hr', `/yearly?year=${year + 1}`)).status, 400); assert.equal((await call('hr', '/yearly.pdf')).type, 'application/pdf');
  const csv = ok(await call('max', '/yearly.csv')).toString(); assert.match(csv, /Joined/); assert.ok(!/Paid to staff/.test(csv)); assert.match(ok(await call('hr', '/yearly.csv')).toString(), /Paid to staff,"8,000.00"/);
});
