// What each plan really gives, shown on the plan cards (/plans, /pricing, /employers).
// Keep in step with the server: server/src/utils/plans.js (isPremium, resumeAiMonthly, isTopCandidate, jobAiLimit).
// Candidates: every plan can apply, take skill tests and track applications. AI Resume Builder + ATS Checker: not on the
// trial, 10 runs a month on 6 months, 30 on 1 year. 1 year also gets the "Top candidate" badge (shown first in company
// search) and new-job alerts 24 hours before others. Companies: AI job writing is locked on the trial, 5 job posts on
// 6 months, 15 on 1 year, 5 on a promo code plan (then a paid plan). Job posts (jobPostLimit): trial and promo 1,
// 6 months 3, 1 year 10; more can be bought. An item { text, off: true } is shown crossed out: the plan does not include it.
const BASE = {
  candidate: ['Apply to jobs from verified companies', 'Unlimited skill tests and verified scores', 'Application tracking and status alerts'],
  employer: ['Jobs go live straight away', 'Job tests before applying (subject, topic, timer)', 'Applicant tracking, messages and CSV export', 'Search pre-assessed candidates', 'Invite your hiring team']
};
const PLAN_FEATURES = {
  candidate: {
    trial: [...BASE.candidate, { text: 'AI Resume Builder and ATS Checker', off: true }],
    half: [...BASE.candidate, 'AI Resume Builder and ATS Checker: 10 runs a month', { text: 'Top candidate badge and early job alerts', off: true }],
    year: [...BASE.candidate, 'AI Resume Builder and ATS Checker: 30 runs a month', '"Top candidate" badge: shown first to companies', 'New job alerts 24 hours before others']
  },
  employer: {
    trial: ['1 job post', ...BASE.employer, { text: 'AI job writing', off: true }],
    half: ['3 job posts (buy more any time)', ...BASE.employer, 'AI job writing for 5 job posts'],
    year: ['10 job posts (buy more any time)', ...BASE.employer, 'AI job writing for 15 job posts']
  }
};

// The list for one plan card. A plan the super admin made: paid plans get the paid features (by length), free ones the trial's.
// Returns [{ text, off }].
export function planFeatures(role, plan, price) {
  const r = role === 'employer' ? 'employer' : 'candidate';
  const list = PLAN_FEATURES[r][plan.key] || PLAN_FEATURES[r][price ? (plan.days >= 300 ? 'year' : 'half') : 'trial'];
  return list.map((f) => (typeof f === 'string' ? { text: f, off: false } : f));
}
