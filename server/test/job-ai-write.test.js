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
M.Company.findById = (id) => chain(() => ({ status: 'active', ...(Object.values(people).find((u) => u.company && String(u.company._id) === String(id))?.company || {}) }));
// Jobs posted, per company.
const aiJobs = [];
const match = (j, q) => String(j.company) === String(q.company) && (!q.createdAt || j.createdAt >= q.createdAt.$gte) && (!q._id || String(j._id) === String(q._id));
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

test('AI writing works on every job post the plan allows (trial/promo 1, 6 months 3, 1 year 10); super admin always', async () => {
  const access = (who, q = '') => request(app).get(`/api/job-ai/access${q}`).set('Authorization', `Bearer ${tokens[who]}`).then((r) => r.body);
  assert.deepEqual(await access('trial'), { allowed: true, limit: 1, used: 0 });
  assert.deepEqual(await access('employer'), { allowed: true, limit: 1, used: 0 }, 'promo plan: 1 job post');
  assert.deepEqual(await access('admin'), { allowed: true, limit: null, used: 0 }, 'super admin has no plan limit');
  assert.deepEqual(await access('year'), { allowed: true, limit: 10, used: 0 });

  const half = people.half.company;
  for (let i = 0; i < 2; i++) aiJobs.push({ _id: oid(), company: half._id, createdAt: new Date() });
  aiJobs.push({ _id: oid(), company: half._id, createdAt: new Date(Date.now() - 2 * DAY) }); // before this plan: not counted
  assert.deepEqual(await access('half'), { allowed: true, limit: 3, used: 2 });
  const third = { _id: oid(), company: half._id, createdAt: new Date() };
  aiJobs.push(third);
  const n = asked.length;
  const full = await gen('half', { field: 'perks', job: JOB });
  assert.equal(full.status, 403);
  assert.equal(full.body.details.needsUpgrade, true);
  assert.match(full.body.error, /All 3 job posts .*Buy more job posts/);
  assert.equal(asked.length, n, 'no AI call when all posts are used');
  // A job already posted can use AI again (editing).
  assert.equal((await gen('half', { field: 'perks', job: JOB, jobId: String(third._id) })).status, 200);

  people.ended = user('employer', company({ plan: 'half', price: 499, endsAt: new Date(Date.now() - DAY) }));
  tokens.ended = require('../src/middleware/auth').signToken(people.ended);
  assert.deepEqual(await access('ended'), { allowed: false, limit: 0, used: 0, reason: 'plan' });
});
