// Super admin company controls: an inactive company cannot use the portal (its live jobs close and reopen),
// and a company with payment due must buy a paid plan: no free trial, no promo code. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET;
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, Company, Job, Plan, SubscriptionLog, PromoCode } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(v).then(a, b) }; return c; };
const id = () => new mongoose.Types.ObjectId();
let company; let users; let jobUpdates; let companyUpdates;
const admin = User.hydrate({ _id: id(), name: 'Owner', email: 'o@t.in', role: 'superadmin', status: 'active', isOwner: true });
const PLANS = [
  { key: 'trial', name: '30 days free trial', days: 30, candidatePrice: 0, employerPrice: 0, active: true },
  { key: 'year', name: '1 year', days: 365, candidatePrice: 999, employerPrice: 999, active: true }
];
User.findById = (x) => chain(() => users.find((u) => String(u._id) === String(x)) || null);
Company.findById = () => chain(() => company);
Company.findByIdAndUpdate = async (_id, u) => { if (u.$unset) Object.keys(u.$unset).forEach((k) => delete company[k]); else Object.assign(company, u); return company; };
Company.updateOne = async (_q, u) => { companyUpdates.push(u); if (u.subscription) company.subscription = u.subscription; if (u.$unset) Object.keys(u.$unset).forEach((k) => delete company[k]); };
Job.updateMany = async (q, u) => { jobUpdates.push({ q, u }); return { modifiedCount: 2 }; };
Plan.updateOne = async () => {};
Plan.find = () => chain(() => PLANS);
SubscriptionLog.exists = async () => false;
SubscriptionLog.create = async () => ({});
PromoCode.findOne = async () => ({ _id: id(), code: 'FREE90', active: true, audience: 'all', days: 90 });

const app = createApp();
let employer;
beforeEach(() => {
  company = { _id: id(), name: 'Acme', status: 'active', subscription: { plan: 'trial', name: '30 days free trial', price: 0, endsAt: new Date(Date.now() + 9e8) } };
  employer = User.hydrate({ _id: id(), name: 'Ravi', email: 'ravi@acme.in', role: 'employer', status: 'active', company: company._id });
  employer.save = async () => employer;
  employer.populate = async () => employer;
  users = [admin, employer];
  jobUpdates = []; companyUpdates = [];
});
const as = (u, r) => r.set('Authorization', `Bearer ${signToken(u)}`);

test('inactive company: jobs close, its people are refused; active again reopens jobs', async () => {
  const r = await as(admin, request(app).post(`/api/admin/companies/${company._id}/status`)).send({ status: 'inactive' });
  assert.equal(r.status, 200);
  assert.deepEqual(jobUpdates[0].u, { status: 'closed', pausedByAdmin: true });
  const me = await as(employer, request(app).get('/api/auth/me'));
  assert.equal(me.status, 403);
  assert.equal(me.body.details.companyInactive, true);
  await as(admin, request(app).post(`/api/admin/companies/${company._id}/status`)).send({ status: 'active' });
  assert.equal(jobUpdates[1].u.status, 'approved');
  assert.equal((await as(employer, request(app).get('/api/auth/me'))).status, 200);
});

test('payment due: plan stops counting, trial and promo refused, a paid plan clears it', async () => {
  await as(admin, request(app).post(`/api/admin/companies/${company._id}/payment-due`)).send({ due: true });
  assert.equal(company.paymentDue, true);
  const sub = await as(employer, request(app).get('/api/subscription'));
  assert.equal(sub.body.subscription.paymentDue, true);
  assert.equal((await as(employer, request(app).post('/api/subscription')).send({ plan: 'trial' })).status, 400);
  assert.equal((await as(employer, request(app).post('/api/subscription/promo')).send({ code: 'FREE90' })).status, 400);
  const paid = await as(employer, request(app).post('/api/subscription')).send({ plan: 'year' });
  assert.equal(paid.status, 200);
  assert.ok(companyUpdates.some((u) => u.$unset && 'paymentDue' in u.$unset));
});
