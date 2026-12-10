// The default promo code is emailed once to each new user right after they verify their email.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SITE_URL = 'https://tektitans.test';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const mail = require('../src/utils/mail');
let sent; let failMail;
mail.sendMail = async (m) => { if (failMail) throw new Error('smtp down'); sent.push(m); };
const { PromoCode } = require('../src/models');
const { sendWelcomePromo, autoPromoFor } = require('../src/utils/promoAuto');

let promos;
const now = () => new Date();
const matches = (p, q) => {
  if (q._id && p._id !== q._id) return false;
  if (q.autoSend && !p.autoSend) return false;
  if (q.active && !p.active) return false;
  if (q.audience && !q.audience.$in.includes(p.audience)) return false;
  if (q.$or && p.expiresAt && p.expiresAt <= now()) return false;
  if (q.emailed && p.emailed.includes(String(q.emailed.$ne))) return false;
  return true;
};
PromoCode.findOne = (q) => ({ lean: async () => promos.find((p) => matches(p, q)) || null });
PromoCode.updateOne = async (q, u) => {
  const p = promos.find((x) => matches(x, q));
  if (!p) return { modifiedCount: 0 };
  if (u.$addToSet) p.emailed.push(String(u.$addToSet.emailed));
  if (u.$pull) p.emailed = p.emailed.filter((id) => id !== String(u.$pull.emailed));
  if (u.$inc) p.emailedCount += u.$inc.emailedCount;
  if (u.$set?.lastError) p.lastError = u.$set.lastError;
  return { modifiedCount: 1 };
};

const user = (role = 'candidate', id = 'u1') => ({ _id: id, name: 'Asha', email: 'asha@example.test', role });

beforeEach(() => {
  sent = []; failMail = false;
  promos = [{ _id: 'p1', code: 'WELCOME90', days: 90, audience: 'all', active: true, autoSend: true, emailed: [], emailedCount: 0 }];
});

test('a verified user gets the default code once', async () => {
  assert.equal(await sendWelcomePromo(user()), true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'asha@example.test');
  assert.match(sent[0].html + sent[0].text, /WELCOME90/);
  assert.equal(promos[0].emailedCount, 1);
  assert.equal(await sendWelcomePromo(user()), false);
  assert.equal(sent.length, 1);
});

test('no default code, an off code, an expired code or another audience sends nothing', async () => {
  promos[0].autoSend = false;
  assert.equal(await sendWelcomePromo(user()), false);
  promos[0].autoSend = true; promos[0].active = false;
  assert.equal(await sendWelcomePromo(user()), false);
  promos[0].active = true; promos[0].expiresAt = new Date(Date.now() - 1000);
  assert.equal(await sendWelcomePromo(user()), false);
  promos[0].expiresAt = undefined; promos[0].audience = 'employer';
  assert.equal(await sendWelcomePromo(user('candidate')), false);
  assert.equal(await sendWelcomePromo(user('employer', 'u2')), true);
  assert.equal(await autoPromoFor(user('admin')), null);
  assert.equal(sent.length, 1);
});

test('a failed email takes the user back off the list', async () => {
  failMail = true;
  assert.equal(await sendWelcomePromo(user()), false);
  assert.deepEqual(promos[0].emailed, []);
  assert.equal(promos[0].emailedCount, 0);
  assert.match(promos[0].lastError, /smtp down/);
});
