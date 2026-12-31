import test from 'node:test';
import assert from 'node:assert/strict';
import { hereOn, yearSpan, spanBefore, leaveDaysIn, peopleFigures, payFigures, timeFigures, leaveFigures, withoutBlanks, yearlyRows } from '../src/ext/lib/yearly.js';
import { taggedIn } from '../src/ext/lib/community.js';

const emp = (o) => ({ _id: o.id, joinDate: '2024-03-01', status: 'active', department: 'Sales', nationality: 'India', ...o });
test('yearly report: a running year stops today and is compared with the same days last year', () => {
  assert.deepEqual(yearSpan(2026, '2026-08-10'), { from: '2026-01-01', to: '2026-08-10', whole: false }); assert.deepEqual(yearSpan(2025, '2026-08-10'), { from: '2025-01-01', to: '2025-12-31', whole: true });
  assert.equal(yearSpan(2026, '2026-12-31').whole, true); assert.equal(spanBefore(yearSpan(2028, '2028-02-29')).to, '2027-02-28');
});
test('yearly report: people who joined, left or left without a date', () => {
  const list = [emp({ id: 1 }), emp({ id: 2, joinDate: '2026-02-10', isUaeNational: true }), emp({ id: 3, status: 'exited', exitDate: '2026-06-30' }), emp({ id: 4, status: 'exited' }), emp({ id: 5, joinDate: '2027-01-05' })];
  assert.equal(hereOn(list[2], '2026-06-30'), true); assert.equal(hereOn(list[2], '2026-07-01'), false); assert.equal(hereOn(list[3], '2025-01-01'), false);
  const p = peopleFigures(list, yearSpan(2026, '2026-12-31')); assert.deepEqual([p.start, p.end, p.joined, p.left, p.leftPct, p.nationals], [2, 2, 1, 1, 50, 1]); assert.equal(p.months.length, 12); assert.deepEqual([p.months[0].n, p.months[1].n, p.months[6].n], [2, 3, 2]);
});
test('yearly report: leave over New Year is shared, and lists add up', () => {
  const l = { type: 'annual', startDate: '2025-12-29', endDate: '2026-01-03', days: 6 }; assert.equal(leaveDaysIn(l, '2026-01-01', '2026-12-31'), 3); assert.equal(leaveDaysIn(l, '2025-01-01', '2025-12-31'), 3); assert.equal(leaveDaysIn(l, '2027-01-01', '2027-12-31'), 0);
  assert.deepEqual(leaveFigures([l, { type: 'sick', startDate: '2026-05-01', endDate: '2026-05-02', days: 2 }], { from: '2026-01-01', to: '2026-12-31' }, 4), { total: 5, types: [{ type: 'annual', days: 3 }, { type: 'sick', days: 2 }], sickPerPerson: 0.5 });
});
test('yearly report: pay counts approved runs of these people only', () => {
  const line = (id, n) => ({ employeeId: id, netFils: n, fixedFils: n, variableFils: 0, deductionsFils: 0 }); const runs = [{ period: '2026-01', status: 'paid', lines: [line('a', 100), line('b', 300)] }, { period: '2026-02', status: 'draft', lines: [line('a', 999)] }, { period: '2026-02', type: 'offcycle', status: 'approved', lines: [line('a', 50)] }];
  const p = payFigures(runs, new Set(['a'])); assert.equal(p.netFils, 150); assert.equal(p.averageFils, 100); assert.deepEqual(p.months, [{ month: '2026-01', netFils: 100 }, { month: '2026-02', netFils: 50 }]);
  const old = [...runs, { period: '2025-12', status: 'paid', lines: [], totals: { netFils: 700 } }]; assert.equal(payFigures(old, new Set(['a'])).netFils, 150); const q = payFigures(old, new Set(['a']), { totals: true }); assert.equal(q.netFils, 850); assert.equal(q.totalsOnly, 1); assert.equal(q.averageFils, 100);
});
test('yearly report: two sessions on one day are one day', () => {
  const at = { at: new Date() }; assert.deepEqual(timeFigures([{ employeeId: 1, date: '2026-01-02', clockIn: at, minutesWorked: 240, lateMinutes: 20 }, { employeeId: 1, date: '2026-01-02', clockIn: at, minutesWorked: 240 }, { employeeId: 1, date: '2026-01-03', clockIn: at, minutesWorked: 540, overtimeMinutes: 60 }]), { days: 2, late: 1, onTimePct: 50, hours: 17, overtimeHours: 1 }); assert.equal(timeFigures([]).onTimePct, null);
});
test('yearly report: a report without pay has no pay rows', () => {
  const span = yearSpan(2026, '2026-12-31'); const base = { year: 2026, span, last: null, pay: null, people: peopleFigures([emp({ id: 1 })], span), time: timeFigures([]), leave: leaveFigures([], span, 1), more: { applicants: null, offers: null, trainings: 0, signed: 0, questions: 0, solved: 0, thanks: 0 } };
  assert.ok(!JSON.stringify(yearlyRows(base)).includes('Pay')); assert.ok(!JSON.stringify(yearlyRows(base)).includes('Applicants'));
});
test('mentions: only chosen people who are written in the text, longest name first', () => {
  const people = [{ userId: 'u1', name: 'Ahmed' }, { userId: 'u2', name: 'Ahmed Khan' }, { userId: 'u3', name: 'Grace' }];
  assert.deepEqual(taggedIn('Thanks @Ahmed Khan!', ['u1', 'u2', 'u3'], people), [{ userId: 'u2', name: 'Ahmed Khan' }]); assert.deepEqual(taggedIn('@Grace look', [], people), []); assert.deepEqual(taggedIn('@Grace look', ['u9'], people), []);
});
test('yearly report: a year from before Wasl shows blanks, not zeros', () => {
  const span = yearSpan(2025, '2026-12-31'); const f = withoutBlanks({ people: {}, pay: payFigures([], new Set()), time: timeFigures([]), leave: leaveFigures([], span, 3), more: { trainings: 0, questions: 0, solved: 0 } });
  assert.equal(f.pay, null); assert.equal(f.time.days, null); assert.equal(f.leave.sickPerPerson, null); assert.equal(f.more.trainings, null);
});
