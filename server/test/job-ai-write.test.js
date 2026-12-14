// AI writing on the post-a-job form. Runs without MongoDB or the Claude API: the SDK talks to a small local server.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.ANTHROPIC_API_KEY = 'test-key';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const M = require('../src/models');

const people = {
  employer: new M.User({ name: 'Emp', email: 'emp@example.test', role: 'employer', password: 'x' }),
  admin: new M.User({ name: 'Admin', email: 'admin@example.test', role: 'superadmin', password: 'x' }),
  candidate: new M.User({ name: 'Cand', email: 'cand@example.test', role: 'candidate', password: 'x' })
};
const chain = (get) => { const c = { populate: () => c, then: (a, b) => Promise.resolve().then(get).then(a, b) }; return c; };
M.User.findById = (id) => chain(() => Object.values(people).find((u) => String(u._id) === String(id)) || null);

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
