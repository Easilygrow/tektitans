const { Plan, Company } = require('../models');

// The three plans, created on first use; the super admin edits them afterwards.
const DEFAULT_PLANS = [
  { key: 'trial', name: '30 days free trial', description: 'Try everything free for 30 days.', days: 30, candidatePrice: 0, employerPrice: 0, order: 1 },
  { key: 'half', name: '6 months', description: 'Full access for 6 months.', days: 182, candidatePrice: 499, employerPrice: 499, order: 2 },
  { key: 'year', name: '1 year', description: 'Full access for a year. Best value.', days: 365, candidatePrice: 999, employerPrice: 999, order: 3 }
];

let ensured = false;
async function ensurePlans() {
  if (ensured) return;
  for (const p of DEFAULT_PLANS) await Plan.updateOne({ key: p.key }, { $setOnInsert: p }, { upsert: true });
  ensured = true;
}

async function listPlans({ all = false } = {}) {
  await ensurePlans();
  return Plan.find(all ? {} : { active: true }).sort({ order: 1 }).lean();
}

const shape = (p) => ({ key: p.key, name: p.name, description: p.description, days: p.days, candidatePrice: p.candidatePrice, employerPrice: p.employerPrice, active: p.active });

// The subscription that applies to this user: their own (candidate) or their company's (employer).
async function subscriptionOf(user) {
  if (!user) return null;
  if (user.role === 'candidate') return user.subscription && user.subscription.plan ? user.subscription : null;
  if (user.role === 'employer' && user.company) {
    const c = user.company.subscription !== undefined ? user.company : await Company.findById(user.company).select('subscription paymentDue').lean();
    if (!(c && c.subscription && c.subscription.plan)) return c && c.paymentDue ? { plan: 'none', name: 'No plan', paymentDue: true } : null;
    const sub = typeof c.subscription.toObject === 'function' ? c.subscription.toObject() : { ...c.subscription };
    return c.paymentDue ? { ...sub, paymentDue: true } : sub;
  }
  return null;
}

// A plan counts until its end date. After that the candidate or company chooses (and pays for) a plan again.
// paymentDue: the super admin asked the company to pay, so its free trial or promo plan no longer counts.
const isActive = (sub, now = new Date()) => !!(sub && sub.plan && !sub.paymentDue && (!sub.endsAt || new Date(sub.endsAt) > now));

// Any running plan (trial, promo or paid) unlocks job tests.
const unlocksJobTest = (sub) => isActive(sub);

// Premium AI tools (AI Resume Builder + ATS Checker): a running paid plan or a promo code plan. The free trial does not count.
const isPremium = (sub, now = new Date()) => isActive(sub, now) && (sub.plan === 'promo' || Number(sub.price) > 0);

// "90 days" -> "3 months", for plan names.
const lengthText = (days) => (days % 30 === 0 ? `${days / 30} ${days === 30 ? 'month' : 'months'}` : `${days} days`);

module.exports = { DEFAULT_PLANS, ensurePlans, listPlans, shape, subscriptionOf, isActive, isPremium, unlocksJobTest, lengthText };
