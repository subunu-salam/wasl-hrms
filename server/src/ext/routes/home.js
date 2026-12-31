// Home page settings for each person, and the yearly report.
import { Router } from 'express';
import { Employee, Establishment, PayrollRun, Attendance, LeaveRequest, Applicant } from '../../models/index.js';
import { HomePrefs, CourseRecord, AckSignature, HelpTicket, Recognition, Offer, ExportLog } from '../models.js';
import { authenticate, requireRole, restrictEmployees, audit, ah } from '../../middleware/auth.js';
import { teamIds, seesPay } from '../../lib/scope.js';
import { localParts } from '../../lib/attendance.js';
import { toCsv } from '../lib/payrollPlus.js';
import { yearlyPdf } from '../lib/pdfDocs.js';
import { PAID_RUNS, yearSpan, spanBefore, peopleFigures, payFigures, timeFigures, leaveFigures, withoutBlanks, yearlyRows } from '../lib/yearly.js';
import { z, fail, oid, sealedPdf, sendPdf, sendCsv } from './_util.js';

const r = Router();
r.use(authenticate, restrictEmployees);

// ---------------- My Home
const key = z.string().regex(/^[\w:.-]{1,60}$/); const uniq = (list, by = (x) => x) => new Set(list.map(by)).size === list.length;
const Prefs = z.object({
  widgets: z.array(z.object({ id: key, size: z.union([z.literal(3), z.literal(4), z.literal(6), z.literal(8), z.literal(12)]) })).max(40).refine((l) => uniq(l, (x) => x.id), 'Each card can be on Home once.').optional(),
  hidden: z.array(key).max(40).optional(), actions: z.array(key).max(12, 'Choose up to 12 quick actions.').refine((l) => uniq(l), 'Each quick action can be there once.').optional(),
}).strict();
const show = (p) => ({ widgets: p?.widgets || null, hidden: p?.hidden || [], actions: p?.actions || null, seen: p?.seen || [] });
const save = async (userId, change) => {
  const once = () => HomePrefs.findOneAndUpdate({ userId }, change, { upsert: true, new: true }).lean();
  try { return await once(); } catch (e) { if (e?.code === 11000) return once(); throw e; } // two tabs saving for the first time
};
r.get('/me/home-prefs', ah(async (req, res) => res.json(show(await HomePrefs.findOne({ userId: req.user.id }).lean()))));
r.put('/me/home-prefs', ah(async (req, res) => { const b = Prefs.parse(req.body); if (!Object.keys(b).length) throw fail(400, 'Nothing to save.'); res.json(show(await save(req.user.id, { $set: b }))); }));
r.delete('/me/home-prefs', ah(async (req, res) => { await HomePrefs.updateOne({ userId: req.user.id }, { $unset: { widgets: 1, hidden: 1, actions: 1 } }); res.json(show(await HomePrefs.findOne({ userId: req.user.id }).lean())); }));
r.post('/me/home-prefs/seen', ah(async (req, res) => { const { id } = z.object({ id: key }).parse(req.body); await save(req.user.id, { $push: { seen: { $each: [id], $slice: -60 } } }); res.json({ ok: true }); }));

// ---------------- Yearly report. Managers get their own team, without pay.
const STAFF = requireRole('hr_admin', 'payroll_maker', 'payroll_checker', 'manager');
const today = () => localParts(new Date()).date;
const Q = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional(), company: oid.optional() });
async function figures(span, emps, { pay, team, company, months }) {
  const year = Number(span.from.slice(0, 4)); const ids = emps.map((e) => e._id); const own = new Set(ids.map(String)); const mine = { employeeId: { $in: ids } };
  const a = new Date(`${span.from}T00:00:00+04:00`), b = new Date(`${span.to}T23:59:59.999+04:00`); const when = { $gte: a, $lte: b };
  const est = [...new Set(emps.map((e) => String(e.establishmentId)))];
  const [runs, att, leave, passed, signed, tickets, thanks, applicants, offers] = await Promise.all([
    pay ? PayrollRun.find({ period: { $gte: `${year}-01`, $lte: `${year}-12` }, status: { $in: PAID_RUNS } }).select('period type status lines.employeeId lines.netFils lines.fixedFils lines.variableFils lines.deductionsFils totals.netFils establishmentId').lean() : [],
    Attendance.find({ ...mine, date: { $gte: span.from, $lte: span.to } }).select('employeeId date minutesWorked overtimeMinutes lateMinutes status clockIn.at').lean(),
    LeaveRequest.find({ ...mine, status: 'approved', startDate: { $lte: b }, endDate: { $gte: a } }).select('type startDate endDate days').lean(),
    CourseRecord.countDocuments({ ...mine, passedAt: when }), AckSignature.countDocuments({ ...mine, at: when }), HelpTicket.find({ ...mine, createdAt: when }).select('status').lean(), Recognition.countDocuments({ toEmployeeId: { $in: ids }, createdAt: when }),
    team ? null : Applicant.countDocuments({ createdAt: when, establishmentId: { $in: [...est, null] } }), team ? null : Offer.countDocuments({ 'signature.at': when, establishmentId: { $in: [...est, null] } }),
  ]);
  const people = peopleFigures(emps, span);
  return { year, span, people, pay: pay ? payFigures(runs.filter((x) => (!months || months.has(x.period.slice(5))) && (!company || String(x.establishmentId) === company)), own, { totals: true }) : null, time: timeFigures(att), leave: leaveFigures(leave, span, people.end), more: { applicants, offers, trainings: passed, signed, questions: tickets.length, solved: tickets.filter((t) => t.status === 'solved').length, thanks } };
}
async function yearly(req) {
  const q = Q.parse(req.query); const now = Number(today().slice(0, 4)); const year = q.year || now; const team = await teamIds(req); const pay = seesPay(req.user);
  const all = await Employee.find({ ...(team ? { _id: { $in: team } } : {}), ...(q.company ? { establishmentId: q.company } : {}) }).select('fullName department nationality isUaeNational joinDate exitDate status establishmentId').lean();
  const first = Math.max(now - 9, Math.min(now, ...all.map((e) => new Date(e.joinDate).getUTCFullYear()))); if (year > now || year < first) throw fail(400, `Choose a year from ${first} to ${now}.`);
  const span = yearSpan(year, today()); const cur = await figures(span, all, { pay, team: !!team, company: q.company }); // while the year is running, last year counts only the same days and payroll months
  const [prev, ests] = await Promise.all([figures(spanBefore(span), all, { pay, team: !!team, company: q.company, months: cur.pay && !span.whole ? new Set(cur.pay.months.map((m) => m.month.slice(5))) : null }), Establishment.find().select('name nameAr jurisdiction freeZone mohreId tradeLicenceNo').lean()]);
  const known = prev.people.end || prev.time.days || prev.pay?.slips; const company = q.company ? ests.find((e) => String(e._id) === q.company) : null; if (q.company && !company) throw fail(404, 'Company not found');
  return { ...cur, last: known ? withoutBlanks(prev) : null, years: Array.from({ length: now - first + 1 }, (_, i) => now - i), scope: team ? 'team' : 'company', companyName: company?.name || (ests.length === 1 ? ests[0].name : null), companies: ests.map((e) => ({ _id: e._id, name: e.name })), est: company || ests.find((e) => e.jurisdiction === 'MAINLAND') || ests[0] };
}
const note = async (req, d, format) => { await ExportLog.create({ userId: req.user.id, entity: 'yearly', columns: [], rows: 1, sensitive: !!d.pay, format }); await audit(req, 'report.export', 'Report', 'yearly', null, { year: d.year, format, withPay: !!d.pay }); };
const label = (d) => (d.scope === 'team' ? 'Your team' : d.companyName || 'All companies');
r.get('/yearly', STAFF, ah(async (req, res) => { const { est, ...d } = await yearly(req); res.json(d); }));
r.get('/yearly.pdf', STAFF, ah(async (req, res) => { const d = await yearly(req); const buf = await sealedPdf(req, { kind: 'report', title: `Yearly report ${d.year}` }, (seal) => yearlyPdf({ report: d, sections: yearlyRows(d), forWho: label(d), establishment: d.est, seal, issuedBy: req.user.name })); await note(req, d, 'pdf'); sendPdf(res, buf, `yearly-report-${d.year}.pdf`); }));
r.get('/yearly.csv', STAFF, ah(async (req, res) => { const d = await yearly(req); const rows = yearlyRows(d).flatMap((s) => s.rows.map((x) => [s.title, ...x])); await note(req, d, 'csv'); sendCsv(res, toCsv(['Section', label(d), String(d.year), d.last ? String(d.year - 1) : ''], rows), `yearly-report-${d.year}.csv`); }));
export default r;
