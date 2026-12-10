// Plans after sign-up: candidates subscribe for themselves, employers for their company.
// Online payment (Razorpay) comes later: until then choosing a plan activates it straight away.
const router = require('express').Router();
const { Company, SubscriptionLog, PromoCode } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { requireAuth } = require('../middleware/auth');
const { listPlans, shape, subscriptionOf, isActive, lengthText } = require('../utils/plans');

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

const normCode = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 40);

// POST /api/subscription/promo { code } — apply a promo code: a free plan for the code's days.
// If a plan is still running, the promo days are added after its end date.
router.post('/promo', requireAuth, ah(async (req, res) => {
  const u = req.user;
  if (!['candidate', 'employer'].includes(u.role)) throw new HttpError(403, 'Promo codes are for candidates and companies');
  if (u.role === 'employer' && !u.company) throw new HttpError(400, 'Your account is not linked to a company');
  const code = normCode((req.body || {}).code);
  if (!code) throw new HttpError(400, 'Enter your promo code');
  const promo = await PromoCode.findOne({ code });
  const now = new Date();
  if (!promo || !promo.active) throw new HttpError(400, 'This promo code is not valid');
  if (promo.expiresAt && promo.expiresAt <= now) throw new HttpError(400, 'This promo code has expired');
  if (promo.audience !== 'all' && promo.audience !== u.role) throw new HttpError(400, `This promo code is only for ${promo.audience === 'employer' ? 'companies' : 'candidates'}`);
  const who = u.role === 'employer' ? { company: u.company } : { user: u._id };
  if (await SubscriptionLog.exists({ ...who, promo: code })) throw new HttpError(400, u.role === 'employer' ? 'Your company has already used this promo code' : 'You have already used this promo code');
  const current = await subscriptionOf(u);
  const from = isActive(current, now) && current.endsAt ? new Date(current.endsAt) : now;
  const endsAt = new Date(from.getTime() + promo.days * DAY);
  const sub = { plan: 'promo', name: `${lengthText(promo.days)} free (promo)`, price: 0, days: Math.round((endsAt - now) / DAY), startedAt: now, endsAt, payment: 'free' };
  if (u.role === 'employer') await Company.updateOne({ _id: u.company }, { subscription: sub });
  else { u.subscription = sub; await u.save(); }
  await SubscriptionLog.create({ ...sub, days: promo.days, promo: code, user: u._id, company: u.role === 'employer' ? u.company : undefined, audience: u.role });
  await PromoCode.updateOne({ _id: promo._id }, { $inc: { redemptions: 1 } });
  res.json({ subscription: sub });
}));

module.exports = router;
