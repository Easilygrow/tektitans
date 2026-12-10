// Sign-up email verification. Runs without MongoDB: the User queries the routes use are answered from rows in memory.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SITE_URL = 'https://tektitans.test';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const mail = require('../src/utils/mail');
const sent = [];
mail.sendMail = async (m) => { sent.push(m); return {}; };

const { User } = require('../src/models');
const { createApp } = require('../src/app');

let rows = [];
const get = (path, o) => path.split('.').reduce((v, k) => v && v[k], o);
const match = (q) => rows.find((r) => Object.entries(q).every(([k, v]) => String(get(k, r)) === String(v)));
const doc = (r) => { if (!r) return null; const d = User.hydrate({ ...r }); d.save = async () => { Object.assign(r, d.toObject()); if (d.verifyToken === undefined) delete r.verifyToken; return d; }; d.populate = async () => d; return d; };
User.exists = async (q) => !!match(q);
User.prototype.save = async function save() { rows.push({ ...this.toObject() }); return this; };
User.findOne = (q) => ({ select: async () => doc(match(q)) });
User.updateOne = async (q, u) => { const r = match(q); if (r && u.$set) Object.assign(r, u.$set); return { modifiedCount: r ? 1 : 0 }; };

const app = createApp();
const email = 'new@example.test';
const signUp = () => request(app).post('/api/auth/register').send({ name: 'New Person', email, password: 'Password1' });
const login = () => request(app).post('/api/auth/login').send({ email, password: 'Password1', role: 'candidate' });
const linkToken = () => sent.filter((m) => /Verify your email/.test(m.subject)).at(-1).text.match(/verify-email\?token=([a-f0-9]{64})/)[1];

beforeEach(() => { rows = []; sent.length = 0; });

test('sign-up sends a link and gives no session; login waits for the link', async () => {
  const r = await signUp();
  assert.equal(r.status, 201);
  assert.equal(r.body.token, undefined);
  assert.equal(r.body.needsVerification, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /https:\/\/tektitans\.test\/verify-email\?token=/);
  assert.match(sent[0].html, /Verify Email Address/);
  assert.equal(rows[0].emailVerified, false);
  assert.notEqual(rows[0].verifyToken.hash, linkToken(), 'only a hash is stored');

  const blocked = await login();
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.details.needsVerification, true);
  const otp = await request(app).post('/api/auth/login-otp').send({ email, role: 'candidate' });
  assert.equal(otp.status, 403, 'no login code either');
  assert.equal(sent.length, 1);
});

test('the link verifies and logs in once; then password login works', async () => {
  await signUp();
  const token = linkToken();
  const v = await request(app).post('/api/auth/verify-email').send({ token });
  assert.equal(v.status, 200);
  assert.ok(v.body.token);
  assert.equal(v.body.user.verifyToken, undefined);
  assert.equal(rows[0].emailVerified, true);
  assert.equal((await request(app).post('/api/auth/verify-email').send({ token })).status, 400, 'a link works once');
  assert.equal((await login()).status, 200);
});

test('an expired link fails; resend makes a new one, once a minute', async () => {
  await signUp();
  const old = linkToken();
  rows[0].verifyToken.expiresAt = new Date(Date.now() - 1000);
  const exp = await request(app).post('/api/auth/verify-email').send({ token: old });
  assert.equal(exp.status, 400);
  assert.equal(exp.body.details.expired, true);

  rows[0].verifyToken.sentAt = new Date(Date.now() - 120000);
  const resend = () => request(app).post('/api/auth/resend-verification').send({ email });
  assert.equal((await resend()).status, 200);
  assert.equal((await resend()).status, 200);
  assert.equal(sent.length, 2, 'the second resend within a minute sends nothing');
  assert.notEqual(linkToken(), old);
  assert.equal((await request(app).post('/api/auth/verify-email').send({ token: linkToken() })).status, 200);
  const other = await request(app).post('/api/auth/resend-verification').send({ email: 'nobody@example.test' });
  assert.equal(other.status, 200, 'same answer for unknown emails');
});

test('accounts made before this feature (no emailVerified) still log in', async () => {
  await signUp();
  delete rows[0].emailVerified;
  assert.equal((await login()).status, 200);
});

test('new sign-ups are marked to complete their profile first; older accounts are not', async () => {
  await signUp();
  const v = await request(app).post('/api/auth/verify-email').send({ token: linkToken() });
  assert.equal(v.body.user.profilePending, true, 'first login opens the profile page');
  delete rows[0].profilePending; // an account made before this feature
  assert.equal((await login()).body.user.profilePending, undefined, 'goes straight to the dashboard');
});
