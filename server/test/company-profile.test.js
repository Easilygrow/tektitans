// Company profile: every field and a business document are required; PIN code is 6 digits;
// the document must really be a PDF, JPG or PNG. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, Company, CompanyDoc } = require('../src/models');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

let user; let company; let docs;
User.findById = () => ({ populate: async () => user });
Company.findById = async () => company;
CompanyDoc.findOneAndUpdate = async (q, d) => { docs.push(d); return d; };

const app = createApp();
const put = (body) => request(app).put('/api/employer/company').set('Authorization', `Bearer ${signToken(user)}`).send(body);
const upload = (name, buf, kind = 'GST certificate') => request(app).post('/api/employer/company/document').set('Authorization', `Bearer ${signToken(user)}`).field('kind', kind).attach('file', buf, name);
const FULL = { name: 'Acme', website: 'https://acme.in', gstNumber: '27AAPFU0939F1ZV', type: 'startup', industry: 'IT', size: '11-50', country: 'India', state: 'Maharashtra', city: 'Pune', pinCode: '411001', address: '12 MG Road', about: 'We build software.' };
const PDF = Buffer.from('%PDF-1.4\n%test\n');

beforeEach(() => {
  company = Company.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Acme', verification: 'pending' });
  company.save = async () => company;
  user = User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Ravi', email: 'ravi@acme.in', role: 'employer', status: 'active', company: company._id });
  user.save = async () => user;
  docs = [];
});

test('missing fields and a missing document are refused', async () => {
  const r = await put({ name: 'Acme' });
  assert.equal(r.status, 400);
  assert.ok(r.body.details.missing.includes('PIN code'));
  const noDoc = await put(FULL);
  assert.equal(noDoc.status, 400);
  assert.match(noDoc.body.error || noDoc.body.message, /business document/);
});

test('with a document, PIN code must be 6 digits; then it saves', async () => {
  const up = await upload('gst.pdf', PDF);
  assert.equal(up.status, 200);
  assert.equal(company.document.kind, 'GST certificate');
  assert.equal(docs.length, 1);
  assert.equal((await put({ ...FULL, pinCode: '4110' })).status, 400);
  assert.equal((await put({ ...FULL, type: 'other' })).status, 400, '"Other" needs its text');
  assert.equal((await put({ ...FULL, type: 'other', typeOther: 'NGO' })).status, 200);
  assert.equal(company.typeOther, 'NGO');
  const ok = await put(FULL);
  assert.equal(ok.status, 200);
  assert.equal(company.typeOther, undefined, 'cleared when another type is chosen');
  assert.equal(company.pinCode, '411001');
  assert.equal(company.address, '12 MG Road');
});

test('the document must be a real PDF, JPG or PNG and have a type', async () => {
  assert.equal((await upload('gst.pdf', Buffer.from('not a pdf'))).status, 400);
  assert.equal((await upload('gst.exe', PDF)).status, 400);
  assert.equal((await upload('gst.pdf', PDF, 'Nonsense')).status, 400);
  assert.equal(docs.length, 0);
});

test('super admin edits company details with the same checks', async () => {
  const admin = User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Admin', email: 'a@t.in', role: 'superadmin', status: 'active', isOwner: true });
  user = admin;
  const patch = (body) => request(app).patch(`/api/admin/companies/${company._id}`).set('Authorization', `Bearer ${signToken(admin)}`).send(body);
  assert.equal((await patch({ pinCode: '12' })).status, 400);
  assert.equal((await patch({ name: '' })).status, 400);
  const ok = await patch({ name: 'Acme Pvt Ltd', city: 'Pune', pinCode: '411001', type: 'other', typeOther: 'Agency' });
  assert.equal(ok.status, 200);
  assert.equal(company.name, 'Acme Pvt Ltd');
  assert.equal(company.typeOther, 'Agency');
});
