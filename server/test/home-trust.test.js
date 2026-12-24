// "Companies Associated with Us" and "What our users say": the super admin picks what shows. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, Company, Job, Question, Testimonial, AiCatalog, ReviewLink } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, limit: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(v).then(a, b) }; return c; };
const id = () => new mongoose.Types.ObjectId();
const admin = User.hydrate({ _id: id(), name: 'Owner', email: 'o@t.in', role: 'superadmin', status: 'active', isOwner: true });
let company; let saved; let tQuery; let aggMatch;
User.findById = () => chain(() => admin);
Company.findByIdAndUpdate = async (_id, u) => { Object.assign(company, u); return company; };
Company.aggregate = async (p) => { aggMatch = p[0].$match; return [{ id: company._id, name: 'Sahyog Finance', industry: 'Banking', hasLogo: true }, { id: id(), name: 'Mitra Hub', hasLogo: false }]; };
let jobQuery;
Job.find = (q) => { jobQuery = q; return chain(() => []); };
Job.aggregate = async () => [];
Question.aggregate = async () => [];
AiCatalog.findById = () => chain(() => null);
Testimonial.find = (q) => { tQuery = q; return chain(() => [{ _id: id(), quote: 'Great', name: 'Priya', rating: 5 }]); };
Testimonial.create = async (d) => { saved = d; return { _id: id(), ...d }; };
let link; let linkInc;
ReviewLink.findOne = ({ token }) => chain(() => (link && token === link.token ? link : null));
ReviewLink.updateOne = async (_q, u) => { linkInc = u; };
ReviewLink.create = async (d) => ({ _id: id(), ...d });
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

test('partners list for the For Companies page uses the same chosen companies', async () => {
  aggMatch = null;
  const r = await request(app).get('/api/meta/partners');
  assert.equal(r.status, 200);
  assert.deepEqual(aggMatch, { showOnHome: true, status: 'active' });
  assert.equal(r.body.partners[0].name, 'Sahyog Finance');
  assert.equal(r.body.partners[0].logo, `/api/meta/companies/${company._id}/logo`);
});

test('home latest jobs keep a job through its last date', async () => {
  await request(app).get('/api/meta/home');
  const from = jobQuery.$or.find((c) => c.deadline?.$gte).deadline.$gte;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  assert.equal(jobQuery.status, 'approved');
  assert.equal(from.getTime(), today.getTime());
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

test('share link: admin makes one; people submit stars + comment, saved hidden', async () => {
  let r = await as(request(app).post('/api/admin/review-links')).send({ label: 'Dec candidates' });
  assert.equal(r.status, 201);
  assert.match(r.body.link.token, /^[A-Za-z0-9_-]{12}$/);
  link = { _id: id(), token: r.body.link.token, active: true };
  r = await request(app).get(`/api/reviews/${link.token}`);
  assert.equal(r.status, 200);
  r = await request(app).post(`/api/reviews/${link.token}`).send({ rating: 0, comment: 'Very helpful site', name: 'Priya' });
  assert.equal(r.status, 400);
  r = await request(app).post(`/api/reviews/${link.token}`).send({ rating: 4, comment: 'Short', name: 'Priya' });
  assert.equal(r.status, 400);
  r = await request(app).post(`/api/reviews/${link.token}`).send({ rating: 4, comment: 'Got my first banking job here', name: ' Priya  Nair ', field: 'Banking', visible: true });
  assert.equal(r.status, 201);
  assert.equal(saved.visible, false);
  assert.equal(saved.source, 'link');
  assert.equal(saved.name, 'Priya Nair');
  assert.equal(saved.rating, 4);
  assert.deepEqual(linkInc, { $inc: { submissions: 1 } });
});

test('share link: unknown is 404, closed is 410', async () => {
  link = { _id: id(), token: 'abcdefghijkl', active: false };
  assert.equal((await request(app).get('/api/reviews/zzzzzzzzzzzz')).status, 404);
  assert.equal((await request(app).get('/api/reviews/abcdefghijkl')).status, 410);
  assert.equal((await request(app).post('/api/reviews/abcdefghijkl').send({ rating: 5, comment: 'Nice portal for jobs', name: 'A' })).status, 410);
});
