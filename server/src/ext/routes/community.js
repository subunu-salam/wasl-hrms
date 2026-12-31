// Community: announcements, chat and acknowledgements. Everyone (HR included) reads and takes part through /me/community;
// writing announcements, creating forms and seeing who signed is HR only, through /community.
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { Employee, Establishment, User, Notification } from '../../models/index.js';
import { Announcement, ChatRoom, ChatMessage, ChatRead, Acknowledgement, AckSignature, HelpTicket } from '../models.js';
import { authenticate, requireRole, restrictEmployees, audit, ah } from '../../middleware/auth.js';
import { channels } from '../../lib/notify.js';
import { toCsv } from '../lib/payrollPlus.js';
import { ackPdf } from '../lib/pdfDocs.js';
import { REACTIONS, isFor, taggedIn, audienceQuery, audienceLabel, directKey, whyNotPost, preview, textHash, cleanStrokes } from '../lib/community.js';
import { tellEmployee, tellUser } from '../lib/tell.js';
import { pushMessage } from '../lib/push.js';
import { ask } from './desk.js';
import { STILL_HERE, peopleFor, announce, askToSign, unsignedFor, loginsOf } from '../lib/communityJobs.js';
import { z, fail, ymd, oid, sealedPdf, sendPdf, sendCsv, Audience, checkAudience, Upload, store, fileInfo, sendFile } from './_util.js';

const r = Router();
r.use(authenticate, restrictEmployees);
const HR = requireRole('hr_admin');
const isHr = (user) => user.roles.some((x) => x === 'hr_admin' || x === 'owner');
const same = (a, b) => String(a || '') === String(b || '');
const perPerson = (max, error) => rateLimit({ windowMs: 60 * 1000, max, keyGenerator: (req) => req.user.id, standardHeaders: true, legacyHeaders: false, message: { error } });
const sendLimit = perPerson(40, 'You are sending very quickly. Wait a moment.');
const liveLimit = perPerson(60, 'Refreshing too often. Wait a moment.');
const meEmp = async (req) => { if (req._emp === undefined) req._emp = req.user.employeeId ? await Employee.findById(req.user.employeeId).select('fullName department establishmentId status').lean() : null; return req._emp; };

const reach = async (people) => { const logins = await loginsOf(); return { told: people.length, noLogin: people.filter((e) => !logins.has(String(e._id))).length }; };
// =============================================================== Announcements
const live = (now = new Date()) => ({ publishedAt: { $ne: null, $lte: now }, removedAt: null });
const findPost = async (req) => { const a = await Announcement.findOne({ _id: req.params.id, removedAt: null }); if (!a || (!isHr(req.user) && (a.publishedAt > new Date() || !isFor(a, await meEmp(req))))) throw fail(404, 'This announcement is no longer here.'); return a; };
function showPost(a, req, mine) {
  const me = req.user.id, hr = isHr(req.user); const count = {}; for (const x of a.reactions || []) count[x.emoji] = (count[x.emoji] || 0) + 1;
  const votes = a.poll?.votes || []; const my = votes.find((v) => same(v.userId, me));
  return {
    _id: a._id, title: a.title, titleAr: a.titleAr, body: a.body, bodyAr: a.bodyAr, kind: a.kind, eventAt: a.eventAt, pinned: !!a.pinned, urgent: !!a.urgent, by: a.publishedByName || 'HR', at: a.publishedAt, scheduled: a.publishedAt > new Date(),
    file: fileInfo(a.file), read: (a.readBy || []).some((x) => same(x, me)), forMe: mine, to: audienceLabel(a), allowComments: a.allowComments !== false,
    reactions: REACTIONS.map((e) => ({ emoji: e, n: count[e] || 0, mine: (a.reactions || []).some((x) => x.emoji === e && same(x.userId, me)) })),
    comments: (a.comments || []).map((c) => ({ _id: c._id, name: c.name, text: c.text, at: c.at, tags: (c.mentions || []).map((m) => ({ name: m.name, me: same(m.userId, me) })), canRemove: hr || same(c.userId, me) })),
    poll: a.poll?.options?.length ? { question: a.poll.question, total: votes.length, mine: my?.option || null, options: a.poll.options.map((o) => ({ id: o.id, text: o.text, n: votes.filter((v) => v.option === o.id).length })) } : null,
    ...(hr ? { reads: (a.readBy || []).filter((x) => !same(x, a.publishedBy)).length, audience: { audience: a.audience, departments: a.departments?.length ? a.departments : a.department ? [a.department] : [], employeeIds: a.employeeIds } } : {}),
  };
}
r.get('/me/community/posts', ah(async (req, res) => {
  const emp = await meEmp(req); const hr = isHr(req.user);
  const q = hr ? { publishedAt: { $ne: null }, removedAt: null } : { $and: [live(), audienceQuery(emp)] };
  const list = await Announcement.find(q).sort({ pinned: -1, publishedAt: -1 }).limit(60).lean();
  res.json(list.map((a) => showPost(a, req, isFor(a, emp))));
}));
r.post('/me/community/posts/read', ah(async (req, res) => { const { ids } = z.object({ ids: z.array(oid).max(60) }).parse(req.body); await Announcement.updateMany({ $and: [{ _id: { $in: ids } }, live(), audienceQuery(await meEmp(req))] }, { $addToSet: { readBy: req.user.id } }); res.json({ ok: true }); }));
r.post('/me/community/posts/:id/react', ah(async (req, res) => {
  const { emoji } = z.object({ emoji: z.enum(REACTIONS) }).parse(req.body); const a = await findPost(req);
  const had = a.reactions.find((x) => same(x.userId, req.user.id)); a.reactions = a.reactions.filter((x) => !same(x.userId, req.user.id)); if (had?.emoji !== emoji) a.reactions.push({ userId: req.user.id, emoji });
  await a.save(); res.json(showPost(a.toObject(), req, true));
}));
r.post('/me/community/posts/:id/vote', ah(async (req, res) => {
  const { option } = z.object({ option: z.string().max(10) }).parse(req.body); const a = await findPost(req); if (!a.poll?.options?.some((o) => o.id === option)) throw fail(400, 'Choose one of the answers.');
  a.poll.votes = a.poll.votes.filter((v) => !same(v.userId, req.user.id)); a.poll.votes.push({ userId: req.user.id, option }); await a.save(); res.json(showPost(a.toObject(), req, true));
}));
/** Who can be tagged under a post: people with an app login who can see it, and HR. */
async function taggable(a, meId) {
  const users = (await User.find({ active: { $ne: false }, _id: { $ne: meId } }).select('name roles employeeId active').populate('employeeId', 'fullName jobTitle department establishmentId status').lean());
  return users.filter((u) => card(u).here && (isHr(u) || isFor(a, u.employeeId))).map((u) => { const c = card(u); return { userId: c.userId, name: c.name, jobTitle: c.jobTitle, department: c.department }; }).sort((x, y) => x.name.localeCompare(y.name));
}
r.get('/me/community/posts/:id/people', ah(async (req, res) => { const a = await findPost(req); if (a.allowComments === false) throw fail(400, 'Comments are off for this announcement.'); res.json(await taggable(a, req.user.id)); }));
r.post('/me/community/posts/:id/comments', sendLimit, ah(async (req, res) => {
  const { text, tags } = z.object({ text: z.string().trim().min(1).max(1000), tags: z.array(oid).max(20, 'You can tag up to 20 people in one comment.').default([]) }).parse(req.body); const a = await findPost(req);
  if (a.allowComments === false) throw fail(400, 'Comments are off for this announcement.'); if (a.comments.length >= 500) throw fail(400, 'This announcement has reached 500 comments.');
  const mentions = tags.length ? taggedIn(text, tags, await taggable(a, req.user.id)) : [];
  a.comments.push({ userId: req.user.id, name: req.user.name, text, mentions, at: new Date() }); await a.save(); const cid = a.comments.at(-1)._id;
  for (const m of mentions) await tellUser(m.userId, { title: `${req.user.name} mentioned you in a comment`, body: `${a.title}: “${preview({ text })}”`, link: `#community/${a._id}`, key: `tag:${cid}` });
  res.status(201).json(showPost(a.toObject(), req, true));
}));
r.delete('/me/community/posts/:id/comments/:cid', ah(async (req, res) => {
  const a = await findPost(req); const c = a.comments.id(req.params.cid); if (!c) throw fail(404, 'Comment not found'); const own = same(c.userId, req.user.id); if (!own && !isHr(req.user)) throw fail(403, 'You can only remove your own comments.');
  if (!own) await audit(req, 'community.comment.remove', 'Announcement', a._id, { by: c.name, text: c.text }, null); c.deleteOne(); await a.save(); res.json(showPost(a.toObject(), req, true));
}));
r.get('/me/community/posts/:id/file', ah(async (req, res) => sendFile(req, res, (await findPost(req)).file)));

const when = z.string().refine((x) => !Number.isNaN(Date.parse(x)), 'Choose a valid date and time.').transform((x) => new Date(x));
const PostBody = z.object({
  title: z.string().trim().min(3).max(140), titleAr: z.string().max(140).optional(), body: z.string().trim().max(5000).default(''), bodyAr: z.string().max(5000).optional(),
  kind: z.enum(['news', 'event', 'townhall', 'policy', 'celebration']).default('news'), eventAt: when.optional().nullable(), publishAt: when.optional().nullable(), pinned: z.boolean().default(false), urgent: z.boolean().default(false), allowComments: z.boolean().default(true),
  poll: z.object({ question: z.string().trim().min(3).max(200), options: z.array(z.string().trim().min(1).max(80)).min(2, 'A poll needs at least two answers.').max(6) }).optional().nullable(), file: Upload, ...Audience,
});
r.post('/community/posts', HR, ah(async (req, res) => {
  const { publishAt, file, poll, ...b } = checkAudience(PostBody.parse(req.body)); const now = new Date(); const later = publishAt && publishAt > now;
  const a = await Announcement.create({ ...b, eventAt: b.eventAt || undefined, publishedAt: later ? publishAt : now, publishedBy: req.user.id, publishedByName: req.user.name, file: await store(req, file), poll: poll ? { question: poll.question, options: poll.options.map((text, i) => ({ id: `o${i + 1}`, text })), votes: [] } : undefined, readBy: [req.user.id] });
  await audit(req, later ? 'announcement.schedule' : 'announcement.publish', 'Announcement', a._id, null, { title: a.title, to: audienceLabel(a), at: a.publishedAt });
  if (!later) await announce({ ...a.toObject(), byEmployeeId: req.user.employeeId }); res.status(201).json({ ...showPost(a.toObject(), req, true), ...(await reach(await peopleFor(a))) });
}));
r.patch('/community/posts/:id', HR, ah(async (req, res) => {
  const b = PostBody.pick({ title: true, titleAr: true, body: true, bodyAr: true, pinned: true, urgent: true, allowComments: true }).partial().parse(req.body); const a = await findPost(req);
  // zod defaults would reset fields that were not sent
  for (const k of Object.keys(b)) if (k in req.body) a[k] = b[k]; const changed = a.modifiedPaths().filter((p) => !p.includes('.')); await a.save();
  await audit(req, 'announcement.update', 'Announcement', a._id, null, { title: a.title, changed }); res.json(showPost(a.toObject(), req, true));
}));
r.delete('/community/posts/:id', HR, ah(async (req, res) => { const a = await findPost(req); a.removedAt = new Date(); await a.save(); await audit(req, 'announcement.remove', 'Announcement', a._id, { title: a.title }, null); res.json({ ok: true }); }));
r.get('/community/posts/:id/readers', HR, ah(async (req, res) => {
  const a = await findPost(req); const [people, users] = await Promise.all([peopleFor(a), User.find({ employeeId: { $ne: null } }).select('employeeId').lean()]); const byEmp = new Map(users.map((u) => [String(u.employeeId), String(u._id)])); const read = new Set(a.readBy.map(String));
  res.json(people.map((e) => ({ _id: e._id, name: e.fullName, department: e.department, read: read.has(byEmp.get(String(e._id))), login: byEmp.has(String(e._id)) })));
}));
/** Everyone and every team HR can address. */
r.get('/community/audience', HR, ah(async (req, res) => {
  const [people, logins] = await Promise.all([Employee.find(STILL_HERE).select('fullName jobTitle department').sort({ fullName: 1 }).lean(), loginsOf()]); const teams = {}; for (const p of people) if (p.department) teams[p.department] = (teams[p.department] || 0) + 1;
  res.json({ people: people.map((p) => ({ _id: p._id, name: p.fullName, jobTitle: p.jobTitle, department: p.department, login: logins.has(String(p._id)) })), teams: Object.entries(teams).sort().map(([name, n]) => ({ name, n })) });
}));

// =============================================================== Chat
async function room(key, make) { // created the first time someone needs it
  const found = await ChatRoom.findOne({ key }).lean(); if (found) return found;
  try { return (await ChatRoom.create({ key, ...make })).toObject(); } catch (e) { if (e?.code === 11000) return ChatRoom.findOne({ key }).lean(); throw e; }
}
const everyoneRoom = () => room('all', { kind: 'all' });
const usersById = async (ids) => new Map((await User.find({ _id: { $in: ids } }).select('name roles employeeId active').populate('employeeId', 'fullName jobTitle department status').lean()).map((u) => [String(u._id), u]));
const card = (u) => ({ userId: u._id, name: u.employeeId?.fullName || u.name, jobTitle: u.employeeId?.jobTitle || '', department: u.employeeId?.department || '', hr: isHr(u), here: u.active !== false && u.employeeId?.status !== 'exited' });

async function roomsFor(req) {
  const emp = await meEmp(req); const hr = isHr(req.user); const all = await everyoneRoom();
  const depts = hr ? (await Employee.distinct('department', STILL_HERE)).filter(Boolean).sort() : emp?.department ? [emp.department] : [];
  const teams = (await ChatRoom.find({ key: { $in: depts.map((d) => `team:${d}`) } }).lean()); const directs = await ChatRoom.find({ kind: 'direct', memberIds: req.user.id }).sort({ lastAt: -1 }).limit(100).lean(); const groups = await ChatRoom.find({ kind: 'group', memberIds: req.user.id }).sort({ lastAt: -1 }).limit(60).lean();
  return { all, teams: depts.map((d) => teams.find((t) => t.department === d) || { key: `team:${d}`, kind: 'team', department: d }), directs, groups };
}
/** The room, if this person belongs in it. HR is in every team room; a private chat or a group opens only for the people in it, never for HR from outside. */
async function openRoom(req, id) {
  const x = await ChatRoom.findById(id).lean(); const emp = await meEmp(req);
  const ok = x && (x.kind === 'all' || (x.kind === 'team' && (isHr(req.user) || emp?.department === x.department)) || (['direct', 'group'].includes(x.kind) && x.memberIds.some((m) => same(m, req.user.id))));
  if (!ok) throw fail(404, 'This chat is not available to you.'); return x;
}
async function blocked(req, x) {
  if (x.kind === 'team' || x.kind === 'group') return null; if (x.kind === 'all') return whyNotPost(x, { isHr: isHr(req.user) });
  const other = (await usersById(x.memberIds.filter((m) => !same(m, req.user.id)))).values().next().value; if (!other || !card(other).here) return 'This person has left the company.';
  return whyNotPost(x, { isHr: isHr(req.user), otherIsHr: isHr(other), staffDirect: (await everyoneRoom()).staffDirect });
}
async function unreadIn(req, list) {
  const real = list.filter((x) => x._id && x.lastAt); const reads = new Map((await ChatRead.find({ userId: req.user.id, roomId: { $in: real.map((x) => x._id) } }).lean()).map((x) => [String(x.roomId), x.at])); const out = {};
  await Promise.all(real.map(async (x) => { const at = reads.get(String(x._id)); if (at && at >= x.lastAt) return; out[x._id] = await ChatMessage.countDocuments({ roomId: x._id, userId: { $ne: req.user.id }, removedAt: null, ...(at ? { createdAt: { $gt: at } } : {}) }); }));
  return out;
}
async function roomList(req) {
  const { all, teams, directs, groups } = await roomsFor(req); const unread = await unreadIn(req, [all, ...teams, ...groups, ...directs]); const who = await usersById(directs.flatMap((x) => x.memberIds.filter((m) => !same(m, req.user.id))));
  const base = (x) => ({ _id: x._id, key: x.key, kind: x.kind, lastAt: x.lastAt, last: x.lastText ? `${same(x.lastUserId, req.user.id) ? 'You' : (x.lastBy || '').split(' ')[0]}: ${x.lastText}` : '', unread: unread[x._id] || 0 });
  return { all: { ...base(all), readOnly: all.postPolicy === 'hr' && !isHr(req.user), postPolicy: all.postPolicy, staffDirect: all.staffDirect }, teams: teams.map((x) => ({ ...base(x), name: x.department })), groups: groups.map((x) => ({ ...base(x), name: x.name, members: x.memberIds.length, owner: same(x.ownerId, req.user.id) })), directs: directs.map((x) => { const o = who.get(String(x.memberIds.find((m) => !same(m, req.user.id)))); return { ...base(x), ...(o ? card(o) : { name: 'Former colleague', here: false }) }; }) };
}
const showMsg = (m, me) => (m.removedAt ? { _id: m._id, at: m.createdAt, removed: true, name: m.name, mine: same(m.userId, me) } : { _id: m._id, at: m.createdAt, name: m.name, userId: m.userId, mine: same(m.userId, me), text: m.text, file: fileInfo(m.file), replyTo: m.replyTo?.id ? m.replyTo : null });
const seenTimes = async (x, me) => (await ChatRead.find({ roomId: x._id, userId: { $ne: me } }).select('at').lean()).map((s) => s.at).sort((a, b) => a - b);
const markRead = async (roomId, userId) => { const at = new Date(); const u = await ChatRead.updateOne({ roomId, userId }, { $set: { at } }); if (!u.matchedCount) await ChatRead.create({ roomId, userId, at }).catch((e) => { if (e?.code !== 11000) throw e; }); };

const counts = async (req, rooms) => {
  const emp = await meEmp(req); const list = rooms || (await roomList(req));
  const [posts, forms, done] = await Promise.all([Announcement.countDocuments({ $and: [live(), audienceQuery(emp), { readBy: { $ne: req.user.id } }] }), emp ? Acknowledgement.find({ $and: [{ status: 'open' }, audienceQuery(emp)] }).select('_id').lean() : [], emp ? AckSignature.find({ employeeId: emp._id }).select('ackId').lean() : []]);
  const signed = new Set(done.map((s) => String(s.ackId))); const chat = [list.all, ...list.teams, ...list.groups, ...list.directs].reduce((n, x) => n + x.unread, 0); const acks = forms.filter((f) => !signed.has(String(f._id))).length;
  return { posts, chat, acks, total: posts + chat + acks };
};
r.get('/me/community/rooms', ah(async (req, res) => res.json(await roomList(req))));
/** One light call the screen repeats: chat list, badge numbers and, for the open chat, anything new or removed since last time. */
r.get('/me/community/live', liveLimit, ah(async (req, res) => {
  const q = z.object({ room: oid.optional(), since: z.string().datetime().optional() }).parse(req.query); const now = new Date(); let open = null;
  if (q.room) { const x = await openRoom(req, q.room); const since = q.since ? new Date(+new Date(q.since) - 1500) : new Date(+now - 60000); const list = await ChatMessage.find({ roomId: x._id, updatedAt: { $gt: since } }).sort({ createdAt: 1 }).limit(200).lean(); if (list.some((m) => !same(m.userId, req.user.id))) await markRead(x._id, req.user.id); open = { messages: list.map((m) => showMsg(m, req.user.id)), seen: await seenTimes(x, req.user.id), blocked: await blocked(req, x) }; }
  const rooms = await roomList(req); res.json({ now, rooms, counts: await counts(req, rooms), open });
}));
r.get('/me/community/people', ah(async (req, res) => {
  const { staffDirect } = await everyoneRoom(); const hr = isHr(req.user); const users = [...(await usersById((await User.find({ active: { $ne: false }, _id: { $ne: req.user.id } }).select('_id').lean()).map((u) => u._id))).values()].map(card).filter((u) => u.here && (hr || u.hr || staffDirect));
  const logins = hr ? await loginsOf() : null; const none = hr ? (await Employee.find(STILL_HERE).select('fullName department').lean()).filter((e) => !logins.has(String(e._id))) : [];
  res.json({ people: users.sort((a, b) => b.hr - a.hr || a.name.localeCompare(b.name)), withoutLogin: none.map((e) => ({ name: e.fullName, department: e.department })), staffDirect });
}));
r.post('/me/community/rooms', ah(async (req, res) => { // open (or start) a chat: { userId } or { team } or { employeeId }
  const b = z.object({ userId: oid.optional(), employeeId: oid.optional(), team: z.string().max(80).optional() }).parse(req.body);
  if (b.team) { if (!isHr(req.user) && (await meEmp(req))?.department !== b.team) throw fail(403, 'You can only open your own team’s chat.'); if (!(await Employee.exists({ department: b.team, ...STILL_HERE }))) throw fail(404, 'Team not found'); return res.json({ _id: (await room(`team:${b.team}`, { kind: 'team', department: b.team }))._id }); }
  const u = await User.findOne(b.userId ? { _id: b.userId } : { employeeId: b.employeeId || null }).populate('employeeId', 'fullName status').lean(); if (!u || !card(u).here) throw fail(404, 'This person has no app login yet, so they can’t get messages.'); if (same(u._id, req.user.id)) throw fail(400, 'Choose someone else to message.');
  const why = whyNotPost({ kind: 'direct' }, { isHr: isHr(req.user), otherIsHr: isHr(u), staffDirect: (await everyoneRoom()).staffDirect }); if (why) throw fail(403, why);
  res.json({ _id: (await room(directKey(u._id, req.user.id), { kind: 'direct', memberIds: [u._id, req.user.id] }))._id });
}));
r.get('/me/community/rooms/:id/messages', ah(async (req, res) => {
  const x = await openRoom(req, req.params.id); const before = req.query.before ? new Date(String(req.query.before)) : null; if (before && Number.isNaN(+before)) throw fail(400, 'Invalid date'); const now = new Date();
  const list = await ChatMessage.find({ roomId: x._id, ...(before ? { createdAt: { $lt: before } } : {}) }).sort({ createdAt: -1 }).limit(51).lean(); if (!before) await markRead(x._id, req.user.id);
  res.json({ now, messages: list.slice(0, 50).reverse().map((m) => showMsg(m, req.user.id)), more: list.length > 50, seen: await seenTimes(x, req.user.id), blocked: await blocked(req, x) });
}));
r.post('/me/community/rooms/:id/messages', sendLimit, ah(async (req, res) => {
  const b = z.object({ text: z.string().trim().max(4000).default(''), file: Upload, replyTo: oid.optional() }).parse(req.body); if (!b.text && !b.file) throw fail(400, 'Write a message first.');
  const x = await openRoom(req, req.params.id); const why = await blocked(req, x); if (why) throw fail(403, why);
  const to = b.replyTo ? await ChatMessage.findOne({ _id: b.replyTo, roomId: x._id, removedAt: null }).lean() : null; const name = (await meEmp(req))?.fullName || req.user.name;
  const m = await ChatMessage.create({ roomId: x._id, userId: req.user.id, name, text: b.text, file: await store(req, b.file), replyTo: to ? { id: to._id, name: to.name, text: preview(to) } : undefined });
  await ChatRoom.updateOne({ _id: x._id }, { $set: { lastAt: m.createdAt, lastText: preview(m), lastBy: name, lastUserId: req.user.id } }); await markRead(x._id, req.user.id); if (x.kind === 'direct' || x.kind === 'group') pushMessage(x.memberIds.filter((id) => !same(id, req.user.id)), name, x.kind === 'group' ? x.name : ''); res.status(201).json(showMsg(m.toObject(), req.user.id));
}));
r.get('/me/community/messages/:id/file', ah(async (req, res) => { const m = await ChatMessage.findOne({ _id: req.params.id, removedAt: null }).lean(); if (!m) throw fail(404, 'This message was removed.'); await openRoom(req, m.roomId); await sendFile(req, res, m.file); }));
r.delete('/me/community/messages/:id', ah(async (req, res) => {
  const m = await ChatMessage.findOne({ _id: req.params.id, removedAt: null }); if (!m) throw fail(404, 'This message was already removed.'); const x = await openRoom(req, m.roomId); const own = same(m.userId, req.user.id);
  if (!own && (!isHr(req.user) || x.kind === 'direct')) throw fail(403, 'You can only remove your own messages.');
  if (!own) await audit(req, 'community.message.remove', 'ChatMessage', m._id, { by: m.name, room: x.department || 'Everyone', text: m.text?.slice(0, 300) }, null);
  m.removedAt = new Date(); m.removedBy = req.user.id; m.text = ''; m.file = undefined; await m.save(); if (x.lastAt && +x.lastAt === +m.createdAt) await ChatRoom.updateOne({ _id: x._id }, { $set: { lastText: 'Message removed' } }); res.json({ ok: true });
}));
/** Something unpleasant? This sends that one message to HR, and nothing else from the chat. */
r.post('/me/community/messages/:id/report', ah(async (req, res) => {
  const m = await ChatMessage.findOne({ _id: req.params.id, removedAt: null }).lean(); if (!m) throw fail(404, 'This message was already removed.'); await openRoom(req, m.roomId); if (same(m.userId, req.user.id)) throw fail(400, 'This is your own message.');
  const key = `report:${m._id}:${req.user.id}`; if (!(await Notification.exists({ dedupeKey: key }))) await Notification.create({ audience: 'hr', severity: 'warn', title: `${req.user.name} reported a message`, body: `${m.name} wrote: “${preview(m)}”`, link: '#chat', dedupeKey: key }); await audit(req, 'community.message.report', 'ChatMessage', m._id, null, { by: m.name }); res.json({ ok: true });
}));
// ---------------- Groups people make themselves
const GroupBody = z.object({ name: z.string().trim().min(2).max(60), userIds: z.array(oid).max(200) });
const mayGroup = async (req) => { if (!isHr(req.user) && !req.user.roles.includes('manager') && !(await everyoneRoom()).staffDirect) throw fail(403, 'HR has turned off chats between colleagues.'); };
const realPeople = async (ids) => [...(await usersById(ids)).values()].map(card).filter((u) => u.here).map((u) => String(u.userId));
const groupFor = async (req, own) => { const x = await ChatRoom.findOne({ _id: req.params.id, kind: 'group', memberIds: req.user.id }); if (!x) throw fail(404, 'This group is not available to you.'); if (own && !same(x.ownerId, req.user.id)) throw fail(403, 'Only the person who made the group can change it.'); return x; };
const say = async (x, req, text) => { const name = (await meEmp(req))?.fullName || req.user.name; const m = await ChatMessage.create({ roomId: x._id, userId: req.user.id, name, text }); await ChatRoom.updateOne({ _id: x._id }, { $set: { lastAt: m.createdAt, lastText: text, lastBy: name, lastUserId: req.user.id } }); };
r.post('/me/community/groups', sendLimit, ah(async (req, res) => {
  const b = GroupBody.parse(req.body); await mayGroup(req); const others = (await realPeople(b.userIds)).filter((id) => !same(id, req.user.id)); if (!others.length) throw fail(400, 'Choose at least one person.'); const x = await ChatRoom.create({ key: `group:${randomUUID()}`, kind: 'group', name: b.name, ownerId: req.user.id, memberIds: [...new Set([String(req.user.id), ...others])] });
  await say(x, req, `made the group “${b.name}”`); await markRead(x._id, req.user.id); await audit(req, 'community.group.create', 'ChatRoom', x._id, null, { name: b.name, members: x.memberIds.length }); res.status(201).json({ _id: x._id });
}));
r.get('/me/community/groups/:id', ah(async (req, res) => { const x = await groupFor(req); const people = [...(await usersById(x.memberIds)).values()].map(card); res.json({ _id: x._id, name: x.name, owner: same(x.ownerId, req.user.id), members: people.map((u) => ({ userId: u.userId, name: u.name, jobTitle: u.jobTitle, owner: same(u.userId, x.ownerId) })) }); }));
r.put('/me/community/groups/:id', ah(async (req, res) => { const b = GroupBody.parse(req.body); const x = await groupFor(req, true); x.name = b.name; x.memberIds = [...new Set([String(req.user.id), ...(await realPeople(b.userIds))])]; if (x.memberIds.length < 2) throw fail(400, 'A group needs at least two people.'); await x.save(); await audit(req, 'community.group.update', 'ChatRoom', x._id, null, { name: b.name, members: x.memberIds.length }); res.json({ ok: true }); }));
r.post('/me/community/groups/:id/leave', ah(async (req, res) => { const x = await groupFor(req); await say(x, req, 'left the group'); x.memberIds = x.memberIds.filter((m) => !same(m, req.user.id)); if (same(x.ownerId, req.user.id)) x.ownerId = x.memberIds[0]; await x.save(); res.json({ ok: true }); }));
/** HR turns something a person wrote in chat into a tracked question on the helpdesk. */
r.post('/community/messages/:id/ticket', HR, ah(async (req, res) => {
  const b = z.object({ topicId: oid.optional() }).parse(req.body); const m = await ChatMessage.findOne({ _id: req.params.id, removedAt: null }).lean(); if (!m) throw fail(404, 'This message was removed.'); await openRoom(req, m.roomId); const u = await User.findById(m.userId).select('employeeId').lean(); if (!u?.employeeId) throw fail(400, 'This person has no employee record.');
  if (await HelpTicket.exists({ source: `chat:${m._id}` })) throw fail(409, 'This message is already on the helpdesk.'); const text = m.text || m.file?.name || 'File'; const t = await ask(req, { employeeId: u.employeeId, topicId: b.topicId, subject: text.replace(/\s+/g, ' ').slice(0, 100).padEnd(3, '.'), text, file: m.file?.storageKey ? m.file : undefined, source: `chat:${m._id}`, from: { userId: m.userId, name: m.name } });
  await tellEmployee(u.employeeId, { title: 'HR is tracking your question', body: `${t.reference} · you can follow it in Help.`, link: '#help' }); res.status(201).json({ reference: t.reference });
}));
r.patch('/community/chat', HR, ah(async (req, res) => { const b = z.object({ postPolicy: z.enum(['everyone', 'hr']).optional(), staffDirect: z.boolean().optional() }).parse(req.body); const x = await everyoneRoom(); await ChatRoom.updateOne({ _id: x._id }, { $set: b }); await audit(req, 'community.chat.settings', 'ChatRoom', x._id, { postPolicy: x.postPolicy, staffDirect: x.staffDirect }, b); res.json({ ok: true }); }));

// =============================================================== Acknowledgements
const lines = (s) => (s?.strokes ? JSON.parse(s.strokes) : undefined); // a drawn signature is stored as text
const showForm = (f, sig) => ({ _id: f._id, title: f.title, titleAr: f.titleAr, body: f.body, bodyAr: f.bodyAr, mode: f.mode, dueDate: f.dueDate, status: f.status, hash: f.textHash, file: fileInfo(f.file), by: f.createdByName || 'HR', byUserId: f.createdBy, at: f.createdAt, signed: sig ? { at: sig.at, mode: sig.mode, typedName: sig.typedName, strokes: lines(sig) } : null });
r.get('/me/community/acks', ah(async (req, res) => {
  const emp = await meEmp(req); if (!emp) return res.json([]);
  const sigs = await AckSignature.find({ employeeId: emp._id }).lean(); const by = new Map(sigs.map((s) => [String(s.ackId), s]));
  const list = await Acknowledgement.find({ $or: [{ $and: [{ status: 'open' }, audienceQuery(emp)] }, { _id: { $in: sigs.map((s) => s.ackId) } }] }).sort({ createdAt: -1 }).limit(200).lean();
  res.json(list.map((f) => showForm(f, by.get(String(f._id)))));
}));
r.post('/me/community/acks/:id/sign', ah(async (req, res) => {
  const b = z.object({ hash: z.string().length(64), agree: z.literal(true), typedName: z.string().trim().max(120).optional(), strokes: z.any().optional() }).parse(req.body); const emp = await meEmp(req); if (!emp) throw fail(400, 'Your login is not linked to an employee record.');
  const f = await Acknowledgement.findById(req.params.id).lean(); if (!f || !isFor(f, emp)) throw fail(404, 'This form is not for you, or it was removed.'); if (f.status !== 'open') throw fail(409, 'This form is closed.');
  if (f.textHash !== b.hash) throw fail(409, 'HR changed this text while you were reading. Please read it again.');
  let mode = 'tick', strokes, typedName; if (f.mode === 'sign') { strokes = cleanStrokes(b.strokes); typedName = b.typedName; if (strokes) { mode = 'drawn'; typedName = undefined; } else if (typedName && typedName.length >= 3) mode = 'typed'; else throw fail(400, 'Draw your signature, or type your full name.'); }
  try { await AckSignature.create({ ackId: f._id, employeeId: emp._id, userId: req.user.id, name: emp.fullName, mode, typedName, strokes: strokes && JSON.stringify(strokes), textHash: f.textHash, at: new Date(), ip: req.ip, device: String(req.get('user-agent') || '').slice(0, 200) }); } catch (e) { if (e?.code === 11000) throw fail(409, 'You have already signed this.'); throw e; }
  await audit(req, 'acknowledgement.sign', 'Acknowledgement', f._id, null, { title: f.title, mode, textHash: f.textHash }); res.status(201).json({ ok: true });
}));
const canSee = async (req) => { const f = await Acknowledgement.findById(req.params.id).lean(); const emp = await meEmp(req); if (!f || !(isHr(req.user) || isFor(f, emp) || (emp && (await AckSignature.exists({ ackId: f._id, employeeId: emp._id }))))) throw fail(404, 'This form is not for you, or it was removed.'); return f; };
r.get('/me/community/acks/:id/file', ah(async (req, res) => sendFile(req, res, (await canSee(req)).file)));

async function progress(f) {
  const [people, sigs, logins] = await Promise.all([peopleFor(f), AckSignature.find({ ackId: f._id }).lean(), loginsOf()]); const by = new Map(sigs.map((s) => [String(s.employeeId), s])); const here = new Set(people.map((e) => String(e._id)));
  const rows = people.map((e) => { const s = by.get(String(e._id)); return { _id: e._id, name: e.fullName, employeeNo: e.employeeNo, department: e.department, login: logins.has(String(e._id)), signedAt: s?.at || null, mode: s?.mode || null, typedName: s?.typedName, strokes: lines(s) }; });
  const gone = sigs.filter((s) => !here.has(String(s.employeeId))).map((s) => ({ _id: s.employeeId, name: s.name, department: '', login: false, signedAt: s.at, mode: s.mode, typedName: s.typedName, strokes: lines(s), left: true })); // signed, then left or moved team: the record stays
  return { rows: [...rows, ...gone], total: rows.length, done: rows.filter((x) => x.signedAt).length };
}
const adminForm = (f, p) => ({ ...showForm(f), to: audienceLabel(f), audience: { audience: f.audience, departments: f.departments, employeeIds: f.employeeIds }, remindedAt: f.remindedAt, total: p.total, done: p.done, noLogin: p.rows.filter((x) => !x.login && !x.signedAt).length, canRemind: p.rows.filter((x) => (x.login || channels().email || channels().whatsapp) && !x.signedAt).length, anySigned: p.rows.some((x) => x.signedAt) });
const getForm = async (id) => { const f = await Acknowledgement.findById(id).lean(); if (!f) throw fail(404, 'Form not found'); return f; };
r.get('/community/acks', HR, ah(async (req, res) => { const list = await Acknowledgement.find().sort({ status: -1, createdAt: -1 }).limit(100).lean(); res.json(await Promise.all(list.map(async (f) => adminForm(f, await progress(f))))); }));
r.get('/community/acks/:id', HR, ah(async (req, res) => { const f = await getForm(req.params.id); const p = await progress(f); res.json({ ...adminForm(f, p), people: p.rows }); }));
const FormBody = z.object({ title: z.string().trim().min(3).max(140), titleAr: z.string().max(140).optional(), body: z.string().trim().min(10, 'Write what people are agreeing to.').max(20000), bodyAr: z.string().max(20000).optional(), mode: z.enum(['tick', 'sign']).default('tick'), dueDate: ymd.optional().nullable(), file: Upload, replaces: oid.optional(), ...Audience });
r.post('/community/acks', HR, ah(async (req, res) => {
  const { file, replaces, ...b } = checkAudience(FormBody.parse(req.body)); if (b.dueDate && b.dueDate < new Date().toISOString().slice(0, 10)) throw fail(400, 'The due date is in the past.');
  const old = replaces ? await getForm(replaces) : null; const f = { ...b, dueDate: b.dueDate || undefined, file: (await store(req, file)) || (old?.file?.storageKey ? old.file : undefined) };
  const a = (await Acknowledgement.create({ ...f, textHash: textHash(f), replaces, createdBy: req.user.id, createdByName: req.user.name })).toObject(); if (old) await Acknowledgement.updateOne({ _id: old._id }, { $set: { status: 'closed', closedAt: new Date() } });
  await audit(req, 'acknowledgement.create', 'Acknowledgement', a._id, null, { title: a.title, to: audienceLabel(a), mode: a.mode, textHash: a.textHash }); const people = await peopleFor(a); await askToSign(a, people); res.status(201).json({ _id: a._id, ...(await reach(people)) });
}));
r.patch('/community/acks/:id', HR, ah(async (req, res) => {
  const f = await getForm(req.params.id); const raw = FormBody.omit({ file: true, replaces: true }).partial().parse(req.body); const b = Object.fromEntries(Object.entries(raw).filter(([k]) => k in req.body)); const text = ['title', 'titleAr', 'body', 'bodyAr', 'mode'].some((k) => k in b && (b[k] || '') !== (f[k] || ''));
  if (text && (await AckSignature.exists({ ackId: f._id }))) throw fail(409, 'People have already signed this text, so it can’t change. Make a new version instead.');
  const next = { ...f, ...b }; if (b.audience) checkAudience(next); const set = { ...b, ...(b.audience ? { departments: next.departments, employeeIds: next.employeeIds } : {}), textHash: textHash(next) }; if (set.dueDate === null) { delete set.dueDate; await Acknowledgement.updateOne({ _id: f._id }, { $unset: { dueDate: 1 } }); }
  const before = b.audience ? new Set((await peopleFor(f)).map((e) => String(e._id))) : null; await Acknowledgement.updateOne({ _id: f._id }, { $set: set }); if (before) await askToSign(next, (await unsignedFor(next)).filter((e) => !before.has(String(e._id))));
  await audit(req, 'acknowledgement.update', 'Acknowledgement', f._id, null, { changed: Object.keys(b) }); res.json({ ok: true });
}));
r.post('/community/acks/:id/remind', HR, ah(async (req, res) => {
  const f = await getForm(req.params.id); if (f.status !== 'open') throw fail(400, 'This form is closed.'); if (f.remindedAt && Date.now() - f.remindedAt < 3600e3) throw fail(429, 'You sent a reminder less than an hour ago. Give people a little time.');
  const all = await unsignedFor(f); const logins = await loginsOf(); const ch = channels(); const people = all.filter((e) => logins.has(String(e._id)) || (ch.email && e.email) || (ch.whatsapp && e.phone)); if (!people.length) throw fail(400, 'Nobody left can be reached. Create their app logins first.'); // don’t claim to remind people who can’t get it
  await askToSign(f, people, { again: true }); await Acknowledgement.updateOne({ _id: f._id }, { $set: { remindedAt: new Date() } }); await audit(req, 'acknowledgement.remind', 'Acknowledgement', f._id, null, { people: people.length }); res.json({ told: people.length });
}));
r.post('/community/acks/:id/status', HR, ah(async (req, res) => { const { status } = z.object({ status: z.enum(['open', 'closed']) }).parse(req.body); const f = await getForm(req.params.id); await Acknowledgement.updateOne({ _id: f._id }, { $set: { status, closedAt: status === 'closed' ? new Date() : null } }); await audit(req, `acknowledgement.${status}`, 'Acknowledgement', f._id, { status: f.status }, { status }); res.json({ ok: true }); }));
r.get('/community/acks/:id/record.pdf', HR, ah(async (req, res) => {
  const f = await getForm(req.params.id); const p = await progress(f); const est = await Establishment.findOne().sort({ createdAt: 1 }).lean(); await audit(req, 'acknowledgement.export', 'Acknowledgement', f._id, null, { format: 'pdf' });
  sendPdf(res, await sealedPdf(req, { kind: 'acknowledgement', title: `Signatures: ${f.title}` }, (s) => ackPdf({ form: f, to: audienceLabel(f), rows: p.rows, total: p.total, done: p.done, establishment: est || { name: '' }, seal: s, issuedBy: req.user.name })), `signatures-${f.title}.pdf`);
}));
r.get('/community/acks/:id/record.csv', HR, ah(async (req, res) => {
  const f = await getForm(req.params.id); const p = await progress(f); await audit(req, 'acknowledgement.export', 'Acknowledgement', f._id, null, { format: 'csv' });
  sendCsv(res, toCsv(['Employee no.', 'Name', 'Team', 'Status', 'Signed at (UTC)', 'How', 'Typed name'], p.rows.map((x) => [x.employeeNo || '', x.name, x.department || '', x.signedAt ? 'Signed' : 'Waiting', x.signedAt ? new Date(x.signedAt).toISOString() : '', { tick: 'Ticked', typed: 'Typed name', drawn: 'Drawn signature' }[x.mode] || '', x.typedName || ''])), `signatures-${f.title}.csv`);
}));

export default r;
