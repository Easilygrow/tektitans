// Email to the company about a new applicant (cleared the job's skill test, or the job has none). Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SITE_URL = 'https://tektitans.in';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const mail = require('../src/utils/mail');
let sent = [];
mail.sendMail = async (m) => { sent.push(m); }; // before notify.js loads it
const M = require('../src/models');
const { notifyNewApplicant } = require('../src/utils/notify');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const oid = () => new mongoose.Types.ObjectId();
const chain = (v) => { const c = { select: () => c, sort: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(v).then(a, b) }; return c; };
const poster = { _id: oid(), name: 'Ravi', email: 'ravi@acme.test', role: 'employer' };
const owner = { _id: oid(), name: 'Meera', email: 'owner@acme.test', role: 'employer' };
let app; let users;
beforeEach(() => {
  sent = [];
  users = [poster, owner];
  app = {
    _id: oid(), candidate: { name: 'Asha <b>Rao</b>', email: 'asha@t.test', phone: '9876543210' }, createdAt: new Date('2026-12-23T10:00:00Z'), jobTest: { score: 82, passed: true },
    job: { _id: oid(), title: 'Credit Analyst', postedBy: poster._id, testCutoff: 70, selectionSteps: ['HR round', 'Offer'], company: { name: 'Acme', owner: owner._id } }
  };
  M.Application.findById = () => chain(() => app);
  M.User.findOne = (q) => chain(() => users.find((u) => String(u._id) === String(q._id)) || null);
});

test('the job poster gets the score, next steps and a link to the applicant', async () => {
  await notifyNewApplicant(app._id);
  assert.equal(sent.length, 1);
  const [m] = sent;
  assert.equal(m.to, 'ravi@acme.test');
  assert.match(m.subject, /Credit Analyst/);
  const link = `https://tektitans.in/employer/jobs/${app.job._id}/applicants?applicant=${app._id}`;
  for (const part of [link, '82%', '70%', 'HR round', 'Schedule the interview']) { assert.ok(m.text.includes(part), part); }
  assert.ok(m.html.includes(link));
  assert.ok(m.html.includes('Asha &lt;b&gt;Rao&lt;/b&gt;'), 'names are escaped');
  assert.ok(!/9876543210|asha@t\.test/.test(m.html + m.text), 'no candidate contact details in the email');
});

test('the company owner gets it when the poster is not available; super admin links go to the admin panel', async () => {
  users = [owner];
  await notifyNewApplicant(app._id);
  assert.equal(sent[0].to, 'owner@acme.test');
  users = [{ ...poster, role: 'superadmin' }];
  await notifyNewApplicant(app._id);
  assert.match(sent[1].text, /tektitans\.in\/admin\/jobs\//);
});

test('a job without a test: new applicant email with the profile match, no test wording', async () => {
  app.jobTest = undefined; app.match = 75;
  await notifyNewApplicant(app._id);
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /^New applicant: /);
  assert.ok(sent[0].text.includes('Profile match: 75%'));
  assert.ok(!/test|undefined|pass mark/i.test(sent[0].text.replace(/@\S+/g, '')));
});

test('no email for a failed test, and a mail failure does not throw', async () => {
  app.jobTest = { score: 40, passed: false };
  await notifyNewApplicant(app._id);
  assert.equal(sent.length, 0);
  M.Application.findById = () => { throw new Error('down'); };
  await notifyNewApplicant(app._id);
});

test('applying with a passing score emails the company; a failing score does not; a direct application does', async () => {
  const cand = M.User.hydrate({ _id: oid(), name: 'Asha', email: 'a@t.test', role: 'candidate', status: 'active', resume: { name: 'cv.pdf' }, skills: [], skillScores: [], subscription: { plan: 'basic' } });
  M.User.findById = () => chain(() => cand);
  const job = M.Job.hydrate({ _id: oid(), company: oid(), title: 'Dev', applyMode: 'test', skills: ['Java'], testCutoff: 60, aiTest: { skills: ['Java'], perSkill: 10, key: 'k', status: 'ready', questions: [] } });
  M.Job.findOne = async () => job;
  M.TestAttempt.find = async () => [];
  M.Application.exists = async () => null;
  let score = 60;
  M.TestAttempt.findOne = () => chain(() => ({ _id: oid(), score }));
  M.Application.create = async (doc) => { app.jobTest = doc.jobTest; return M.Application.hydrate({ _id: app._id, status: 'applied', ...doc }); };
  const apply = () => request(createApp()).post(`/api/jobs/${job._id}/apply`).set('Authorization', `Bearer ${signToken(cand)}`).send({});
  assert.equal((await apply()).status, 201);
  await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(sent.length, 1, 'the pass mark itself counts as passed');
  score = 59;
  assert.equal((await apply()).status, 201);
  await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(sent.length, 1);
  job.applyMode = 'direct';
  assert.equal((await apply()).status, 201);
  await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(sent.length, 2, 'a job without a test emails for every applicant');
});
