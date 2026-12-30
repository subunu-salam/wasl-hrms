// Who can see whose records. HR and payroll roles see the whole company. A line manager sees only their own team:
// everyone who reports to them (directly or through someone else), or, if no reporting lines are set, their department.
// Pay, bank and government-charge figures are never sent to a manager.
import { Employee } from '../models/index.js';

const COMPANY_WIDE = ['owner', 'hr_admin', 'payroll_maker', 'payroll_checker'];
export const seesCompany = (user) => user.roles.some((r) => COMPANY_WIDE.includes(r));
export const seesPay = seesCompany;

/** Pure: ids of everyone below `managerId`, given [{_id, managerId}]. Safe with loops in the data. */
export function reportsOf(managerId, people) {
  const byManager = new Map();
  for (const p of people) if (p.managerId) { const k = String(p.managerId); if (!byManager.has(k)) byManager.set(k, []); byManager.get(k).push(p); }
  const seen = new Set([String(managerId)]); const out = []; const queue = [String(managerId)];
  while (queue.length) for (const p of byManager.get(queue.shift()) || []) { const id = String(p._id); if (!seen.has(id)) { seen.add(id); out.push(p._id); queue.push(id); } }
  return out;
}

/** One manager's team: everyone below them, or their department when no reporting lines are set. */
export async function teamOf(meId) {
  if (!meId) return [];
  const people = await Employee.find().select('managerId department').lean(); const ids = reportsOf(meId, people); if (ids.length) return ids;
  const me = people.find((p) => String(p._id) === String(meId));
  return me?.department ? people.filter((p) => p.department === me.department && String(p._id) !== String(meId)).map((p) => p._id) : [];
}

/** null = whole company; otherwise the array of employee ids in this manager's team (the manager is not included). */
export async function teamIds(req) {
  if (seesCompany(req.user)) return null;
  return (req._teamIds ||= await teamOf(req.user.employeeId));
}

/** Mongo filter for collections that point at an employee. */
export async function teamFilter(req, field = 'employeeId') {
  const ids = await teamIds(req);
  return ids ? { [field]: { $in: ids } } : {};
}

export async function inTeam(req, employeeId) {
  const ids = await teamIds(req);
  return !ids || ids.some((x) => String(x) === String(employeeId?._id || employeeId));
}

/** Throws a plain-language 403 when the employee is outside the caller's team. */
export async function assertTeam(req, employeeId) {
  if (!(await inTeam(req, employeeId))) throw Object.assign(new Error('This person is not in your team. Ask HR if that looks wrong.'), { status: 403 });
}

const PAY_FIELDS = ['compensation', 'compensationHistory', 'bank', 'ibanValid', 'pensionRegistered', 'paidViaWps', 'emiratesIdLast4', 'labourCardLast4', 'legalHold', 'custom'];
export const withoutPay = (e) => Object.fromEntries(Object.entries(e).filter(([k]) => !PAY_FIELDS.includes(k)));
