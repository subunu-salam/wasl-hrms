// Everything that happens by itself: birthday posts, late-approval reminders, training and joining reminders, and approved pay reviews.
// Each reminder has a key, so restarts and several servers never send it twice.
import { Employee, LeaveRequest } from '../../models/index.js';
import { Announcement, Course, CourseRecord, ExpenseClaim, HelpTicket, JoiningCase, PayReview, PersonPrefs, StandIn, Timesheet, Trip } from '../models.js';
import { localParts } from '../../lib/attendance.js';
import { STILL_HERE, peopleFor, tell } from './communityJobs.js';
import { options } from './standins.js';
import { tellEmployee, tellUser, tellHr } from './tell.js';
import { applyReview } from './payReview.js';
import { joiningView } from './joining.js';
import { addDays, celebrations, courseState, daysBetween, reminderNo } from './workRules.js';

const DAY = 864e5;
const WISH = { birthday: (n) => [`Happy birthday, ${n}!`, `عيد ميلاد سعيد، ${n}!`, 'Send your wishes with a tap or a comment.'], anniversary: (n, y) => [`${n} has been with us for ${y} ${y === 1 ? 'year' : 'years'}`, `${n} معنا منذ ${y === 1 ? 'سنة' : `${y} سنوات`}`, 'Thank you for everything you do. Say congratulations!'] };
export async function celebrate(date) {
  const o = await options(); if (!o.birthdays && !o.anniversaries) return 0; const [people, prefs] = await Promise.all([Employee.find({ status: { $in: ['active', 'notice'] } }).select('fullName department dateOfBirth joinDate').lean(), PersonPrefs.find().lean()]); let n = 0;
  for (const c of celebrations(people, date, new Map(prefs.map((p) => [String(p.employeeId), p])))) {
    if (!(c.kind === 'birthday' ? o.birthdays : o.anniversaries)) continue; const autoKey = `${c.kind}:${c.employeeId}:${date.slice(0, 4)}`; if (await Announcement.exists({ autoKey })) continue; const [title, titleAr, body] = WISH[c.kind](c.name.split(' ')[0], c.years); const now = new Date();
    try { await Announcement.create({ autoKey, kind: 'celebration', title, titleAr, body, publishedAt: now, publishedByName: 'Wasl', notifiedAt: now }); n++; await tellEmployee(c.employeeId, { title: c.kind === 'birthday' ? 'Happy birthday from all of us!' : `Thank you for ${c.years} ${c.years === 1 ? 'year' : 'years'} with us`, body: 'Your colleagues can send you wishes in Community.', link: '#community', key: autoKey }); } catch (e) { if (e?.code !== 11000) throw e; }
  } return n;
}
/** Requests waiting too long go back to whoever decides them, and to their stand-in. HR hears about it when nobody is set as manager. */
export async function lateApprovals(now = new Date()) {
  const { remindDays } = await options(); if (!remindDays) return 0; const old = { $lte: new Date(+now - remindDays * DAY) }; const d = localParts(now).date;
  const [leave, claims, trips, sheets, covers] = await Promise.all([LeaveRequest.find({ status: 'pending', createdAt: old }).lean(), ExpenseClaim.find({ status: { $in: ['submitted', 'manager_approved'] }, createdAt: old }).lean(), Trip.find({ status: 'pending', createdAt: old }).lean(), Timesheet.find({ status: 'submitted', submittedAt: old }).lean(), StandIn.find({ endedAt: null, startDate: { $lte: d }, endDate: { $gte: d } }).lean()]);
  const items = [...leave.map((x) => ({ x, what: 'leave request', hr: !!x.firstApproval?.at })), ...claims.map((x) => ({ x, what: 'expense claim', hr: x.status === 'manager_approved' })), ...trips.map((x) => ({ x, what: 'trip', hr: x.needs === 'hr' })), ...sheets.map((x) => ({ x, what: 'timesheet', since: x.submittedAt }))]; if (!items.length) return 0;
  const people = new Map((await Employee.find({ _id: { $in: items.map((i) => i.x.employeeId) } }).select('fullName managerId').lean()).map((e) => [String(e._id), e])); let n = 0;
  for (const { x, what, hr, since } of items) { const e = people.get(String(x.employeeId)); if (!e) continue; const no = reminderNo(since || x.createdAt, remindDays, now); if (!no) continue; const key = `wait:${x._id}:${hr ? 'hr' : 'm'}:${no}`; const note = { title: `Still waiting: ${e.fullName}’s ${what}`, body: `${no * remindDays} days without an answer.`, link: '#approvals', severity: 'warn', key }; if (hr || !e.managerId) await tellHr(note); else { await tellEmployee(e.managerId, note); for (const s of covers.filter((c) => String(c.fromEmployeeId) === String(e.managerId))) await tellUser(s.toUserId, note); } n++; }
  return n;
}
export async function trainingReminders(now = new Date()) {
  const joined = new Map((await Employee.find(STILL_HERE).select('joinDate').lean()).map((e) => [String(e._id), e.joinDate]));
  for (const c of await Course.find({ status: 'open' }).lean()) {
    const recs = new Map((await CourseRecord.find({ courseId: c._id }).lean()).map((x) => [String(x.employeeId), x])); const lists = {};
    for (const e of await peopleFor(c)) {
      const rec = recs.get(String(e._id)); const state = courseState(rec, now); let label, title;
      if (state === 'todo' && c.dueDays) { const due = Math.max(+new Date(c.createdAt), +new Date(joined.get(String(e._id)) || 0)) + c.dueDays * DAY; const left = Math.ceil((due - +now) / DAY); if (left === 2) [label, title] = ['soon', `Training due in 2 days: ${c.title}`]; else if (left <= 0 && left > -60 && -left % 7 === 0) [label, title] = [`late${-left}`, `Training is late: ${c.title}`]; }
      else if (state === 'soon') [label, title] = [`renew:${new Date(rec.expiresAt).toISOString().slice(0, 10)}`, `Certificate ends soon: ${c.title}`]; else if (state === 'expired') [label, title] = [`ended:${new Date(rec.expiresAt).toISOString().slice(0, 10)}`, `Certificate has ended: ${c.title}`];
      if (label) (lists[label] ||= { title, people: [] }).people.push(e);
    }
    for (const [label, l] of Object.entries(lists)) await tell(l.people, { title: l.title, body: 'Open Training to finish it.', link: '#training', severity: 'warn', key: `course:${c._id}:${label}` });
  }
}
export async function otherReminders(now = new Date()) {
  const d = localParts(now).date;
  for (const t of await HelpTicket.find({ status: 'open', dueAt: { $lt: now } }).lean()) { const n = { title: `Question is late: ${t.subject}`, body: t.reference, link: '#help', severity: 'warn', key: `help:${t._id}:${+new Date(t.dueAt)}` }; await (t.assignedTo ? tellUser(t.assignedTo, n) : tellHr(n)); }
  for (const c of await JoiningCase.find({ status: 'open' }).populate('employeeId', 'fullName jobTitle department managerId').lean()) { if (!c.employeeId) continue; const v = await joiningView(c); for (const s of v.steps.filter((x) => x.late && daysBetween(x.dueDate, d) <= 30)) { const n = { title: `Joining step is late: ${s.name}`, body: c.employeeId.fullName, link: '#joining', severity: 'warn', key: `join:${c._id}:${s.key}` }; if (s.owner === 'manager' && c.employeeId.managerId) await tellEmployee(c.employeeId.managerId, n); else if (s.owner === 'new') await tellEmployee(c.employeeId._id, { ...n, body: 'Open My first weeks to finish it.', link: '#ejoin' }); else await tellHr(n); } }
  for (const t of await Trip.find({ status: 'approved', endDate: { $lt: d, $gte: addDays(d, -14) } }).lean()) await tellEmployee(t.employeeId, { title: `Back from ${t.destination}?`, body: 'Add your last receipts, then finish the trip.', link: '#trips', key: `trip:${t._id}` });
}
export async function duePayReviews(now = new Date()) { const d = localParts(now).date; let n = 0; for (const x of await PayReview.find({ status: 'approved', effectiveFrom: { $lte: d } })) { await applyReview(x); n++; } return n; }

export async function workSweep(now = new Date()) {
  const steps = [() => duePayReviews(now)]; const hour = new Date(+now + 4 * 3600e3).getUTCHours(); // UAE time
  if (hour >= 8 && hour <= 18) steps.push(() => celebrate(localParts(now).date)); if (hour >= 9 && hour <= 18) steps.push(() => lateApprovals(now), () => trainingReminders(now), () => otherReminders(now));
  for (const s of steps) try { await s(); } catch (e) { console.warn('work reminders:', e.message); } // one failing step never stops the others
}
