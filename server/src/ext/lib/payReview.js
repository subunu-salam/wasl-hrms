// Writing an approved pay review into people's salaries, once, on the day it starts.
import { Employee } from '../../models/index.js';
import { tellEmployee } from './tell.js';
import { monthly, raise } from './workRules.js';

export const reviewTotals = (x) => { const up = x.lines.filter((l) => l.pct > 0); return { raised: up.length, extraFils: up.reduce((a, l) => a + ((l.afterFils || 0) - (l.beforeFils || 0)), 0) }; };
export async function applyReview(x) {
  const from = new Date(`${x.effectiveFrom}T00:00:00Z`);
  for (const l of x.lines) {
    if (!(l.pct > 0) || l.appliedAt) continue; const e = await Employee.findById(l.employeeId).select('fullName status joinDate compensation compensationHistory').lean(); if (!e || e.status === 'exited') { l.appliedAt = new Date(); continue; }
    const c = e.compensation || {}; const next = raise(c, l.pct); const at = new Date();
    if (+new Date(c.effectiveFrom || 0) === +from && e.compensationHistory?.length) { l.appliedAt = at; continue; } // written just before a restart: never raise anyone twice
    const done = await Employee.updateOne({ _id: e._id, 'compensation.basicFils': c.basicFils, 'compensation.housingFils': c.housingFils }, { $set: { 'compensation.basicFils': next.basicFils, 'compensation.housingFils': next.housingFils, 'compensation.transportFils': next.transportFils, 'compensation.effectiveFrom': from }, $push: { compensationHistory: { effectiveFrom: c.effectiveFrom || e.joinDate, basicFils: c.basicFils, housingFils: c.housingFils, transportFils: c.transportFils, changedBy: x.approvedBy } } });
    if (!done.modifiedCount) continue; l.appliedAt = at; l.beforeFils = monthly(c); l.afterFils = monthly({ ...next, allowances: c.allowances }); await x.save();
    await tellEmployee(e._id, { title: 'Your salary has changed', body: `From ${x.effectiveFrom}. Your next payslip shows the new amounts.`, link: '#epay' });
  }
  if (x.lines.every((l) => !(l.pct > 0) || l.appliedAt)) { x.status = 'applied'; x.appliedAt = new Date(); } await x.save(); return x.status;
}
