import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFor, audienceLabel, whyNotPost, textHash, cleanStrokes, reminderFor, directKey, preview } from '../src/ext/lib/community.js';

const ops = { _id: 'a1', department: 'Ops' };
test('audience: everyone, teams or chosen people', () => {
  assert.ok(isFor({ audience: 'all' }, null)); assert.ok(isFor({}, ops)); assert.ok(isFor({ audience: 'department', departments: ['Ops'] }, ops)); assert.ok(isFor({ audience: 'department', department: 'Ops' }, ops));
  assert.ok(!isFor({ audience: 'department', departments: ['Sales'] }, ops)); assert.ok(isFor({ audience: 'people', employeeIds: ['a1'] }, ops)); assert.ok(!isFor({ audience: 'people', employeeIds: ['b2'] }, ops)); assert.ok(!isFor({ audience: 'people', employeeIds: ['a1'] }, null));
  assert.equal(audienceLabel({ audience: 'people', employeeIds: ['a1'] }), '1 person'); assert.equal(audienceLabel({ audience: 'department', departments: ['Ops', 'Sales'] }), 'Ops, Sales'); assert.equal(audienceLabel({}), 'Everyone');
});
test('who may post in a chat', () => {
  assert.equal(whyNotPost({ kind: 'all', postPolicy: 'everyone' }, { isHr: false }), null); assert.match(whyNotPost({ kind: 'all', postPolicy: 'hr' }, { isHr: false }), /Only HR/); assert.equal(whyNotPost({ kind: 'all', postPolicy: 'hr' }, { isHr: true }), null);
  assert.match(whyNotPost({ kind: 'direct' }, { isHr: false, otherIsHr: false, staffDirect: false }), /turned off/); assert.equal(whyNotPost({ kind: 'direct' }, { isHr: false, otherIsHr: true, staffDirect: false }), null);
  assert.equal(directKey('b', 'a'), directKey('a', 'b')); assert.equal(preview({ text: 'a\n b' }), 'a b');
});
test('the fingerprint changes with any change to the text', () => {
  const f = { title: 'Rules', body: 'Lock it.', mode: 'tick' }; const h = textHash(f); assert.equal(h, textHash({ ...f }));
  for (const c of [{ title: 'Rule' }, { body: 'Lock it' }, { bodyAr: 'x' }, { mode: 'sign' }, { file: { sha256: '1' } }]) assert.notEqual(textHash({ ...f, ...c }), h);
});
test('a signature is real lines, cleaned and limited', () => {
  assert.equal(cleanStrokes(null), null); assert.equal(cleanStrokes([]), null); assert.equal(cleanStrokes([[[5, 5]]]), null); assert.equal(cleanStrokes([[[5, 5], [9, 9]]]), null); assert.equal(cleanStrokes([[['<script>', 1], [2, 2]]]), null);
  assert.deepEqual(cleanStrokes([[[-10, 10.4], [900, 10]]]), [[[0, 10], [600, 10]]]); assert.equal(cleanStrokes([Array.from({ length: 5000 }, (_, i) => [i % 600, i % 200])]), null);
});
test('reminders: two days before, on the day, then every three days', () => {
  const f = { dueDate: '2026-12-20' }; const on = (d) => reminderFor(f, d); assert.equal(on('2026-12-17'), null); assert.equal(on('2026-12-18'), 'd2'); assert.equal(on('2026-12-20'), 'd0'); assert.equal(on('2026-12-21'), null); assert.equal(on('2026-12-23'), 'late3'); assert.equal(on('2027-01-10'), null);
  const g = { createdAt: '2026-12-01T10:00:00Z' }; assert.equal(reminderFor(g, '2026-12-04'), 'age3'); assert.equal(reminderFor(g, '2026-12-05'), null);
});
