// AI Resume Builder + ATS Checker. Runs without MongoDB or the Claude API: the models keep their rows in memory,
// and the SDK talks to a small local server that answers like the API.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.ANTHROPIC_API_KEY = 'test-key';
process.env.RESUME_AI_PER_DAY = '5';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const M = require('../src/models');

const val = (v) => (v instanceof Date ? v.getTime() : v === undefined || v === null ? null : typeof v === 'object' ? String(v) : v);
const OPS = { $ne: (a, b) => val(a) !== val(b), $in: (a, b) => b.some((x) => val(x) === val(a)), $gt: (a, b) => val(a) > val(b), $lt: (a, b) => val(a) < val(b) };
const isOps = (c) => c && typeof c === 'object' && !(c instanceof Date) && Object.keys(c).length > 0 && Object.keys(c).every((k) => k.startsWith('$'));
const hit = (row, q) => Object.entries(q).every(([k, c]) => (isOps(c) ? Object.entries(c).every(([op, b]) => OPS[op](row[k], b)) : val(row[k]) === val(c)));
const chain = (get) => {
  const c = { sort: () => c, limit: () => c, select: () => c, lean: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(get).then(a, b) };
  return c;
};
function inMemory(Model) {
  const rows = [];
  const doc = (row) => (row ? Object.assign(Object.create({ toObject() { return { ...row }; } }), row) : null);
  Object.assign(Model, {
    find: (q = {}) => chain(() => rows.filter((r) => hit(r, q)).reverse()),
    findOne: (q) => chain(() => doc(rows.filter((r) => hit(r, q)).at(-1))),
    countDocuments: async (q) => rows.filter((r) => hit(r, q)).length,
    create: async (d) => { const row = new Model(d).toObject(); row.resume = d.resume; row.ats = d.ats; row.createdAt = row.updatedAt = new Date(); rows.push(row); return row; },
    updateOne: async (q, u) => { const r = rows.find((x) => hit(x, q)); if (r) Object.assign(r, u.$set || u, { updatedAt: new Date() }); }
  });
  return rows;
}
const reviews = inMemory(M.ResumeReview);
const files = inMemory(M.ResumeFile);
const jobs = inMemory(M.Job);
const downloads = inMemory(M.ResumeDownload);

const DAY = 86400000;
const plan = (p) => ({ ...p, startedAt: new Date(), endsAt: new Date(Date.now() + 30 * DAY) });
const people = {
  promo: new M.User({ name: 'Asha', email: 'promo@example.test', role: 'candidate', password: 'x', skills: ['React'], degree: 'B.Tech', subscription: plan({ plan: 'promo', name: '1 month free (promo)', price: 0, payment: 'free' }) }),
  paid: new M.User({ name: 'Ravi', email: 'paid@example.test', role: 'candidate', password: 'x', skills: ['Java'], subscription: plan({ plan: 'half', name: '6 months', price: 499, payment: 'paid' }) }),
  trial: new M.User({ name: 'Tina', email: 'trial@example.test', role: 'candidate', password: 'x', subscription: plan({ plan: 'trial', name: '30 days free trial', price: 0, payment: 'free' }) }),
  ended: new M.User({ name: 'Old', email: 'old@example.test', role: 'candidate', password: 'x', subscription: { plan: 'year', name: '1 year', price: 999, endsAt: new Date(Date.now() - DAY) } })
};
M.User.findById = (id) => chain(() => Object.values(people).find((u) => String(u._id) === String(id)) || null);

const RESUME = {
  name: 'Asha Verma', headline: 'Frontend developer', email: 'asha@example.test', phone: '9876543210', location: 'Noida', links: [],
  summary: 'Fresher who builds React apps.', skills: ['React', 'JavaScript', 'Git'],
  experience: [], projects: [{ name: 'Todo app', link: '', bullets: ['Built a todo app in React'] }],
  education: [{ degree: 'B.Tech CSE', institution: 'AKTU', year: '2025', score: '' }], certifications: [], achievements: []
};
const ATS = {
  targetRole: 'Frontend developer',
  areas: [{ area: 'keywords', score: 6, note: 'Some.' }, { area: 'structure', score: 8, note: 'Ok.' }, { area: 'impact', score: 4, note: 'Weak.' }, { area: 'formatting', score: 10, note: 'Clean.' }, { area: 'contact', score: 5, note: 'No LinkedIn.' }],
  matchedKeywords: ['React'], missingKeywords: ['TypeScript', 'git', 'Redux'], issues: ['No numbers'], suggestions: ['Add results'], summary: 'Decent start.'
};

const asked = [];
const api = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; }).on('end', () => {
    const r = JSON.parse(body);
    asked.push(r);
    const keys = Object.keys(r.output_config.format.schema.properties);
    const out = keys.includes('changes')
      ? { resume: { ...RESUME, summary: 'Frontend developer for Acme.' }, changes: ['Rewrote summary'], notAdded: ['Redux'], ats: { ...ATS, areas: ATS.areas.map((a) => ({ ...a, score: 9 })), missingKeywords: ['Redux'] } }
      : { resume: RESUME, ats: ATS };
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
const as = (who, method, url) => request(app)[method](url).set('Authorization', `Bearer ${tokens[who]}`);
const RESUME_TEXT = 'Asha Verma, Noida. Frontend developer. Skills: React, JavaScript, Git. '.repeat(5);
const JD = 'We need a frontend developer who knows React, TypeScript and Redux to build our dashboard.';

test('the free trial and ended plans are locked; paid and promo plans are open', async () => {
  const trial = await as('trial', 'get', '/api/resume-ai');
  assert.deepEqual([trial.body.access.allowed, trial.body.access.reason], [false, 'trial']);
  assert.equal((await as('ended', 'get', '/api/resume-ai')).body.access.reason, 'no_plan');
  const locked = await as('trial', 'post', '/api/resume-ai/check').send({ source: 'text', text: RESUME_TEXT });
  assert.equal(locked.status, 403);
  assert.equal(locked.body.details.needsUpgrade, true);
  assert.equal((await as('ended', 'post', '/api/resume-ai/build').send({})).status, 403);
  assert.equal(asked.length, 0, 'no AI call for locked users');
  assert.equal((await as('promo', 'get', '/api/resume-ai')).body.access.allowed, true);
  assert.equal((await as('paid', 'get', '/api/resume-ai')).body.access.allowed, true);
});

let checkId;
test('ATS check of pasted text: weighted score, and keywords the resume has are not called missing', async () => {
  const r = await as('promo', 'post', '/api/resume-ai/check').send({ source: 'text', text: RESUME_TEXT, jobTitle: 'Frontend developer', jobDescription: JD });
  assert.equal(r.status, 201);
  const { ats } = r.body.report;
  assert.equal(ats.score, 65); // 6*3.5 + 8*2 + 4*2 + 10*1.5 + 5*1
  assert.deepEqual(ats.missingKeywords, ['TypeScript', 'Redux']);
  assert.ok(ats.matchedKeywords.includes('git'));
  assert.ok(asked.at(-1).messages[0].content[0].text.includes(JD));
  checkId = r.body.report._id;
});

test('a PDF goes to AI as a document; old .doc files are refused', async () => {
  const pdf = Buffer.from('%PDF-1.4 fake resume');
  const r = await as('promo', 'post', '/api/resume-ai/check').attach('file', pdf, 'cv.pdf');
  assert.equal(r.status, 201);
  assert.equal(r.body.report.fileName, 'cv.pdf');
  assert.equal(asked.at(-1).messages[0].content[0].type, 'document');
  const doc = await as('promo', 'post', '/api/resume-ai/check').attach('file', Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), 'cv.doc');
  assert.equal(doc.status, 400);
  assert.equal((await as('promo', 'post', '/api/resume-ai/check').send({ source: 'profile' })).status, 400, 'no profile resume yet');
});

test('tailor for the same job, edit, check again; other candidates cannot open it', async () => {
  const t = await as('promo', 'post', `/api/resume-ai/${checkId}/tailor`).send({});
  assert.equal(t.status, 201);
  const rep = t.body.report;
  assert.equal(rep.kind, 'tailor');
  assert.equal(rep.ats.score, 90);
  assert.deepEqual(rep.notAdded, ['Redux']);
  assert.ok(asked.at(-1).system.includes('must NOT be added'));

  const edited = { ...rep.resume, summary: 'My own words.', experience: [{ title: '', company: '' }] };
  const e = await as('promo', 'put', `/api/resume-ai/${rep._id}/resume`).send({ resume: edited });
  assert.equal(e.status, 200);
  assert.equal(e.body.report.resume.summary, 'My own words.');
  assert.equal(e.body.report.resume.experience.length, 0, 'empty rows dropped');

  const again = await as('promo', 'post', `/api/resume-ai/${rep._id}/recheck`);
  assert.equal(again.status, 201);
  assert.ok(asked.at(-1).messages[0].content[0].text.includes('My own words.'));

  assert.equal((await as('paid', 'get', `/api/resume-ai/${rep._id}`)).status, 404);
});

test('builder uses the profile; daily limit counts deleted reports', async () => {
  const b = await as('promo', 'post', '/api/resume-ai/build').send({ extra: 'Built a weather app' });
  assert.equal(b.status, 201);
  assert.ok(asked.at(-1).messages[0].content.includes('Skills: React'));
  assert.equal((await as('promo', 'delete', `/api/resume-ai/${b.body.report._id}`)).status, 200);
  assert.equal((await as('promo', 'get', '/api/resume-ai')).body.usedToday, 5);
  assert.equal((await as('promo', 'post', '/api/resume-ai/build').send({})).status, 429);
});

test('6 months plan: 2 AI resume generations and 2 downloads per 30 days; ATS checks are counted apart', async () => {
  const u = people.paid;
  reviews.length = 0; downloads.length = 0;
  const old = new Date(Date.now() - 31 * DAY);
  reviews.push({ _id: new M.ResumeReview()._id, candidate: u._id, kind: 'build', status: 'done', createdAt: old, resume: { name: 'Ravi' } });
  const lim = async () => (await as('paid', 'get', '/api/resume-ai')).body.limits;
  assert.deepEqual(await lim(), { checks: { per: 10, used: 0 }, generate: { per: 2, used: 0 }, downloads: { per: 2, used: 0 } }, 'older than 30 days: not counted');
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const b = await as('paid', 'post', '/api/resume-ai/build').send({});
    assert.equal(b.status, 201);
    ids.push(b.body.report._id);
  }
  const third = await as('paid', 'post', '/api/resume-ai/build').send({});
  assert.equal(third.status, 429);
  assert.match(third.body.error, /2 AI resume generations.*1 year plan gives 5/);
  assert.equal((await as('paid', 'post', '/api/resume-ai/check').send({ source: 'text', text: RESUME_TEXT })).status, 201, 'ATS checks still allowed');

  for (let i = 0; i < 2; i++) {
    const d = await as('paid', 'post', `/api/resume-ai/${ids[0]}/pdf`).send({});
    assert.equal(d.status, 200);
    assert.equal(d.headers['content-type'], 'application/pdf');
  }
  const d3 = await as('paid', 'post', `/api/resume-ai/${ids[0]}/pdf`).send({});
  assert.equal(d3.status, 429);
  assert.match(d3.body.error, /2 resume downloads/);
  assert.deepEqual((await lim()).downloads, { per: 2, used: 2 });
  assert.deepEqual((await lim()).generate, { per: 2, used: 2 });
  assert.equal((await lim()).checks.used, 1);
});
