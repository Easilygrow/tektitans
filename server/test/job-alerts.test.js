// 1 year plan extras: Top candidate, Resume AI monthly limit per plan, and new-job alerts (1 year plan 24 hours early).
// Runs without MongoDB: the models used here are replaced with small in-memory versions.
process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/models');
const mail = require('../src/utils/mail');
const { isTopCandidate, resumeAiMonthly } = require('../src/utils/plans');

const DAY = 86400000;
const sub = (plan, price, days, endsIn = 30) => ({ plan, price, days, startedAt: new Date(), endsAt: new Date(Date.now() + endsIn * DAY) });

test('Top candidate: only a running 1 year (or 300+ day paid) plan', () => {
  assert.equal(isTopCandidate(sub('year', 999, 365)), true);
  assert.equal(isTopCandidate(sub('custom', 1500, 365)), true);
  assert.equal(isTopCandidate(sub('half', 499, 182)), false);
  assert.equal(isTopCandidate(sub('trial', 0, 30)), false);
  assert.equal(isTopCandidate(sub('promo', 0, 365)), false);
  assert.equal(isTopCandidate(sub('year', 999, 365, -1)), false);
  assert.equal(isTopCandidate(null), false);
});

test('Resume AI runs per 30 days: trial 0, 6 months 10, 1 year and promo unlimited', () => {
  assert.equal(resumeAiMonthly(sub('trial', 0, 30)), 0);
  assert.equal(resumeAiMonthly(sub('half', 499, 182)), 10);
  assert.equal(resumeAiMonthly(sub('year', 999, 365)), Infinity);
  assert.equal(resumeAiMonthly(sub('promo', 0, 90)), Infinity);
  assert.equal(resumeAiMonthly(sub('half', 499, 182, -1)), 0);
});

test('a job going live sets alertsFrom; edits of a live job do not move it', () => {
  const hook = M.Job.schema.s.hooks._pres.get('save').find((h) => h.fn.name === 'markAlerts').fn;
  const job = new M.Job({ title: 'Dev', description: 'x', location: 'Noida', status: 'approved' });
  hook.call(job, () => {});
  assert.ok(job.alertsFrom instanceof Date);
  const pending = new M.Job({ title: 'Dev', description: 'x', location: 'Noida', status: 'pending' });
  hook.call(pending, () => {});
  assert.equal(pending.alertsFrom, undefined, 'a job waiting for review is not live yet');
  const old = M.Job.hydrate({ _id: job._id, title: 'Dev', description: 'x', location: 'Noida', status: 'approved' });
  old.title = 'Dev 2';
  hook.call(old, () => {});
  assert.equal(old.alertsFrom, undefined, 'editing an already-live older job sends no alerts');
});

test('1 year plan candidates get the alert at once, others 24 hours later, never twice', async () => {
  const now = Date.now();
  const company = { _id: 'c1', name: 'Acme' };
  const jobs = [
    { _id: 'j1', title: 'React developer', location: 'Noida', skills: ['React'], status: 'approved', alertsFrom: new Date(now - 2 * 3600000), company },
    { _id: 'j2', title: 'Old job', location: 'Pune', skills: ['React'], status: 'approved', alertsFrom: new Date(now - 30 * DAY), company }
  ];
  const people = [
    { _id: 'u1', name: 'Year', email: 'year@example.test', subscription: sub('year', 999, 365) },
    { _id: 'u2', name: 'Half', email: 'half@example.test', subscription: sub('half', 499, 182) },
    { _id: 'u3', name: 'Trial', email: 'trial@example.test', subscription: sub('trial', 0, 30) }
  ];
  const chain = (get) => { const c = { populate: () => c, limit: () => c, select: () => c, lean: () => c, then: (a, b) => Promise.resolve().then(get).then(a, b) }; return c; };
  const t = (v) => (v instanceof Date ? v.getTime() : v);
  M.Job.find = (q) => chain(() => jobs.filter((j) => j.status === q.status
    && t(j.alertsFrom) > t(q.alertsFrom.$gt) && (!q.alertsFrom.$lte || t(j.alertsFrom) <= t(q.alertsFrom.$lte))
    && Object.keys(q).filter((k) => k.startsWith('alerts') && k !== 'alertsFrom').every((k) => !j[k])));
  M.Job.updateOne = async (q, u) => {
    const j = jobs.find((x) => x._id === q._id);
    const k = Object.keys(u.$set)[0];
    if (j[k]) return { modifiedCount: 0 };
    j[k] = u.$set[k]; return { modifiedCount: 1 };
  };
  M.User.find = () => chain(() => people);
  const bell = [];
  M.Notification.create = async (d) => { bell.push(d); return d; };
  const sentTo = [];
  const real = mail.sendMail;
  mail.sendMail = async (m) => { sentTo.push(m.to); };
  delete require.cache[require.resolve('../src/utils/jobAlerts')];
  const { runJobAlerts } = require('../src/utils/jobAlerts');
  try {
    let r = await runJobAlerts(new Date(now));
    assert.deepEqual(r, { early: 1, late: 0 });
    assert.deepEqual(sentTo, ['year@example.test']);
    r = await runJobAlerts(new Date(now)); // nothing new
    assert.deepEqual(r, { early: 0, late: 0 });
    r = await runJobAlerts(new Date(now + 23 * 3600000)); // 25 h after going live
    assert.deepEqual(r, { early: 0, late: 2 });
    assert.deepEqual(sentTo.sort(), ['half@example.test', 'trial@example.test', 'year@example.test']);
    assert.equal(bell.length, 3);
    assert.equal(jobs[1].alertsEarlyAt, undefined, 'jobs older than 7 days get no alerts');
  } finally { mail.sendMail = real; }
});
