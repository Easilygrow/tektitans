// AI writing on the post-a-job form. Runs without MongoDB or the Claude API: the SDK talks to a small local server.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.ANTHROPIC_API_KEY = 'test-key';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const M = require('../src/models');

const DAY = 86400000;
const oid = () => new (require('mongoose').Types.ObjectId)();
const company = (sub) => ({ _id: oid(), status: 'active', subscription: { startedAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 30 * DAY), ...sub } });
const user = (role, comp) => ({ _id: oid(), name: role, role, status: 'active', company: comp });
const people = {
  employer: user('employer', company({ plan: 'promo', price: 0 })),
  half: user('employer', company({ plan: 'half', price: 499 })),
  year: user('employer', company({ plan: 'year', price: 999 })),
  trial: user('employer', company({ plan: 'trial', price: 0 })),
  admin: user('superadmin'),
  candidate: user('candidate')
};
const chain = (get) => { const c = { populate: () => c, select: () => c, lean: () => c, then: (a, b) => Promise.resolve().then(get).then(a, b) }; return c; };
M.User.findById = (id) => chain(() => Object.values(people).find((u) => String(u._id) === String(id)) || null);
M.Company.findById = () => chain(() => ({ status: 'active' }));
// Jobs that used AI writing, per company.
const aiJobs = [];
const match = (j, q) => String(j.company) === String(q.company) && j.aiWrittenAt >= q.aiWrittenAt.$gte && (!q._id || String(j._id) === String(q._id));
M.Job.countDocuments = async (q) => aiJobs.filter((j) => match(j, q)).length;
M.Job.exists = async (q) => (aiJobs.some((j) => match(j, q)) ? { _id: q._id } : null);

const asked = [];
const api = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    const r = JSON.parse(body);
    asked.push(r);
    const keys = Object.keys(r.output_config.format.schema.properties);
    const out = keys.includes('items') ? { items: ['- Build REST APIs', '2. Write SQL queries', 'Review code'] } : { text: 'You will build our backend.' };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: r.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }], usage: { input_tokens: 1, output_tokens: 1 } }));
  });
});

let app; const tokens = {};
before(async () => {
  await new Promise((done) => api.listen(0, '127.0.0.1', done));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${api.address().port}`;
  app = require('../src/app').createApp();
  const { signToken } = require('../src/middleware/auth');
  for (const [k, u] of Object.entries(people)) tokens[k] = signToken(u);
});
after(() => api.close());
const gen = (who, body) => request(app).post('/api/job-ai/generate').set('Authorization', `Bearer ${tokens[who]}`).send(body);
const JOB = { title: 'Java Developer', skills: ['Java', 'Spring Boot'], eligibility: 'B.Tech / BCA / MCA', experienceMin: 0, experienceMax: 2, location: 'Pune', ctcMin: 350000, ctcMax: 500000 };

test('writes a description from the details above it', async () => {
  const r = await gen('employer', { field: 'description', job: JOB });
  assert.equal(r.status, 200);
  assert.equal(r.body.text, 'You will build our backend.');
  const prompt = asked.at(-1).messages[0].content;
  for (const s of ['Java Developer', 'Java, Spring Boot', 'B.Tech / BCA / MCA', '0–2 years', '3.5–5 LPA']) assert.ok(prompt.includes(s), s);
});

test('list fields come back one item per line, without bullets or numbers', async () => {
  const r = await gen('admin', { field: 'responsibilities', job: { ...JOB, description: 'Backend role' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.text, 'Build REST APIs\nWrite SQL queries\nReview code');
  assert.ok(asked.at(-1).messages[0].content.includes('Description: Backend role'));
});

test('needs a job title and a known field; candidates cannot use it', async () => {
  const n = asked.length;
  assert.equal((await gen('employer', { field: 'description', job: { skills: ['Java'] } })).status, 400);
  assert.equal((await gen('employer', { field: 'salary', job: JOB })).status, 400);
  assert.equal((await gen('candidate', { field: 'perks', job: JOB })).status, 403);
  assert.equal(asked.length, n, 'no AI call');
});

test('free trial is locked; 6 months allows 5 AI job posts and 1 year 15; promo 5 (then a paid plan); super admin unlimited', async () => {
  const n = asked.length;
  const trial = await gen('trial', { field: 'description', job: JOB });
  assert.equal(trial.status, 403);
  assert.equal(trial.body.details.needsUpgrade, true);
  assert.equal(asked.length, n, 'no AI call when locked');
  const access = (who, q = '') => request(app).get(`/api/job-ai/access${q}`).set('Authorization', `Bearer ${tokens[who]}`).then((r) => r.body);
  assert.deepEqual(await access('trial'), { allowed: false, limit: 0, used: 0, reason: 'plan' });
  assert.deepEqual(await access('employer'), { allowed: true, limit: 5, used: 0, promo: true });
  assert.deepEqual(await access('admin'), { allowed: true, limit: null, used: 0 }, 'super admin has no plan limit');
  assert.deepEqual(await access('year'), { allowed: true, limit: 15, used: 0 });

  const half = people.half.company;
  for (let i = 0; i < 4; i++) aiJobs.push({ _id: oid(), company: half._id, aiWrittenAt: new Date() });
  aiJobs.push({ _id: oid(), company: half._id, aiWrittenAt: new Date(Date.now() - 2 * DAY) }); // before this plan: not counted
  assert.deepEqual(await access('half'), { allowed: true, limit: 5, used: 4 });
  const fifth = { _id: oid(), company: half._id, aiWrittenAt: new Date() };
  aiJobs.push(fifth);
  const full = await gen('half', { field: 'perks', job: JOB });
  assert.equal(full.status, 403);
  assert.match(full.body.error, /5 job posts/);
  // Promo plan: 5 AI job posts, then the company must choose a paid plan.
  const promoCo = people.employer.company;
  for (let i = 0; i < 5; i++) aiJobs.push({ _id: oid(), company: promoCo._id, aiWrittenAt: new Date() });
  const promoFull = await gen('employer', { field: 'perks', job: JOB });
  assert.equal(promoFull.status, 403);
  assert.match(promoFull.body.error, /promo plan .*5 job posts.*paid plan/);
  // A job that already used AI can use it again.
  assert.equal((await gen('half', { field: 'perks', job: JOB, jobId: String(fifth._id) })).status, 200);
});
