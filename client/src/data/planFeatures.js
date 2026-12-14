// What each plan really gives, shown on the plan cards (/plans, /pricing, /employers).
// Keep in step with the server: server/src/utils/plans.js (isPremium, resumeAiMonthly, isTopCandidate, jobPostLimit, resumeGenMonthly).
// Candidates: every plan can apply, take skill tests and track applications. AI Resume Builder + ATS Checker: not on the
// trial; 6 months 2 resumes (generate + download) and 10 ATS checks a month, 1 year 5 and 30. 1 year also gets the "Top candidate" badge (shown first in company
// search) and new-job alerts 24 hours before others. Companies: job posts (jobPostLimit) trial and promo
// 1, 6 months 3, 1 year 10; more can be bought. AI job writing works on every allowed job post. 1 year: Featured jobs (isFeaturedCompany). An item { text, off: true } is shown crossed out: the plan does not include it.
const BASE = {
  candidate: ['Apply to jobs from verified companies', 'Unlimited skill tests and verified scores', 'Application tracking and status alerts'],
  employer: ['Jobs go live straight away', 'Job tests before applying (subject, topic, timer)', 'Applicant tracking, messages and CSV export', 'Search pre-assessed candidates', 'Invite your hiring team']
};
const PLAN_FEATURES = {
  candidate: {
    trial: [...BASE.candidate, { text: 'AI Resume Builder and ATS Checker', off: true }],
    half: [...BASE.candidate, 'AI Resume Builder: 2 resumes a month (generate and download)', 'ATS Checker: 10 checks a month', { text: 'Top candidate badge and early job alerts', off: true }],
    year: [...BASE.candidate, 'AI Resume Builder: 5 resumes a month (generate and download)', 'ATS Checker: 30 checks a month', '"Top candidate" badge: shown first to companies', 'New job alerts 24 hours before others']
  },
  // Companies: what differs comes first (job posts, AI writing), then what every plan has, then buying more.
  employer: {
    trial: ['AI job writing on your job post', ...BASE.employer, { text: 'Featured jobs: shown first with a badge', off: true }],
    half: ['AI job writing on all 3 job posts', ...BASE.employer, { text: 'Featured jobs: shown first with a badge', off: true }],
    year: ['AI job writing on all 10 job posts', 'Featured jobs: shown first with a badge', ...BASE.employer]
  }
};

// Job posts per plan period (server: jobPostLimit).
const JOB_POSTS = { trial: 1, half: 3, year: 10 };

// The list for one plan card. A plan the super admin made: paid plans get the paid features (by length), free ones the trial's.
// extraJobPrice (₹, from the server): companies see "Need more? Extra job posts ₹X each" last. Returns [{ text, off }].
export function planFeatures(role, plan, price, extraJobPrice) {
  const r = role === 'employer' ? 'employer' : 'candidate';
  const key = PLAN_FEATURES[r][plan.key] ? plan.key : price ? (plan.days >= 300 ? 'year' : 'half') : 'trial';
  const list = [...PLAN_FEATURES[r][key]];
  if (r === 'employer') {
    const posts = JOB_POSTS[key];
    list.unshift(posts === 1 ? '1 job post' : `${posts} job posts${price ? ` (about ₹${Math.round(price / posts)} each)` : ''}`);
  }
  if (r === 'employer' && extraJobPrice) list.push(`Need more? Extra job posts ₹${extraJobPrice} each`);
  return list.map((f) => (typeof f === 'string' ? { text: f, off: false } : f));
}
