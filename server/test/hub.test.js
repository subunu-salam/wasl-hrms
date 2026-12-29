import test from 'node:test';
import assert from 'node:assert/strict';
import { explainPayslip, partsOf, LANGS } from '../src/ext/lib/explain.js';
import { suggestMapping, cleanDate, cleanMoney, planSwitch } from '../src/ext/lib/switcher.js';
import { lateFine, fineMeter } from '../src/ext/lib/fines.js';
import { reportsOf, withoutPay } from '../src/lib/scope.js';
import { calculateLine } from '../src/lib/payroll.js';
import { assessEmiratisation, contributionFils } from '../src/lib/emiratisation.js';
import { getRulePack } from '../src/lib/rules.js';
import { parseCopilotFallback } from '../src/ext/lib/agents.js';

const comp = { basicFils: 300000, housingFils: 150000, transportFils: 50000, allowances: [] };
const sum = (p) => p.reduce((a, x) => a + (x.fils ?? x.amountFils), 0);

test('payslip explainer: parts always add up to net pay, in every language', () => {
  for (let i = 0; i < 400; i++) {
    const rnd = (n) => Math.floor(Math.random() * n);
    const inp = { overtimeFils: rnd(90000), commissionFils: rnd(3) ? 0 : rnd(50000), expenseReimbursementFils: rnd(2) ? 0 : rnd(20000), loanInstallmentFils: rnd(2) ? 0 : rnd(100000), fineFils: rnd(4) ? 0 : rnd(20000), unpaidLeaveDays: rnd(5) };
    const line = calculateLine({ compensation: comp }, inp, { onDate: '2026-12-01' });
    assert.equal(sum(partsOf(line, inp, comp)), line.netFils);
    assert.equal(sum(partsOf(line, null, comp)), line.netFils);
    for (const lang of LANGS) { const x = explainPayslip({ line, input: inp, comp, period: '2026-12', lang }); assert.equal(sum(x.lines), line.netFils); assert.ok(x.lines.every((l) => l.name && l.why && !/undefined|NaN/.test(l.why))); }
  }
});

test('payslip explainer: names the main reason for a drop', () => {
  const a = calculateLine({ compensation: comp }, { overtimeFils: 40000 }, { onDate: '2026-11-01' }), b = calculateLine({ compensation: comp }, { overtimeFils: 40000, unpaidLeaveDays: 2 }, { onDate: '2026-12-01' });
  const x = explainPayslip({ line: b, input: { overtimeFils: 40000, unpaidLeaveDays: 2 }, prevLine: a, prevInput: { overtimeFils: 40000 }, comp, period: '2026-12', prevPeriod: '2026-11' });
  assert.equal(x.deltaFils, b.netFils - a.netFils); assert.match(x.headline, /less than in November/); assert.match(x.reason, /Unpaid days off/); assert.equal(x.changes.length, 1);
});

test('payslip explainer: a pay rise after the period never invents a breakdown', () => {
  const line = calculateLine({ compensation: comp }, {}, { onDate: '2026-10-01' });
  assert.deepEqual(partsOf(line, {}, { ...comp, basicFils: 400000 }).map((p) => p.key), ['salary']);
});

test('switch day: column names from other systems are recognised', () => {
  const h = ['Employee ID', 'First Name', 'Last Name', 'Designation', 'Date of joining', 'Basic (AED)', 'HRA', 'Conveyance Allowance', 'LOP Days', 'Net Pay', 'Reporting To'];
  const m = suggestMapping(h);
  assert.deepEqual([m.employee_no, m.first_name, m.last_name, m.job_title, m.join_date, m.basic, m.housing, m.transport, m.unpaid_days, m.net_pay, m.manager_no], h.map((_, i) => i));
});

test('switch day: dates and money', () => {
  assert.equal(cleanDate('01-Mar-2024'), '2024-03-01'); assert.equal(cleanDate('7 March 2024'), '2024-03-07'); assert.equal(cleanDate('05/03/2024'), '2024-03-05');
  assert.equal(cleanDate('45352'), '2024-03-01'); assert.equal(cleanDate('31/02/2024'), ''); assert.equal(cleanDate('soon'), '');
  assert.equal(cleanMoney('AED 8,500.50'), '8500.50'); assert.equal(cleanMoney('(250.00)'), '250.00');
});

test('switch day: finds equal pay, explains a calendar-day difference, keeps problem rows out', () => {
  const csv = ['Employee ID,Employee Name,Date of joining,Basic,HRA,Conveyance,OT Amount,LOP Days,Net Pay,Bank IBAN,Reporting To',
    'E1,Asha Rao,01-Mar-2024,"8,000",3000,1000,250,0,"12,250.00",,',
    `E2,Bilal Noor,15-Jul-2023,3000,1500,500,0,2,${(5000 - Math.round((500000 / 31) * 2) / 100).toFixed(2)},,E1`,
    'E3,Chen Li,2022-01-10,4000,2000,500,0,0,6500,AE000000000000000000000,E1',
    'E4,Dana Aziz,not known,4000,2000,500,0,0,6500,,E1'].join('\n');
  const p = planSwitch(csv, { period: '2026-12' });
  assert.equal(p.ready.length, 2); assert.deepEqual(p.parity, { compared: 2, equal: 1, oldTotalFils: p.ready[0].pay.oldFils + p.ready[1].pay.oldFils, waslTotalFils: p.ready[0].pay.waslFils + p.ready[1].pay.waslFils });
  assert.match(p.ready[1].pay.reason, /31 days/); assert.equal(p.ready[1].managerNo, 'E1');
  assert.deepEqual([...new Set(p.problems.map((x) => x.row))], [4, 5]);
});

test('fine meter: grace, cap and what a renewal already covers', () => {
  const rule = { perDayFils: 2000, graceDays: 30, maxFils: 100000 };
  assert.equal(lateFine(rule, 30), 0); assert.equal(lateFine(rule, 31), 2000); assert.equal(lateFine(rule, 500), 100000);
  const now = '2026-12-29T00:00:00Z', at = (n) => new Date(Date.parse(now) + n * 864e5);
  const m = fineMeter({ now, lateFines: { emirates_id: rule }, docs: [{ _id: 1, holder: 'A', docType: 'emirates_id', expiryDate: at(-40) }, { _id: 2, holder: 'B', docType: 'emirates_id', expiryDate: at(10), renewalCase: { status: 'open' } }, { _id: 3, holder: 'C', docType: 'emirates_id', expiryDate: at(80) }] });
  assert.equal(m.items.length, 2); assert.equal(m.nowFils, 20000); assert.equal(m.coveredFils, 100000);
});

test('emiratisation: AED 10,000 per unfilled Tier 1 role from 1 July 2026, 9,000 before', () => {
  const r = getRulePack('UAE-MAINLAND', '2026-12-01').emiratisation;
  assert.equal(contributionFils(r, 1, '2026-06-30'), 900000); assert.equal(contributionFils(r, 1, '2026-07-01'), 1000000); assert.equal(contributionFils(r, 2, '2026-12-01'), 900000);
  const staff = [...Array(60)].map((_, i) => ({ _id: i, status: 'active', mohreSkillLevel: 3, compensation: { basicFils: 1, housingFils: 0, transportFils: 0 } }));
  const a = assessEmiratisation({ employees: staff, establishment: { jurisdiction: 'MAINLAND' }, onDate: '2026-12-01' });
  assert.equal(a.monthlyExposureFils, a.gap * 1000000);
});

test('manager scope: all levels below, loop-safe, and no pay fields', () => {
  const p = [{ _id: 'a' }, { _id: 'b', managerId: 'a' }, { _id: 'c', managerId: 'b' }, { _id: 'd', managerId: 'x' }, { _id: 'x', managerId: 'd' }];
  assert.deepEqual(reportsOf('a', p), ['b', 'c']); assert.deepEqual(reportsOf('d', p), ['x']);
  assert.deepEqual(Object.keys(withoutPay({ fullName: 'A', compensation: {}, bank: {}, compensationHistory: [], ibanValid: true })), ['fullName']);
});

test('ask wasl: pay questions, holidays and certificates go to the right place', () => {
  assert.equal(parseCopilotFallback('Why is my salary less this month?').intent, 'payslip');
  assert.equal(parseCopilotFallback('Next public holiday?').intent, 'unknown');
  assert.equal(parseCopilotFallback('I need a salary certificate for Emirates NBD').intent, 'letter');
  assert.equal(parseCopilotFallback('How many leave days do I have left?').intent, 'leave_balance');
});
