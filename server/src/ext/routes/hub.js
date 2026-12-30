// One place for what needs a decision, plus: payslip explainer, fine meter, company tree, policies,
// leaving checklist and Switch day. Decisions themselves still go through each module's own route,
// so their rules (second approver, balances, audit) stay exactly the same.
import { Router } from 'express';
import { Employee, Establishment, LeaveRequest, PayrollRun, PayrollInput, ServiceRequest, ComplianceDocument, Notification, User } from '../../models/index.js';
import { Trip, Timesheet, Project, PayReview, ExpenseClaim, Loan, AirfareRequest, AttendanceDispute, JobRequisition, BenefitRequest, AssetRequest, CompanyAsset, ImmigrationCase, PolicyDoc, LeavingCase } from '../models.js';
import { authenticate, requireRole, restrictEmployees, audit, ah } from '../../middleware/auth.js';
import { decides, options } from '../lib/standins.js';
import { getRulePack } from '../../lib/rules.js';
import { assessEmiratisation } from '../../lib/emiratisation.js';
import { outstandingFils } from '../lib/payrollPlus.js';
import { explainPayslip, LANGS } from '../lib/explain.js';
import { planSwitch, FIELDS } from '../lib/switcher.js';
import { fineMeter } from '../lib/fines.js';
import { z, fail, ymd, ym, oid } from './_util.js';

const r = Router();
r.use(authenticate, restrictEmployees);
const HR = requireRole('hr_admin');
const PAYROLL = requireRole('payroll_maker', 'payroll_checker', 'hr_admin');
const STAFF = requireRole('hr_admin', 'manager', 'payroll_maker', 'payroll_checker');
const RELEASED = ['approved', 'exported', 'paid'];
const d10 = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const words = (s) => String(s || '').replace(/_/g, ' ');

// =============================================================== Approvals
/** Everything this person can decide right now, oldest first. `safe` = no warning found, fine to approve in bulk. */
async function approvalsFor(req) {
  const is = (...x) => req.user.roles.some((k) => x.includes(k) || k === 'owner'); const hr = is('hr_admin'), finance = is('hr_admin', 'payroll_maker', 'payroll_checker');
  const map = await decides(req); const team = map ? { employeeId: { $in: [...map.keys()] } } : {}; const rules = await options(); const aed = (f) => `AED ${(f / 100).toLocaleString('en-AE')}`; const mine = (id) => String(id?._id || id) === String(req.user.employeeId || '-'); const me = (id) => String(id || '') === String(req.user.id);
  const who = 'fullName department'; const items = [];
  const push = (type, x, o) => items.push({ type, id: x._id, ...(map ? { employeeId: x.employeeId?._id } : {}), who: x.employeeId?.fullName || o.who || '', team: x.employeeId?.department || '', at: x.createdAt, own: mine(x.employeeId), safe: false, notes: [], ...o });
  const jobs = [];
  if (is('hr_admin', 'manager')) {
    jobs.push(LeaveRequest.find({ status: { $in: ['pending', 'approved'] }, ...team }).populate('employeeId', who).lean().then((all) => {
      for (const l of all.filter((x) => x.status === 'pending' && x.employeeId && (hr || !x.firstApproval?.at))) {
        const clash = all.filter((o) => String(o._id) !== String(l._id) && o.employeeId?.department === l.employeeId.department && String(o.employeeId?._id) !== String(l.employeeId._id) && o.startDate <= l.endDate && o.endDate >= l.startDate).map((o) => o.employeeId.fullName);
        const notes = [...(clash.length ? [`Also away: ${[...new Set(clash)].slice(0, 3).join(', ')}`] : []), ...(l.unpaidDays ? [`${l.unpaidDays} unpaid day(s)`] : []), ...(l.warnings || [])];
        push('leave', l, { title: `${words(l.type)[0].toUpperCase()}${words(l.type).slice(1)} leave`, from: d10(l.startDate), to: d10(l.endDate), days: l.days, detail: l.reason || '', notes, safe: !notes.length && l.days <= 5, step: l.firstApproval?.at ? `${l.firstApproval.name} said yes` : rules.leaveDays != null && l.days > rules.leaveDays && !hr ? 'HR decides after you' : undefined, decide: { path: `/leave/${l._id}/decision`, yes: { decision: 'approved' }, no: { decision: 'rejected' } } });
      }
    }));
    jobs.push(AttendanceDispute.find({ status: 'open', ...team }).populate('employeeId', who).lean().then((all) => all.forEach((x) => push('correction', x, { title: 'Attendance fix', from: x.date, detail: x.reason, notes: [x.requestedIn && `In at ${x.requestedIn}`, x.requestedOut && `Out at ${x.requestedOut}`].filter(Boolean), decide: { path: `/attendance/disputes/${x._id}/decision`, yes: { decision: 'approved' }, no: { decision: 'rejected' } } }))));
  }
  jobs.push(ExpenseClaim.find({ status: { $in: finance ? ['submitted', 'manager_approved'] : ['submitted'] }, ...team }).populate('employeeId', who).lean().then((all) => all.filter((c) => !(c.approvals || []).some((a) => me(a.by))).forEach((c) => {
    const notes = (c.flags || []).map((f) => words(f).toLowerCase());
    push('claim', c, { title: `Claim · ${c.merchant}`, amountFils: c.totalFils, from: d10(c.receiptDate), detail: c.description || words(c.category), notes, safe: !notes.length && c.totalFils <= 50000, step: c.status === 'submitted' ? 'First approval' : 'Second approval', receipt: !!c.receipt?.storageKey, decide: c.status === 'manager_approved' && rules.claimFils != null && c.totalFils > rules.claimFils && !is('payroll_checker') ? undefined : { path: `/expenses/${c._id}/decision`, yes: { decision: 'approve' }, no: { decision: 'reject' } } });
  })));
  if (is('hr_admin', 'payroll_checker')) jobs.push(Loan.find({ status: 'pending' }).populate('employeeId', who).lean().then((all) => all.filter((l) => !me(l.createdBy)).forEach((l) => push('loan', l, { title: { loan: 'Loan', advance: 'Salary advance', fine: 'Fine' }[l.kind] || l.kind, amountFils: l.principalFils, detail: l.reason || '', notes: [`AED ${(l.installmentFils / 100).toLocaleString('en-AE')} a month from ${l.startPeriod}`], decide: { path: `/loans/${l._id}/decision`, yes: { decision: 'approve' }, no: { decision: 'reject' } } }))));
  if (is('payroll_checker')) jobs.push(PayrollRun.find({ status: 'pending_approval' }).select('-lines').lean().then((all) => all.filter((x) => !me(x.makerId)).forEach((x) => push('payroll', x, { who: 'Payroll', title: x.title || `Payroll for ${x.period}`, amountFils: x.totals?.netFils, detail: 'Check the numbers before you approve.', review: 'pay', period: x.period }))));
  if (hr) {
    jobs.push(AirfareRequest.find({ status: 'pending' }).populate('employeeId', who).lean().then((all) => all.forEach((x) => push('ticket', x, { title: x.kind === 'encash' ? 'Cash instead of air ticket' : 'Air ticket', amountFils: x.amountFils, from: d10(x.travelDate), detail: x.notes || '', decide: { path: `/airfare/requests/${x._id}/decision`, yes: { decision: 'approved' }, no: { decision: 'rejected' } } }))));
    jobs.push(ServiceRequest.find({ status: { $in: ['open', 'in_progress'] } }).populate('employeeId', who).lean().then((all) => all.forEach((x) => push('request', x, { title: x.kind === 'letter' ? `Letter · ${words(x.letterType)}` : words(x.kind)[0].toUpperCase() + words(x.kind).slice(1), detail: [x.addressee && `To ${x.addressee}`, x.details].filter(Boolean).join(' · '), due: d10(x.slaDueAt), late: x.slaDueAt && new Date(x.slaDueAt) < new Date(), yesLabel: x.kind === 'letter' ? 'Issue letter' : x.kind === 'bank_change' ? 'Approve change' : 'Mark done', notes: x.kind === 'bank_change' ? ['Confirm the new IBAN with the employee first'] : [], decide: { path: `/requests/${x._id}/decision`, yes: { decision: 'done' }, no: { decision: 'rejected' } } }))));
    jobs.push(JobRequisition.find({ status: 'pending_approval' }).lean().then((all) => all.forEach((x) => push('job', x, { who: x.department || 'Hiring', title: `New job · ${x.title}`, detail: `${x.headcount} position${x.headcount > 1 ? 's' : ''}`, decide: { path: `/requisitions/${x._id}/decision`, yes: { decision: 'approve' }, no: { decision: 'reject' } } }))));
    jobs.push(BenefitRequest.find({ status: 'open' }).populate('employeeId', who).lean().then((all) => all.forEach((x) => push('insurance', x, { title: `Insurance · ${words(x.kind)}`, detail: [x.dependent?.name, x.notes].filter(Boolean).join(' · '), review: 'insure' }))));
    jobs.push(AssetRequest.find({ status: 'open' }).populate('employeeId', who).lean().then((all) => all.forEach((x) => push('item', x, { title: `Item · ${words(x.kind)}`, detail: x.reason || '', due: d10(x.neededBy), review: 'gear' }))));
  }
  if (is('hr_admin', 'manager')) {
    jobs.push(Trip.find({ status: 'pending', ...team, ...(hr ? {} : { needs: { $ne: 'hr' } }) }).populate('employeeId', who).lean().then((all) => all.forEach((t) => push('trip', t, { title: `Trip to ${t.destination}`, amountFils: t.estimateFils || undefined, from: t.startDate, to: t.endDate, detail: t.purpose || '', step: t.needs === 'hr' ? `${t.approvals.at(-1)?.name || 'Manager'} said yes` : rules.tripFils != null && t.estimateFils > rules.tripFils && !hr ? 'HR decides after you' : undefined, notes: t.advanceFils ? [`Cash advance ${aed(t.advanceFils)}`] : [], decide: { path: `/trips/${t._id}/decision`, yes: { decision: 'approve' }, no: { decision: 'reject' } } }))));
    jobs.push(Promise.all([Timesheet.find({ status: 'submitted', ...team }).populate('employeeId', who).lean(), Project.find().select('name').lean()]).then(([all, projects]) => { const name = new Map(projects.map((p) => [String(p._id), p.name])); all.forEach((t) => { const minutes = t.lines.reduce((a, l) => a + l.minutes, 0); const used = [...new Set(t.lines.map((l) => name.get(String(l.projectId))))].filter(Boolean); push('timesheet', { ...t, createdAt: t.submittedAt || t.createdAt }, { title: `Timesheet · ${Math.round(minutes / 6) / 10} hours`, from: t.weekStart, detail: used.join(', '), notes: minutes > 48 * 60 ? ['More than 48 hours'] : [], safe: minutes <= 48 * 60, decide: { path: `/timesheets/${t._id}/decision`, yes: { decision: 'approve' }, no: { decision: 'reject' } } }); }); }));
  }
  if (is('hr_admin', 'payroll_checker')) jobs.push(PayReview.find({ status: 'submitted' }).select('title effectiveFrom submittedBy createdAt').lean().then((all) => all.filter((x) => !me(x.submittedBy)).forEach((x) => push('payreview', x, { who: 'Pay review', title: x.title, detail: `From ${x.effectiveFrom}`, review: 'payrev' }))));
  await Promise.all(jobs);
  const soon = d10(Date.now() + 3 * 864e5);
  if (map) for (const i of items) { const x = i.employeeId || ''; const cover = map.get(String(x)); if (cover) i.notes = [`Standing in for ${cover}`, ...i.notes]; delete i.employeeId; }
  for (const i of items) { i.urgent = !!(i.late || (i.type === 'leave' && i.from && i.from <= soon) || i.type === 'payroll'); if (i.own) { i.safe = false; i.decide = undefined; } }
  return items.sort((a, b) => b.urgent - a.urgent || new Date(a.at) - new Date(b.at));
}
r.get('/approvals', STAFF, ah(async (req, res) => {
  const items = await approvalsFor(req);
  const counts = items.reduce((m, i) => ((m[i.type] = (m[i.type] || 0) + 1), m), {});
  if (req.query.count) return res.json({ total: items.length, urgent: items.filter((i) => i.urgent).length, counts });
  res.json({ items, total: items.length, urgent: items.filter((i) => i.urgent).length, counts });
}));

// =============================================================== Every dirham explained
async function explain(runId, employeeId, lang, self) {
  const run = await PayrollRun.findById(runId).lean(); if (!run || (self && !RELEASED.includes(run.status))) throw fail(404, 'Payslip not found.');
  const line = run.lines.find((l) => String(l.employeeId) === String(employeeId)); if (!line) throw fail(404, 'Payslip not found.');
  const emp = await Employee.findById(employeeId).select('compensation').lean();
  const regular = (run.type || 'regular') === 'regular';
  const prev = regular ? await PayrollRun.findOne({ type: { $in: ['regular', null] }, period: { $lt: run.period }, status: { $in: RELEASED }, 'lines.employeeId': employeeId }).sort({ period: -1 }).lean() : null;
  const [input, prevInput] = await Promise.all([regular ? PayrollInput.findOne({ employeeId, period: run.period }).lean() : null, prev ? PayrollInput.findOne({ employeeId, period: prev.period }).lean() : null]);
  return { runId: run._id, ...explainPayslip({ line, input, comp: regular ? emp?.compensation : null, period: run.period, prevLine: prev?.lines.find((l) => String(l.employeeId) === String(employeeId)), prevInput, prevPeriod: prev?.period, lang }) };
}
const langQ = (req) => (LANGS.includes(req.query.lang) ? req.query.lang : 'en');
r.get('/me/payslips/:runId/explain', ah(async (req, res) => res.json(await explain(req.params.runId, req.user.employeeId, langQ(req), true))));
r.get('/payroll/runs/:id/explain/:employeeId', PAYROLL, ah(async (req, res) => res.json(await explain(req.params.id, req.params.employeeId, langQ(req), false))));

// =============================================================== Fine meter
r.get('/fines', PAYROLL, ah(async (req, res) => {
  const days = Math.min(365, Math.max(30, Number(req.query.days) || 90));
  const [docs, ests, emps] = await Promise.all([ComplianceDocument.find({ docType: { $in: ['emirates_id', 'residence_visa'] }, employeeId: { $exists: true } }).populate('employeeId', 'fullName status').lean(), Establishment.find().lean(), Employee.find().lean()]);
  const emiratisation = ests.map((est) => ({ establishment: { name: est.name }, ...assessEmiratisation({ employees: emps.filter((e) => String(e.establishmentId) === String(est._id)), establishment: est }) }));
  const pack = getRulePack('UAE-MAINLAND');
  res.json({ ...fineMeter({ docs: docs.filter((d) => d.employeeId && d.employeeId.status !== 'exited').map((d) => ({ ...d, holder: d.employeeId.fullName })), emiratisation, lateFines: pack.lateFines, horizonDays: days }), note: 'Estimate for planning. Amounts come from the UAE rules in Settings and still need legal review. Visa grace periods vary from 30 to 180 days; the meter uses 30.' });
}));

// =============================================================== Company tree
const treeRows = async () => (await Employee.find({ status: { $in: ['active', 'notice', 'onboarding'] } }).select('fullName fullNameAr jobTitle department managerId').sort({ fullName: 1 }).lean());
r.get('/people/tree', STAFF, ah(async (req, res) => res.json({ people: await treeRows(), canEdit: req.user.roles.some((x) => ['hr_admin', 'owner'].includes(x)) })));
r.get('/me/tree', ah(async (req, res) => res.json({ people: await treeRows(), canEdit: false, me: req.user.employeeId })));
r.patch('/employees/:id/manager', HR, ah(async (req, res) => {
  const { managerId } = z.object({ managerId: oid.nullable() }).parse(req.body);
  const e = await Employee.findById(req.params.id).select('fullName managerId').lean(); if (!e) throw fail(404, 'Employee not found');
  for (let up = managerId, n = 0; up && n < 200; n++) { if (String(up) === String(e._id)) throw fail(400, 'That would make a loop: this person is already above the manager you picked.'); const m = await Employee.findById(up).select('managerId').lean(); if (!m) throw fail(404, 'Manager not found'); up = m.managerId; }
  await Employee.updateOne({ _id: e._id }, managerId ? { $set: { managerId } } : { $unset: { managerId: 1 } });
  await audit(req, 'employee.manager.update', 'Employee', e._id, { managerId: e.managerId }, { managerId });
  res.json({ ok: true });
}));

// =============================================================== Policies & handbook
const policyIn = z.object({ title: z.string().min(3).max(120), titleAr: z.string().max(120).optional(), category: z.string().max(40).default('General'), body: z.string().min(10).max(20000), bodyAr: z.string().max(20000).optional(), mustConfirm: z.boolean().default(false) });
r.get('/policies', STAFF, ah(async (req, res) => {
  const [list, total] = await Promise.all([PolicyDoc.find({ archived: { $ne: true } }).sort({ category: 1, title: 1 }).lean(), Employee.countDocuments({ status: { $in: ['active', 'notice'] } })]);
  res.json(list.map(({ confirmations, ...p }) => ({ ...p, confirmed: (confirmations || []).filter((c) => c.version === p.version).length, total })));
}));
r.post('/policies', HR, ah(async (req, res) => { const p = await PolicyDoc.create({ ...policyIn.parse(req.body), updatedBy: req.user.id }); await tellStaff(p); await audit(req, 'policy.create', 'PolicyDoc', p._id, null, { title: p.title }); res.status(201).json(p); }));
r.patch('/policies/:id', HR, ah(async (req, res) => {
  const b = policyIn.partial().extend({ archived: z.boolean().optional() }).parse(req.body); const p = await PolicyDoc.findById(req.params.id); if (!p) throw fail(404, 'Policy not found');
  const changed = ('body' in b && b.body !== p.body) || ('bodyAr' in b && b.bodyAr !== p.bodyAr); Object.assign(p, b, { updatedBy: req.user.id }); if (changed) p.version += 1; await p.save();
  if (changed && !p.archived) await tellStaff(p); await audit(req, 'policy.update', 'PolicyDoc', p._id, null, { version: p.version, archived: p.archived }); res.json(p);
}));
const tellStaff = (p) => (p.mustConfirm ? Notification.create({ audience: 'employee', title: `Please read: ${p.title}`, body: 'Open Policies and confirm you have read it.', link: '#epolicies' }).catch(() => {}) : null);
r.get('/me/policies', ah(async (req, res) => res.json((await PolicyDoc.find({ archived: { $ne: true } }).sort({ category: 1, title: 1 }).lean()).map(({ confirmations, updatedBy, ...p }) => ({ ...p, confirmedAt: (confirmations || []).find((c) => String(c.employeeId) === String(req.user.employeeId) && c.version === p.version)?.at || null })))));
r.post('/me/policies/:id/confirm', ah(async (req, res) => {
  const p = await PolicyDoc.findById(req.params.id); if (!p || p.archived) throw fail(404, 'Policy not found'); if (!req.user.employeeId) throw fail(400, 'Your login is not linked to an employee record.');
  if (!p.confirmations.some((c) => String(c.employeeId) === String(req.user.employeeId) && c.version === p.version)) { p.confirmations.push({ employeeId: req.user.employeeId, version: p.version, at: new Date() }); await p.save(); await audit(req, 'policy.confirm', 'PolicyDoc', p._id, null, { version: p.version }); }
  res.json({ ok: true });
}));

// =============================================================== Leaving checklist
const LEAVING = [
  ['handover', 'Handover agreed with the team', 'Manager'], ['items', 'Company items returned', 'HR', 'gear'], ['loans', 'Loans and advances settled', 'Payroll', 'loans'],
  ['finalpay', 'Final pay created', 'Payroll', 'eosb'], ['visa', 'Work permit and visa cancellation started', 'HR', 'cases'], ['letter', 'Experience letter issued', 'HR', 'requests'], ['login', 'Login switched off', 'HR', 'emp'], ['chat', 'Exit chat done', 'HR'],
];
/** Steps Wasl can see for itself tick on their own; the others are ticked by a person. */
async function leavingView(c) {
  const id = c.employeeId?._id || c.employeeId;
  const [items, loans, final, visa, letter, login] = await Promise.all([
    CompanyAsset.countDocuments({ assignedTo: id, status: 'assigned' }), Loan.find({ employeeId: id, status: 'active' }).lean(), PayrollRun.findOne({ type: 'final', 'settlement.employeeId': id }).select('status').lean(),
    ImmigrationCase.findOne({ employeeId: id, kind: 'cancellation', status: { $ne: 'cancelled' } }).select('status').lean(), ServiceRequest.exists({ employeeId: id, kind: 'letter', letterType: 'experience', status: 'done' }), User.findOne({ employeeId: id }).select('active').lean(),
  ]);
  const owed = loans.reduce((a, l) => a + outstandingFils(l), 0);
  const auto = { items: [!items, items ? `${items} item(s) still with them` : 'Nothing left to return'], loans: [!owed, owed ? `AED ${(owed / 100).toLocaleString('en-AE')} left; take it from final pay` : 'Nothing owed'], finalpay: [!!final, final ? `Final pay is ${words(final.status)}` : 'Not created yet'], visa: [!!visa, visa ? `Case is ${words(visa.status)}` : 'No case yet'], letter: [!!letter, letter ? 'Issued' : 'Not issued yet'], login: [!login || login.active === false, !login ? 'They have no login' : login.active === false ? 'Switched off' : 'Still active; switch off on the last day'] };
  const steps = LEAVING.map(([key, name, owner, go]) => { const t = (c.ticks || []).find((x) => x.key === key); return { key, name, owner, go, auto: key in auto, done: key in auto ? auto[key][0] : !!t?.done, detail: key in auto ? auto[key][1] : t?.done ? `Ticked ${d10(t.at)}` : '' }; });
  return { _id: c._id, employee: c.employeeId, lastDay: c.lastDay, reason: c.reason, status: c.status, steps, done: steps.filter((s) => s.done).length, daysLeft: Math.ceil((Date.parse(`${c.lastDay}T00:00:00Z`) - Date.now()) / 864e5) };
}
r.get('/leaving', HR, ah(async (req, res) => res.json(await Promise.all((await LeavingCase.find({ status: req.query.status || 'open' }).populate('employeeId', 'fullName jobTitle department').sort({ lastDay: 1 }).lean()).map(leavingView)))));
r.post('/leaving', HR, ah(async (req, res) => {
  const b = z.object({ employeeId: oid, lastDay: ymd, reason: z.string().max(200).optional() }).parse(req.body);
  const e = await Employee.findById(b.employeeId).select('fullName status').lean(); if (!e || e.status === 'exited') throw fail(404, 'Pick someone who still works here.');
  if (await LeavingCase.exists({ employeeId: e._id, status: 'open' })) throw fail(409, `${e.fullName} already has a leaving checklist.`);
  const c = await LeavingCase.create({ ...b, previousStatus: e.status, createdBy: req.user.id }); await Employee.updateOne({ _id: e._id }, { $set: { status: 'notice' } });
  await audit(req, 'leaving.start', 'LeavingCase', c._id, null, { employee: e.fullName, lastDay: b.lastDay }); res.status(201).json({ _id: c._id });
}));
r.post('/leaving/:id/tick', HR, ah(async (req, res) => {
  const b = z.object({ key: z.enum(['handover', 'chat']), done: z.boolean() }).parse(req.body); const c = await LeavingCase.findById(req.params.id); if (!c || c.status !== 'open') throw fail(404, 'Checklist not found');
  c.ticks = c.ticks.filter((t) => t.key !== b.key).concat([{ ...b, by: req.user.id, at: new Date() }]); await c.save(); await audit(req, 'leaving.tick', 'LeavingCase', c._id, null, b); res.json({ ok: true });
}));
r.post('/leaving/:id/close', HR, ah(async (req, res) => {
  const { result } = z.object({ result: z.enum(['done', 'cancelled']) }).parse(req.body); const c = await LeavingCase.findById(req.params.id); if (!c || c.status !== 'open') throw fail(404, 'Checklist not found');
  if (result === 'done') { const v = await leavingView(c.toObject()); const left = v.steps.filter((s) => !s.done); if (left.length) throw fail(400, `Still to do: ${left.map((s) => s.name).join(', ')}.`); }
  c.status = result; c.closedAt = new Date(); await c.save();
  if (result === 'cancelled') await Employee.updateOne({ _id: c.employeeId, status: 'notice' }, { $set: { status: c.previousStatus || 'active' } });
  await audit(req, `leaving.${result}`, 'LeavingCase', c._id); res.json({ ok: true });
}));

// =============================================================== Switch day (move from another HR system)
const switchIn = z.object({ csv: z.string().min(5).max(6_000_000), establishmentId: oid, period: ym.optional(), mapping: z.record(z.number().int().min(0)).optional() });
async function buildPlan(b) {
  const est = await Establishment.findById(b.establishmentId).lean(); if (!est) throw fail(400, 'Choose a company.');
  if (b.mapping) for (const k of Object.keys(b.mapping)) if (!(k in FIELDS)) throw fail(400, `Unknown field ${k}.`);
  const existing = await Employee.find().select('employeeNo +labourCardNo').lean();
  return { est, plan: planSwitch(b.csv, { mapping: b.mapping, period: b.period, jurisdiction: est.rulePackId, existingEmployeeNos: existing.map((e) => e.employeeNo), existingLabourCards: existing.map((e) => e.labourCardNo) }) };
}
r.post('/import/switch/plan', HR, ah(async (req, res) => {
  const { plan } = await buildPlan(switchIn.parse(req.body));
  res.json({ headers: plan.headers, mapping: plan.mapping, missing: plan.missing, sample: plan.sample, rowCount: plan.rowCount, fields: Object.entries(FIELDS).map(([key, [label]]) => ({ key, label })), readyCount: plan.ready.length, problems: plan.problems.slice(0, 200), parity: plan.parity, people: plan.ready.slice(0, 500).map((x) => ({ row: x.row, employeeNo: x.data.employeeNo, fullName: x.data.fullName, jobTitle: x.data.jobTitle, pay: x.pay })) });
}));
r.post('/import/switch/run', HR, ah(async (req, res) => {
  const b = switchIn.extend({ skipProblems: z.boolean().default(false) }).parse(req.body); const { est, plan } = await buildPlan(b);
  if (!plan.ready.length) throw fail(400, 'There is no one ready to add yet.');
  if (plan.problems.length && !b.skipProblems) throw fail(409, 'Some rows have problems. Fix them, or choose to add only the people who are ready.');
  const created = await Employee.insertMany(plan.ready.map((x) => ({ ...x.data, establishmentId: est._id })));
  const all = await Employee.find().select('employeeNo').lean(); const byNo = new Map(all.map((e) => [String(e.employeeNo).toLowerCase(), e._id])); let linked = 0;
  for (const [i, x] of plan.ready.entries()) { const m = x.managerNo && byNo.get(x.managerNo.toLowerCase()); if (m && String(m) !== String(created[i]._id)) { await Employee.updateOne({ _id: created[i]._id }, { $set: { managerId: m } }); linked++; } }
  await audit(req, 'employee.switch_import', 'Employee', est._id, null, { count: created.length, managersLinked: linked, skippedRows: new Set(plan.problems.map((p) => p.row)).size, payrollMatched: plan.parity });
  res.status(201).json({ created: created.length, managersLinked: linked, skipped: new Set(plan.problems.map((p) => p.row)).size, parity: plan.parity });
}));

export { explain };
export default r;
