// Who may see what, and the new screens, against a real MongoDB (skipped without MONGO_URI_TEST).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const URI = process.env.MONGO_URI_TEST ? process.env.MONGO_URI_TEST.replace(/\/([^/?]+)(\?|$)/, '/$1_hub$2') : null;
const skip = !URI && 'MONGO_URI_TEST not set';
let server, base, mongoose, ids = {}; const tokens = {};
async function call(path, { method = 'GET', body, as } = {}) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[as]}` }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
before(async () => {
  if (skip) return;
  process.env.MONGO_URI = URI; process.env.JWT_SECRET = 'test-secret'; process.env.JOBS_ENABLED = 'false'; process.env.FIELD_ENCRYPTION_KEY = 'c'.repeat(64);
  mongoose = (await import('mongoose')).default; const bcrypt = (await import('bcryptjs')).default;
  const M = await import('../../src/models/index.js'); const ctx = await import('../../src/lib/tenantContext.js'); const { createApp } = await import('../../src/app.js');
  await mongoose.connect(URI); await mongoose.connection.dropDatabase(); const hash = await bcrypt.hash('pw', 4);
  const t = await M.Tenant.create({ name: 'Hub' });
  await ctx.runWithTenant({ tenantId: String(t._id) }, async () => {
    const est = await M.Establishment.create({ name: 'Est', jurisdiction: 'MAINLAND', mohreId: '1000000000003', wps: { agentRoutingCode: '302620122' } });
    const mk = (employeeNo, fullName, department, managerId) => M.Employee.create({ establishmentId: est._id, employeeNo, fullName, department, managerId, status: 'active', joinDate: new Date('2021-01-01'), compensation: { basicFils: 300000, housingFils: 100000, transportFils: 50000 } });
    const boss = await mk('H-1', 'Boss', 'Ops'); const mine = await mk('H-2', 'Mine', 'Ops', boss._id); const other = await mk('H-3', 'Other', 'Sales'); ids = { est: est._id, boss: boss._id, mine: mine._id, other: other._id };
    await M.User.create([{ email: 'hr@h.test', name: 'HR', passwordHash: hash, roles: ['hr_admin', 'payroll_maker'] }, { email: 'chk@h.test', name: 'Checker', passwordHash: hash, roles: ['payroll_checker'] }, { email: 'mgr@h.test', name: 'Boss', passwordHash: hash, roles: ['manager'], employeeId: boss._id }, { email: 'emp@h.test', name: 'Mine', passwordHash: hash, roles: ['employee'], employeeId: mine._id }]);
  });
  server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}/api`;
  for (const n of ['hr', 'chk', 'mgr', 'emp']) tokens[n] = (await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${n}@h.test`, password: 'pw' }) })).json()).token;
});
after(async () => { if (skip) return; server?.close(); await mongoose.disconnect(); });

test('managers see their own team, without pay', { skip }, async () => {
  const list = (await call('/employees', { as: 'mgr' })).body; assert.ok(list.some((e) => e.fullName === 'Mine')); assert.ok(!list.some((e) => e.fullName === 'Other'));
  assert.ok(list.every((e) => !e.compensation && !e.bank)); assert.equal((await call(`/employees/${ids.other}/full?month=2026-12`, { as: 'mgr' })).status, 403);
  const own = await call(`/employees/${ids.mine}/full?month=2026-12`, { as: 'mgr' }); assert.equal(own.status, 200); assert.equal(own.body.employee.compensation, undefined); assert.equal(own.body.payslips, undefined);
  for (const p of ['/payroll/runs', '/fines', '/compliance/emiratisation']) assert.equal((await call(p, { as: 'mgr' })).status, 403, p);
});
test('approvals: a manager gets and decides their own team’s leave only', { skip }, async () => {
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  for (const id of [ids.mine, ids.other]) assert.equal((await call('/leave', { method: 'POST', as: 'hr', body: { employeeId: id, type: 'annual', startDate: day(30), endDate: day(31) } })).status < 300, true);
  assert.equal((await call('/approvals', { as: 'hr' })).body.counts.leave, 2);
  const m = (await call('/approvals', { as: 'mgr' })).body; assert.deepEqual(m.items.map((i) => i.who), ['Mine']);
  assert.ok((await call(m.items[0].decide.path, { method: 'POST', as: 'mgr', body: m.items[0].decide.yes })).status < 300); assert.equal((await call('/approvals', { as: 'mgr' })).body.total, 0);
  assert.equal((await call('/approvals', { as: 'emp' })).status, 403);
});
test('policies: a new version asks for confirmation again', { skip }, async () => {
  const p = (await call('/policies', { method: 'POST', as: 'hr', body: { title: 'Laptops', category: 'IT', body: 'Lock it when you leave.', mustConfirm: true } })).body; const mine = async () => (await call('/me/policies', { as: 'emp' })).body.find((x) => x._id === p._id);
  assert.ok(!(await mine()).confirmedAt); await call(`/me/policies/${p._id}/confirm`, { method: 'POST', as: 'emp' }); assert.ok((await mine()).confirmedAt);
  await call(`/policies/${p._id}`, { method: 'PATCH', as: 'hr', body: { body: 'Lock it, and take it home.' } }); assert.ok(!(await mine()).confirmedAt);
  assert.equal((await call('/policies', { method: 'POST', as: 'mgr', body: { title: 'Nope', category: 'IT', body: 'Managers cannot add rules.' } })).status, 403);
});
test('company tree: no loops', { skip }, async () => {
  assert.ok((await call(`/employees/${ids.boss}/manager`, { method: 'PATCH', as: 'hr', body: { managerId: ids.mine } })).status >= 400);
  assert.equal((await call(`/employees/${ids.other}/manager`, { method: 'PATCH', as: 'hr', body: { managerId: ids.boss } })).status, 200);
});
test('leaving: cannot finish with open steps', { skip }, async () => {
  const c = (await call('/leaving', { method: 'POST', as: 'hr', body: { employeeId: ids.other, lastDay: '2027-02-28' } })).body; const id = c._id || (await call('/leaving', { as: 'hr' })).body[0]._id;
  assert.equal((await call(`/leaving/${id}/close`, { method: 'POST', as: 'hr', body: { result: 'done' } })).status, 400); assert.equal((await call(`/leaving/${id}/close`, { method: 'POST', as: 'hr', body: { result: 'cancelled' } })).status, 200);
});
test('switch: the plan saves nothing, the run adds only clean rows', { skip }, async () => {
  const csv = 'Employee ID,Employee Name,Date of joining,Basic,HRA,Net Pay\nZ1,Asha Rao,01-Mar-2024,3000,1000,4000\nZ2,Bilal Noor,unknown,3000,1000,4000'; const body = { csv, establishmentId: ids.est, period: '2026-11' };
  const before = (await call('/employees', { as: 'hr' })).body.length; const plan = (await call('/import/switch/plan', { method: 'POST', as: 'hr', body })).body; assert.equal(plan.readyCount, 1); assert.equal(plan.parity.equal, 1); assert.equal((await call('/employees', { as: 'hr' })).body.length, before);
  assert.equal((await call('/import/switch/run', { method: 'POST', as: 'hr', body: { ...body, mapping: plan.mapping } })).status >= 400, true);
  assert.equal((await call('/import/switch/run', { method: 'POST', as: 'hr', body: { ...body, mapping: plan.mapping, skipProblems: true } })).body.created, 1); assert.equal((await call('/import/switch/plan', { method: 'POST', as: 'mgr', body })).status, 403);
});
test('payslip explainer: staff only see their own', { skip }, async () => {
  const run = (await call('/payroll/runs', { method: 'POST', as: 'hr', body: { establishmentId: ids.est, period: '2026-11' } })).body;
  const x = (await call(`/payroll/runs/${run._id}/explain/${ids.mine}?lang=hi`, { as: 'hr' })).body; assert.equal(x.lines.reduce((a, l) => a + l.amountFils, 0), x.netFils);
  assert.equal((await call(`/payroll/runs/${run._id}/explain/${ids.mine}`, { as: 'mgr' })).status, 403); assert.equal((await call(`/me/payslips/${run._id}/explain`, { as: 'emp' })).status, 404); // not approved yet
});
