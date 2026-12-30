// Small helpers to tell one person something, by employee or by login.
import { User, Notification } from '../../models/index.js';
import { tell } from './communityJobs.js';

export const tellEmployee = (employeeId, n) => tell([{ _id: employeeId }], n);
/** For logins that may not be linked to an employee record (an HR login, for example). */
export async function tellUser(userId, { key, ...n }) {
  const u = await User.findById(userId).select('employeeId active').lean(); if (!u || u.active === false) return null; const dedupeKey = key ? `${key}:${userId}` : undefined;
  if (dedupeKey && (await Notification.exists({ dedupeKey }))) return null;
  return Notification.create({ audience: 'employee', severity: 'info', ...n, userId, employeeId: u.employeeId, dedupeKey });
}
export const tellHr = ({ key, ...n }) => (key ? Notification.exists({ dedupeKey: key }).then((x) => (x ? null : Notification.create({ audience: 'hr', ...n, dedupeKey: key }))) : Notification.create({ audience: 'hr', ...n }));
