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

const { applicationStatusEmail } = require('../src/utils/emails');
test('application status email: branded HTML with job, company, status and button', () => {
  const m = applicationStatusEmail({ name: 'Asha', job: 'SEO <Lead>', company: 'Acme', status: 'shortlisted', step: 'Shortlisted', link: 'https://x.in/jobs/1' });
  assert.equal(m.subject, 'SEO <Lead>: moved to Shortlisted | TekTitans');
  assert.match(m.html, /Tek<span[^>]*>Titans/);
  assert.match(m.html, /SEO &lt;Lead&gt;/);
  assert.match(m.html, /Acme/);
  assert.match(m.html, /See your application<\/a>/);
  assert.match(m.text, /See your application: https:\/\/x\.in\/jobs\/1/);
});
test('application status email: rejected and interview wording', () => {
  const r = applicationStatusEmail({ name: 'A', job: 'Seo', company: 'Acme', status: 'rejected', step: 'Not selected', link: 'l' });
  assert.equal(r.subject, 'Update on your Seo application | TekTitans');
  assert.match(r.text, /decided not to move forward/);
  const i = applicationStatusEmail({ name: 'A', job: 'Seo', company: 'Acme', status: 'interview', step: 'Interview', when: 'Mon, 15 Dec, 11:00 am', note: 'Bring ID', link: 'l' });
  assert.match(i.html, /Mon, 15 Dec, 11:00 am/);
  assert.match(i.html, /Bring ID/);
});

test('job joining: a number of days is saved as text; other text is kept', () => {
  const { readJobBody } = require('../src/utils/job');
  const j = (joining) => readJobBody({ joining }).joining;
  assert.equal(j('15'), '15 days');
  assert.equal(j('1'), '1 day');
  assert.equal(j('0'), 'Immediate');
  assert.equal(j('900'), '365 days');
  assert.equal(j('2-3 weeks'), '2-3 weeks');
});

const { rankRelated, titleWords } = require('../src/utils/relatedJobs');
test('related jobs: shared skills, title words and city rank; unrelated and same job left out', () => {
  const job = { _id: 'a', title: 'Java Developer', skills: ['Java', 'SQL'], location: 'Noida, UP' };
  const others = [
    { _id: 'a', title: 'Java Developer', skills: ['Java'], location: 'Noida' },
    { _id: 'b', title: 'Graphic Designer', skills: ['Figma'], location: 'Pune' },
    { _id: 'c', title: 'Backend Engineer', skills: ['java', 'sql'], location: 'Delhi', createdAt: '2026-01-01' },
    { _id: 'd', title: 'Sales Associate', skills: ['Sales'], location: 'Noida' },
    { _id: 'e', title: 'React Developer', skills: ['React'], location: 'Delhi', plan: 'featured' }
  ];
  assert.deepEqual(rankRelated(job, others).map((j) => j._id), ['c', 'e', 'd']);
  assert.deepEqual(titleWords('Sr. Java Developer (Spring Boot)'), ['java', 'developer', 'spring', 'boot']);
});
