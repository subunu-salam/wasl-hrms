// Phone notifications: turn them on or off for this device, and send a test.
import { Router } from 'express';
import { PushDevice } from '../models.js';
import { authenticate, restrictEmployees, ah } from '../../middleware/auth.js';
import { runAsSystem } from '../../lib/tenantContext.js';
import { pushKeys, pushTo, knownEndpoint } from '../lib/push.js';
import { z, fail } from './_util.js';

const r = Router();
r.use(authenticate, restrictEmployees);
r.get('/me/push', ah(async (req, res) => res.json({ key: (await pushKeys()).publicKey, devices: await PushDevice.countDocuments({ userId: req.user.id }) })));
r.post('/me/push', ah(async (req, res) => {
  const b = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(10).max(100) }) }).parse(req.body); if (!knownEndpoint(b.endpoint)) throw fail(400, 'This browser’s notification service is not supported.');
  await runAsSystem(() => PushDevice.deleteMany({ endpoint: b.endpoint })); // a shared phone belongs to whoever signed in last
  if ((await PushDevice.countDocuments({ userId: req.user.id })) >= 10) { const old = await PushDevice.findOne({ userId: req.user.id }).sort({ createdAt: 1 }); await old.deleteOne(); }
  await PushDevice.create({ userId: req.user.id, endpoint: b.endpoint, keys: b.keys, device: String(req.get('user-agent') || '').slice(0, 160) }); res.status(201).json({ ok: true });
}));
r.post('/me/push/off', ah(async (req, res) => { const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body); await PushDevice.deleteOne({ userId: req.user.id, endpoint }); res.json({ ok: true }); }));
r.post('/me/push/test', ah(async (req, res) => { const n = await pushTo([req.user.id], { title: 'Notifications are working', link: '#', tag: 'test' }); if (!n) throw fail(409, 'The test could not be delivered. Turn notifications off and on again.'); res.json({ sent: n }); }));
export default r;
