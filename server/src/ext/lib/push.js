// Phone notifications (Web Push). Works without any setup: the keys are made once and kept encrypted, or come from the environment.
// Only a short title is sent, never pay, message text or document details, because it can show on a locked screen.
import webpush from 'web-push';
import { Notification, User } from '../../models/index.js';
import { ExtState, PushDevice } from '../models.js';
import { encryptField, decryptField } from '../../lib/fieldcrypt.js';
import { runAsSystem, runWithTenant, currentTenant } from '../../lib/tenantContext.js';

let keys;
export async function pushKeys() {
  if (keys) return keys; if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return (keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
  const read = async () => (await runAsSystem(() => ExtState.findOne({ key: 'push_keys' }).lean()))?.value; let v = await read();
  if (!v) { const k = webpush.generateVAPIDKeys(); try { await runAsSystem(() => ExtState.create({ key: 'push_keys', value: { publicKey: k.publicKey, privateKey: encryptField(k.privateKey) } })); } catch (e) { if (e?.code !== 11000) throw e; } v = await read(); }
  return (keys = { publicKey: v.publicKey, privateKey: decryptField(v.privateKey) });
}
const contact = () => process.env.PUSH_CONTACT || (process.env.PUBLIC_URL?.startsWith('https://') ? process.env.PUBLIC_URL : 'mailto:support@example.com');
/** The push services of Chrome, Edge, Firefox and Safari. Anything else is refused, so a made-up address can't make the server call it. */
export const knownEndpoint = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(u.hostname); } catch { return false; } };
export async function pushTo(userIds, { title, link = '#', tag }) {
  if (!userIds?.length) return 0; const devices = await PushDevice.find({ userId: { $in: userIds } }).lean(); if (!devices.length) return 0; const k = await pushKeys(); let sent = 0;
  await Promise.all(devices.map(async (d) => {
    try { await webpush.sendNotification({ endpoint: d.endpoint, keys: d.keys }, JSON.stringify({ title: String(title).slice(0, 120), link, tag }), { vapidDetails: { subject: contact(), ...k }, TTL: 24 * 3600, timeout: 10000 }); sent++; } catch (e) { if ([403, 404, 410].includes(e?.statusCode)) await PushDevice.deleteOne({ _id: d._id }).catch(() => {}); else console.warn('push:', e?.statusCode || e?.message); }
  })); return sent;
}
const later = (fn) => { const t = currentTenant()?.tenantId; if (!t) return; setImmediate(() => runWithTenant({ tenantId: String(t) }, fn).catch((e) => console.warn('push:', e.message))); };
export const pushMessage = (userIds, from, group) => later(() => pushTo(userIds, { title: group ? `${from} in ${group}` : `New message from ${from}`, link: '#chat', tag: 'chat' }));
async function forNotice(n) {
  let ids = []; if (n.userId) ids = [n.userId]; else if (n.audience === 'employee' && n.employeeId) ids = (await User.find({ employeeId: n.employeeId, active: { $ne: false } }).select('_id').lean()).map((u) => u._id); else if (n.audience === 'hr') ids = (await User.find({ roles: 'hr_admin', active: { $ne: false } }).select('_id').lean()).map((u) => u._id);
  await pushTo(ids, { title: n.title, link: n.link, tag: String(n._id) });
}
/** Every in-app notification also goes to the person's phone, if they turned that on. */
export function initPush() { globalThis.__waslNotice = (docs) => later(async () => { if (!(await PushDevice.exists({}))) return; for (const n of docs) await forNotice(n); }); }
