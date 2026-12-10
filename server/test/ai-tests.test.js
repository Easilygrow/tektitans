// Skill tests written by AI. Runs without MongoDB or the Claude API: the models keep their rows in memory,
// and the SDK talks to a small local server that answers like the API.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.ANTHROPIC_API_KEY = 'test-key';
process.env.AI_TESTS_PER_DAY = '4';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const M = require('../src/models');

// ---------- models in memory ----------
const val = (v) => (v instanceof Date ? v.getTime() : v === undefined || v === null ? null : typeof v === 'object' ? String(v) : v);
const OPS = { $ne: (a, b) => val(a) !== val(b), $in: (a, b) => b.some((x) => val(x) === val(a)), $gt: (a, b) => val(a) > val(b), $lt: (a, b) => val(a) < val(b) };
const isOps = (c) => c && typeof c === 'object' && Object.keys(c).length > 0 && Object.keys(c).every((k) => k.startsWith('$'));
const hit = (row, q) => Object.entries(q).every(([k, c]) => {
  if (k === '$or') return c.some((x) => hit(row, x));
  if (c && c.$regex) return new RegExp(c.$regex, c.$options).test(row[k]);
  return isOps(c) ? Object.entries(c).every(([op, b]) => OPS[op](row[k], b)) : val(row[k]) === val(c);
});
const chain = (get) => {
  const c = { sort: () => c, limit: () => c, select: () => c, lean: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(get).then(a, b) };
  return c;
};
function inMemory(Model) {
  const rows = [];
  const add = (d) => { const row = new Model(d).toObject(); row.createdAt = row.updatedAt = new Date(); row.save = async () => row; rows.push(row); return row; };
  const change = (row, u) => Object.assign(row, u.$set || u, { updatedAt: new Date() });
  Object.assign(Model, {
    find: (q = {}) => chain(() => rows.filter((r) => hit(r, q)).reverse()),
    findOne: (q) => chain(() => rows.filter((r) => hit(r, q)).at(-1) || null),
    findById: (id) => chain(() => rows.find((r) => String(r._id) === String(id)) || null),
    exists: async (q) => rows.some((r) => hit(r, q)),
    countDocuments: async (q) => rows.filter((r) => hit(r, q)).length,
    create: async (d) => add(d),
    insertMany: async (l) => l.map(add),
    aggregate: async () => [],
    findOneAndUpdate: async (q, u) => { const r = rows.find((x) => hit(x, q)); if (!r) return null; const old = { ...r }; change(r, u); return old; },
    updateOne: async (q, u, o = {}) => { const r = rows.find((x) => hit(x, q)); if (r) change(r, u); else if (o.upsert) add({ ...q, ...u }); },
    updateMany: async (q, u) => { rows.filter((x) => hit(x, q)).forEach((r) => change(r, u)); }
  });
  return rows;
}
const tests = inMemory(M.AiTest);
const questions = inMemory(M.AiQuestion);
const catalog = inMemory(M.AiCatalog);
const attempts = inMemory(M.TestAttempt);
inMemory(M.Question);
const bank = [];
M.Question.aggregate = async (p) => (p.some((s) => s.$sample) ? bank : []);
const user = new M.User({ name: 'Asha', email: 'ai@example.test', role: 'candidate', password: 'x' });
user.save = async () => user;
M.User.findById = () => chain(() => user);

// ---------- the API ----------
let mode = 'ok';
const asked = [];
const draft = (i) => ({ topic: 'OOP', difficulty: 'easy', text: `Question ${asked.length}-${i}?`, options: ['right', `a${i}`, `b${i}`, `c${i}`], correctIndex: 0, explanation: 'Because.' });
const api = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    const r = JSON.parse(body);
    asked.push(r);
    const send = (status, o) => { res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false' }); res.end(JSON.stringify(o)); };
    if (mode === 'down') return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'no credit' } });
    if (mode === 'nokey') return send(401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } });
    const shape = Object.keys(r.output_config.format.schema.properties)[0];
    const n = (r.messages[0].content.match(/^Question \d+:/gm) || []).length;
    const out = {
      subjects: { subjects: [{ name: 'Java', topics: ['OOP', 'Collections'] }, { name: 'SQL', topics: ['Joins'] }] },
      // Suggestions: one matches a listed topic in other letter case, one is repeated.
      topics: { topics: [{ topic: 'collections', reason: 'You asked about lists.' }, { topic: 'Java Streams API', reason: 'Streams use lambdas.' }, { topic: 'Java Streams API', reason: 'Again.' }] },
      questions: { questions: Array.from({ length: 26 }, (_, i) => draft(i)) },
      // The checker disagrees with the marked answer of the first question.
      answers: { answers: Array.from({ length: n }, (_, i) => ({ question: i + 1, option: i === 0 ? 3 : 1 })) }
    }[shape];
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

const get = (url) => request(app).get(url).set('Authorization', `Bearer ${token}`);
const start = (body) => request(app).post('/api/tests/start').set('Authorization', `Bearer ${token}`).send(body);
async function startAndWait(body) {
  for (let i = 0; i < 100; i++) {
    const r = await start(body);
    if (r.status !== 202) return r;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error('never ready');
}
const submit = (a, answers) => request(app).post(`/api/tests/${a._id}/submit`).set('Authorization', `Bearer ${token}`).send({ answers });

test('subjects and topics come from AI, and are asked for only once', async () => {
  const r = await get('/api/tests');
  assert.deepEqual(r.body.items.map((i) => i.skill), ['Java', 'SQL']);
  const t = await get('/api/tests/topics?skill=java');
  assert.equal(t.body.items.length, 1 + 2 * 3); // the full test, then two topics at three levels
  assert.equal(asked.length, 1);
  assert.equal(catalog.length, 1);
});

test('a full test: AI writes it, disputed questions are dropped, and it is graded', async () => {
  asked.length = 0;
  const first = await start({ skill: 'Java' });
  assert.equal(first.status, 202);
  assert.equal(attempts.length, 0, 'the countdown has not started');
  const r = await startAndWait({ skill: 'Java' });
  assert.equal(r.status, 201);
  const a = r.body.attempt;
  assert.equal(a.questions.length, 20);
  assert.equal(asked.length, 2, 'one request writes, one checks');
  assert.ok(!asked[1].messages[0].content.includes('Because.'), 'the checker does not see the answers');
  assert.ok(!a.questions.some((q) => /-0\?$/.test(q.text)), 'the disputed question is gone');
  assert.ok(!a.questions.some((q) => 'correctIndex' in q || 'explanation' in q), 'answers are not sent to the candidate');

  const again = await start({ skill: 'java' });
  assert.equal(again.body.resumed, true);
  assert.equal(again.body.attempt.questions.length, 20);

  const done = await submit(a, a.questions.map((q) => q.options.indexOf('right')));
  assert.equal(done.body.score, 100);
  assert.equal(user.skillScores[0].skill, 'Java');
  const result = await get(`/api/tests/attempts/${a._id}`);
  assert.equal(result.body.review.length, 20);
  assert.equal(result.body.review[0].explanation, 'Because.');
});

test('a topic test keeps its topic and level, and AI is told what was asked before', async () => {
  asked.length = 0;
  assert.equal((await start({ skill: 'Java', topic: 'Collections', level: 'hard' })).status, 202);
  const r = await startAndWait({ skill: 'Java', topic: 'Collections', level: 'hard' });
  assert.equal(r.status, 201);
  assert.ok(r.body.attempt.questions.every((q) => q.topic === 'Collections' && q.difficulty === 'hard'));
  assert.match(asked[0].messages[0].content, /Already used/);
  await submit(r.body.attempt, []);
});

test('Practise with AI: the candidate says what they want, AI suggests topics', async () => {
  asked.length = 0;
  const suggest = (body) => request(app).post('/api/tests/suggest-topics').set('Authorization', `Bearer ${token}`).send(body);
  assert.equal((await suggest({ skill: 'Java', goal: 'x' })).status, 400);
  assert.equal((await suggest({ skill: 'Cooking', goal: 'knife skills' })).status, 404);
  assert.equal(asked.length, 0);
  const r = await suggest({ skill: 'java', goal: 'I get confused with lambdas and lists' });
  assert.equal(r.status, 200);
  assert.equal(r.body.skill, 'Java');
  assert.deepEqual(r.body.topics.map((t) => t.topic), ['Collections', 'Java Streams API']);
  assert.match(asked[0].messages[0].content, /"""\nI get confused with lambdas and lists\n"""/, 'the goal goes in as quoted text');
});

test('a topic picked through Practise with AI is written by AI and shows on the topics page', async () => {
  asked.length = 0;
  const r = await startAndWait({ skill: 'Java', topic: '  Java   Streams API ', level: 'medium' });
  assert.equal(r.status, 201);
  assert.equal(r.body.attempt.topic, 'Java Streams API');
  assert.match(asked[0].messages[0].content, /Focus on this topic: Java Streams API/);
  await submit(r.body.attempt, []);
  const t = await get('/api/tests/topics?skill=Java');
  assert.equal(t.body.ai, true);
  const own = t.body.items.find((i) => i.topic === 'Java Streams API');
  assert.ok(own && own.own && own.level === 'medium' && own.status === 'completed');
});

test('when AI fails the question bank is used, or the candidate is told', async () => {
  mode = 'down';
  const none = await startAndWait({ skill: 'SQL' });
  assert.equal(none.status, 503);
  assert.match(none.body.error, /could not prepare/);
  assert.equal(tests.at(-1).status, 'reported');
  mode = 'ok';
});

test('the daily limit stops new AI tests', async () => {
  const r = await startAndWait({ skill: 'SQL' });
  assert.equal(r.status, 429);
});

test('without an API key the question bank is used straight away', async () => {
  mode = 'nokey';
  tests.length = 0;
  for (let i = 0; i < 6; i++) bank.push({ _id: new M.Question()._id, skill: 'SQL', topic: 'Joins', difficulty: 'easy', text: `Bank ${i}`, options: ['a', 'b'], correctIndex: 0 });
  const r = await startAndWait({ skill: 'SQL' });
  assert.equal(r.status, 201);
  assert.match(r.body.attempt.questions[0].text, /^Bank/);
  assert.equal(tests[0].free, true);
  assert.ok(questions.length > 0);
});
