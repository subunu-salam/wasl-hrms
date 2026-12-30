// Helpdesk (questions, topics, ready answers), stand-in approvers and the company's approval rules.
// A question is seen by the person who asked, the person in charge of its topic and HR. Nobody else.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { Employee, User } from '../../models/index.js';
import { HelpTopic, HelpArticle, HelpTicket, StandIn, WorkOptions } from '../models.js';
import { authenticate, requireRole, restrictEmployees, audit, ah } from '../../middleware/auth.js';
import { today, options } from '../lib/standins.js';
import { tellEmployee, tellUser, tellHr } from '../lib/tell.js';
import { searchHelp, dueIn, daysBetween } from '../lib/workRules.js';
import { z, fail, money, ymd, oid, Upload, store, fileInfo, sendFile } from './_util.js';

const r = Router();
r.use(authenticate, restrictEmployees);
const HR = requireRole('hr_admin');
const STAFF = requireRole('hr_admin', 'manager', 'payroll_maker', 'payroll_checker');
const isHr = (user) => user.roles.some((x) => x === 'hr_admin' || x === 'owner');
const same = (a, b) => String(a || '') === String(b || '');
const sendLimit = rateLimit({ windowMs: 60 * 1000, max: 20, keyGenerator: (req) => req.user.id, standardHeaders: true, legacyHeaders: false, message: { error: 'You are sending very quickly. Wait a moment.' } });
const ref = () => `Q-${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 4)}`.toUpperCase();
const names = async (ids) => new Map((await User.find({ _id: { $in: ids.filter(Boolean) } }).select('name').lean()).map((u) => [String(u._id), u.name]));

// =============================================================== Asking
const showArticle = (a) => ({ _id: a._id, topicId: a.topicId, question: a.question, answer: a.answer, questionAr: a.questionAr, answerAr: a.answerAr, helped: a.helped });
r.get('/me/help', ah(async (req, res) => {
  const [topics, articles] = await Promise.all([HelpTopic.find({ active: true }).sort({ name: 1 }).lean(), HelpArticle.find().sort({ helped: -1 }).lean()]); const own = isHr(req.user) || topics.some((t) => same(t.ownerUserId, req.user.id)) || !!(await HelpTicket.exists({ assignedTo: req.user.id }));
  res.json({ topics: topics.map((t) => ({ _id: t._id, name: t.name, nameAr: t.nameAr, answerDays: t.answerDays })), articles: articles.map(showArticle), answers: own });
}));
r.get('/me/help/search', ah(async (req, res) => { const q = z.string().min(2).max(300).parse(req.query.q); res.json(searchHelp(q, await HelpArticle.find().lean()).map((a) => ({ ...showArticle(a), score: Math.round(a.score * 100) / 100 }))); }));
r.post('/me/help/articles/:id/helped', ah(async (req, res) => { await HelpArticle.updateOne({ _id: req.params.id }, { $inc: { helped: 1 } }); res.json({ ok: true }); }));

const canAnswer = (req, t) => isHr(req.user) || same(t.assignedTo, req.user.id);
async function openTicket(req) { const t = await HelpTicket.findById(req.params.id).populate('employeeId', 'fullName department jobTitle'); if (!t || !(same(t.employeeId?._id, req.user.employeeId) || canAnswer(req, t))) throw fail(404, 'This question is not available to you.'); return t; }
const late = (t) => t.status === 'open' && t.dueAt && new Date(t.dueAt) < new Date();
const row = (t, topics, people) => ({ _id: t._id, reference: t.reference, subject: t.subject, topicId: t.topicId, topic: topics.get(String(t.topicId)) || 'Other', employee: t.employeeId?.fullName ? { name: t.employeeId.fullName, department: t.employeeId.department } : undefined, assignedTo: t.assignedTo, assignee: people.get(String(t.assignedTo)) || 'HR', status: t.status, late: !!late(t), dueAt: t.dueAt, at: t.createdAt, replies: t.thread.length - 1, reopened: t.reopened });
async function rows(list) { const [topics, people] = await Promise.all([HelpTopic.find().select('name').lean(), names(list.map((t) => t.assignedTo))]); const byTopic = new Map(topics.map((t) => [String(t._id), t.name])); return list.map((t) => row(t, byTopic, people)); }
r.get('/me/help/tickets', ah(async (req, res) => res.json(req.user.employeeId ? await rows(await HelpTicket.find({ employeeId: req.user.employeeId }).sort({ updatedAt: -1 }).limit(60).lean()) : [])));
/** Create a question. Shared with "Make a request" in chat. */
export async function ask(req, { employeeId, topicId, subject, text, file, source = 'app', from }) {
  const topic = topicId ? await HelpTopic.findOne({ _id: topicId, active: true }).lean() : null; if (topicId && !topic) throw fail(404, 'Choose a topic from the list.');
  const t = await HelpTicket.create({ reference: ref(), employeeId, topicId: topic?._id, assignedTo: topic?.ownerUserId, subject, thread: [{ by: from.userId, name: from.name, staff: false, text, file, at: new Date() }], dueAt: dueIn(topic?.answerDays ?? 2), source });
  const n = { title: `New question: ${subject}`, body: `${from.name}${topic ? ` · ${topic.name}` : ''}`, link: '#help' }; await (topic?.ownerUserId ? tellUser(topic.ownerUserId, n) : tellHr(n)); await audit(req, 'help.ask', 'HelpTicket', t._id, null, { reference: t.reference, topic: topic?.name, source }); return t;
}
r.post('/me/help/tickets', sendLimit, ah(async (req, res) => {
  const b = z.object({ topicId: oid.optional(), subject: z.string().trim().min(3).max(160), text: z.string().trim().min(3).max(4000), file: Upload }).parse(req.body); const e = req.user.employeeId && (await Employee.findById(req.user.employeeId).select('fullName').lean()); if (!e) throw fail(400, 'Your login is not linked to an employee record.');
  const t = await ask(req, { employeeId: e._id, topicId: b.topicId, subject: b.subject, text: b.text, file: await store(req, b.file), from: { userId: req.user.id, name: e.fullName } }); res.status(201).json({ _id: t._id, reference: t.reference, dueAt: t.dueAt });
}));
r.get('/me/help/tickets/:id', ah(async (req, res) => {
  const t = await openTicket(req); const answers = canAnswer(req, t); const topic = t.topicId ? await HelpTopic.findById(t.topicId).lean() : null; const [x] = await rows([t.toObject()]);
  res.json({ ...x, mine: same(t.employeeId?._id, req.user.employeeId), canAnswer: answers, thread: t.thread.map((m, i) => ({ i, name: m.name, staff: m.staff, mine: same(m.by, req.user.id), text: m.text, at: m.at, file: fileInfo(m.file) })), ...(answers ? { ready: topic?.replies || [] } : {}) });
}));
r.get('/me/help/tickets/:id/file/:i', ah(async (req, res) => sendFile(req, res, (await openTicket(req)).thread[Number(req.params.i)]?.file)));
r.post('/me/help/tickets/:id/reply', sendLimit, ah(async (req, res) => {
  const b = z.object({ text: z.string().trim().max(4000).default(''), file: Upload, solved: z.boolean().default(false) }).parse(req.body); if (!b.text && !b.file) throw fail(400, 'Write an answer first.'); const t = await openTicket(req); const staff = canAnswer(req, t) && !same(t.employeeId?._id, req.user.employeeId); if (t.status === 'solved' && staff) throw fail(409, 'This question is already solved.');
  t.thread.push({ by: req.user.id, name: staff ? req.user.name : t.employeeId.fullName, staff, text: b.text, file: await store(req, b.file), at: new Date() });
  if (staff) { t.firstReplyAt ||= new Date(); t.status = 'answered'; if (!t.assignedTo) t.assignedTo = req.user.id; await tellEmployee(t.employeeId._id, { title: `Answer to “${t.subject}”`, body: 'Open Help to read it and tell us if it is solved.', link: '#help' }); }
  else { if (t.status === 'solved') t.reopened += 1; t.status = 'open'; t.solvedAt = undefined; t.dueAt = dueIn(1); const n = { title: `${t.employeeId.fullName} replied`, body: t.subject, link: '#help' }; await (t.assignedTo ? tellUser(t.assignedTo, n) : tellHr(n)); }
  await t.save(); res.status(201).json({ ok: true, status: t.status });
}));
/** The person who asked decides whether it is solved. */
r.post('/me/help/tickets/:id/solved', ah(async (req, res) => {
  const { solved } = z.object({ solved: z.boolean() }).parse(req.body); const t = await openTicket(req); const mine = same(t.employeeId?._id, req.user.employeeId); if (!mine && !canAnswer(req, t)) throw fail(403, 'Only the person who asked can close this.');
  if (solved) Object.assign(t, { status: 'solved', solvedAt: new Date(), solvedBy: mine ? 'employee' : 'desk' }); else { if (t.status === 'solved') t.reopened += 1; Object.assign(t, { status: 'open', solvedAt: undefined, dueAt: dueIn(1) }); if (mine) { const n = { title: 'Question is not solved yet', body: `${t.employeeId.fullName} · ${t.subject}`, link: '#help', severity: 'warn' }; await (t.assignedTo ? tellUser(t.assignedTo, n) : tellHr(n)); } }
  await t.save(); await audit(req, solved ? 'help.solved' : 'help.reopen', 'HelpTicket', t._id, null, { reference: t.reference }); res.json({ ok: true, status: t.status });
}));

// =============================================================== Answering
r.get('/me/help/desk', ah(async (req, res) => { const show = z.enum(['open', 'answered', 'solved']).default('open').parse(req.query.status); const q = isHr(req.user) ? {} : { assignedTo: req.user.id }; const [list, open, answered] = await Promise.all([HelpTicket.find({ ...q, status: show }).sort(show === 'open' ? { dueAt: 1 } : { updatedAt: -1 }).limit(200).populate('employeeId', 'fullName department').lean(), HelpTicket.countDocuments({ ...q, status: 'open' }), HelpTicket.countDocuments({ ...q, status: 'answered' })]); res.json({ tickets: await rows(list), counts: { open, answered } }); }));
r.patch('/help/tickets/:id', HR, ah(async (req, res) => {
  const b = z.object({ assignedTo: oid.nullable().optional(), topicId: oid.optional() }).parse(req.body); const t = await HelpTicket.findById(req.params.id); if (!t) throw fail(404, 'Question not found');
  if (b.topicId) { const topic = await HelpTopic.findById(b.topicId).lean(); if (!topic) throw fail(404, 'Topic not found'); t.topicId = topic._id; if (!('assignedTo' in b)) t.assignedTo = topic.ownerUserId; }
  if ('assignedTo' in b) { if (b.assignedTo && !(await User.exists({ _id: b.assignedTo, active: { $ne: false } }))) throw fail(404, 'Person not found'); t.assignedTo = b.assignedTo || undefined; }
  await t.save(); if (t.assignedTo && !same(t.assignedTo, req.user.id)) await tellUser(t.assignedTo, { title: `Question for you: ${t.subject}`, body: t.reference, link: '#help' }); await audit(req, 'help.assign', 'HelpTicket', t._id, null, b); res.json({ ok: true });
}));
const TopicBody = z.object({ name: z.string().trim().min(2).max(60), nameAr: z.string().max(60).optional(), ownerUserId: oid.nullable().optional(), answerDays: z.number().int().min(0).max(30).default(2), replies: z.array(z.object({ title: z.string().trim().min(1).max(60), text: z.string().trim().min(1).max(2000) })).max(30).default([]), active: z.boolean().default(true) });
const ArticleBody = z.object({ topicId: oid.optional().nullable(), question: z.string().trim().min(5).max(200), answer: z.string().trim().min(5).max(5000), questionAr: z.string().max(200).optional(), answerAr: z.string().max(5000).optional() });
r.get('/help/setup', HR, ah(async (req, res) => { const [topics, articles, users] = await Promise.all([HelpTopic.find().sort({ active: -1, name: 1 }).lean(), HelpArticle.find().sort({ question: 1 }).lean(), User.find({ active: { $ne: false } }).select('name employeeId').populate('employeeId', 'fullName jobTitle').lean()]); res.json({ topics, articles, people: users.map((u) => ({ _id: u._id, name: u.employeeId?.fullName || u.name, jobTitle: u.employeeId?.jobTitle || '' })).sort((a, b) => a.name.localeCompare(b.name)) }); }));
for (const [path, Model, Body, label] of [['topics', HelpTopic, TopicBody, 'HelpTopic'], ['articles', HelpArticle, ArticleBody, 'HelpArticle']]) {
  r.post(`/help/${path}`, HR, ah(async (req, res) => { const x = await Model.create({ ...Body.parse(req.body), updatedBy: req.user.id }); await audit(req, 'help.setup', label, x._id, null, { name: x.name || x.question }); res.status(201).json(x); }));
  r.patch(`/help/${path}/:id`, HR, ah(async (req, res) => { const b = Body.partial().parse(req.body); const sent = Object.fromEntries(Object.entries(b).filter(([k]) => k in req.body)); const x = await Model.findByIdAndUpdate(req.params.id, { $set: sent }, { new: true }); if (!x) throw fail(404, 'Not found'); await audit(req, 'help.setup', label, x._id, null, { changed: Object.keys(sent) }); res.json(x); }));
}
r.delete('/help/articles/:id', HR, ah(async (req, res) => { const a = await HelpArticle.findByIdAndDelete(req.params.id); if (!a) throw fail(404, 'Not found'); await audit(req, 'help.setup', 'HelpArticle', a._id, { question: a.question }, null); res.json({ ok: true }); }));
r.get('/help/report', HR, ah(async (req, res) => {
  const days = z.coerce.number().int().min(7).max(365).default(30).parse(req.query.days); const list = await HelpTicket.find({ createdAt: { $gte: new Date(Date.now() - days * 864e5) } }).lean(); const topics = new Map((await HelpTopic.find().select('name').lean()).map((t) => [String(t._id), t.name]));
  const hours = (a, b) => (+new Date(a) - +new Date(b)) / 3600e3; const avg = (x) => (x.length ? Math.round((x.reduce((a, v) => a + v, 0) / x.length) * 10) / 10 : null); const sum = (l) => ({ total: l.length, open: l.filter((t) => t.status === 'open').length, late: l.filter(late).length, solved: l.filter((t) => t.status === 'solved').length, reopened: l.filter((t) => t.reopened).length, firstReplyHours: avg(l.filter((t) => t.firstReplyAt).map((t) => hours(t.firstReplyAt, t.createdAt))), solveHours: avg(l.filter((t) => t.solvedAt).map((t) => hours(t.solvedAt, t.createdAt))) });
  const by = {}; for (const t of list) (by[topics.get(String(t.topicId)) || 'Other'] ||= []).push(t); res.json({ days, ...sum(list), topics: Object.entries(by).map(([name, l]) => ({ name, ...sum(l) })).sort((a, b) => b.total - a.total) });
}));

// =============================================================== Stand-ins and approval rules
const RANK = ['hr_admin', 'payroll_checker', 'payroll_maker', 'manager'];
const powers = (u) => (u.roles.includes('owner') ? RANK : RANK.filter((x) => u.roles.includes(x)));
/** A stand-in must already be trusted with the same kind of decisions, so covering for someone never hands out new rights. */
const canCover = (from, to) => { const need = powers(from), has = powers(to); return need.length > 0 && need.every((x) => (x === 'manager' ? has.some((h) => h === 'manager' || h === 'hr_admin') : has.includes(x))); };
const showStandIn = (s, me) => ({ _id: s._id, from: s.fromName, to: s.toName, startDate: s.startDate, endDate: s.endDate, state: s.endedAt ? 'ended' : s.endDate < today() ? 'ended' : s.startDate > today() ? 'later' : 'now', mine: same(s.fromUserId, me), forMe: same(s.toUserId, me) });
r.get('/standins', STAFF, ah(async (req, res) => {
  const hr = isHr(req.user); const [list, users] = await Promise.all([StandIn.find(hr ? {} : { $or: [{ fromUserId: req.user.id }, { toUserId: req.user.id }] }).sort({ startDate: -1 }).limit(60).lean(), User.find({ active: { $ne: false }, roles: { $in: ['owner', ...RANK] } }).select('name roles employeeId').populate('employeeId', 'fullName jobTitle status').lean()]);
  const people = users.filter((u) => u.employeeId?.status !== 'exited').map((u) => ({ _id: u._id, name: u.employeeId?.fullName || u.name, jobTitle: u.employeeId?.jobTitle || '', cover: users.filter((x) => !same(x._id, u._id) && x.employeeId?.status !== 'exited' && canCover(u, x)).map((x) => x._id) }));
  res.json({ list: list.map((s) => showStandIn(s, req.user.id)), people, me: req.user.id, canPickOthers: hr });
}));
r.post('/standins', STAFF, ah(async (req, res) => {
  const b = z.object({ fromUserId: oid.optional(), toUserId: oid, startDate: ymd, endDate: ymd }).parse(req.body); const fromId = b.fromUserId || req.user.id; if (!same(fromId, req.user.id) && !isHr(req.user)) throw fail(403, 'You can only choose a stand-in for yourself.'); if (b.endDate < b.startDate) throw fail(400, 'The last day is before the first day.'); if (b.endDate < today()) throw fail(400, 'These days are already over.'); if (daysBetween(b.startDate, b.endDate) > 120) throw fail(400, 'A stand-in can cover up to 120 days.');
  const [from, to] = await Promise.all([fromId, b.toUserId].map((id) => User.findOne({ _id: id, active: { $ne: false } }).populate('employeeId', 'fullName').lean())); if (!from || !to || same(from._id, to._id)) throw fail(400, 'Choose someone else to stand in.');
  if (!canCover(from, to)) throw fail(400, `${to.employeeId?.fullName || to.name} can’t approve this kind of request. Choose someone with the same role.`); if (await StandIn.exists({ fromUserId: from._id, endedAt: null, startDate: { $lte: b.endDate }, endDate: { $gte: b.startDate } })) throw fail(409, 'There is already a stand-in on these days. End that one first.');
  const s = await StandIn.create({ fromUserId: from._id, fromEmployeeId: from.employeeId?._id, fromName: from.employeeId?.fullName || from.name, toUserId: to._id, toEmployeeId: to.employeeId?._id, toName: to.employeeId?.fullName || to.name, startDate: b.startDate, endDate: b.endDate, createdBy: req.user.id });
  await tellUser(to._id, { title: `You are standing in for ${s.fromName}`, body: `${b.startDate} to ${b.endDate}. Their team’s requests show in your Approvals.`, link: '#approvals' }); await audit(req, 'standin.create', 'StandIn', s._id, null, { from: s.fromName, to: s.toName, startDate: b.startDate, endDate: b.endDate }); res.status(201).json(showStandIn(s, req.user.id));
}));
r.post('/standins/:id/end', STAFF, ah(async (req, res) => { const s = await StandIn.findById(req.params.id); if (!s || !(isHr(req.user) || same(s.fromUserId, req.user.id) || same(s.toUserId, req.user.id))) throw fail(404, 'Stand-in not found'); s.endedAt = new Date(); await s.save(); await audit(req, 'standin.end', 'StandIn', s._id, null, { from: s.fromName, to: s.toName }); res.json({ ok: true }); }));

const showOptions = (o) => ({ leaveDays: o.leaveDays ?? null, claimFils: o.claimFils ?? null, tripFils: o.tripFils ?? null, remindDays: o.remindDays ?? 0, birthdays: o.birthdays !== false, anniversaries: o.anniversaries !== false });
r.get('/work-options', STAFF, ah(async (req, res) => res.json({ ...showOptions(await options()), canEdit: isHr(req.user) })));
r.put('/work-options', HR, ah(async (req, res) => {
  const b = z.object({ leaveDays: z.number().int().min(0).max(365).nullable(), claim: money.nullable(), trip: money.nullable(), remindDays: z.number().int().min(0).max(30), birthdays: z.boolean(), anniversaries: z.boolean() }).partial().parse(req.body); const before = showOptions(await options());
  const set = {}, unset = {}; for (const [k, to] of [['leaveDays', 'leaveDays'], ['claim', 'claimFils'], ['trip', 'tripFils'], ['remindDays', 'remindDays'], ['birthdays', 'birthdays'], ['anniversaries', 'anniversaries']]) if (k in req.body) { if (b[k] === null) unset[to] = 1; else set[to] = b[k]; }
  const doc = (await WorkOptions.findOne()) || (await WorkOptions.create({})); await WorkOptions.updateOne({ _id: doc._id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }); const after = showOptions(await options()); await audit(req, 'approval.rules.update', 'WorkOptions', doc._id, before, after); res.json(after);
}));

export default r;
