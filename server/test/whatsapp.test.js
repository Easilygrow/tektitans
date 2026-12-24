// WhatsApp channel: the ready messages, marking jobs as posted, and the daily email. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SITE_URL = 'https://tektitans.in';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { User, Job } = require('../src/models');
const mail = require('../src/utils/mail');
const mails = []; let mailFails = false;
mail.sendMail = async (m) => { if (mailFails) throw new Error('smtp down'); mails.push(m); };
const { signToken } = require('../src/middleware/auth');
const { CHANNEL_URL, DIGEST_MAX, jobMessage, digestMessage, runWhatsappDigest } = require('../src/utils/whatsapp');
const { createApp } = require('../src/app');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, limit: (n) => { c.n = n; return c; }, populate: () => c, then: (a, b) => Promise.resolve().then(() => (Array.isArray(v()) && c.n ? v().slice(0, c.n) : v())).then(a, b) }; return c; };
const id = () => new mongoose.Types.ObjectId();
const make = (o = {}) => ({ _id: id(), title: 'Credit Analyst', location: 'Pune', workMode: 'hybrid', employmentType: 'full-time', experienceMin: 1, experienceMax: 3, ctcMin: 400000, ctcMax: 600000, skills: ['Excel'], company: { name: 'Sahyog Finance' }, status: 'approved', createdAt: new Date(), ...o });

const admin = User.hydrate({ _id: id(), name: 'Owner', email: 'o@t.in', role: 'superadmin', status: 'active', isOwner: true });
let jobs; let update;
const has = (v, q) => (q === null ? v == null : q.$ne === null ? v != null : q.$gte ? v >= q.$gte : true);
const match = (q) => jobs.filter((j) => ['whatsappSharedAt', 'whatsappMailedAt'].every((k) => !(k in q) || has(j[k], q[k])));
User.findById = () => chain(() => admin);
User.findOne = () => chain(() => ({ name: 'Owner', email: 'o@t.in' }));
Job.find = (q) => chain(() => match(q));
Job.findOne = (q) => chain(() => jobs.find((j) => String(j._id) === String(q._id)) || null);
Job.countDocuments = async (q) => match(q).length;
Job.exists = async (q) => match(q).length > 0;
Job.updateMany = async (q, u, opts) => {
  update = { u, opts };
  const hit = jobs.filter((j) => q._id.$in.map(String).includes(String(j._id)));
  for (const j of hit) { Object.assign(j, u.$set); for (const k of Object.keys(u.$unset || {})) delete j[k]; }
  return { modifiedCount: hit.length };
};
const app = createApp();
const as = (r) => r.set('Authorization', `Bearer ${signToken(admin)}`);
beforeEach(() => { jobs = [make()]; mails.length = 0; mailFails = false; });

test('job message has the details, the job link first and the channel link', () => {
  const j = make({ deadline: new Date('2027-01-30T00:00:00+05:30') });
  const m = jobMessage(j);
  for (const s of ['*New job: Credit Analyst*', 'Sahyog Finance', 'Pune, Hybrid', '1–3 yrs', '₹4–₹6 LPA', 'Apply by 30 Jan 2027']) assert.ok(m.includes(s), s);
  assert.ok(m.includes(`https://tektitans.in/jobs/credit-analyst-sahyog-finance-pune-${j._id}`));
  assert.ok(m.indexOf('tektitans.in/jobs/') < m.indexOf(CHANNEL_URL));
});

test('job message leaves out missing pay and WhatsApp formatting characters', () => {
  const m = jobMessage(make({ title: 'Sales *Lead*\n(B2B)', ctcMin: undefined, ctcMax: undefined }));
  assert.ok(m.startsWith('🔔 *New job: Sales Lead (B2B)*\n'));
  assert.ok(!m.includes('💰') && !m.includes('disclosed'));
});

test('digest lists every job once, and is empty with no jobs', () => {
  const m = digestMessage([make(), make({ title: 'Nurse' })]);
  assert.ok(m.includes('*2 new jobs on TekTitans*') && m.includes('*1. Credit Analyst*') && m.includes('*2. Nurse*'));
  assert.equal(m.split(CHANNEL_URL).length, 2);
  assert.equal(digestMessage([]), '');
});

test('admin page: digest is capped, posting moves jobs to Posted and back', async () => {
  jobs = Array.from({ length: DIGEST_MAX + 2 }, () => make());
  let r = await as(request(app).get('/api/admin/whatsapp'));
  assert.equal(r.status, 200);
  assert.equal(r.body.total, DIGEST_MAX + 2);
  assert.equal(r.body.digest.ids.length, DIGEST_MAX);
  await as(request(app).post('/api/admin/whatsapp/shared')).send({ ids: r.body.digest.ids, shared: true });
  assert.deepEqual(update.opts, { timestamps: false });
  r = await as(request(app).get('/api/admin/whatsapp'));
  assert.equal(r.body.waiting.length, 2);
  assert.equal(r.body.shared.length, DIGEST_MAX);
  await as(request(app).post('/api/admin/whatsapp/shared')).send({ ids: [r.body.shared[0]._id], shared: false });
  r = await as(request(app).get('/api/admin/whatsapp'));
  assert.equal(r.body.waiting.length, 3);
});

test('bad input is refused, and only the super admin can open it', async () => {
  assert.equal((await as(request(app).post('/api/admin/whatsapp/shared')).send({ ids: ['x'], shared: true })).status, 400);
  assert.equal((await as(request(app).get(`/api/admin/whatsapp/jobs/${id()}`))).status, 404);
  assert.equal((await request(app).get('/api/admin/whatsapp')).status, 401);
});

test('daily email: after 7 PM India time, once a day, only when there is a new job', async () => {
  const at = (s) => new Date(`${s}+05:30`);
  assert.equal(await runWhatsappDigest(at('2026-12-24T18:50:00')), false);
  assert.equal(await runWhatsappDigest(at('2026-12-24T19:05:00')), true);
  assert.equal(mails[0].to, 'o@t.in');
  assert.ok(mails[0].text.includes('Credit Analyst') && mails[0].html.includes('/admin/whatsapp'));
  jobs.push(make({ title: 'Nurse' }));
  assert.equal(await runWhatsappDigest(at('2026-12-24T21:00:00')), false, 'one email a day');
  assert.equal(await runWhatsappDigest(at('2026-12-25T19:05:00')), true);
  assert.ok(mails[1].text.includes('Nurse') && mails[1].text.includes('Credit Analyst'));
  assert.equal(await runWhatsappDigest(at('2026-12-26T19:05:00')), false, 'nothing new, no email');
});

test('daily email that fails is tried again', async () => {
  const now = new Date('2026-12-24T19:05:00+05:30');
  mailFails = true;
  assert.equal(await runWhatsappDigest(now), false);
  mailFails = false;
  assert.equal(await runWhatsappDigest(now), true);
});
