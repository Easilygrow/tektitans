// End-to-end API test. Needs a running MongoDB; uses a throwaway database.
// Run: MONGO_TEST_URI=mongodb://127.0.0.1:27017/portal_test npm test
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.RETAKE_COOLDOWN_HOURS = '0';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../src/app');
const { seed } = require('../src/seed/seed');
const { Question, User } = require('../src/models');

const uri = process.env.MONGO_TEST_URI || 'mongodb://127.0.0.1:27017/portal_test';
let app;
const tok = {};
const auth = (t) => ({ Authorization: `Bearer ${t}` });

before(async () => {
  await mongoose.connect(uri);
  await mongoose.connection.db.dropDatabase();
  await seed({ log: () => {} });
  app = createApp();
});
after(async () => { await mongoose.connection.db.dropDatabase(); await mongoose.disconnect(); });

test('health', async () => {
  const r = await request(app).get('/api/health');
  assert.equal(r.status, 200); assert.equal(r.body.db, true);
});

test('login for all three roles; wrong toggle is rejected', async () => {
  const admin = await request(app).post('/api/auth/login').send({ email: 'admin@portal.local', password: 'Admin@12345' });
  assert.equal(admin.status, 200); tok.admin = admin.body.token;
  const emp = await request(app).post('/api/auth/login').send({ email: 'hr@demo-company.in', password: 'Demo@12345', role: 'employer' });
  assert.equal(emp.status, 200); tok.emp = emp.body.token;
  const bad = await request(app).post('/api/auth/login').send({ email: 'hr@demo-company.in', password: 'Demo@12345', role: 'candidate' });
  assert.equal(bad.status, 400);
  const wrong = await request(app).post('/api/auth/login').send({ email: 'hr@demo-company.in', password: 'nope' });
  assert.equal(wrong.status, 401);
});

test('candidate registers, cannot self-register as admin', async () => {
  const no = await request(app).post('/api/auth/register').send({ name: 'X', email: 'x@y.in', password: 'Password1', role: 'superadmin' });
  assert.equal(no.status, 400);
  const r = await request(app).post('/api/auth/register').send({ name: 'Priya Nair', email: 'priya@test.in', password: 'Password1', phone: '9811122233' });
  assert.equal(r.status, 201);
  assert.equal(r.body.needsVerification, true);
  assert.equal(r.body.token, undefined, 'no session before the email link is opened');
  assert.equal((await request(app).post('/api/auth/login').send({ email: 'priya@test.in', password: 'Password1' })).status, 403);
  await User.updateOne({ email: 'priya@test.in' }, { emailVerified: true }); // as if the link was opened
  tok.cand = (await request(app).post('/api/auth/login').send({ email: 'priya@test.in', password: 'Password1' })).body.token;
  const dup = await request(app).post('/api/auth/register').send({ name: 'Priya', email: 'priya@test.in', password: 'Password1' });
  assert.equal(dup.status, 409);
});

test('role guards', async () => {
  assert.equal((await request(app).get('/api/admin/stats').set(auth(tok.cand))).status, 403);
  assert.equal((await request(app).get('/api/employer/dashboard').set(auth(tok.cand))).status, 403);
  assert.equal((await request(app).get('/api/candidate/dashboard')).status, 401);
});

let newJobId;
test('employer posts job → live immediately; spam-flagged job → pending until admin approves', async () => {
  const r = await request(app).post('/api/employer/jobs').set(auth(tok.emp)).send({
    title: 'Junior Java Developer', description: 'Build APIs', location: 'Pune', workMode: 'onsite', skills: 'Java, SQL',
    ctcMin: 300000, ctcMax: 450000, screening: 'minScore', minScores: [{ skill: 'Java', score: 60 }]
  });
  assert.equal(r.status, 201); assert.equal(r.body.job.status, 'approved'); newJobId = r.body.job._id;
  const s = await request(app).get('/api/jobs?q=junior java');
  assert.equal(s.body.items.length, 1);

  const spam = await request(app).post('/api/employer/jobs').set(auth(tok.emp)).send({
    title: 'Data entry', description: 'Pay registration fee Rs 999', location: 'Pune', workMode: 'remote', skills: 'Excel'
  });
  assert.equal(spam.body.job.status, 'pending'); assert.equal(spam.body.job.spamFlag, true);
  assert.equal((await request(app).get(`/api/jobs/${spam.body.job._id}`)).status, 404);
  const rej = await request(app).post(`/api/admin/jobs/${spam.body.job._id}/review`).set(auth(tok.admin)).send({ action: 'reject' });
  assert.equal(rej.status, 400, 'reject needs a reason');
  const ok = await request(app).post(`/api/admin/jobs/${spam.body.job._id}/review`).set(auth(tok.admin)).send({ action: 'approve' });
  assert.equal(ok.body.job.status, 'approved');
});

test('screening blocks apply until the candidate earns a verified score', async () => {
  const blocked = await request(app).post(`/api/jobs/${newJobId}/apply`).set(auth(tok.cand));
  assert.equal(blocked.status, 403);

  const start = await request(app).post('/api/tests/start').set(auth(tok.cand)).send({ skill: 'Java' });
  assert.equal(start.status, 201);
  const a = start.body.attempt;
  assert.ok(a.questions.length >= 5);
  assert.equal(a.questions[0].correctIndex, undefined, 'answers are not leaked');
  const qs = await Question.find({ _id: { $in: a.questions.map((q) => q._id) } });
  const answers = a.questions.map((q) => qs.find((x) => String(x._id) === q._id).correctIndex);
  const sub = await request(app).post(`/api/tests/${a._id}/submit`).set(auth(tok.cand)).send({ answers });
  assert.equal(sub.status, 200); assert.equal(sub.body.score, 100); assert.equal(sub.body.badgeEarned, true);
  const again = await request(app).post(`/api/tests/${a._id}/submit`).set(auth(tok.cand)).send({ answers });
  assert.equal(again.status, 400);
  const res = await request(app).get(`/api/tests/attempts/${a._id}`).set(auth(tok.cand));
  assert.equal(res.body.review.length, a.questions.length);

  const q = await request(app).get('/api/jobs?qualifyOnly=true').set(auth(tok.cand));
  assert.ok(q.body.items.some((j) => j._id === newJobId));

  const applied = await request(app).post(`/api/jobs/${newJobId}/apply`).set(auth(tok.cand));
  assert.equal(applied.status, 201);
  assert.equal((await request(app).post(`/api/jobs/${newJobId}/apply`).set(auth(tok.cand))).status, 409);
});

test('employer tracks, filters, bulk-updates and exports applicants', async () => {
  const list = await request(app).get(`/api/employer/jobs/${newJobId}/applicants?min_Java=90`).set(auth(tok.emp));
  assert.equal(list.status, 200); assert.equal(list.body.items.length, 1); assert.equal(list.body.funnel.applied, 1);
  const id = list.body.items[0]._id;
  const bulk = await request(app).post('/api/employer/applications/bulk').set(auth(tok.emp))
    .send({ ids: [id], status: 'interview', interviewAt: new Date(Date.now() + 86400000).toISOString(), interviewNote: 'Online round' });
  assert.equal(bulk.body.updated, 1);
  const csv = await request(app).get(`/api/employer/jobs/${newJobId}/applicants.csv`).set(auth(tok.emp));
  assert.equal(csv.status, 200); assert.match(csv.text, /Priya Nair/);
  const dash = await request(app).get('/api/candidate/dashboard').set(auth(tok.cand));
  assert.equal(dash.body.applications[0].status, 'interview');
  assert.ok(dash.body.upcomingInterview);
});

test('employer cannot touch another company\'s job', async () => {
  const login = await request(app).post('/api/auth/login').send({ email: 'talent@sample-startup.in', password: 'Demo@12345' });
  const r = await request(app).get(`/api/employer/jobs/${newJobId}/applicants`).set(auth(login.body.token));
  assert.equal(r.status, 404);
});

test('admin: companies, users, question bank CSV', async () => {
  const c = await request(app).get('/api/admin/companies?verification=pending').set(auth(tok.admin));
  assert.ok(c.body.items.length >= 1);
  const v = await request(app).post(`/api/admin/companies/${c.body.items[0]._id}/verify`).set(auth(tok.admin)).send({ action: 'verify' });
  assert.equal(v.body.company.verification, 'verified');

  const csv = 'skill,topic,difficulty,question,option_a,option_b,option_c,option_d,correct,explanation\n' +
    'Python,Basics,easy,"Which keyword defines a function?",func,def,lambda,fn,B,"def defines a function"\n' +
    'Python,Basics,easy,Missing options,only,,,,A,\n';
  const up = await request(app).post('/api/admin/questions/bulk').set(auth(tok.admin)).attach('file', Buffer.from(csv), 'q.csv');
  assert.equal(up.status, 200); assert.equal(up.body.inserted, 1); assert.equal(up.body.failed, 1);

  // Reviewed AI drafts are saved through /questions/batch; invalid entries are skipped, not saved.
  const batch = await request(app).post('/api/admin/questions/batch').set(auth(tok.admin)).send({ questions: [
    { skill: 'Python', topic: 'Lists', difficulty: 'easy', text: 'Which method adds an item to the end of a list?', options: ['add', 'append', 'push', 'insert'], correctIndex: 1 },
    { skill: 'Python', text: 'No options here', options: ['only one'], correctIndex: 0 }
  ] });
  assert.equal(batch.status, 201); assert.equal(batch.body.inserted, 1); assert.equal(batch.body.failed, 1);
  const noSkill = await request(app).post('/api/admin/questions/generate').set(auth(tok.admin)).send({ count: 3 });
  assert.equal(noSkill.status, 400);
  assert.equal((await request(app).post('/api/admin/questions/batch').set(auth(tok.cand)).send({ questions: [] })).status, 403);

  const users = await request(app).get('/api/admin/users?role=candidate').set(auth(tok.admin));
  const priya = users.body.items.find((u) => u.email === 'priya@test.in');
  await request(app).patch(`/api/admin/users/${priya._id}/status`).set(auth(tok.admin)).send({ status: 'blocked' });
  assert.equal((await request(app).get('/api/candidate/dashboard').set(auth(tok.cand))).status, 403);

  // Manage users: edit, search by organization, export, and guarded delete.
  const ed = await request(app).patch(`/api/admin/users/${priya._id}`).set(auth(tok.admin)).send({ name: 'Priya N', phone: '9000000001', status: 'active' });
  assert.equal(ed.status, 200); assert.equal(ed.body.user.name, 'Priya N'); assert.equal(ed.body.user.status, 'active');
  const taken = await request(app).patch(`/api/admin/users/${priya._id}`).set(auth(tok.admin)).send({ email: 'hr@demo-company.in' });
  assert.equal(taken.status, 409);
  const byOrg = await request(app).get('/api/admin/users?q=demo').set(auth(tok.admin));
  assert.ok(byOrg.body.items.some((u) => u.role === 'employer'), 'search matches company name');
  const csvRes = await request(app).get('/api/admin/users/export.csv?role=candidate').set(auth(tok.admin));
  assert.equal(csvRes.status, 200); assert.match(csvRes.text, /Name,Email,Phone,Role,Organization/); assert.match(csvRes.text, /Priya N/);
  const emp = (await request(app).get('/api/admin/users?role=employer&q=hr@demo-company.in').set(auth(tok.admin))).body.items[0];
  assert.equal((await request(app).delete(`/api/admin/users/${emp._id}`).set(auth(tok.admin))).status, 400, 'employer with jobs cannot be deleted');
  const meId = (await request(app).get('/api/admin/users?role=superadmin').set(auth(tok.admin))).body.items[0]._id;
  assert.equal((await request(app).delete(`/api/admin/users/${meId}`).set(auth(tok.admin))).status, 400, 'cannot delete yourself');
  const fresh = await request(app).post('/api/auth/register').send({ name: 'Temp User', email: 'temp@test.in', password: 'Password1' });
  const del = await request(app).delete(`/api/admin/users/${fresh.body.user._id}`).set(auth(tok.admin));
  assert.equal(del.status, 200);

  // Add user form: each role, validation, and password change from Edit.
  const bad = await request(app).post('/api/admin/users').set(auth(tok.admin)).send({ name: 'No Role', email: 'norole@test.in', password: 'Password1' });
  assert.equal(bad.status, 400);
  const noCo = await request(app).post('/api/admin/users').set(auth(tok.admin)).send({ name: 'E', email: 'e2@test.in', password: 'Password1', role: 'employer' });
  assert.equal(noCo.status, 400, 'employer needs a company name');
  const badPhone = await request(app).post('/api/admin/users').set(auth(tok.admin)).send({ name: 'C', email: 'c2@test.in', password: 'Password1', role: 'candidate', phone: '123' });
  assert.equal(badPhone.status, 400);
  const newEmp = await request(app).post('/api/admin/users').set(auth(tok.admin)).send({ name: 'Kiran Rao', email: 'kiran@acme.in', password: 'Password1', role: 'employer', organization: 'Acme Tech', designation: 'HR Lead', phone: '9876500000' });
  assert.equal(newEmp.status, 201); assert.equal(newEmp.body.user.designation, 'HR Lead');
  const empLogin = await request(app).post('/api/auth/login').send({ email: 'kiran@acme.in', password: 'Password1', role: 'employer' });
  assert.equal(empLogin.status, 200, 'admin-created employer can log in');
  const empCo = await request(app).get('/api/employer/company').set(auth(empLogin.body.token));
  assert.equal(empCo.body.company.name, 'Acme Tech'); assert.equal(empCo.body.company.verification, 'verified');
  const newCand = await request(app).post('/api/admin/users').set(auth(tok.admin)).send({ name: 'Sara', email: 'sara@test.in', password: 'Password1', role: 'candidate', organization: 'MIT Pune', status: 'blocked' });
  assert.equal(newCand.status, 201); assert.equal(newCand.body.user.college, 'MIT Pune'); assert.equal(newCand.body.user.status, 'blocked');
  const pw = await request(app).patch(`/api/admin/users/${newEmp.body.user._id}`).set(auth(tok.admin)).send({ password: 'NewPass123', organization: 'Acme Technologies' });
  assert.equal(pw.status, 200);
  assert.equal((await request(app).post('/api/auth/login').send({ email: 'kiran@acme.in', password: 'NewPass123', role: 'employer' })).status, 200, 'new password works');
  assert.equal((await request(app).get('/api/employer/company').set(auth(empLogin.body.token))).body.company.name, 'Acme Technologies');

  const stats = await request(app).get('/api/admin/stats').set(auth(tok.admin));
  assert.equal(stats.status, 200); assert.equal(stats.body.trend.applications.length, 14);
});
