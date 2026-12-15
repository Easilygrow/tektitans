// Home page "Companies hiring on TekTitans" and "What our users say": the super admin picks what shows. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, Company, Job, Question, Testimonial, AiCatalog } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, limit: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(v).then(a, b) }; return c; };
const id = () => new mongoose.Types.ObjectId();
const admin = User.hydrate({ _id: id(), name: 'Owner', email: 'o@t.in', role: 'superadmin', status: 'active', isOwner: true });
let company; let saved; let tQuery; let aggMatch;
User.findById = () => chain(() => admin);
Company.findByIdAndUpdate = async (_id, u) => { Object.assign(company, u); return company; };
Company.aggregate = async (p) => { aggMatch = p[0].$match; return [{ id: company._id, name: 'Sahyog Finance', industry: 'Banking', hasLogo: true }, { id: id(), name: 'Mitra Hub', hasLogo: false }]; };
Job.find = () => chain(() => []);
Job.aggregate = async () => [];
Question.aggregate = async () => [];
AiCatalog.findById = () => chain(() => null);
Testimonial.find = (q) => { tQuery = q; return chain(() => [{ _id: id(), quote: 'Great', name: 'Priya', rating: 5 }]); };
Testimonial.create = async (d) => { saved = d; return { _id: id(), ...d }; };
Testimonial.findByIdAndUpdate = async (_id, d) => { saved = d; return { _id, ...d }; };

const app = createApp();
const as = (r) => r.set('Authorization', `Bearer ${signToken(admin)}`);
beforeEach(() => { company = { _id: id(), name: 'Sahyog Finance', status: 'active' }; saved = null; tQuery = null; });

test('super admin shows and hides a company on the home page', async () => {
  let r = await as(request(app).post(`/api/admin/companies/${company._id}/home`)).send({ show: true });
  assert.equal(r.status, 200);
  assert.equal(company.showOnHome, true);
  r = await as(request(app).post(`/api/admin/companies/${company._id}/home`)).send({ show: false });
  assert.equal(company.showOnHome, false);
});

test('home data lists only chosen active companies and visible testimonials', async () => {
  const r = await request(app).get('/api/meta/home');
  assert.equal(r.status, 200);
  assert.deepEqual(aggMatch, { showOnHome: true, status: 'active' });
  assert.equal(r.body.partners[0].logo, `/api/meta/companies/${company._id}/logo`);
  assert.equal(r.body.partners[1].logo, '');
  assert.equal(r.body.partners[0].hasLogo, undefined);
  assert.deepEqual(tQuery, { visible: true });
  assert.equal(r.body.testimonials[0].name, 'Priya');
});

test('testimonials: add needs text and name; visible alone toggles', async () => {
  let r = await as(request(app).post('/api/admin/testimonials')).send({ name: 'Priya' });
  assert.equal(r.status, 400);
  r = await as(request(app).post('/api/admin/testimonials')).send({ quote: ' Got a job ', name: 'Priya', rating: 9, visible: true });
  assert.equal(r.status, 201);
  assert.equal(saved.quote, 'Got a job');
  assert.equal(saved.rating, 5);
  assert.equal(saved.visible, true);
  r = await as(request(app).patch(`/api/admin/testimonials/${id()}`)).send({ visible: false });
  assert.equal(r.status, 200);
  assert.deepEqual(saved, { visible: false });
});

test('only admins reach testimonials', async () => {
  const r = await request(app).get('/api/admin/testimonials');
  assert.equal(r.status, 401);
});
