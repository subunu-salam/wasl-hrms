// Training, projects and timesheets, business trips and field visits.
// /me/... is for everyone about themselves (staff included); the other paths are for HR and managers, inside their own team.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { Employee, Establishment, Attendance } from '../../models/index.js';
import { Course, CourseRecord, Project, Timesheet, Trip, FieldVisit, Loan, ExpenseClaim } from '../models.js';
import { authenticate, requireRole, restrictEmployees, audit, ah } from '../../middleware/auth.js';
import { teamFilter, teamIds, seesPay } from '../../lib/scope.js';
import { audienceQuery, audienceLabel, isFor } from '../lib/community.js';
import { peopleFor, tell, loginsOf } from '../lib/communityJobs.js';
import { decideFilter, assertCanDecide, options, today } from '../lib/standins.js';
import { tellEmployee, tellHr } from '../lib/tell.js';
import { buildSchedule, toCsv } from '../lib/payrollPlus.js';
import { certificatePdf } from '../lib/pdfDocs.js';
import { markQuiz, courseState, addMonths, addDays, mondayOf, weekProblems, projectTotals, monthly, needsHr, daysBetween, MONTH_HOURS } from '../lib/workRules.js';
import { z, fail, money, ymd, oid, sealedPdf, sendPdf, sendCsv, Audience, checkAudience, Upload, store, fileInfo, sendFile } from './_util.js';

const r = Router();
r.use(authenticate, restrictEmployees);
const HR = requireRole('hr_admin');
const MGR = requireRole('hr_admin', 'manager');
const isHr = (user) => user.roles.some((x) => x === 'hr_admin' || x === 'owner');
const same = (a, b) => String(a || '') === String(b || '');
const meEmp = async (req) => { if (req._emp === undefined) req._emp = req.user.employeeId ? await Employee.findById(req.user.employeeId).select('fullName employeeNo department establishmentId joinDate managerId status').lean() : null; return req._emp; };
const needEmp = async (req) => { const e = await meEmp(req); if (!e) throw fail(400, 'Your login is not linked to an employee record.'); return e; };
const who = { path: 'employeeId', select: 'fullName employeeNo department jobTitle' };
const aed = (f) => `AED ${(f / 100).toLocaleString('en-AE')}`;

// =============================================================== Training
const learner = (c, rec, emp) => {
  const state = courseState(rec); const from = new Date(Math.max(+new Date(c.createdAt), +new Date(emp.joinDate || 0)));
  return { _id: c._id, title: c.title, titleAr: c.titleAr, state, questions: c.quiz.length, dueDate: state === 'todo' && c.dueDays ? new Date(+from + c.dueDays * 864e5) : null, passedAt: rec?.passedAt || null, expiresAt: rec?.expiresAt || null, score: rec?.score ?? null, certNo: rec?.certNo || null, tries: rec?.attempts?.length || 0 };
};
r.get('/me/courses', ah(async (req, res) => {
  const emp = await meEmp(req); if (!emp) return res.json([]);
  const recs = await CourseRecord.find({ employeeId: emp._id }).lean(); const by = new Map(recs.map((x) => [String(x.courseId), x]));
  const list = await Course.find({ $or: [{ $and: [{ status: 'open' }, audienceQuery(emp)] }, { _id: { $in: recs.filter((x) => x.passedAt).map((x) => x.courseId) } }] }).sort({ createdAt: -1 }).limit(200).lean();
  res.json(list.map((c) => ({ ...learner(c, by.get(String(c._id)), emp), closed: c.status !== 'open' })));
}));
async function openCourse(req) { // the learner's copy: the right answers stay on the server
  const c = await Course.findById(req.params.id).lean(); const emp = await meEmp(req);
  if (!c || !(isHr(req.user) || (emp && (isFor(c, emp) || (await CourseRecord.exists({ courseId: c._id, employeeId: emp._id })))))) throw fail(404, 'This course is not for you, or it was removed.'); return c;
}
r.get('/me/courses/:id', ah(async (req, res) => {
  const c = await openCourse(req); const emp = await meEmp(req); const rec = emp ? await CourseRecord.findOne({ courseId: c._id, employeeId: emp._id }).lean() : null;
  res.json({ ...(emp ? learner(c, rec, emp) : { _id: c._id, title: c.title, titleAr: c.titleAr }), body: c.body, bodyAr: c.bodyAr, videoUrl: c.videoUrl, file: fileInfo(c.file), passPct: c.passPct, validMonths: c.validMonths, by: c.createdByName, quiz: c.quiz.map((q) => ({ q: q.q, options: q.options })) });
}));
r.get('/me/courses/:id/file', ah(async (req, res) => sendFile(req, res, (await openCourse(req)).file)));
const MAX_TRIES = 5;
r.post('/me/courses/:id/finish', ah(async (req, res) => {
  const { answers } = z.object({ answers: z.array(z.number().int().min(0).max(9).nullable()).max(40).default([]) }).parse(req.body); const emp = await needEmp(req);
  const c = await Course.findById(req.params.id).lean(); if (!c || !isFor(c, emp)) throw fail(404, 'This course is not for you, or it was removed.'); if (c.status !== 'open') throw fail(409, 'This course is closed.');
  if (c.quiz.length && (answers.length !== c.quiz.length || answers.some((a) => a === null))) throw fail(400, 'Answer every question first.');
  const rec = (await CourseRecord.findOne({ courseId: c._id, employeeId: emp._id })) || new CourseRecord({ courseId: c._id, employeeId: emp._id }); const state = courseState(rec); if (state === 'done') throw fail(409, 'You have already passed this course.');
  const now = new Date(); if (rec.attempts.filter((a) => +now - +a.at < 864e5).length >= MAX_TRIES) throw fail(429, `You have used today’s ${MAX_TRIES} tries. Read the course again and come back tomorrow.`);
  const out = markQuiz(c.quiz, answers, c.passPct); rec.attempts.push({ at: now, score: out.score, passed: out.passed });
  if (out.passed) { rec.passedAt = now; rec.score = out.score; rec.expiresAt = c.validMonths ? addMonths(now, c.validMonths) : undefined; rec.certNo ||= `T-${String(c._id).slice(-4)}-${String(emp._id).slice(-4)}`.toUpperCase(); }
  await rec.save(); await audit(req, out.passed ? 'course.pass' : 'course.try', 'Course', c._id, null, { title: c.title, score: out.score });
  res.json({ passed: out.passed, score: out.score, passPct: c.passPct, wrong: out.wrong, expiresAt: rec.expiresAt || null, certNo: rec.certNo || null, triesLeft: MAX_TRIES - rec.attempts.filter((a) => +now - +a.at < 864e5).length });
}));
async function certificate(req, res, courseId, employeeId) {
  const [c, rec, e] = await Promise.all([Course.findById(courseId).lean(), CourseRecord.findOne({ courseId, employeeId }).lean(), Employee.findById(employeeId).lean()]); if (!c || !e || !rec?.passedAt) throw fail(404, 'There is no certificate yet.');
  const est = await Establishment.findById(e.establishmentId).lean();
  sendPdf(res, await sealedPdf(req, { kind: 'certificate', title: `${c.title} · ${e.fullName}`, employeeId: e._id }, (seal) => certificatePdf({ course: c, record: rec, employee: e, establishment: est, seal })), `certificate-${e.employeeNo}.pdf`);
}
r.get('/me/courses/:id/certificate', ah(async (req, res) => certificate(req, res, req.params.id, (await needEmp(req))._id)));
r.get('/courses/:id/certificate/:employeeId', MGR, ah(async (req, res) => { const ids = await teamIds(req); if (ids && !ids.some((x) => same(x, req.params.employeeId))) throw fail(403, 'This person is not in your team.'); await certificate(req, res, req.params.id, req.params.employeeId); }));

const CourseBody = z.object({
  title: z.string().trim().min(3).max(140), titleAr: z.string().max(140).optional(), body: z.string().trim().max(20000).default(''), bodyAr: z.string().max(20000).optional(),
  videoUrl: z.string().url('Paste the full video link, starting with https://').regex(/^https:\/\//, 'The video link must start with https://').max(500).optional().or(z.literal('')), file: Upload, passPct: z.number().int().min(1).max(100).default(80), validMonths: z.number().int().min(0).max(120).default(0), dueDays: z.number().int().min(0).max(365).default(14),
  quiz: z.array(z.object({ q: z.string().trim().min(3).max(300), options: z.array(z.string().trim().min(1).max(160)).min(2).max(6), answer: z.number().int().min(0) }).refine((x) => x.answer < x.options.length, 'Mark the right answer for each question.')).max(40).default([]), ...Audience,
});
async function courseProgress(req, c) {
  const ids = await teamIds(req); const [people, recs, logins] = await Promise.all([peopleFor(c), CourseRecord.find({ courseId: c._id }).lean(), loginsOf()]); const by = new Map(recs.map((x) => [String(x.employeeId), x]));
  return people.filter((e) => !ids || ids.some((x) => same(x, e._id))).map((e) => { const x = by.get(String(e._id)); return { _id: e._id, name: e.fullName, department: e.department, login: logins.has(String(e._id)), state: courseState(x), passedAt: x?.passedAt || null, expiresAt: x?.expiresAt || null, score: x?.score ?? null, tries: x?.attempts?.length || 0 }; });
}
const courseCard = (c, rows) => ({ _id: c._id, title: c.title, to: audienceLabel(c), status: c.status, validMonths: c.validMonths, questions: c.quiz.length, at: c.createdAt, total: rows.length, done: rows.filter((x) => ['done', 'soon'].includes(x.state)).length, expired: rows.filter((x) => x.state === 'expired').length, soon: rows.filter((x) => x.state === 'soon').length });
r.get('/courses', MGR, ah(async (req, res) => res.json(await Promise.all((await Course.find().sort({ status: -1, createdAt: -1 }).limit(100).lean()).map(async (c) => courseCard(c, await courseProgress(req, c)))))));
r.get('/courses/:id', MGR, ah(async (req, res) => { const c = await Course.findById(req.params.id).lean(); if (!c) throw fail(404, 'Course not found'); const people = await courseProgress(req, c); res.json({ ...courseCard(c, people), body: c.body, bodyAr: c.bodyAr, titleAr: c.titleAr, videoUrl: c.videoUrl, file: fileInfo(c.file), passPct: c.passPct, dueDays: c.dueDays, ...(isHr(req.user) ? { quiz: c.quiz } : {}), people }); }));
r.get('/courses/:id/export.csv', MGR, ah(async (req, res) => { const c = await Course.findById(req.params.id).lean(); if (!c) throw fail(404, 'Course not found'); const d = (x) => (x ? new Date(x).toISOString().slice(0, 10) : ''); sendCsv(res, toCsv(['Employee', 'Team', 'Status', 'Passed on', 'Score', 'Valid until'], (await courseProgress(req, c)).map((x) => [x.name, x.department || '', { todo: 'Not done', done: 'Passed', soon: 'Renew soon', expired: 'Expired' }[x.state], d(x.passedAt), x.score ?? '', d(x.expiresAt)])), `training-${c.title}.csv`); }));
r.post('/courses', HR, ah(async (req, res) => {
  const { file, ...b } = checkAudience(CourseBody.parse(req.body)); if (!b.body && !b.videoUrl && !file) throw fail(400, 'Add the text, a video link or a file people should learn from.');
  const c = await Course.create({ ...b, file: await store(req, file), createdBy: req.user.id, createdByName: req.user.name }); const people = await peopleFor(c);
  await tell(people, { title: `New training: ${c.title}`, body: c.dueDays ? `Please finish it within ${c.dueDays} days.` : 'Open Training to start.', link: '#training' }); await audit(req, 'course.create', 'Course', c._id, null, { title: c.title, to: audienceLabel(c) }); const logins = await loginsOf();
  res.status(201).json({ _id: c._id, told: people.length, noLogin: people.filter((e) => !logins.has(String(e._id))).length });
}));
r.patch('/courses/:id', HR, ah(async (req, res) => {
  const b = CourseBody.omit({ file: true }).extend({ status: z.enum(['open', 'archived']) }).partial().parse(req.body); const c = await Course.findById(req.params.id); if (!c) throw fail(404, 'Course not found'); const sent = Object.fromEntries(Object.entries(b).filter(([k]) => k in req.body));
  const before = 'audience' in sent ? new Set((await peopleFor(c)).map((e) => String(e._id))) : null; Object.assign(c, 'audience' in sent ? checkAudience({ ...sent, departments: sent.departments || [], employeeIds: sent.employeeIds || [] }) : sent); await c.save();
  if (before && c.status === 'open') await tell((await peopleFor(c)).filter((e) => !before.has(String(e._id))), { title: `New training: ${c.title}`, body: 'Open Training to start.', link: '#training' }); await audit(req, 'course.update', 'Course', c._id, null, { title: c.title, changed: Object.keys(sent) }); res.json({ ok: true });
}));
r.post('/courses/:id/remind', MGR, ah(async (req, res) => { const c = await Course.findById(req.params.id).lean(); if (!c || c.status !== 'open') throw fail(404, 'Open course not found'); const rows = (await courseProgress(req, c)).filter((x) => x.login && x.state !== 'done'); await tell(rows, { title: `Reminder: ${c.title}`, body: 'Please finish this training.', link: '#training', severity: 'warn' }); res.json({ told: rows.length }); }));

// =============================================================== Projects and timesheets
const showProject = (p) => ({ _id: p._id, name: p.name, code: p.code, client: p.client, billable: p.billable, status: p.status, budgetHours: p.budgetHours || null });
const ProjectBody = z.object({ name: z.string().trim().min(2).max(100), code: z.string().trim().min(1).max(20), client: z.string().trim().max(100).optional(), billable: z.boolean().default(false), rate: money.optional(), budgetHours: z.number().min(0).max(1e6).optional().nullable(), status: z.enum(['open', 'closed']).default('open') });
r.get('/me/projects', ah(async (req, res) => res.json((await Project.find({ status: 'open' }).sort({ name: 1 }).lean()).map(showProject))));
const weekOf = (q) => mondayOf(ymd.parse(q || today()));
r.get('/me/timesheets/:week', ah(async (req, res) => {
  const emp = await needEmp(req); const week = weekOf(req.params.week); const end = addDays(week, 6);
  const [s, projects, punches] = await Promise.all([Timesheet.findOne({ employeeId: emp._id, weekStart: week }).lean(), Project.find().sort({ name: 1 }).lean(), Attendance.find({ employeeId: emp._id, date: { $gte: week, $lte: end } }).select('date minutesWorked').lean()]);
  const worked = {}; for (const p of punches) worked[p.date] = (worked[p.date] || 0) + (p.minutesWorked || 0); const used = new Set((s?.lines || []).map((l) => String(l.projectId)));
  res.json({ weekStart: week, days: Array.from({ length: 7 }, (_, i) => addDays(week, i)), status: s?.status || 'draft', note: s?.decisionNote || '', lines: s?.lines || [], worked, projects: projects.filter((p) => p.status === 'open' || used.has(String(p._id))).map(showProject), today: today() });
}));
r.put('/me/timesheets/:week', ah(async (req, res) => {
  const emp = await needEmp(req); const week = weekOf(req.params.week); const b = z.object({ lines: z.array(z.object({ projectId: oid, date: ymd, minutes: z.number().int().min(0).max(1440), note: z.string().max(200).optional() })).max(300), submit: z.boolean().default(false) }).parse(req.body);
  if (week > mondayOf(today())) throw fail(400, 'You can’t fill in a week that hasn’t started.'); const s = await Timesheet.findOne({ employeeId: emp._id, weekStart: week }); if (['submitted', 'approved'].includes(s?.status)) throw fail(409, s.status === 'approved' ? 'This week is already approved.' : 'This week is waiting for approval. Take it back first to change it.');
  const lines = b.lines.filter((l) => l.minutes > 0); const ids = [...new Set(lines.map((l) => l.projectId))]; if ((await Project.countDocuments({ _id: { $in: ids }, status: 'open' })) !== ids.length) throw fail(400, 'One of these projects is closed. Remove its hours first.');
  if (lines.some((l) => l.date > today())) throw fail(400, 'You can’t add hours for a day that hasn’t happened yet.'); if (b.submit) { const bad = weekProblems(week, lines); if (bad.length) throw fail(400, bad[0]); }
  const set = { lines, status: b.submit ? 'submitted' : 'draft', submittedAt: b.submit ? new Date() : undefined, decisionNote: b.submit ? '' : s?.decisionNote }; if (s) { Object.assign(s, set); await s.save(); } else await Timesheet.create({ employeeId: emp._id, weekStart: week, ...set });
  if (b.submit) await audit(req, 'timesheet.submit', 'Timesheet', week, null, { hours: Math.round(lines.reduce((a, l) => a + l.minutes, 0) / 6) / 10 }); res.json({ ok: true, status: set.status });
}));
r.post('/me/timesheets/:week/recall', ah(async (req, res) => { const emp = await needEmp(req); const s = await Timesheet.findOneAndUpdate({ employeeId: emp._id, weekStart: weekOf(req.params.week), status: 'submitted' }, { $set: { status: 'draft' } }); if (!s) throw fail(409, 'Only a week that is waiting can be taken back.'); res.json({ ok: true }); }));

r.get('/timesheets', MGR, ah(async (req, res) => {
  const status = z.enum(['submitted', 'approved', 'rejected', 'draft']).default('submitted').parse(req.query.status); const list = await Timesheet.find({ status, ...(status === 'submitted' ? await decideFilter(req) : await teamFilter(req)) }).sort({ weekStart: -1 }).limit(200).populate(who).lean(); const names = new Map((await Project.find().select('name code').lean()).map((p) => [String(p._id), p.name]));
  res.json(list.filter((s) => s.employeeId).map((s) => { const per = {}; for (const l of s.lines) { const n = names.get(String(l.projectId)) || 'Removed project'; per[n] = (per[n] || 0) + l.minutes; } return { _id: s._id, employee: s.employeeId, weekStart: s.weekStart, status: s.status, minutes: s.lines.reduce((a, l) => a + l.minutes, 0), projects: Object.entries(per).map(([name, minutes]) => ({ name, minutes })), notes: s.lines.filter((l) => l.note).map((l) => l.note).slice(0, 5), own: same(s.employeeId._id, req.user.employeeId) }; }));
}));
r.post('/timesheets/:id/decision', MGR, ah(async (req, res) => {
  const b = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().max(300).optional() }).parse(req.body); const s = await Timesheet.findById(req.params.id); if (!s || s.status !== 'submitted') throw fail(409, 'This week is not waiting for approval.'); await assertCanDecide(req, s.employeeId);
  Object.assign(s, { status: b.decision === 'approve' ? 'approved' : 'rejected', decidedBy: req.user.id, decidedAt: new Date(), decisionNote: b.note || '' }); await s.save();
  await tellEmployee(s.employeeId, { title: b.decision === 'approve' ? 'Your timesheet was approved' : 'Please check your timesheet', body: `Week of ${s.weekStart}${b.note ? ` · ${b.note}` : ''}`, link: '#timesheets', severity: b.decision === 'approve' ? 'info' : 'warn' }); await audit(req, `timesheet.${b.decision}`, 'Timesheet', s._id, null, { week: s.weekStart, note: b.note }); res.json({ ok: true, status: s.status });
}));
/** Hours per project, for approved weeks. Labour cost shows only to people who may see pay. */
r.get('/projects', MGR, ah(async (req, res) => {
  const q = z.object({ from: ymd.optional(), to: ymd.optional() }).parse(req.query); const to = q.to || today(), from = q.from || addDays(to, -89); const [projects, raw] = await Promise.all([Project.find().sort({ status: -1, name: 1 }).lean(), Timesheet.find({ status: 'approved', weekStart: { $gte: addDays(from, -6), $lte: to }, ...(await teamFilter(req)) }).lean()]); const sheets = raw.map((s) => ({ ...s, lines: s.lines.filter((l) => l.date >= from && l.date <= to) }));
  let hourly; if (seesPay(req.user)) hourly = new Map((await Employee.find({ _id: { $in: sheets.map((s) => s.employeeId) } }).select('compensation').lean()).map((e) => [String(e._id), monthly(e.compensation) / MONTH_HOURS])); const totals = new Map(projectTotals(projects, sheets, hourly).map((t) => [t.projectId, t]));
  res.json({ from, to, showsCost: !!hourly, projects: projects.map((p) => ({ ...showProject(p), ...(hourly ? { rateFils: p.rateFils } : {}), ...totals.get(String(p._id)) })) });
}));
const saveProject = ({ rate, budgetHours, ...b }) => ({ ...b, ...(rate !== undefined ? { rateFils: rate } : {}), ...(budgetHours !== undefined ? { budgetHours: budgetHours || undefined } : {}) });
r.post('/projects', HR, ah(async (req, res) => { const b = ProjectBody.parse(req.body); if (await Project.exists({ code: b.code })) throw fail(409, `The code ${b.code} is already used.`); const p = await Project.create({ ...saveProject(b), createdBy: req.user.id }); await audit(req, 'project.create', 'Project', p._id, null, { name: p.name }); res.status(201).json(showProject(p)); }));
r.patch('/projects/:id', HR, ah(async (req, res) => { const b = ProjectBody.partial().parse(req.body); const sent = Object.fromEntries(Object.entries(b).filter(([k]) => k in req.body)); const p = await Project.findByIdAndUpdate(req.params.id, { $set: saveProject(sent) }, { new: true }); if (!p) throw fail(404, 'Project not found'); await audit(req, 'project.update', 'Project', p._id, null, sent); res.json(showProject(p)); }));

// =============================================================== Business trips
async function tripView(t) {
  const claims = await ExpenseClaim.find({ tripId: t._id }).select('merchant totalFils status receiptDate category').sort({ receiptDate: 1 }).lean(); const kept = claims.filter((c) => c.status !== 'rejected'); const loan = t.loanId ? await Loan.findById(t.loanId).select('status').lean() : null;
  return { _id: t._id, employee: t.employeeId, destination: t.destination, purpose: t.purpose, startDate: t.startDate, endDate: t.endDate, days: daysBetween(t.startDate, t.endDate) + 1, estimateFils: t.estimateFils, advanceFils: t.advanceFils, advance: loan?.status || (t.advanceFils && t.status === 'pending' ? 'waiting' : null), status: t.status, needs: t.needs || '', approvals: t.approvals.map((a) => ({ name: a.name, decision: a.decision, at: a.at })), spentFils: kept.reduce((a, c) => a + c.totalFils, 0), claims };
}
const TripBody = z.object({ destination: z.string().trim().min(2).max(100), purpose: z.string().trim().min(3).max(300), startDate: ymd, endDate: ymd, estimate: money.default(0), advance: money.default(0) });
r.get('/me/trips', ah(async (req, res) => res.json(req.user.employeeId ? await Promise.all((await Trip.find({ employeeId: req.user.employeeId }).sort({ startDate: -1 }).limit(60).lean()).map(tripView)) : [])));
r.post('/me/trips', ah(async (req, res) => {
  const b = TripBody.parse(req.body); const emp = await needEmp(req); if (b.endDate < b.startDate) throw fail(400, 'The last day is before the first day.'); if (daysBetween(b.startDate, b.endDate) > 90) throw fail(400, 'A trip can be up to 90 days.'); if (b.advance > b.estimate) throw fail(400, 'The cash advance can’t be more than the estimated cost.');
  if (await Trip.exists({ employeeId: emp._id, status: { $in: ['pending', 'approved'] }, startDate: { $lte: b.endDate }, endDate: { $gte: b.startDate } })) throw fail(409, 'You already have a trip on these days.');
  const t = await Trip.create({ employeeId: emp._id, destination: b.destination, purpose: b.purpose, startDate: b.startDate, endDate: b.endDate, estimateFils: b.estimate, advanceFils: b.advance, createdBy: req.user.id });
  const n = { title: `Trip to approve: ${emp.fullName}`, body: `${b.destination} · ${b.startDate} to ${b.endDate}`, link: '#approvals' }; await (emp.managerId ? tellEmployee(emp.managerId, n) : tellHr(n)); await audit(req, 'trip.create', 'Trip', t._id, null, { destination: b.destination, estimateFils: b.estimate }); res.status(201).json(await tripView(t.toObject()));
}));
r.post('/me/trips/:id/cancel', ah(async (req, res) => {
  const t = await Trip.findOne({ _id: req.params.id, employeeId: req.user.employeeId }); if (!t || !['pending', 'approved'].includes(t.status)) throw fail(409, 'This trip can’t be cancelled any more.'); const loan = t.loanId && (await Loan.findById(t.loanId)); if (loan?.status === 'active') throw fail(409, 'You already have the cash advance. Ask payroll to settle it first.');
  if (loan?.status === 'pending') { loan.status = 'rejected'; await loan.save(); } t.status = 'cancelled'; await t.save(); await audit(req, 'trip.cancel', 'Trip', t._id); res.json({ ok: true });
}));
r.post('/me/trips/:id/finish', ah(async (req, res) => { const t = await Trip.findOneAndUpdate({ _id: req.params.id, employeeId: req.user.employeeId, status: 'approved', endDate: { $lte: today() } }, { $set: { status: 'closed' } }); if (!t) throw fail(409, 'You can finish a trip once it is approved and over.'); await audit(req, 'trip.finish', 'Trip', t._id); res.json({ ok: true }); }));
r.get('/trips', MGR, ah(async (req, res) => { const [team, waiting] = [await teamFilter(req), await decideFilter(req)]; const list = await Trip.find({ $or: [team, { ...waiting, status: 'pending' }] }).sort({ startDate: -1 }).limit(200).populate(who).lean(); res.json((await Promise.all(list.filter((t) => t.employeeId).map(tripView))).map((t) => ({ ...t, own: same(t.employee._id, req.user.employeeId) }))); }));
r.post('/trips/:id/decision', MGR, ah(async (req, res) => {
  const b = z.object({ decision: z.enum(['approve', 'reject']) }).parse(req.body); const t = await Trip.findById(req.params.id).populate('employeeId', 'fullName'); if (!t || t.status !== 'pending') throw fail(409, 'This trip was already decided.'); await assertCanDecide(req, t.employeeId); const hr = isHr(req.user), { tripFils } = await options();
  if (t.needs === 'hr' && !hr) throw fail(409, 'You already said yes. HR gives the final yes.'); t.approvals.push({ by: req.user.id, name: req.user.name, decision: b.decision, at: new Date() });
  if (b.decision === 'approve' && needsHr(tripFils, t.estimateFils, hr, t.needs === 'hr')) { t.needs = 'hr'; await t.save(); await tellHr({ title: `Trip to approve: ${t.employeeId.fullName}`, body: `${t.destination} · ${aed(t.estimateFils)}`, link: '#approvals' }); await audit(req, 'trip.first_approval', 'Trip', t._id); return res.json({ ok: true, status: 'pending', needs: 'hr', message: 'HR also has to approve this trip.' }); }
  Object.assign(t, { status: b.decision === 'approve' ? 'approved' : 'rejected', needs: '', decidedBy: req.user.id, decidedAt: new Date() });
  if (t.status === 'approved' && t.advanceFils > 0) { // the advance goes through the normal loan approval, and comes back from the salary after the trip while the receipts are paid out
    const [y, m] = t.endDate.split('-').map(Number); const startPeriod = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7); const loan = await Loan.create({ employeeId: t.employeeId._id, kind: 'advance', reason: `Trip advance: ${t.destination}`, principalFils: t.advanceFils, installmentFils: t.advanceFils, startPeriod, schedule: buildSchedule({ principalFils: t.advanceFils, installmentFils: t.advanceFils, startPeriod }), status: 'pending', createdBy: t.createdBy }); t.loanId = loan._id;
  }
  await t.save(); await tellEmployee(t.employeeId._id, { title: `Your trip to ${t.destination} was ${t.status}`, body: t.status === 'approved' ? (t.advanceFils ? 'Payroll is checking your cash advance.' : 'Add your receipts to the trip as you go.') : '', link: '#trips', severity: t.status === 'approved' ? 'info' : 'warn' });
  await audit(req, `trip.${b.decision}`, 'Trip', t._id, null, { destination: t.destination, advanceFils: t.advanceFils }); res.json({ ok: true, status: t.status });
}));

// =============================================================== Field visits
const gps = { lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), accuracyM: z.number().min(0).max(1e6).optional(), error: z.string().max(120).optional() };
const spot = (b) => ({ at: new Date(), lat: b.lat, lng: b.lng, accuracyM: b.accuracyM === undefined ? undefined : Math.round(b.accuracyM), error: b.lat === undefined ? b.error || 'No location' : undefined });
const showVisit = (v) => ({ _id: v._id, employee: v.employeeId, date: v.date, customer: v.customer, purpose: v.purpose, start: v.start, end: v.end?.at ? v.end : null, minutes: v.end?.at ? Math.round((+new Date(v.end.at) - +new Date(v.start.at)) / 60000) : null, outcome: v.outcome, photo: fileInfo(v.photo) });
const visitLimit = rateLimit({ windowMs: 60 * 1000, max: 20, keyGenerator: (req) => req.user.id, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many visits at once. Wait a moment.' } });
r.get('/me/visits', ah(async (req, res) => res.json(req.user.employeeId ? (await FieldVisit.find({ employeeId: req.user.employeeId }).sort({ 'start.at': -1 }).limit(60).lean()).map(showVisit) : [])));
r.post('/me/visits', visitLimit, ah(async (req, res) => {
  const b = z.object({ customer: z.string().trim().min(2).max(120), purpose: z.string().trim().max(300).optional(), ...gps }).parse(req.body); const emp = await needEmp(req); if (await FieldVisit.exists({ employeeId: emp._id, 'end.at': null })) throw fail(409, 'Finish your current visit first.');
  const v = await FieldVisit.create({ employeeId: emp._id, date: today(), customer: b.customer, purpose: b.purpose, start: spot(b) }); await audit(req, 'visit.start', 'FieldVisit', v._id, null, { customer: b.customer }); res.status(201).json(showVisit(v.toObject()));
}));
r.post('/me/visits/:id/finish', visitLimit, ah(async (req, res) => {
  const b = z.object({ outcome: z.string().trim().max(1000).optional(), photo: Upload, ...gps }).parse(req.body); const v = await FieldVisit.findOne({ _id: req.params.id, employeeId: req.user.employeeId, 'end.at': null }); if (!v) throw fail(409, 'This visit is already finished.');
  v.end = spot(b); v.outcome = b.outcome; v.photo = await store(req, b.photo); await v.save(); await audit(req, 'visit.finish', 'FieldVisit', v._id, null, { customer: v.customer }); res.json(showVisit(v.toObject()));
}));
r.get('/visits', MGR, ah(async (req, res) => { const q = z.object({ from: ymd.optional(), to: ymd.optional() }).parse(req.query); const to = q.to || today(), from = q.from || addDays(to, -6); res.json({ from, to, visits: (await FieldVisit.find({ date: { $gte: from, $lte: to }, ...(await teamFilter(req)) }).sort({ 'start.at': -1 }).limit(300).populate(who).lean()).filter((v) => v.employeeId).map(showVisit) }); }));
r.get('/me/visits/:id/photo', ah(async (req, res) => { const v = await FieldVisit.findById(req.params.id).lean(); if (!v) throw fail(404, 'Visit not found'); if (!same(v.employeeId, req.user.employeeId)) { const lead = req.user.roles.some((x) => ['hr_admin', 'manager', 'owner'].includes(x)); const ids = await teamIds(req); if (!lead || (ids && !ids.some((x) => same(x, v.employeeId)))) throw fail(404, 'Visit not found'); } await sendFile(req, res, v.photo); }));

export default r;
