// Razorpay payments: paid plans need a payment, the order is made for the plan's price, and only a
// correctly signed checkout answer starts the plan (once). Runs without MongoDB or the network.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.RAZORPAY_KEY_ID = 'rzp_test_dummy';
process.env.RAZORPAY_KEY_SECRET = 'secret_for_tests';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, SubscriptionLog, PaymentOrder, Plan } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { validSignature } = require('../src/utils/razorpay');
const { createApp } = require('../src/app');

const PLANS = [
  { key: 'trial', name: '30 days free trial', days: 30, candidatePrice: 0, employerPrice: 0, active: true, order: 1 },
  { key: 'half', name: '6 months', days: 182, candidatePrice: 499, employerPrice: 499, active: true, order: 2 }
];
let user; let orders; let logs; let calls;
Plan.updateOne = async () => ({});
Plan.find = () => ({ sort: () => ({ lean: async () => PLANS }) });
User.findById = () => ({ populate: async () => user });
SubscriptionLog.exists = async () => false;
SubscriptionLog.create = async (l) => { logs.push(l); return l; };
PaymentOrder.create = async (o) => { orders.push({ status: 'created', ...o }); return o; };
PaymentOrder.findOne = async (q) => orders.find((o) => o.orderId === q.orderId && String(o.user) === String(q.user)) || null;
PaymentOrder.findOneAndUpdate = async (q, u) => { const o = orders.find((x) => x.orderId === q._id && x.status === q.status); if (!o) return null; Object.assign(o, u.$set); return o; };
global.fetch = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body), auth: opts.headers.Authorization }); return { ok: true, json: async () => ({ id: 'order_123', amount: JSON.parse(opts.body).amount, currency: 'INR' }) }; };

const app = createApp();
const as = (r) => r.set('Authorization', `Bearer ${signToken(user)}`);
const sign = (o, p) => crypto.createHmac('sha256', 'secret_for_tests').update(`${o}|${p}`).digest('hex');

beforeEach(() => {
  user = User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'asha@example.test', role: 'candidate', status: 'active' });
  user.save = async () => user;
  orders = []; logs = []; calls = [];
});

test('a paid plan cannot start without paying', async () => {
  const r = await as(request(app).post('/api/subscription')).send({ plan: 'half' });
  assert.equal(r.status, 400);
  assert.equal(r.body.details.needsPayment, true);
  const free = await as(request(app).post('/api/subscription')).send({ plan: 'trial' });
  assert.equal(free.status, 200, 'the free trial still starts straight away');
});

test('an order is made for the plan price, and a signed answer starts the plan once', async () => {
  const o = await as(request(app).post('/api/subscription/order')).send({ plan: 'half' });
  assert.equal(o.status, 200);
  assert.equal(o.body.orderId, 'order_123');
  assert.equal(o.body.keyId, 'rzp_test_dummy');
  assert.equal(calls[0].body.amount, 49900, 'paise');
  assert.match(calls[0].auth, /^Basic /);
  orders[0]._id = orders[0].orderId; // the fake findOneAndUpdate matches on _id

  const bad = await as(request(app).post('/api/subscription/verify')).send({ razorpay_order_id: 'order_123', razorpay_payment_id: 'pay_1', razorpay_signature: 'nope' });
  assert.equal(bad.status, 400);
  assert.equal(logs.length, 0);

  const body = { razorpay_order_id: 'order_123', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_123', 'pay_1') };
  const ok = await as(request(app).post('/api/subscription/verify')).send(body);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.subscription.plan, 'half');
  assert.equal(ok.body.subscription.payment, 'paid');
  assert.equal(ok.body.subscription.paymentRef, 'pay_1');
  assert.equal(logs.length, 1);

  const again = await as(request(app).post('/api/subscription/verify')).send(body);
  assert.equal(again.status, 200);
  assert.equal(logs.length, 1, 'not started twice');
});

test('signature check', () => {
  assert.equal(validSignature('o', 'p', sign('o', 'p')), true);
  assert.equal(validSignature('o', 'p', sign('o', 'x')), false);
  assert.equal(validSignature('o', '', 'x'), false);
});

test('a free plan (promo or trial) can switch to a paid plan any time; a running paid plan locks the others', async () => {
  const soon = new Date(Date.now() + 60 * 86400000);
  user.subscription = { plan: 'promo', name: '3 months free (promo)', price: 0, days: 90, startedAt: new Date(), endsAt: soon, payment: 'free' };
  const up = await as(request(app).post('/api/subscription/order')).send({ plan: 'half' });
  assert.equal(up.status, 200, 'promo users can upgrade to paid straight away');
  const down = await as(request(app).post('/api/subscription')).send({ plan: 'trial' });
  assert.equal(down.status, 400, 'a free plan cannot replace a running free plan');
  assert.match(down.body.error, /paid plan to upgrade/);

  user.subscription = { plan: 'trial', name: '30 days free trial', price: 0, days: 30, startedAt: new Date(), endsAt: soon, payment: 'free' };
  assert.equal((await as(request(app).post('/api/subscription/order')).send({ plan: 'half' })).status, 200, 'trial users can upgrade');

  user.subscription = { plan: 'half', name: '6 months', price: 499, days: 182, startedAt: new Date(), endsAt: soon, payment: 'paid' };
  const locked = await as(request(app).post('/api/subscription/order')).send({ plan: 'half' });
  assert.equal(locked.status, 400);
  assert.match(locked.body.error, /active until/);
});

test('a company buys extra job posts: priced per post, added once to its plan period', async () => {
  const { Company, Job } = require('../src/models');
  const cid = new mongoose.Types.ObjectId();
  const co = { _id: cid, subscription: { plan: 'half', name: '6 months', price: 499, days: 182, startedAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 90 * 86400000) }, extraJobs: [] };
  Company.findById = () => ({ select: () => ({ lean: async () => co }) });
  Company.updateOne = async (_q, u) => { if (u.$push) co.extraJobs.push(u.$push.extraJobs); };
  Job.countDocuments = async () => 3;
  user = User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Acme HR', email: 'hr@example.test', role: 'employer', status: 'active', company: cid });

  assert.equal((await as(request(app).post('/api/subscription/jobs-order')).send({ count: 0 })).status, 400);
  const o = await as(request(app).post('/api/subscription/jobs-order')).send({ count: 2 });
  assert.equal(o.status, 200);
  assert.equal(calls[0].body.amount, 2 * 199 * 100, 'price per extra job post, in paise');
  orders[0]._id = orders[0].orderId;
  const body = { razorpay_order_id: 'order_123', razorpay_payment_id: 'pay_9', razorpay_signature: sign('order_123', 'pay_9') };
  const ok = await as(request(app).post('/api/subscription/verify')).send(body);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.extraJobs, 2);
  assert.deepEqual({ limit: ok.body.quota.limit, left: ok.body.quota.left }, { limit: 5, left: 2 });
  assert.equal(logs.length, 0, 'no plan change');
  await as(request(app).post('/api/subscription/verify')).send(body);
  assert.equal(co.extraJobs.length, 1, 'paid once');

  user = User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'a@example.test', role: 'candidate', status: 'active' });
  assert.equal((await as(request(app).post('/api/subscription/jobs-order')).send({ count: 1 })).status, 403, 'candidates cannot buy job posts');
});
