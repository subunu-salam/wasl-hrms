// Community against a real MongoDB: who sees what, private chats, signatures (skipped without MONGO_URI_TEST).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const URI = process.env.MONGO_URI_TEST ? process.env.MONGO_URI_TEST.replace(/\/([^/?]+)(\?|$)/, '/$1_community$2') : null;
const skip = !URI && 'MONGO_URI_TEST not set';
let server, base, mongoose, sweep, tenant, ctx, ids = {}, users = {}; const tokens = {};
async function call(as, path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[as]}` }, body: body ? JSON.stringify(body) : undefined }); const type = res.headers.get('content-type') || '';
  return { status: res.status, type, body: type.includes('json') ? await res.json().catch(() => ({})) : Buffer.from(await res.arrayBuffer()) };
}
before(async () => {
  if (skip) return;
  Object.assign(process.env, { MONGO_URI: URI, JWT_SECRET: 'test-secret', JOBS_ENABLED: 'false', FIELD_ENCRYPTION_KEY: 'c'.repeat(64), STORAGE_DIR: '/tmp/wasl-test-storage' });
  mongoose = (await import('mongoose')).default; const bcrypt = (await import('bcryptjs')).default; const M = await import('../../src/models/index.js'); ctx = await import('../../src/lib/tenantContext.js'); const { createApp } = await import('../../src/app.js'); sweep = (await import('../../src/ext/lib/communityJobs.js')).communitySweep;
  await mongoose.connect(URI); await mongoose.connection.dropDatabase(); const hash = await bcrypt.hash('pw', 4); const t = await M.Tenant.create({ name: 'Com' }); tenant = String(t._id);
  await ctx.runWithTenant({ tenantId: tenant }, async () => {
    const est = await M.Establishment.create({ name: 'Est', jurisdiction: 'MAINLAND', mohreId: '1000000000004', wps: { agentRoutingCode: '302620122' } }); const mk = (employeeNo, fullName, department) => M.Employee.create({ establishmentId: est._id, employeeNo, fullName, department, status: 'active', joinDate: new Date('2021-01-01'), compensation: { basicFils: 300000 } });
    const [h, a, b, c] = [await mk('C-1', 'Hana HR', 'HR'), await mk('C-2', 'Ann', 'Ops'), await mk('C-3', 'Bob', 'Ops'), await mk('C-4', 'Cat', 'Sales')]; ids = { hr: h._id, ann: a._id, bob: b._id, cat: c._id };
    for (const [n, roles, e] of [['hr', ['hr_admin'], h], ['hr2', ['hr_admin'], null], ['ann', ['employee'], a], ['bob', ['employee'], b], ['mgr', ['manager'], c]]) users[n] = String((await M.User.create({ email: `${n}@c.test`, name: n, passwordHash: hash, roles, employeeId: e?._id }))._id);
  });
  server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}/api`;
  for (const n of ['hr', 'hr2', 'ann', 'bob', 'mgr']) tokens[n] = (await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${n}@c.test`, password: 'pw' }) })).json()).token;
});
after(async () => { if (skip) return; server?.close(); await mongoose.disconnect(); });
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');

test('announcements reach only the people they are for', { skip }, async () => {
  assert.equal((await call('ann', '/community/posts', { title: 'Nope' })).status, 403); assert.equal((await call('mgr', '/community/posts', { title: 'Nope' })).status, 403);
  await call('hr', '/community/posts', { title: 'For all' }); await call('hr', '/community/posts', { title: 'Ops only', audience: 'department', departments: ['Ops'], file: { data: PDF, name: 'plan.pdf', type: 'application/pdf' } });
  const secret = (await call('hr', '/community/posts', { title: 'Just Bob', audience: 'people', employeeIds: [ids.bob] })).body; assert.equal((await call('hr', '/community/posts', { title: 'Nobody', audience: 'people' })).status, 400);
  await call('hr', '/community/posts', { title: 'Tomorrow', publishAt: new Date(Date.now() + 864e5).toISOString() });
  const see = async (n) => (await call(n, '/me/community/posts')).body.map((x) => x.title).sort(); assert.deepEqual(await see('ann'), ['For all', 'Ops only']); assert.deepEqual(await see('bob'), ['For all', 'Just Bob', 'Ops only']); assert.deepEqual(await see('mgr'), ['For all']); assert.equal((await see('hr')).length, 4);
  for (const [p, b] of [['react', { emoji: '👍' }], ['comments', { text: 'hi' }]]) assert.equal((await call('ann', `/me/community/posts/${secret._id}/${p}`, b)).status, 404);
  const ops = (await call('ann', '/me/community/posts')).body.find((x) => x.file); assert.equal((await call('ann', `/me/community/posts/${ops._id}/file`)).type, 'application/pdf'); assert.equal((await call('mgr', `/me/community/posts/${ops._id}/file`)).status, 404);
  assert.ok((await call('bob', '/notifications')).body.some((n) => n.title === 'Just Bob')); assert.ok(!(await call('ann', '/notifications')).body.some((n) => n.title === 'Just Bob')); assert.ok(!(await call('bob', '/me/feed')).body.announcements);
});
test('reactions, one vote each, comments and read receipts', { skip }, async () => {
  const p = (await call('hr', '/community/posts', { title: 'Lunch', poll: { question: 'What?', options: ['A', 'B'] } })).body; const u = `/me/community/posts/${p._id}`;
  await call('ann', `${u}/vote`, { option: 'o1' }); const v = (await call('ann', `${u}/vote`, { option: 'o2' })).body.poll; assert.equal(v.total, 1); assert.equal(v.mine, 'o2'); assert.ok(!JSON.stringify((await call('hr', '/me/community/posts')).body).includes(users.ann));
  await call('ann', `${u}/react`, { emoji: '🎉' }); assert.equal((await call('ann', `${u}/react`, { emoji: '🎉' })).body.reactions.find((x) => x.emoji === '🎉').n, 0);
  const c = (await call('ann', `${u}/comments`, { text: 'Yes' })).body.comments[0]; assert.equal((await call('bob', `${u}/comments/${c._id}`, undefined, 'DELETE')).status, 403); assert.equal((await call('hr', `${u}/comments/${c._id}`, undefined, 'DELETE')).body.comments.length, 0);
  await call('ann', '/me/community/posts/read', { ids: [p._id] }); const r = (await call('hr', `/community/posts/${p._id}/readers`)).body; assert.deepEqual(r.filter((x) => x.read && x.name !== 'Hana HR').map((x) => x.name), ['Ann']);
  await call('hr', `/community/posts/${p._id}`, { pinned: true }, 'PATCH'); const after2 = (await call('hr', '/me/community/posts')).body.find((x) => x._id === p._id); assert.ok(after2.pinned && after2.allowComments && after2.title === 'Lunch');
});
test('private chats stay private, also from HR', { skip }, async () => {
  const id = (await call('ann', '/me/community/rooms', { userId: users.bob })).body._id; assert.equal((await call('bob', '/me/community/rooms', { userId: users.ann })).body._id, id);
  const m = (await call('ann', `/me/community/rooms/${id}/messages`, { text: 'Only us', file: { data: PDF, name: 'x.pdf' } })).body; assert.equal((await call('bob', '/me/community/live')).body.counts.chat, 1);
  for (const n of ['hr', 'mgr']) { assert.equal((await call(n, `/me/community/rooms/${id}/messages`)).status, 404); assert.equal((await call(n, `/me/community/live?room=${id}`)).status, 404); assert.equal((await call(n, `/me/community/messages/${m._id}/file`)).status, 404); assert.equal((await call(n, `/me/community/messages/${m._id}`, undefined, 'DELETE')).status, 404); }
  const got = (await call('bob', `/me/community/rooms/${id}/messages`)).body; assert.equal(got.messages[0].text, 'Only us'); assert.equal((await call('bob', '/me/community/live')).body.counts.chat, 0); assert.equal((await call('ann', `/me/community/rooms/${id}/messages`)).body.seen.length, 1);
  assert.equal((await call('bob', `/me/community/messages/${m._id}`, undefined, 'DELETE')).status, 403); await call('ann', `/me/community/messages/${m._id}`, undefined, 'DELETE'); assert.ok(!JSON.stringify((await call('bob', `/me/community/live?room=${id}`)).body).includes('Only us'));
});
test('team and everyone chats, and HR’s switches', { skip }, async () => {
  assert.equal((await call('mgr', '/me/community/rooms', { team: 'Ops' })).status, 403); const ops = (await call('ann', '/me/community/rooms', { team: 'Ops' })).body._id; assert.equal((await call('hr', `/me/community/rooms/${ops}/messages`, { text: 'Hello Ops' })).status, 201); assert.equal((await call('mgr', `/me/community/rooms/${ops}/messages`)).status, 404);
  const all = (await call('ann', '/me/community/rooms')).body.all._id; assert.equal((await call('ann', '/community/chat', { postPolicy: 'hr' }, 'PATCH')).status, 403); await call('hr', '/community/chat', { postPolicy: 'hr', staffDirect: false }, 'PATCH');
  assert.equal((await call('ann', `/me/community/rooms/${all}/messages`, { text: 'x' })).status, 403); assert.equal((await call('hr', `/me/community/rooms/${all}/messages`, { text: 'x' })).status, 201); assert.equal((await call('ann', '/me/community/rooms', { userId: users.bob })).status, 403); assert.equal((await call('ann', '/me/community/rooms', { userId: users.hr })).status, 200); assert.ok((await call('ann', '/me/community/people')).body.people.every((x) => x.hr));
});
test('acknowledgements: signed once, on the exact text, and kept', { skip }, async () => {
  assert.equal((await call('ann', '/community/acks', { title: 'Nope', body: 'Long enough text' })).status, 403);
  const { _id } = (await call('hr', '/community/acks', { title: 'Van rules', body: 'I will check the van every day.', mode: 'sign', audience: 'department', departments: ['Ops'], dueDate: '2099-01-01' })).body; const mine = async (n) => (await call(n, '/me/community/acks')).body.find((f) => f._id === _id); const f = await mine('ann'); assert.ok(f && !f.signed); assert.equal(await mine('mgr'), undefined);
  const sign = (n, b) => call(n, `/me/community/acks/${_id}/sign`, { hash: f.hash, agree: true, ...b }); assert.equal((await sign('mgr', { typedName: 'Cat C' })).status, 404); assert.equal((await sign('ann', {})).status, 400); assert.equal((await sign('ann', { typedName: 'Ann A', hash: '0'.repeat(64) })).status, 409);
  assert.equal((await sign('ann', { strokes: [[[10, 10], [200, 90], [400, 30]]] })).status, 201); assert.equal((await sign('ann', { typedName: 'Ann A' })).status, 409); assert.equal((await mine('ann')).signed.mode, 'drawn');
  assert.equal((await call('hr', `/community/acks/${_id}`, { body: 'Different words now.' }, 'PATCH')).status, 409); const d = (await call('hr', `/community/acks/${_id}`)).body; assert.equal(`${d.done}/${d.total}`, '1/2');
  assert.equal((await call('hr', `/community/acks/${_id}/remind`, {})).body.told, 1); assert.equal((await call('hr', `/community/acks/${_id}/remind`, {})).status, 429);
  const pdf = await call('hr', `/community/acks/${_id}/record.pdf`); assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF'); assert.match((await call('hr', `/community/acks/${_id}/record.csv`)).body.toString(), /Ann,Ops,Signed/); assert.equal((await call('ann', `/community/acks/${_id}/record.pdf`)).status, 403);
  await call('hr', `/community/acks/${_id}`, { audience: 'people', employeeIds: [ids.bob, ids.cat] }, 'PATCH'); assert.ok((await mine('ann')).signed, 'Ann keeps her signed copy'); assert.ok(await mine('mgr'));
  const v2 = (await call('hr', '/community/acks', { title: 'Van rules', body: 'I will check the van twice a day.', replaces: _id })).body; assert.equal((await sign('bob', { typedName: 'Bob B' })).status, 409); assert.ok(!(await call('ann', '/me/community/acks')).body.find((x) => x._id === v2._id).signed);
});
test('scheduled posts tell people when they go live, once', { skip }, async () => {
  const { Announcement } = await import('../../src/ext/models.js'); await ctx.runWithTenant({ tenantId: tenant }, async () => { await Announcement.updateOne({ title: 'Tomorrow' }, { $set: { publishedAt: new Date(Date.now() - 1000) } }); await sweep(); await sweep(); });
  assert.equal((await call('ann', '/notifications')).body.filter((n) => n.title === 'Tomorrow').length, 1);
});
