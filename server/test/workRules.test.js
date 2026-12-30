import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/ext/lib/workRules.js';
import { knownEndpoint } from '../src/ext/lib/push.js';

test('quiz marking and certificate dates', () => {
  const quiz = [{ q: 'a', options: ['x', 'y'], answer: 0 }, { q: 'b', options: ['x', 'y'], answer: 1 }];
  assert.deepEqual(W.markQuiz(quiz, [0, 1]), { score: 100, passed: true, wrong: [] }); assert.deepEqual(W.markQuiz(quiz, [0, 0], 80), { score: 50, passed: false, wrong: [1] }); assert.equal(W.markQuiz(quiz, [null, 1]).score, 50); assert.ok(W.markQuiz([], []).passed);
  assert.equal(W.addMonths('2027-01-31T00:00:00Z', 1).toISOString().slice(0, 10), '2027-02-28'); const now = new Date('2027-01-01T00:00:00Z');
  assert.equal(W.courseState(null, now), 'todo'); assert.equal(W.courseState({ passedAt: now }, now), 'done'); assert.equal(W.courseState({ passedAt: now, expiresAt: '2027-01-20' }, now), 'soon'); assert.equal(W.courseState({ passedAt: now, expiresAt: '2026-12-31' }, now), 'expired');
});
test('weeks, project cost and value', () => {
  assert.equal(W.mondayOf('2027-01-03'), '2026-12-28'); assert.equal(W.mondayOf('2027-01-04'), '2027-01-04'); assert.equal(W.weekProblems('2026-12-28', []).length, 1); assert.match(W.weekProblems('2026-12-28', [{ date: '2027-01-04', minutes: 60 }])[0], /not in this week/); assert.match(W.weekProblems('2026-12-28', [{ date: '2026-12-28', minutes: 900 }, { date: '2026-12-28', minutes: 900 }])[0], /24 hours/);
  const p = [{ _id: 'p', billable: true, rateFils: 20000, budgetHours: 10 }]; const s = [{ employeeId: 'e', lines: [{ projectId: 'p', minutes: 90 }, { projectId: 'other', minutes: 60 }] }];
  assert.deepEqual(W.projectTotals(p, s, new Map([['e', 5000]])), [{ projectId: 'p', minutes: 90, people: 1, costFils: 7500, valueFils: 30000, usedPct: 15 }]); assert.ok(!('costFils' in W.projectTotals(p, s)[0]));
});
test('approval limits, reminders and due dates', () => {
  assert.ok(W.needsHr(10, 11, false, false)); assert.ok(!W.needsHr(10, 10, false, false)); assert.ok(!W.needsHr(10, 11, true, false)); assert.ok(!W.needsHr(null, 99, false, false)); assert.ok(W.needsHr(0, 1, false, false));
  const at = '2027-01-01T00:00:00Z'; assert.equal(W.reminderNo(at, 2, new Date('2027-01-02T12:00:00Z')), 0); assert.equal(W.reminderNo(at, 2, new Date('2027-01-05T12:00:00Z')), 2); assert.equal(W.reminderNo(at, 0, new Date('2027-02-05')), 0);
  assert.equal(W.dueIn(2, new Date('2027-01-01T08:00:00Z')).toISOString().slice(0, 10), '2027-01-05');
});
test('help search finds the right answer and ignores filler words', () => {
  const a = [{ question: 'How many days of annual leave do I get?', answer: '30 days a year.' }, { question: 'When are salaries paid?', answer: 'On the 28th.' }, { question: 'كيف أطلب إجازة؟', answer: 'من التطبيق' }];
  assert.equal(W.searchHelp('annual leaves', a)[0].answer, '30 days a year.'); assert.equal(W.searchHelp('when is my salary paid', a)[0].answer, 'On the 28th.'); assert.equal(W.searchHelp('إجازة', a)[0].answer, 'من التطبيق'); assert.deepEqual(W.searchHelp('how can you', a), []);
});
test('raises keep other allowances and round to a dirham', () => { const c = { basicFils: 300000, housingFils: 150050, transportFils: 0, allowances: [{ amountFils: 20000 }] }; assert.deepEqual(W.raise(c, 4.5), { basicFils: 313500, housingFils: 156800, transportFils: 0 }); assert.equal(W.raiseTotal(c, 0), 300000 + 150100 + 20000); assert.equal(W.boxName(3, 3), 'Future leader'); });
test('birthdays never show the year, respect hiding, and keep 29 February', () => {
  const p = [{ _id: '1', fullName: 'A', dateOfBirth: '1990-03-05', joinDate: '2020-03-05' }, { _id: '2', fullName: 'B', dateOfBirth: '1992-02-29', joinDate: '2027-02-28' }]; const c = W.celebrations(p, '2027-03-05'); assert.deepEqual(c.map((x) => x.kind), ['birthday', 'anniversary']); assert.equal(c[1].years, 7); assert.ok(!JSON.stringify(c).includes('1990'));
  assert.deepEqual(W.celebrations(p, '2027-03-05', new Map([['1', { hideBirthday: true }]])).map((x) => x.kind), ['anniversary']); assert.deepEqual(W.celebrations(p, '2027-02-28').map((x) => x.name), ['B']); assert.equal(W.celebrations(p, '2028-02-28').filter((x) => x.kind === 'birthday').length, 0); assert.equal(W.celebrations(p, '2028-02-29').length, 1);
});
test('job feed and calendar invites escape what people type', () => {
  const x = W.jobsXml('A & B', [{ _id: '1', title: '<Driver>', description: 'x', requirements: ['Licence'] }], () => 'https://w/?a=1&b=2'); assert.match(x, /&lt;Driver&gt;/); assert.match(x, /a=1&amp;b=2/); assert.ok(!x.includes('<Driver>'));
  const i = W.invite({ uid: '1', title: 'Hi, you; there\nBEGIN:VEVENT', start: '2027-01-05T06:00:00Z', minutes: 30, notes: 'n'.repeat(200) }); assert.match(i, /DTEND:20270105T063000Z/); assert.equal(i.split('\r\n').filter((l) => l === 'BEGIN:VEVENT').length, 1); assert.ok(i.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
});
test('phone notifications only go to real push services', () => { assert.ok(knownEndpoint('https://fcm.googleapis.com/fcm/send/x')); assert.ok(knownEndpoint('https://web.push.apple.com/x')); for (const u of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/', 'https://googleapis.com.evil.test/', 'x']) assert.ok(!knownEndpoint(u)); });

test('no table asks for the same index name twice with different settings', async () => {
  const { default: mongoose } = await import('mongoose'); await import('../src/models/index.js'); await import('../src/ext/models.js');
  const clashes = [];
  for (const n of mongoose.modelNames()) {
    const seen = new Map();
    for (const [key, o] of mongoose.model(n).schema.indexes()) {
      const name = o.name || Object.entries(key).flat().join('_'); const v = JSON.stringify([key, !!o.unique, !!o.sparse, o.partialFilterExpression, o.expireAfterSeconds]);
      if (seen.has(name) && seen.get(name) !== v) clashes.push(`${n} ${name}`); seen.set(name, v);
    }
  }
  assert.deepEqual(clashes, []);
});
