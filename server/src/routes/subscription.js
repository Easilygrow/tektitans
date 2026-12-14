// Plans after sign-up: candidates subscribe for themselves, employers for their company.
// Online payment (Razorpay) comes later: until then choosing a plan activates it straight away.
const router = require('express').Router();
const { Company, SubscriptionLog, PromoCode, PaymentOrder } = require('../models');
const razorpay = require('../utils/razorpay');
const { ah, HttpError } = require('../utils/http');
const { requireAuth } = require('../middleware/auth');
const { listPlans, shape, subscriptionOf, isActive, lengthText } = require('../utils/plans');
const { jobQuota, extraJobPrice, MAX_EXTRA_PER_ORDER } = require('../utils/jobQuota');
const { syncCompanyJobs } = require('../utils/featuredJobs');

const DAY = 24 * 60 * 60 * 1000;

// GET /api/subscription/plans — public list with prices
router.get('/plans', ah(async (_req, res) => {
  res.json({ items: (await listPlans()).map(shape), extraJobPrice: extraJobPrice() });
}));

async function trialUsed(user) {
  const q = user.role === 'employer' ? { company: user.company, plan: 'trial' } : { user: user._id, plan: 'trial' };
  return !!(await SubscriptionLog.exists(q));
}

// GET /api/subscription — the signed-in user's plan
router.get('/', requireAuth, ah(async (req, res) => {
  if (!['candidate', 'employer'].includes(req.user.role)) return res.json({ subscription: null, items: [], trialUsed: false });
  res.json({ subscription: await subscriptionOf(req.user), items: (await listPlans()).map(shape), trialUsed: await trialUsed(req.user), payments: razorpay.paymentsEnabled(), extraJobPrice: extraJobPrice() });
}));

// Checks that this user may take this plan now; returns the plan and its price for them.
async function checkPlan(u, key) {
  if (!['candidate', 'employer'].includes(u.role)) throw new HttpError(403, 'Plans are for candidates and companies');
  if (u.role === 'employer' && !u.company) throw new HttpError(400, 'Your account is not linked to a company');
  const plan = (await listPlans()).find((p) => p.key === String(key || ''));
  if (!plan) throw new HttpError(400, 'Choose one of the plans');
  // A running paid plan locks the other plans until it ends. A free plan (trial or promo) can be upgraded to a paid
  // plan at any time: the paid plan starts now and replaces it. Free plans cannot replace a running free plan.
  const current = await subscriptionOf(u);
  const price = u.role === 'employer' ? plan.employerPrice : plan.candidatePrice;
  if (current && current.paymentDue && !(u.role === 'employer' ? plan.employerPrice > 0 : plan.candidatePrice > 0)) throw new HttpError(400, 'Your company needs to buy a paid plan. Free trial and promo plans are not available.');
  const running = current && !current.paymentDue && current.endsAt && new Date(current.endsAt) > new Date();
  if (running && !(current.price > 0) && !(price > 0)) throw new HttpError(400, 'You are on a free plan. Choose a paid plan to upgrade.');
  if (running && current.price > 0) {
    const until = new Date(current.endsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    throw new HttpError(400, `Your ${current.name} plan is active until ${until}. You can choose another plan after it ends.`);
  }
  if (plan.key === 'trial' && await trialUsed(u)) throw new HttpError(400, 'The free trial can be used only once. Choose a paid plan.');
  return { plan, price };
}

async function activate(u, { key, name, days, price, payment, paymentRef }) {
  const now = new Date();
  const sub = { plan: key, name, price, days, startedAt: now, endsAt: new Date(now.getTime() + days * DAY), payment, paymentRef };
  // A paid plan settles a payment the super admin asked for.
  if (u.role === 'employer') await Company.updateOne({ _id: u.company }, price > 0 ? { subscription: sub, $unset: { paymentDue: 1 } } : { subscription: sub });
  if (u.role === 'employer') await syncCompanyJobs(u.company, sub).catch(() => {}); // 1 year plan: jobs become Featured
  else { u.subscription = sub; await u.save(); }
  await SubscriptionLog.create({ ...sub, user: u._id, company: u.role === 'employer' ? u.company : undefined, audience: u.role });
  return sub;
}

// POST /api/subscription { plan } — choose a free plan. Paid plans go through /order and /verify
// when online payment is on; without Razorpay keys they start without payment, as before.
router.post('/', requireAuth, ah(async (req, res) => {
  const u = req.user;
  const { plan, price } = await checkPlan(u, (req.body || {}).plan);
  if (price > 0 && razorpay.paymentsEnabled()) throw new HttpError(400, 'Pay for this plan to start it', { needsPayment: true });
  const sub = await activate(u, { key: plan.key, name: plan.name, days: plan.days, price, payment: price ? 'skipped' : 'free' });
  res.json({ subscription: sub });
}));

// POST /api/subscription/order { plan } — start a payment: makes a Razorpay order for the plan's price.
router.post('/order', requireAuth, ah(async (req, res) => {
  if (!razorpay.paymentsEnabled()) throw new HttpError(503, 'Online payment is not available right now');
  const u = req.user;
  const { plan, price } = await checkPlan(u, (req.body || {}).plan);
  if (!(price > 0)) throw new HttpError(400, 'This plan is free. Choose it without paying.');
  let order;
  try {
    order = await razorpay.createOrder({ amount: Math.round(price * 100), receipt: `tt_${Date.now().toString(36)}`, notes: { plan: plan.key, audience: u.role, user: String(u._id) } });
  } catch (e) {
    console.error('[razorpay] order failed:', e.message, e.cause ? e.cause.code || e.cause.message : '');
    // Razorpay's own reason (e.g. "Authentication failed") helps the owner fix keys; it holds no secrets.
    throw new HttpError(502, `Could not start the payment: ${String(e.name === 'TimeoutError' ? 'payment server did not answer' : e.message).slice(0, 120)}. Please try again in a minute.`);
  }
  await PaymentOrder.create({ orderId: order.id, user: u._id, company: u.role === 'employer' ? u.company : undefined, audience: u.role, plan: plan.key, name: plan.name, days: plan.days, amount: price });
  res.json({ orderId: order.id, amount: order.amount, currency: order.currency || 'INR', keyId: razorpay.keyId(), plan: plan.name, testMode: razorpay.testMode(), prefill: { name: u.name, email: u.email, contact: u.phone || '' } });
}));

// POST /api/subscription/jobs-order { count } — a company buys extra job posts for its current plan period.
router.post('/jobs-order', requireAuth, ah(async (req, res) => {
  if (!razorpay.paymentsEnabled()) throw new HttpError(503, 'Online payment is not available right now');
  const u = req.user;
  if (u.role !== 'employer' || !u.company) throw new HttpError(403, 'Extra job posts are for companies');
  if (!isActive(await subscriptionOf(u))) throw new HttpError(400, 'Choose a plan first. Extra job posts are added to a running plan.', { needsPlan: true });
  const count = Math.floor(Number((req.body || {}).count));
  if (!(count >= 1 && count <= MAX_EXTRA_PER_ORDER)) throw new HttpError(400, `Choose 1 to ${MAX_EXTRA_PER_ORDER} job posts`);
  const price = extraJobPrice() * count;
  const label = `${count} extra job ${count === 1 ? 'post' : 'posts'}`;
  let order;
  try {
    order = await razorpay.createOrder({ amount: Math.round(price * 100), receipt: `tt_${Date.now().toString(36)}`, notes: { kind: 'jobs', count: String(count), audience: u.role, user: String(u._id) } });
  } catch (e) {
    console.error('[razorpay] order failed:', e.message, e.cause ? e.cause.code || e.cause.message : '');
    throw new HttpError(502, `Could not start the payment: ${String(e.name === 'TimeoutError' ? 'payment server did not answer' : e.message).slice(0, 120)}. Please try again in a minute.`);
  }
  await PaymentOrder.create({ orderId: order.id, user: u._id, company: u.company, audience: u.role, kind: 'jobs', count, name: label, amount: price });
  res.json({ orderId: order.id, amount: order.amount, currency: order.currency || 'INR', keyId: razorpay.keyId(), plan: label, testMode: razorpay.testMode(), prefill: { name: u.name, email: u.email, contact: u.phone || '' } });
}));

// POST /api/subscription/verify { razorpay_order_id, razorpay_payment_id, razorpay_signature }
// The checkout's answer. The signature proves Razorpay took the payment for our order; then the plan starts.
router.post('/verify', requireAuth, ah(async (req, res) => {
  const u = req.user;
  const b = req.body || {};
  const orderId = String(b.razorpay_order_id || ''); const paymentId = String(b.razorpay_payment_id || '');
  if (!razorpay.paymentsEnabled() || !razorpay.validSignature(orderId, paymentId, b.razorpay_signature)) throw new HttpError(400, 'We could not confirm this payment. If money was taken, contact support with your payment id.');
  const order = await PaymentOrder.findOne({ orderId, user: u._id });
  if (!order) throw new HttpError(404, 'Payment order not found');
  if (order.status === 'paid') return res.json({ subscription: await subscriptionOf(u), already: true });
  // Mark paid first (only once), so a double click cannot start the plan twice.
  const claimed = await PaymentOrder.findOneAndUpdate({ _id: order._id, status: 'created' }, { $set: { status: 'paid', paymentId, paidAt: new Date() } });
  if (!claimed) return res.json({ subscription: await subscriptionOf(u), already: true });
  if (order.kind === 'jobs') {
    await Company.updateOne({ _id: order.company }, { $push: { extraJobs: { count: order.count, price: order.amount, paidAt: new Date(), orderId, paymentId } } });
    return res.json({ extraJobs: order.count, quota: await jobQuota(u) });
  }
  const sub = await activate(u, { key: order.plan, name: order.name, days: order.days, price: order.amount, payment: 'paid', paymentRef: paymentId });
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
  if (current && current.paymentDue) throw new HttpError(400, 'Your company needs to buy a paid plan. Promo codes cannot be used right now.');
  const from = isActive(current, now) && current.endsAt ? new Date(current.endsAt) : now;
  const endsAt = new Date(from.getTime() + promo.days * DAY);
  const sub = { plan: 'promo', name: `${lengthText(promo.days)} free (promo)`, price: 0, days: Math.round((endsAt - now) / DAY), startedAt: now, endsAt, payment: 'free' };
  if (u.role === 'employer') { await Company.updateOne({ _id: u.company }, { subscription: sub }); await syncCompanyJobs(u.company, sub).catch(() => {}); }
  else { u.subscription = sub; await u.save(); }
  await SubscriptionLog.create({ ...sub, days: promo.days, promo: code, user: u._id, company: u.role === 'employer' ? u.company : undefined, audience: u.role });
  await PromoCode.updateOne({ _id: promo._id }, { $inc: { redemptions: 1 } });
  res.json({ subscription: sub });
}));

module.exports = router;
