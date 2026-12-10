// "Contact us" form. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.CONTACT_TO = 'team@example.test';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const mail = require('../src/utils/mail');
const sent = [];
let mailDown = false;
mail.sendMail = async (m) => { if (mailDown) throw new Error('smtp down'); sent.push(m); return {}; };
const { createApp } = require('../src/app');
const app = createApp();

const good = { name: 'Asha Rao', email: 'asha@acme.test', phone: '98100 00000', company: 'Acme', topic: 'company', message: 'We want to hire 5 Java freshers.' };
beforeEach(() => { sent.length = 0; mailDown = false; });

test('sends the message to the team with Reply-To set to the sender', async () => {
  const r = await request(app).post('/api/contact').send(good);
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'team@example.test');
  assert.match(sent[0].replyTo, /asha@acme\.test/);
  assert.match(sent[0].subject, /Hiring \/ company: Asha Rao \(Acme\)/);
  assert.match(sent[0].text, /Phone: 98100 00000/);
  assert.match(sent[0].text, /hire 5 Java freshers/);
});

test('rejects a bad email or a too-short message', async () => {
  assert.equal((await request(app).post('/api/contact').send({ ...good, email: 'nope' })).status, 400);
  assert.equal((await request(app).post('/api/contact').send({ ...good, message: 'hi' })).status, 400);
  assert.equal((await request(app).post('/api/contact').send({ ...good, name: ' ' })).status, 400);
  assert.equal(sent.length, 0);
});

test('header injection in name is flattened, unknown topic becomes Other', async () => {
  const r = await request(app).post('/api/contact').send({ ...good, name: 'Eve\r\nBcc: x@y.test', topic: 'hack' });
  assert.equal(r.status, 200);
  assert.doesNotMatch(sent[0].subject, /[\r\n]/);
  assert.match(sent[0].subject, /^\[Contact\] Other:/);
});

test('honeypot: bots get OK and nothing is sent', async () => {
  const r = await request(app).post('/api/contact').send({ ...good, website: 'http://spam.test' });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 0);
});

test('mail failure gives a clear 503 with the email address', async () => {
  mailDown = true;
  const r = await request(app).post('/api/contact').send(good);
  assert.equal(r.status, 503);
  assert.match(r.body.error, /team@example\.test/);
});
