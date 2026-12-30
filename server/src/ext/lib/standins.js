// Who may decide a request: HR and payroll for the whole company, a manager for their team, and a stand-in for the team of
// whoever they are covering. A stand-in only gets the approvals: records, pay and reports of that team stay closed to them.
import { teamOf, seesCompany } from '../../lib/scope.js';
import { localParts } from '../../lib/attendance.js';
import { StandIn, WorkOptions } from '../models.js';

export const today = () => localParts(new Date()).date;
export const options = async () => ({ remindDays: 2, birthdays: true, anniversaries: true, ...((await WorkOptions.findOne().lean()) || {}) });
export async function coveringFor(userId) { const d = today(); return StandIn.find({ toUserId: userId, endedAt: null, startDate: { $lte: d }, endDate: { $gte: d } }).lean(); }

/** null = whole company, else Map(employeeId → name of the person being covered, or '' for the caller's own team). */
export async function decides(req) {
  if (seesCompany(req.user)) return null; if (req._decides) return req._decides;
  const map = new Map(); for (const s of await coveringFor(req.user.id)) for (const id of await teamOf(s.fromEmployeeId)) map.set(String(id), s.fromName);
  for (const id of await teamOf(req.user.employeeId)) map.set(String(id), ''); map.delete(String(req.user.employeeId)); // never your own request
  return (req._decides = map);
}
export async function decideFilter(req, field = 'employeeId') { const m = await decides(req); return m ? { [field]: { $in: [...m.keys()] } } : {}; }
export async function assertCanDecide(req, employeeId) {
  const id = String(employeeId?._id || employeeId);
  if (id === String(req.user.employeeId || '')) throw Object.assign(new Error('You cannot decide your own request. Someone else has to.'), { status: 403 });
  const m = await decides(req); if (m && !m.has(id)) throw Object.assign(new Error('This person is not in your team. Ask HR if that looks wrong.'), { status: 403 });
}
