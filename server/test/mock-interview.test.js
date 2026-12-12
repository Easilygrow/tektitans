// AI mock interview. Runs without MongoDB or the Claude API: the models keep their rows in memory,
// and the SDK talks to a small local server that answers like the API.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.ANTHROPIC_API_KEY = 'test-key';
process.env.ANTHROPIC_MODEL = 'claude-sonnet-5-5'; // the interview must still use Haiku 5.5
process.env.MOCK_INTERVIEWS_PER_DAY = '4';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const M = require('../src/models');

const val = (v) => (v instanceof Date ? v.getTime() : v === undefined || v === null ? null : typeof v === 'object' ? String(v) : v);
const OPS = { $ne: (a, b) => val(a) !== val(b), $in: (a, b) => b.some((x) => val(x) === val(a)), $gt: (a, b) => val(a) > val(b), $lt: (a, b) => val(a) < val(b) };
const isOps = (c) => c && typeof c === 'object' && !(c instanceof Date) && Object.keys(c).length > 0 && Object.keys(c).every((k) => k.startsWith('$'));
const hit = (row, q) => Object.entries(q).every(([k, c]) => {
  if (k === '$or') return c.some((x) => hit(row, x));
  return isOps(c) ? Object.entries(c).every(([op, b]) => OPS[op](row[k], b)) : val(row[k]) === val(c);
});
const chain = (get) => {
  const c = { sort: () => c, limit: () => c, select: () => c, lean: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(get).then(a, b) };
  return c;
};
function inMemory(Model) {
  const rows = [];
  const add = (d) => { const row = new Model(d).toObject(); row.createdAt = row.updatedAt = new Date(); rows.push(row); return row; };
  const change = (row, u) => Object.assign(row, u.$set || u, { updatedAt: new Date() });
  Object.assign(Model, {
    find: (q = {}) => chain(() => rows.filter((r) => hit(r, q)).reverse()),
    findOne: (q) => chain(() => rows.filter((r) => hit(r, q)).at(-1) || null),
    findById: (id) => chain(() => rows.find((r) => String(r._id) === String(id)) || null),
    countDocuments: async (q) => rows.filter((r) => hit(r, q)).length,
    create: async (d) => add(d),
    findOneAndUpdate: async (q, u) => { const r = rows.find((x) => hit(x, q)); if (!r) return null; const old = { ...r }; change(r, u); return old; },
    updateOne: async (q, u) => { const r = rows.find((x) => hit(x, q)); if (r) change(r, u); }
  });
  return rows;
}
const interviews = inMemory(M.MockInterview);
const catalog = inMemory(M.AiCatalog);
catalog.push({ _id: 'skill-tests', subjects: [{ name: 'SQL', topics: ['Joins'] }], refreshedAt: new Date() });
const user = new M.User({ name: 'Asha', email: 'iv@example.test', role: 'candidate', password: 'x', skills: ['Java'] });
M.User.findById = () => chain(() => user);

let mode = 'ok';
const asked = [];
const api = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    const r = JSON.parse(body);
    asked.push(r);
    const send = (status, o) => { res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false' }); res.end(JSON.stringify(o)); };
    if (mode === 'down') return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'no credit' } });
    const shape = Object.keys(r.output_config.format.schema.properties)[0];
    const out = shape === 'questions'
      ? { questions: Array.from({ length: 5 }, (_, i) => ({ topic: `T${i}`, text: `Explain thing ${i}?` })) }
      : { summary: 'Good start.', answers: Array.from({ length: 5 }, (_, i) => ({ question: i + 1, score: 8, feedback: 'Fine.', strengths: 'Clear.', improve: 'Add an example.', sampleAnswer: 'A model answer.' })) };
    return send(200, { id: 'm', type: 'message', role: 'assistant', model: r.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }], usage: { input_tokens: 1, output_tokens: 1 } });
  });
});

let app; let token;
before(async () => {
  await new Promise((done) => api.listen(0, '127.0.0.1', done));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${api.address().port}`;
  app = require('../src/app').createApp();
  token = require('../src/middleware/auth').signToken(user);
});
after(() => api.close());
const call = (method, url, body) => request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);

test('subjects are the candidate skills, then the skill test subjects', async () => {
  const r = await call('get', '/api/interviews');
  assert.deepEqual(r.body.subjects, { general: ['Communication'], own: ['Java'], others: ['SQL'] });
  assert.deepEqual(r.body.items, []);
});

test('an interview: AI (Haiku 5.5) asks, the candidate answers, AI marks it', async () => {
  asked.length = 0;
  assert.equal((await call('post', '/api/interviews', { skill: 'Cooking', level: 'easy' })).status, 400, 'only listed subjects');
  const hr = await call('post', '/api/interviews', { skill: 'communication', level: 'easy' });
  assert.equal(hr.body.interview.skill, 'Communication', 'the default HR round is always allowed');
  assert.match(asked.at(-1).system, /HR interviewer/);
  await call('delete', `/api/interviews/${hr.body.interview._id}`);
  const r = await call('post', '/api/interviews', { skill: 'java', level: 'medium' });
  assert.equal(r.status, 201);
  const iv = r.body.interview;
  assert.equal(iv.skill, 'Java');
  assert.equal(iv.questions.length, 5);
  assert.equal(asked[0].model, 'claude-haiku-5-5');
  assert.equal((await call('post', '/api/interviews', { skill: 'SQL', level: 'easy' })).status, 409, 'one open interview at a time');

  assert.equal((await call('put', `/api/interviews/${iv._id}/answers`, { answers: ['draft'] })).status, 200);
  assert.equal((await call('get', `/api/interviews/${iv._id}`)).body.interview.questions[0].answer, 'draft');
  assert.equal((await call('post', `/api/interviews/${iv._id}/submit`, { answers: [] })).status, 400, 'needs one answer');

  mode = 'down';
  assert.equal((await call('post', `/api/interviews/${iv._id}/submit`, { answers: ['a'] })).status, 502);
  assert.equal(interviews[1].status, 'in_progress', 'a failed review can be tried again');
  mode = 'ok';

  const done = await call('post', `/api/interviews/${iv._id}/submit`, { answers: ['a', 'b', '', 'd', 'e'] });
  assert.equal(done.status, 200);
  assert.equal(asked.at(-1).model, 'claude-haiku-5-5');
  assert.ok(asked.at(-1).messages[0].content.includes('(no answer)'));
  assert.equal(done.body.interview.questions[2].score, 0, 'no answer scores 0');
  assert.equal(done.body.interview.score, 64); // 4 x 8 of 50
  assert.equal(done.body.interview.summary, 'Good start.');
  assert.equal((await call('post', `/api/interviews/${iv._id}/submit`, { answers: ['a'] })).status, 400);
});

test('discarded interviews still count towards the daily limit', async () => {
  const r = await call('post', '/api/interviews', { skill: 'SQL', level: 'hard' });
  assert.equal((await call('delete', `/api/interviews/${r.body.interview._id}`)).status, 200);
  assert.equal((await call('get', '/api/interviews')).body.items.length, 1);
  const r3 = await call('post', '/api/interviews', { skill: 'SQL', level: 'easy' });
  assert.equal(r3.status, 201);
  await call('delete', `/api/interviews/${r3.body.interview._id}`);
  assert.equal((await call('post', '/api/interviews', { skill: 'SQL', level: 'easy' })).status, 429);
});
