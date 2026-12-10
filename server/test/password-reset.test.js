// Forgot-password flow, end to end. Needs a running MongoDB; uses (and drops) a throwaway database.
// Run: node --test test/password-reset.test.js
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');

// Capture outgoing mail instead of sending it.
const mail = require('../src/utils/mail');
const sent = [];
mail.sendMail = async (m) => { if (!/Login Notification/.test(m.subject)) sent.push(m); return {}; }; // login alerts are not counted here

const { createApp } = require('../src/app');
const { User } = require('../src/models');
const bcrypt = require('bcryptjs');

const uri = process.env.MONGO_RESET_TEST_URI || 'mongodb://127.0.0.1:27017/portal_test_reset';
const email = 'reset-test@example.test';
let app;
const codeFromMail = () => sent.at(-1).text.match(/OTP\)? is: (\d{6})/)[1];

before(async () => {
  await mongoose.connect(uri);
  await mongoose.connection.db.dropDatabase();
  await User.create({ name: 'Reset Test', email, role: 'candidate', password: await bcrypt.hash('OldPass123', 10) });
  app = createApp();
});
after(async () => { await mongoose.connection.db.dropDatabase(); await mongoose.disconnect(); });

test('unknown email gets the same answer and no mail', async () => {
  const r = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.test' });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 0);
});

test('full reset: code, wrong guesses, resend cooldown, new password, old sessions end', async () => {
  const old = await request(app).post('/api/auth/login').send({ email, password: 'OldPass123' });
  assert.equal(old.status, 200);

  const r1 = await request(app).post('/api/auth/forgot-password').send({ email });
  assert.equal(r1.status, 200);
  assert.equal(sent.length, 1);
  const code = codeFromMail();

  // Asking again within the cooldown sends nothing new.
  await request(app).post('/api/auth/forgot-password').send({ email });
  assert.equal(sent.length, 1);

  const stored = await User.findOne({ email }).select('+resetOtp');
  assert.notEqual(stored.resetOtp.hash, code, 'only a hash is stored');

  const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0');
  const bad = await request(app).post('/api/auth/verify-reset-otp').send({ email, otp: wrong });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /4 attempts left/);

  const ok = await request(app).post('/api/auth/verify-reset-otp').send({ email, otp: code });
  assert.equal(ok.status, 200);

  const short = await request(app).post('/api/auth/reset-password').send({ email, otp: code, newPassword: 'short' });
  assert.equal(short.status, 400);

  const done = await request(app).post('/api/auth/reset-password').send({ email, otp: code, newPassword: 'NewPass456' });
  assert.equal(done.status, 200);
  assert.ok(done.body.token);
  assert.equal(done.body.user.resetOtp, undefined);

  // The code is single-use.
  const again = await request(app).post('/api/auth/reset-password').send({ email, otp: code, newPassword: 'Another789' });
  assert.equal(again.status, 400);

  // Old password fails, new one works.
  assert.equal((await request(app).post('/api/auth/login').send({ email, password: 'OldPass123' })).status, 401);
  assert.equal((await request(app).post('/api/auth/login').send({ email, password: 'NewPass456' })).status, 200);

  // A session from before the reset is signed out; the one returned by the reset works.
  // (Tokens carry whole-second timestamps, so wait past the reset second.)
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${old.body.token}`)).status, 401);
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${done.body.token}`)).status, 200);
});

test('five wrong codes cancel the code', async () => {
  await User.updateOne({ email }, { $unset: { resetOtp: 1 } });
  await request(app).post('/api/auth/forgot-password').send({ email });
  const code = codeFromMail();
  const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0');
  for (let i = 0; i < 5; i++) await request(app).post('/api/auth/verify-reset-otp').send({ email, otp: wrong });
  const r = await request(app).post('/api/auth/verify-reset-otp').send({ email, otp: code });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /expired|new one/i);
});
