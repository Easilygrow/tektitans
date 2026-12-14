// Company job post limits per plan: trial/promo 1, 6 months 3, 1 year 10, plus extra posts bought in the plan period.
process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/models');
const { jobPostLimit } = require('../src/utils/plans');
const { jobQuota } = require('../src/utils/jobQuota');

const DAY = 86400000;
const sub = (plan, price, days, extra = {}) => ({ plan, price, days, startedAt: new Date(Date.now() - 5 * DAY), endsAt: new Date(Date.now() + 30 * DAY), ...extra });

test('job posts per plan: trial 1, promo 1, 6 months 3, 1 year 10, ended 0', () => {
  assert.equal(jobPostLimit(sub('trial', 0, 30)), 1);
  assert.equal(jobPostLimit(sub('promo', 0, 90)), 1);
  assert.equal(jobPostLimit(sub('half', 499, 182)), 3);
  assert.equal(jobPostLimit(sub('year', 999, 365)), 10);
  assert.equal(jobPostLimit(sub('year', 999, 365, { endsAt: new Date(Date.now() - DAY) })), 0);
  assert.equal(jobPostLimit(sub('trial', 0, 30, { paymentDue: true })), 0);
});

test('quota counts jobs and bought posts from this plan period only', async () => {
  const cid = new M.Company()._id;
  const s = sub('half', 499, 182);
  const company = { _id: cid, subscription: s, extraJobs: [
    { count: 2, paidAt: new Date(Date.now() - DAY) },
    { count: 5, paidAt: new Date(Date.now() - 40 * DAY) } // bought in an earlier plan: not counted
  ] };
  const lean = (v) => ({ select: () => ({ lean: async () => v }), lean: async () => v });
  M.Company.findById = () => lean(company);
  let since;
  M.Job.countDocuments = async (q) => { since = q.createdAt.$gte; return 4; };
  const q = await jobQuota({ role: 'employer', company });
  assert.deepEqual({ plan: q.plan, extra: q.extra, limit: q.limit, used: q.used, left: q.left }, { plan: 3, extra: 2, limit: 5, used: 4, left: 1 });
  assert.equal(since.getTime(), s.startedAt.getTime());
  M.Job.countDocuments = async () => 6;
  assert.equal((await jobQuota({ role: 'employer', company })).left, 0);
});

test('Featured jobs: only a running 1 year (or 300+ day paid) company plan', async () => {
  const { isFeaturedCompany } = require('../src/utils/plans');
  assert.equal(isFeaturedCompany(sub('year', 999, 365)), true);
  assert.equal(isFeaturedCompany(sub('half', 499, 182)), false);
  assert.equal(isFeaturedCompany(sub('promo', 0, 365)), false);
  assert.equal(isFeaturedCompany(sub('trial', 0, 30)), false);
  assert.equal(isFeaturedCompany(sub('year', 999, 365, { endsAt: new Date(Date.now() - DAY) })), false);
  const { featuredFields } = require('../src/utils/featuredJobs');
  const year = sub('year', 999, 365);
  const f = await featuredFields({ role: 'employer', company: { _id: 'c', subscription: year } });
  assert.deepEqual(f, { plan: 'featured', featuredUntil: new Date(year.endsAt) });
  assert.equal((await featuredFields({ role: 'employer', company: { _id: 'c', subscription: sub('half', 499, 182) } })).plan, 'basic');
});
