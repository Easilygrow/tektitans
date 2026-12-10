// Promo codes: applying a code gives a free plan, once per user; plans end on their end date; the promo email.
// Runs without MongoDB: the queries the route uses are answered from objects in memory.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SITE_URL = 'https://tektitans.test';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, PromoCode, SubscriptionLog } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { isActive, lengthText } = require('../src/utils/plans');
const { promoEmail } = require('../src/utils/emails');
const { createApp } = require('../src/app');

const DAY = 86400000;
let user; let promos; let logs;
const candidate = () => { const u = User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'asha@example.test', role: 'candidate', status: 'active' }); u.save = async () => u; return u; };
User.findById = () => ({ populate: async () => user });
PromoCode.findOne = async (q) => promos.find((p) => p.code === q.code) || null;
PromoCode.updateOne = async (q, u) => { const p = promos.find((x) => x._id === q._id); if (p && u.$inc) p.redemptions += u.$inc.redemptions; };
SubscriptionLog.exists = async (q) => logs.some((l) => l.promo === q.promo && String(l.user) === String(q.user));
SubscriptionLog.create = async (l) => { logs.push(l); return l; };

const app = createApp();
const apply = (code) => request(app).post('/api/subscription/promo').set('Authorization', `Bearer ${signToken(user)}`).send({ code });

beforeEach(() => {
  user = candidate();
  promos = [{ _id: 'p1', code: 'TITAN90', days: 90, audience: 'all', active: true, redemptions: 0 }];
  logs = [];
});

test('a promo code gives 3 months free, once', async () => {
  const r = await apply(' titan90 ');
  assert.equal(r.status, 200);
  const sub = r.body.subscription;
  assert.equal(sub.plan, 'promo');
  assert.equal(sub.price, 0);
  assert.equal(sub.payment, 'free');
  assert.equal(sub.name, '3 months free (promo)');
  assert.ok(Math.abs(new Date(sub.endsAt) - Date.now() - 90 * DAY) < 60000);
  assert.equal(promos[0].redemptions, 1);
  assert.equal(logs[0].promo, 'TITAN90');

  const again = await apply('TITAN90');
  assert.equal(again.status, 400);
  assert.match(again.body.error || again.body.message, /already used/);
});

test('promo days start after a plan that is still running', async () => {
  const ends = new Date(Date.now() + 10 * DAY);
  user.subscription = { plan: 'trial', name: 'Trial', price: 0, days: 30, startedAt: new Date(), endsAt: ends };
  const r = await apply('TITAN90');
  assert.equal(r.status, 200);
  assert.ok(Math.abs(new Date(r.body.subscription.endsAt) - ends.getTime() - 90 * DAY) < 60000);
});

test('wrong, off, expired and other-audience codes are refused', async () => {
  assert.equal((await apply('NOPE')).status, 400);
  promos[0].active = false;
  assert.equal((await apply('TITAN90')).status, 400);
  promos[0].active = true; promos[0].expiresAt = new Date(Date.now() - 1000);
  assert.equal((await apply('TITAN90')).status, 400);
  promos[0].expiresAt = undefined; promos[0].audience = 'employer';
  const r = await apply('TITAN90');
  assert.equal(r.status, 400);
  assert.match(r.body.error || r.body.message, /only for companies/);
});

test('a plan counts only until its end date', () => {
  assert.equal(isActive(null), false);
  assert.equal(isActive({ plan: 'half', endsAt: new Date(Date.now() + DAY) }), true);
  assert.equal(isActive({ plan: 'promo', endsAt: new Date(Date.now() - DAY) }), false);
  assert.equal(isActive({ plan: 'year' }), true);
  assert.equal(lengthText(90), '3 months');
  assert.equal(lengthText(45), '45 days');
});

test('the promo email has the code and a link with it filled in', () => {
  const m = promoEmail({ name: 'Asha', code: 'TITAN90', days: 90, role: 'candidate' });
  assert.match(m.subject, /3 months/);
  assert.match(m.text, /TITAN90/);
  assert.match(m.html, /https:\/\/tektitans\.test\/plans\?promo=TITAN90/);
  assert.match(promoEmail({ name: 'Co', code: 'X1X1', days: 90, role: 'employer' }).text, /your company/);
});
