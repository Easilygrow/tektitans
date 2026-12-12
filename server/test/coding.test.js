// Coding practice. Runs without MongoDB or the Claude API: the models keep their rows in memory,
// and the SDK talks to a small local server that answers like the API.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.ANTHROPIC_API_KEY = 'test-key';
process.env.CODING_PER_DAY = '3';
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
    updateOne: async (q, u) => { const r = rows.find((x) => hit(x, q)); if (!r) return; for (const [k, v] of Object.entries(u.$set || u)) { const [a, b] = k.split('.'); if (b) r[a] = { ...(r[a] || {}), [b]: v }; else r[a] = v; } for (const [k, v] of Object.entries(u.$inc || {})) r[k] = (r[k] || 0) + v; r.updatedAt = new Date(); }
  });
  return rows;
}
const attempts = inMemory(M.CodingAttempt);
const catalog = inMemory(M.AiCatalog);
catalog.push({ _id: 'skill-tests', subjects: [{ name: 'SQL', topics: ['Joins'] }], refreshedAt: new Date() });
const user = new M.User({ name: 'Asha', email: 'iv@example.test', role: 'candidate', password: 'x', skills: ['Java'] });
M.User.findById = () => chain(() => user);


let reply;
const PROBLEM = {
  title: 'Sum of evens', topic: 'Arrays', statement: 'Return the sum of the even numbers in `nums`.', functionName: 'sum_evens',
  params: [{ name: 'nums', type: 'integer[]', description: 'The numbers' }], returnType: 'integer', returnDescription: 'The sum',
  constraints: ['0 <= nums.length <= 10^5'], compare: 'exact',
  examples: [{ args: '[[1,2,3,4]]', explanation: '2 + 4 = 6' }, { args: '[[]]', explanation: 'Nothing to add' }],
  tests: [{ args: '[[2]]' }, { args: '[[1,3]]' }, { args: '[[-2,-4]]' }, { args: '[["boom"]]' }, { args: '[[1],[2]]' }, { args: 'not json' }],
  solutionJs: 'function sum_evens(nums) { if (nums[0] === "boom") throw new Error("bad"); return nums.filter((n) => n % 2 === 0).reduce((a, b) => a + b, 0); }'
};
const api = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply) }], usage: { input_tokens: 1, output_tokens: 1 } }));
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

test('a problem: expected outputs come from running the reference solution; broken tests are dropped', async () => {
  reply = { ...PROBLEM };
  assert.equal((await call('post', '/api/coding', { level: 'expert' })).status, 400);
  const r = await call('post', '/api/coding', { level: 'easy', language: 'python' });
  assert.equal(r.status, 201);
  const a = r.body.attempt;
  assert.equal(a.skill, 'Python', 'no skill to choose: stored as the language');
  assert.equal(a.language, 'python');
  assert.deepEqual(a.problem.tests.map((t) => t.expected), [6, 0, 2, 0, -6], 'boom, wrong arg count and bad JSON dropped');
  assert.deepEqual(a.problem.examples.map((e) => e.expected), [6, 0]);
  assert.ok(a.starters.python.startsWith('def sum_evens(nums):'));
  assert.ok(a.starters.javascript.includes('function sum_evens(nums)'));
});

test('no skill list: problems are general, by language and level', async () => {
  const list = await call('get', '/api/coding');
  assert.equal(list.body.subjects, undefined);
});

test('save code, submit results, best score; daily limit', async () => {
  const id = attempts[0]._id;
  assert.equal((await call('put', `/api/coding/${id}/code`, { language: 'javascript', code: 'x' })).status, 200);
  assert.equal(attempts[0].code.javascript, 'x');
  assert.equal((await call('post', `/api/coding/${id}/submit`, { language: 'javascript', code: 'x', results: [true] })).status, 400, 'every test must be run');
  const s1 = await call('post', `/api/coding/${id}/submit`, { language: 'javascript', code: 'x', results: [true, true, false, true, true] });
  assert.equal(s1.body.score, 80);
  const s2 = await call('post', `/api/coding/${id}/submit`, { language: 'javascript', code: 'x', results: [true, false, false, false, false] });
  assert.equal(s2.body.attempt.bestScore, 80);
  assert.equal(s2.body.attempt.lastScore, 20);
  assert.equal(s2.body.attempt.submissions, 2);
  const s3 = await call('post', `/api/coding/${id}/submit`, { language: 'javascript', code: 'x', results: [true, true, true, true, true] });
  assert.equal(s3.body.attempt.solved, true);
  const list = await call('get', '/api/coding');
  assert.equal(list.body.items[0].title, 'Sum of evens');
  reply = { ...PROBLEM };
  assert.equal((await call('post', '/api/coding', { level: 'medium' })).status, 201);
  assert.equal((await call('delete', `/api/coding/${id}`)).status, 200);
  assert.equal((await call('post', '/api/coding', { level: 'medium' })).status, 201);
  assert.equal((await call('post', '/api/coding', { level: 'hard' })).status, 429);
});

test('SQL track: expected results come from running the reference query on every dataset', async () => {
  const tables = [{ name: 'employees', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'name', type: 'TEXT' }, { name: 'dept', type: 'TEXT' }, { name: 'salary', type: 'INTEGER' }] }];
  reply = {
    title: 'Top earners', topic: 'GROUP BY', statement: 'Return `dept` and the highest `salary`, sorted by `dept`.', tables, orderMatters: true, explanation: 'IT has 90000.',
    datasets: [
      { rows: JSON.stringify({ employees: [[1, 'Asha', 'IT', 90000], [2, 'Ravi', 'HR', 40000], [3, 'Meena', 'IT', 70000]] }) },
      { rows: JSON.stringify({ employees: [[1, 'A', 'X', 1], [2, 'B', 'X', null]] }) },
      { rows: JSON.stringify({ employees: [] }) },
      { rows: 'not json' }
    ],
    solutionSql: 'SELECT dept, MAX(salary) AS top_salary FROM employees GROUP BY dept ORDER BY dept'
  };
  // The daily limit was reached in the test above.
  attempts.forEach((r) => { r.createdAt = new Date(Date.now() - 2 * 86400000); });
  const r = await call('post', '/api/coding', { level: 'medium', language: 'sql' });
  assert.equal(r.status, 201);
  const a = r.body.attempt;
  assert.equal(a.track, 'sql');
  assert.equal(a.problem.compare, 'ordered');
  assert.deepEqual(a.problem.tests[0].expected, { columns: ['dept', 'top_salary'], rows: [['HR', 40000], ['IT', 90000]] });
  assert.deepEqual(a.problem.tests[2].expected.rows, [], 'an empty table gives no rows');
  assert.equal(a.problem.tests.length, 3, 'unreadable dataset dropped');
  assert.equal(a.problem.solutionSql, undefined, 'the reference query is not sent to the browser');
  assert.ok(a.starters.sql.includes('SELECT'));
  assert.equal((await call('put', `/api/coding/${a._id}/code`, { language: 'python', code: 'x' })).status, 400, 'a SQL problem takes SQL');
  assert.equal((await call('put', `/api/coding/${a._id}/code`, { language: 'sql', code: 'SELECT 1' })).status, 200);
  const s = await call('post', `/api/coding/${a._id}/submit`, { language: 'sql', code: 'SELECT 1', results: [true, true, true] });
  assert.equal(s.body.attempt.solved, true);
});
