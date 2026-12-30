// Telling people about announcements and forms: now, when a scheduled post goes live, and as reminders until everyone has signed.
import { Employee, User, Notification } from '../../models/index.js';
import { Announcement, Acknowledgement, AckSignature } from '../models.js';
import { channels, notify } from '../../lib/notify.js';
import { localParts } from '../../lib/attendance.js';
import { isFor, reminderFor } from './community.js';

export const STILL_HERE = { status: { $ne: 'exited' } };
/** Everyone a post or form is for right now. New joiners are picked up by themselves; people who left drop out. */
export async function peopleFor(item) {
  return (await Employee.find(STILL_HERE).select('fullName employeeNo department jobTitle establishmentId email phone status').sort({ fullName: 1 }).lean()).filter((e) => isFor(item, e));
}
/** In-app message to each person; email and WhatsApp too when those are set up (sent in the background). */
export async function tell(people, n) {
  if (!people.length) return 0;
  const make = (e) => ({ audience: 'employee', employeeId: e._id, severity: 'info', ...n, ...(n.key ? { dedupeKey: `${n.key}:${e._id}` } : {}), key: undefined });
  const ch = channels(); let list = people;
  if (n.key) { const had = new Set((await Notification.find({ dedupeKey: { $in: people.map((e) => `${n.key}:${e._id}`) } }).select('dedupeKey').lean()).map((x) => x.dedupeKey)); list = people.filter((e) => !had.has(`${n.key}:${e._id}`)); }
  if (!list.length) return 0;
  if (!ch.email && !ch.whatsapp) await Notification.insertMany(list.map(make));
  else (async () => { for (const e of list) await notify(make(e), { email: e.email, phone: e.phone }).catch((err) => console.warn('community notify:', err.message)); })();
  return list.length;
}
export async function announce(a) {
  await Announcement.updateOne({ _id: a._id }, { $set: { notifiedAt: new Date() } });
  return tell((await peopleFor(a)).filter((e) => String(e._id) !== String(a.byEmployeeId || '')), { title: `${a.urgent ? 'Urgent: ' : ''}${a.title}`, body: (a.body || '').slice(0, 160), link: '#community', severity: a.urgent ? 'bad' : 'info' });
}
export async function askToSign(f, people, { again = false, key } = {}) {
  return tell(people, { title: `${again ? 'Reminder: please' : 'Please'} ${f.mode === 'sign' ? 'sign' : 'confirm'} “${f.title}”`, body: f.dueDate ? `Due by ${new Date(f.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}.` : 'It takes less than a minute.', link: '#acks', severity: again ? 'warn' : 'info', key });
}
export async function unsignedFor(f) {
  const done = new Set((await AckSignature.find({ ackId: f._id }).select('employeeId').lean()).map((s) => String(s.employeeId)));
  return (await peopleFor(f)).filter((e) => !done.has(String(e._id)));
}

export async function communitySweep(now = new Date()) {
  for (const a of await Announcement.find({ publishedAt: { $lte: now, $gt: new Date(+now - 2 * 864e5) }, notifiedAt: null, removedAt: null }).lean()) await announce(a);
  const { date, time } = { date: localParts(now).date, time: new Date(+now + 4 * 3600e3).getUTCHours() }; // UAE hour
  if (time < 9 || time > 18) return; // no reminders at night
  for (const f of await Acknowledgement.find({ status: 'open' }).lean()) {
    const label = reminderFor(f, date); if (!label) continue;
    await askToSign(f, await unsignedFor(f), { again: true, key: `ack:${f._id}:${label}` });
  }
}
export const loginsOf = async () => new Set((await User.find({ active: { $ne: false }, employeeId: { $ne: null } }).select('employeeId').lean()).map((u) => String(u.employeeId)));
