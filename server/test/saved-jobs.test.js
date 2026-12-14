// Saved jobs: the candidate's bookmarks come back last saved first, with applied/closed flags
// and without the private job test. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, Job, Application } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, populate: () => c, then: (a, b) => Promise.resolve(v()).then(a, b) }; return c; };
const id = () => new mongoose.Types.ObjectId();
const open = Job.hydrate({ _id: id(), title: 'Java Developer', status: 'approved', skills: ['Java'], aiTest: { questions: [{ q: 'secret' }] } });
const closed = Job.hydrate({ _id: id(), title: 'QA Engineer', status: 'approved', deadline: new Date('2020-01-01') });
const user = User.hydrate({ _id: id(), name: 'Asha', email: 'asha@t.in', role: 'candidate', status: 'active', skills: ['Java'], savedJobs: [open._id, closed._id] });

User.findById = () => chain(() => user);
Job.find = () => chain(() => [open, closed]);
Application.find = () => chain(() => [{ job: open._id }]);

test('saved jobs list: last saved first, applied and closed flags, no job test', async () => {
  const r = await request(createApp()).get('/api/candidate/saved').set('Authorization', `Bearer ${signToken(user)}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items.map((j) => j.title), ['QA Engineer', 'Java Developer']);
  const [qa, java] = r.body.items;
  assert.equal(qa.closed, true);
  assert.equal(java.closed, false);
  assert.equal(java.applied, true);
  assert.equal(qa.applied, false);
  assert.ok(r.body.items.every((j) => j.saved && j.applyMode));
  assert.equal(java.aiTest, undefined, 'job test questions stay private');
});
