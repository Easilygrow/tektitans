// Candidate domain: the profile keeps a domain from the list, and skill tests start with the candidate's
// own skills, then their domain's skills. New subjects get AI topics. Runs without MongoDB or the Claude API.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const ai = require('../src/utils/ai');
const asked = [];
ai.generateSubjectTopics = async (names) => { asked.push(...names); return names.map((name) => ({ name: name.toUpperCase(), topics: ['Basics', 'Advanced'] })); };
const { User, AiCatalog, TestAttempt } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, populate: () => c, then: (a, b) => Promise.resolve(v()).then(a, b) }; return c; };
let user; let catalog;
User.findById = () => chain(() => user);
AiCatalog.findById = () => chain(() => catalog && { _id: 'skill-tests', subjects: catalog, refreshedAt: new Date() });
AiCatalog.updateOne = async (_q, u) => { catalog = u.subjects; };
TestAttempt.find = () => chain(() => []);
TestAttempt.findOne = () => chain(() => null);
TestAttempt.aggregate = async () => [];

const app = createApp();
const auth = (r) => r.set('Authorization', `Bearer ${signToken(user)}`);

beforeEach(() => {
  user = User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'asha@t.in', role: 'candidate', status: 'active', skills: ['Java'] });
  user.save = async () => user;
  catalog = [{ name: 'Aptitude', topics: ['Ratios'] }, { name: 'Java', topics: ['OOP'] }, { name: 'Sales', topics: ['Closing'] }];
  asked.length = 0;
});

test('profile keeps a domain from the list only', async () => {
  assert.equal((await auth(request(app).put('/api/candidate/profile')).send({ domain: 'Astrology' })).status, 400);
  const r = await auth(request(app).put('/api/candidate/profile')).send({ domain: 'sales & business development' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.domain, 'Sales & Business Development');
  await new Promise((ok) => setTimeout(ok, 30)); // let the background topic request finish
  assert.ok(asked.includes('Negotiation'), 'saving the profile gets the domain tests ready');
});

test('tests list: own skills first, then domain skills, then the rest; missing subjects get AI topics', async () => {
  user.domain = 'Digital Marketing';
  user.skills = ['Java', 'Kotlin'];
  catalog.push({ name: 'SEO', topics: ['Keywords'] });
  const r = await auth(request(app).get('/api/tests'));
  assert.equal(r.status, 200);
  assert.ok(asked.includes('Kotlin') && asked.includes('Google Ads'), 'asked AI for the new subjects');
  assert.ok(!asked.includes('Java'), 'known subjects are not asked again');
  const order = r.body.items.map((i) => `${i.skill}:${i.source}`);
  assert.deepEqual(order.slice(0, 2), ['Java:skill', 'Kotlin:skill'], 'kept the candidate spelling');
  assert.deepEqual(order.slice(-2), ['Aptitude:null', 'Sales:null'], 'other tests come last');
  assert.ok(r.body.items.some((i) => i.skill === 'SEO' && i.source === 'domain'));
  assert.equal(r.body.domain, 'Digital Marketing');
});

test('profile projects: title needed, web links only, first link kept as projectLink', async () => {
  const put = (projects) => auth(request(app).put('/api/candidate/profile')).send({ projects });
  assert.equal((await put([{ link: 'https://github.com/a/b' }])).status, 400, 'a project needs a title');
  assert.equal((await put([{ title: 'App', link: 'github.com/a/b' }])).status, 400, 'links start with http');
  const r = await put([
    { title: ' Notes app ', technologies: 'React', description: 'Notes for students' },
    { title: 'Food app', link: 'https://github.com/a/food' },
    { title: '', link: '', description: '' }
  ]);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.user.projects.map((p) => p.title), ['Notes app', 'Food app'], 'empty rows dropped, text trimmed');
  assert.equal(r.body.user.projectLink, 'https://github.com/a/food');
  const cleared = await put([]);
  assert.equal(cleared.body.user.projects.length, 0);
  assert.equal(cleared.body.user.projectLink, undefined);
});

test('resume from profile: structured resume, PDF download, and set as profile resume (no plan needed)', async () => {
  const { ResumeFile } = require('../src/models');
  let saved;
  ResumeFile.findOneAndUpdate = async (_q, u) => { saved = u; return u; };
  Object.assign(user, { phone: '9876543210', about: 'Fresher who builds web apps.', education: [{ qualification: 'B.Tech', specialization: 'CSE', institution: 'AKTU', passingYear: 2025 }],
    projects: [{ title: 'Food app', link: 'https://github.com/a/food', technologies: 'React', description: 'Order tracking.\n200 users.' }] });
  const r = await auth(request(app).get('/api/candidate/resume/from-profile'));
  assert.equal(r.status, 200);
  assert.equal(r.body.resume.name, 'Asha');
  assert.deepEqual(r.body.resume.projects[0].bullets, ['Order tracking.', '200 users.', 'Technologies: React']);
  assert.equal(r.body.resume.education[0].degree, 'B.Tech in CSE');
  assert.ok(r.body.missing.includes('LinkedIn link'));

  assert.equal((await auth(request(app).post('/api/candidate/resume/pdf')).send({ resume: { name: '' } })).status, 400);
  const pdf = await auth(request(app).post('/api/candidate/resume/pdf')).send({ resume: r.body.resume }).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert.equal(pdf.body.slice(0, 5).toString(), '%PDF-');

  const g = await auth(request(app).post('/api/candidate/resume/generate')).send({ resume: r.body.resume });
  assert.equal(g.status, 200);
  assert.equal(g.body.user.resume.name, 'Asha_Resume.pdf');
  assert.equal(saved.mime, 'application/pdf');
});
