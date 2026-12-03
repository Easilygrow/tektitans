// Unit tests for pure helpers (no database needed).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { computeMatch } = require('../src/utils/match');
const { parseCSV, toCSV } = require('../src/utils/csv');
const { spamCheck } = require('../src/utils/spam');

const cand = { skills: ['Java', 'React'], skillScores: [{ skill: 'Java', score: 80 }, { skill: 'SQL', score: 55 }] };

test('match: meets all minimum scores → qualifies', () => {
  const r = computeMatch({ minScores: [{ skill: 'java', score: 70 }] }, cand);
  assert.equal(r.qualifies, true); assert.equal(r.match, 100);
});
test('match: one minimum below → does not qualify, partial %', () => {
  const r = computeMatch({ minScores: [{ skill: 'Java', score: 70 }, { skill: 'SQL', score: 60 }] }, cand);
  assert.equal(r.qualifies, false); assert.equal(r.match, Math.round(((1 + 55 / 60) / 2) * 100));
  assert.equal(r.breakdown[1].meets, false);
});
test('match: missing score counts as zero', () => {
  const r = computeMatch({ minScores: [{ skill: 'Python', score: 50 }] }, cand);
  assert.equal(r.match, 0); assert.equal(r.qualifies, false);
});
test('match: no minimums uses skill overlap', () => {
  const r = computeMatch({ skills: ['Java', 'React', 'Docker'] }, cand);
  assert.equal(r.match, Math.round(((0.8 + 0.5 + 0) / 3) * 100));
});
test('csv: quotes, commas, newlines and BOM', () => {
  const rows = parseCSV('﻿skill,question\r\nJava,"Which, of ""these""\nis true?"\n');
  assert.deepEqual(rows, [{ skill: 'Java', question: 'Which, of "these"\nis true?' }]);
});
test('csv: export escapes formulas', () => {
  const out = toCSV([{ n: '=HYPERLINK("x")' }], [{ label: 'N', get: (r) => r.n }]);
  assert.match(out, /'=HYPERLINK/);
});
test('spam: fees and phone numbers are flagged', () => {
  assert.equal(spamCheck({ title: 'Data entry', description: 'Pay registration fee Rs 999' }), true);
  assert.equal(spamCheck({ title: 'Dev', description: 'WhatsApp 9876543210 now' }), true);
  assert.equal(spamCheck({ title: 'Java Developer', description: 'Build APIs with Spring Boot', ctcMax: 500000 }), false);
});
