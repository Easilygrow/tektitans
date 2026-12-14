// How many jobs a company may still post in its current plan period: the plan's own posts (jobPostLimit) plus extra
// posts bought in this period, minus the jobs posted since the plan started. Jobs cannot be deleted, so every job counts.
const { Job, Company } = require('../models');
const { subscriptionOf, jobPostLimit } = require('./plans');

// Price of one extra job post in ₹ (EXTRA_JOB_PRICE overrides).
const extraJobPrice = () => Number(process.env.EXTRA_JOB_PRICE) || 199;
const MAX_EXTRA_PER_ORDER = 20;

async function jobQuota(user) {
  const companyId = user.company && (user.company._id || user.company);
  const sub = await subscriptionOf(user);
  const plan = jobPostLimit(sub);
  if (!plan) return { plan: 0, extra: 0, limit: 0, used: 0, left: 0, active: false };
  const since = sub.startedAt ? new Date(sub.startedAt) : new Date(0);
  const company = await Company.findById(companyId).select('extraJobs').lean();
  const extra = ((company && company.extraJobs) || []).filter((e) => e.paidAt && new Date(e.paidAt) >= since).reduce((n, e) => n + (Number(e.count) || 0), 0);
  const used = await Job.countDocuments({ company: companyId, createdAt: { $gte: since } });
  const limit = plan + extra;
  return { plan, extra, limit, used, left: Math.max(0, limit - used), active: true, since };
}

module.exports = { jobQuota, extraJobPrice, MAX_EXTRA_PER_ORDER };
