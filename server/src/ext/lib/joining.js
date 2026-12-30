// The joining checklist: which steps there are, and which of them Wasl can see for itself.
import { User, Employee } from '../../models/index.js';
import { JoiningCase, AssetRequest, CompanyAsset, ImmigrationCase, Offer, PolicyDoc } from '../models.js';
import { tellEmployee } from './tell.js';
import { today } from './standins.js';
import { JOINING, addDays, daysBetween } from './workRules.js';

export async function startJoining({ employee, startDate, buddyId, offerId, userId }) {
  const c = await JoiningCase.create({ employeeId: employee._id, startDate, buddyId, offerId, createdBy: userId });
  if (employee.managerId) await tellEmployee(employee.managerId, { title: `${employee.fullName} joins your team on ${startDate}`, body: 'Open Joining to see your steps.', link: '#joining' }); return c;
}
export async function joiningView(c) {
  const e = c.employeeId; const id = e?._id || e; const t = today();
  const [offer, visa, login, asked, items, policies, bank] = await Promise.all([
    Offer.findOne(c.offerId ? { _id: c.offerId } : { employeeId: id }).select('status documents').lean(), ImmigrationCase.findOne({ employeeId: id, kind: 'new_hire', status: { $ne: 'cancelled' } }).select('status').lean(), User.findOne({ employeeId: id }).select('active').lean(),
    AssetRequest.countDocuments({ employeeId: id, status: 'open' }), CompanyAsset.countDocuments({ assignedTo: id, status: 'assigned' }), PolicyDoc.find({ archived: { $ne: true }, mustConfirm: true }).select('version confirmations').lean(), Employee.findById(id).select('bank.ibanLast4').lean(),
  ]);
  const unread = policies.filter((p) => !(p.confirmations || []).some((x) => String(x.employeeId) === String(id) && x.version === p.version)).length; const files = (c.files?.length || 0) + (offer?.documents?.length || 0);
  const auto = {
    ...(offer ? { offer: [offer.status === 'signed', offer.status === 'signed' ? 'Signed' : 'Not signed yet'] } : {}), files: [files > 0, files ? `${files} received` : 'Nothing received yet'], visa: [!!visa, visa ? 'Case opened' : 'No case yet'], login: [!!login, login ? 'Ready' : 'No login yet'],
    kit: [items > 0 && !asked, asked ? `${asked} still to hand over` : items ? `${items} handed over` : 'Nothing assigned yet'], buddy: [!!c.buddyId, c.buddyId?.fullName || 'Nobody chosen yet'], bank: [!!bank?.bank?.ibanLast4, bank?.bank?.ibanLast4 ? 'Added' : 'Not added yet'], ...(policies.length ? { policies: [!unread, unread ? `${unread} still to read` : 'All read'] } : {}),
  };
  const make = (key, name, owner, dueDate, go) => { const k = (c.ticks || []).find((x) => x.key === key); const isAuto = key in auto; const done = isAuto ? auto[key][0] : !!k?.done; return { key, name, owner, dueDate, go, auto: isAuto, done, late: !done && dueDate < t, detail: isAuto ? auto[key][1] : done ? `Ticked by ${k.name || 'HR'}` : '' }; };
  const steps = [...JOINING.map(([key, name, owner, n, go]) => make(key, name, owner, addDays(c.startDate, n), go)), ...(c.extra || []).map((x) => make(x.key, x.name, x.owner, x.dueDate))].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return { _id: c._id, employee: e?.fullName ? { _id: e._id, fullName: e.fullName, jobTitle: e.jobTitle, department: e.department } : null, startDate: c.startDate, daysToStart: daysBetween(t, c.startDate), buddy: c.buddyId?.fullName || null, status: c.status, steps, done: steps.filter((s) => s.done).length, late: steps.filter((s) => s.late).length, files: (c.files || []).map((f) => ({ _id: f._id, kind: f.kind, name: f.file?.name, at: f.at })) };
}
