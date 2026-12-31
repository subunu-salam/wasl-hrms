// Community rules with no database in them: who a post is for, what may be posted, and what counts as a signature.
import { createHash } from 'node:crypto';

export const REACTIONS = ['👍', '❤️', '👏', '🎉', '😮'];
const id = (x) => String(x?._id || x || '');

/** Is this announcement or form meant for this employee? `emp` may be null (a login without an employee record sees company-wide items only). */
export function isFor(item, emp) {
  const kind = item.audience || 'all'; if (kind === 'all') return true; if (!emp) return false;
  if (kind === 'department') { const list = item.departments?.length ? item.departments : [item.department]; return list.includes(emp.department); }
  if (kind === 'establishment') return id(item.establishmentId) === id(emp.establishmentId);
  return (item.employeeIds || []).some((x) => id(x) === id(emp));
}
/** The same rule as a Mongo filter. */
export function audienceQuery(emp) {
  const all = { audience: { $in: ['all', null] } }; if (!emp) return all;
  return { $or: [all, { audience: 'department', $or: [{ departments: emp.department || '-' }, { department: emp.department || '-' }] }, { audience: 'establishment', establishmentId: emp.establishmentId }, { audience: 'people', employeeIds: emp._id }] };
}
export function audienceLabel(item) {
  if (item.audience === 'department') return (item.departments?.length ? item.departments : [item.department]).join(', ');
  if (item.audience === 'people') { const n = item.employeeIds?.length || 0; return `${n} ${n === 1 ? 'person' : 'people'}`; }
  return item.audience === 'establishment' ? 'One company' : 'Everyone';
}

export const directKey = (a, b) => `direct:${[String(a), String(b)].sort().join(':')}`;
/** May this person write here? Returns null when allowed, or the reason in plain words. */
export function whyNotPost(room, { isHr, otherIsHr, staffDirect = true }) {
  if (room.kind === 'all' && room.postPolicy === 'hr' && !isHr) return 'Only HR can post here right now. You can still message HR privately.';
  if (room.kind === 'direct' && !staffDirect && !isHr && !otherIsHr) return 'HR has turned off private chats between colleagues. You can still message HR.';
  return null;
}
/** The people a comment really tags: each must be allowed to see the post and be written as @Name in the text. */
export function taggedIn(text, ids = [], people = []) {
  const want = new Set(ids.map(String)); const out = []; let rest = String(text || '');
  for (const p of people.filter((x) => want.has(String(x.userId))).sort((a, b) => b.name.length - a.name.length)) if (rest.includes(`@${p.name}`)) { rest = rest.split(`@${p.name}`).join(' '); out.push({ userId: p.userId, name: p.name }); }
  return out;
}
export const preview = (m) => (m.text ? m.text.replace(/\s+/g, ' ').slice(0, 90) : m.file ? '📎 File' : '');

/** Fingerprint of the exact text people agree to, attachment included. */
export const textHash = (f) => createHash('sha256').update(JSON.stringify([f.title, f.titleAr || '', f.body, f.bodyAr || '', f.mode, f.file?.sha256 || ''])).digest('hex');

/** A drawn signature is a list of strokes, each a list of [x, y] inside a 600 × 200 box. Kept as lines, not an image. */
export const PAD = { w: 600, h: 200 };
export function cleanStrokes(input) {
  if (!Array.isArray(input) || !input.length || input.length > 60) return null;
  let points = 0, length = 0; const out = [];
  for (const s of input) {
    if (!Array.isArray(s)) return null; const line = [];
    for (const p of s) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null; if (++points > 4000) return null;
      const q = [Math.min(PAD.w, Math.max(0, Math.round(p[0]))), Math.min(PAD.h, Math.max(0, Math.round(p[1])))];
      if (line.length) length += Math.hypot(q[0] - line.at(-1)[0], q[1] - line.at(-1)[1]); line.push(q);
    }
    if (line.length > 1) out.push(line);
  }
  return length >= 60 ? out : null; // a dot or a tiny slip is not a signature
}

const DAY = 864e5;
/** Which reminder is due today for an unsigned form, or null. Each label is sent at most once per person. */
export function reminderFor(form, today) {
  const diff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);
  if (form.dueDate) { const left = diff(form.dueDate, today); if (left === 2 || left === 0) return `d${left}`; if (left < 0 && left >= -15 && left % 3 === 0) return `late${-left}`; return null; }
  const age = diff(today, new Date(form.createdAt).toISOString().slice(0, 10)); return age === 3 || age === 10 ? `age${age}` : null;
}
