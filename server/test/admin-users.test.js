// Manage users: the main super admin (owner) is never listed, and the View window gets one user's full data.
// Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, Application, TestAttempt, Job } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const id = () => new mongoose.Types.ObjectId();
const owner = User.hydrate({ _id: id(), name: 'Owner', email: 'o@t.in', role: 'superadmin', status: 'active', isOwner: true });
const cand = User.hydrate({ _id: id(), name: 'Asha', email: 'asha@t.in', role: 'candidate', status: 'active', college: 'IIT', skills: ['React'] });
const byId = { [owner._id]: owner, [cand._id]: cand };
// findById(...).populate(...).populate(...) resolves to the stored user.
User.findById = (x) => { const chain = { populate: () => chain, then: (ok, bad) => Promise.resolve(byId[x] || null).then(ok, bad) }; return chain; };
const filters = [];
User.find = (f) => { filters.push(f); const chain = { sort: () => chain, skip: () => chain, limit: () => chain, populate: () => chain, then: (ok) => Promise.resolve([cand]).then(ok) }; return chain; };
User.countDocuments = async (f) => { filters.push(f); return 1; };
Application.countDocuments = async () => 3;
TestAttempt.countDocuments = async () => 2;
Job.countDocuments = async () => 0;

const app = createApp();
const get = (url) => request(app).get(url).set('Authorization', `Bearer ${signToken(owner)}`);

test('user list never includes the owner and returns tab counts', async () => {
  const r = await get('/api/admin/users?role=candidate');
  assert.equal(r.status, 200);
  assert.ok(filters.length > 0);
  for (const f of filters) assert.deepEqual(f.isOwner, { $ne: true });
  assert.deepEqual(r.body.counts, { candidate: 1, employer: 1, superadmin: 1 });
});

test('details: candidate data with counts; owner is hidden', async () => {
  const r = await get(`/api/admin/users/${cand._id}/details`);
  assert.equal(r.status, 200);
  assert.equal(r.body.user.college, 'IIT');
  assert.equal(r.body.applications, 3);
  assert.equal(r.body.tests, 2);
  assert.equal(r.body.user.password, undefined);
  assert.equal((await get(`/api/admin/users/${owner._id}/details`)).status, 404);
  assert.equal((await get('/api/admin/users/nope/details')).status, 404);
});

test('candidates cannot be created from Manage users', async () => {
  const r = await request(app).post('/api/admin/users').set('Authorization', `Bearer ${signToken(owner)}`)
    .send({ name: 'New Cand', email: 'newcand@t.in', role: 'candidate', password: 'secret123' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /sign up themselves/);
});
