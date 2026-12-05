// Plans after sign-up: candidates subscribe for themselves, employers for their company.
// Online payment (Razorpay) comes later: until then choosing a plan activates it straight away.
const router = require('express').Router();
const { Company, SubscriptionLog } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { requireAuth } = require('../middleware/auth');
const { listPlans, shape, subscriptionOf } = require('../utils/plans');

const DAY = 24 * 60 * 60 * 1000;

// GET /api/subscription/plans — public list with prices
router.get('/plans', ah(async (_req, res) => {
  res.json({ items: (await listPlans()).map(shape) });
}));

async function trialUsed(user) {
  const q = user.role === 'employer' ? { company: user.company, plan: 'trial' } : { user: user._id, plan: 'trial' };
  return !!(await SubscriptionLog.exists(q));
}

// GET /api/subscription — the signed-in user's plan
router.get('/', requireAuth, ah(async (req, res) => {
  if (!['candidate', 'employer'].includes(req.user.role)) return res.json({ subscription: null, items: [], trialUsed: false });
  res.json({ subscription: await subscriptionOf(req.user), items: (await listPlans()).map(shape), trialUsed: await trialUsed(req.user) });
}));

// POST /api/subscription { plan } — choose a plan
router.post('/', requireAuth, ah(async (req, res) => {
  const u = req.user;
  if (!['candidate', 'employer'].includes(u.role)) throw new HttpError(403, 'Plans are for candidates and companies');
  if (u.role === 'employer' && !u.company) throw new HttpError(400, 'Your account is not linked to a company');
  const plan = (await listPlans()).find((p) => p.key === String((req.body || {}).plan || ''));
  if (!plan) throw new HttpError(400, 'Choose one of the plans');
  // A paid plan runs to its end date before another plan can be chosen; a free plan (trial) can be upgraded any time.
  const current = await subscriptionOf(u);
  if (current && current.price > 0 && current.endsAt && new Date(current.endsAt) > new Date()) {
    const until = new Date(current.endsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    throw new HttpError(400, `Your ${current.name} plan is active until ${until}. You can choose another plan after it ends.`);
  }
  if (plan.key === 'trial' && await trialUsed(u)) throw new HttpError(400, 'The free trial can be used only once. Choose a paid plan.');
  const price = u.role === 'employer' ? plan.employerPrice : plan.candidatePrice;
  const now = new Date();
  const sub = { plan: plan.key, name: plan.name, price, days: plan.days, startedAt: now, endsAt: new Date(now.getTime() + plan.days * DAY), payment: price ? 'skipped' : 'free' };
  if (u.role === 'employer') await Company.updateOne({ _id: u.company }, { subscription: sub });
  else { u.subscription = sub; await u.save(); }
  await SubscriptionLog.create({ ...sub, user: u._id, company: u.role === 'employer' ? u.company : undefined, audience: u.role });
  res.json({ subscription: sub });
}));

module.exports = router;
