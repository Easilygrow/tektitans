// "Log in with OTP". Runs without MongoDB: the few User queries the routes use are answered from one in-memory user.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const mail = require('../src/utils/mail');
const sent = [];
let mailDown = false;
const alerts = []; // "you logged in" emails, kept apart from the OTP emails
mail.sendMail = async (m) => { if (mailDown) throw new Error('smtp down'); (/Login Notification/.test(m.subject) ? alerts : sent).push(m); return {}; };

const { User } = require('../src/models');
const { createApp } = require('../src/app');

const email = 'otp-test@example.test';
let row;
const doc = () => { const d = User.hydrate({ ...row, loginOtp: row.loginOtp && { ...row.loginOtp } }); d.populate = async () => d; return d; };
const query = (v) => ({ select: async () => v });
User.findOne = (q) => query(q.email === row.email ? doc() : null);
User.findOneAndUpdate = (q, u) => {
  const o = row.loginOtp;
  const hit = q.email === row.email && q.status === row.status && o && o.expiresAt > q['loginOtp.expiresAt'].$gt && o.attempts < q['loginOtp.attempts'].$lt;
  if (hit) o.attempts += u.$inc['loginOtp.attempts'];
  return query(hit ? doc() : null);
};
User.updateOne = async (q, u) => {
  if (q['loginOtp.hash'] && q['loginOtp.hash'] !== row.loginOtp?.hash) return { modifiedCount: 0 };
  if (u.$set) Object.assign(row, u.$set);
  if (u.$unset) delete row.loginOtp;
  return { modifiedCount: 1 };
};

const app = createApp();
const ask = (e = email, role = 'candidate') => request(app).post('/api/auth/login-otp').send({ email: e, role });
const verify = (otp, role = 'candidate') => request(app).post('/api/auth/login-otp/verify').send({ email, otp, role });
const code = () => sent.at(-1).text.match(/OTP\)? is: (\d{6})/)[1];
const wrong = (c) => String((Number(c) + 1) % 1000000).padStart(6, '0');

beforeEach(() => {
  sent.length = 0; alerts.length = 0;
  row = { _id: new User()._id, name: 'Otp Test', email, role: 'candidate', status: 'active', password: 'x' };
});

test('unknown email, wrong role and blocked account get a message and no mail', async () => {
  const unknown = await ask('nobody@example.test');
  assert.equal(unknown.status, 404);
  assert.match(unknown.body.error, /No account found/);
  const role = await ask(email, 'employer');
  assert.equal(role.status, 400);
  assert.match(role.body.error, /registered as a candidate/);
  row.status = 'blocked';
  assert.equal((await ask()).status, 403);
  assert.equal(sent.length, 0);
  row.status = 'active'; row.role = 'superadmin'; // may log in from either side
  assert.equal((await ask(email, 'employer')).status, 200);
});

test('a failed email is reported and can be retried at once', async () => {
  mailDown = true;
  try {
    const r = await ask();
    assert.equal(r.status, 502);
    assert.match(r.body.error, /could not send the OTP email/);
  } finally { mailDown = false; }
  assert.equal((await ask()).status, 200);
  assert.equal(sent.length, 1);
});

test('the code logs in once; a second request within a minute sends nothing', async () => {
  await ask(); await ask();
  assert.equal(sent.length, 1);
  const c = code();
  assert.notEqual(row.loginOtp.hash, c);
  const r = await verify(c);
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  assert.equal(r.body.user.loginOtp, undefined);
  assert.equal(r.body.user.password, undefined);
  assert.equal((await verify(c)).status, 400);
  await new Promise((done) => setImmediate(done));
  assert.equal(alerts.length, 1, 'one login alert, only for the login that worked');
  assert.equal(alerts[0].to, email);
  assert.match(alerts[0].text, /Account: otp-test@example\.test/);
});

test('wrong account type keeps the code usable', async () => {
  await ask();
  const r = await verify(code(), 'employer');
  assert.equal(r.status, 400);
  assert.match(r.body.error, /registered as a candidate/);
  assert.equal((await verify(code())).status, 200);
});

test('five wrong tries cancel the code, and an expired code fails', async () => {
  await ask();
  for (let i = 0; i < 5; i++) assert.equal((await verify(wrong(code()))).status, 400);
  assert.equal((await verify(code())).status, 400);

  delete row.loginOtp;
  await ask();
  row.loginOtp.expiresAt = new Date(Date.now() - 1000);
  assert.equal((await verify(code())).status, 400);
});

test('a login code cannot reset the password', async () => {
  await ask();
  const r = await request(app).post('/api/auth/reset-password').send({ email, otp: code(), newPassword: 'NewPass456' });
  assert.equal(r.status, 400);
});
