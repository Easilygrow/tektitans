// Featured jobs: a company on the 1 year plan gets its jobs shown first in job lists, with a "Featured" badge.
// Jobs carry plan 'featured' until featuredUntil (the plan's end); unfeatureExpired() takes the badge off after that.
const { Job } = require('../models');
const { subscriptionOf, isFeaturedCompany } = require('./plans');

// Fields to set on a company's job now: featured while its 1 year plan runs, otherwise basic.
async function featuredFields(user) {
  const sub = await subscriptionOf(user);
  return isFeaturedCompany(sub) ? { plan: 'featured', featuredUntil: new Date(sub.endsAt) } : { plan: 'basic', featuredUntil: undefined };
}

// A company started a plan: feature (or unfeature) all its jobs to match.
async function syncCompanyJobs(companyId, sub) {
  const set = isFeaturedCompany(sub) ? { plan: 'featured', featuredUntil: new Date(sub.endsAt) } : { plan: 'basic' };
  await Job.updateMany({ company: companyId }, set.plan === 'featured' ? { $set: set } : { $set: set, $unset: { featuredUntil: 1 } });
}

async function unfeatureExpired(now = new Date()) {
  await Job.updateMany({ plan: 'featured', featuredUntil: { $lte: now } }, { $set: { plan: 'basic' }, $unset: { featuredUntil: 1 } });
}

module.exports = { featuredFields, syncCompanyJobs, unfeatureExpired };
