// Job tests written by AI from the poster's chosen skills. Runs without MongoDB or the Claude API.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const aiTests = require('../src/utils/aiTests');
const made = [];
aiTests.makeQuestions = async ({ skill, level, size, min }) => { made.push({ skill, level, size, min }); if (skill === 'Broken') throw new Error('nope'); return Array.from({ length: size }, () => ({ _id: new mongoose.Types.ObjectId() })); };
const M = require('../src/models');
const { readAiTest, nextAiTest, prepareJobTest, jobTestIds } = require('../src/utils/jobAiTest');
const { signToken } = require('../src/middleware/auth');
const { createApp } = require('../src/app');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(v).then(a, b) }; return c; };
M.AiCatalog.findById = () => chain(() => ({ _id: 'skill-tests', subjects: [{ name: 'Java', topics: ['OOP'] }], refreshedAt: new Date() }));

test('readAiTest checks skills, level and size', () => {
  assert.throws(() => readAiTest({ skills: [] }), /at least one skill/);
  assert.throws(() => readAiTest({ skills: ['a', 'b', 'c', 'd', 'e', 'f'] }), /up to 5/);
  assert.throws(() => readAiTest({ skills: ['Java', 'SQL', 'Excel', 'React'], perSkill: 20 }), /at most 60/);
  const t = readAiTest({ skills: ['Java', 'java', 'SQL'], level: 'hard', perSkill: 10 });
  assert.deepEqual(t.skills, ['Java', 'SQL']);
  assert.equal(t.level, 'hard');
  assert.equal(nextAiTest(t, { ...t, status: 'ready' }), null, 'same test keeps its questions');
  assert.equal(nextAiTest({ ...t, key: 'other' }, { ...t, status: 'ready' }).status, 'preparing');
});

test('prepareJobTest writes questions per skill, then marks ready; a failure is recorded', async () => {
  const updates = [];
  const job = { _id: new mongoose.Types.ObjectId(), postedBy: new mongoose.Types.ObjectId(), aiTest: { skills: ['java', 'SQL'], level: 'mixed', perSkill: 5, key: 'k1', status: 'preparing' } };
  M.Job.findById = () => chain(() => job);
  M.Job.updateOne = async (q, u) => { updates.push({ q, u }); };
  await prepareJobTest(job._id);
  assert.deepEqual(made.map((m) => m.skill), ['Java', 'SQL'], 'uses the catalog name');
  const ready = updates.at(-1).u.$set;
  assert.equal(ready['aiTest.status'], 'ready');
  assert.equal(ready['aiTest.questions'].length, 10);
  assert.equal(updates.at(-1).q['aiTest.key'], 'k1');

  job.aiTest = { skills: ['Broken'], level: 'mixed', perSkill: 5, key: 'k2', status: 'preparing' };
  await prepareJobTest(job._id);
  assert.equal(updates.at(-1).u.$set['aiTest.status'], 'failed');
});

test('candidate: job test waits while preparing, then uses the AI questions', async () => {
  const cand = M.User.hydrate({ _id: new mongoose.Types.ObjectId(), name: 'Asha', email: 'a@t.in', role: 'candidate', status: 'active', resume: { name: 'cv.pdf' } });
  M.User.findById = () => chain(() => cand);
  const qid = new mongoose.Types.ObjectId();
  const job = M.Job.hydrate({ _id: new mongoose.Types.ObjectId(), title: 'Java Dev', status: 'approved', testMinutes: 15, aiTest: { skills: ['Java'], level: 'mixed', perSkill: 5, key: 'k', status: 'preparing', preparedAt: new Date() } });
  M.Job.findOne = async () => job;
  M.Job.findById = () => chain(() => job);
  M.Application.exists = async () => false;
  M.TestAttempt.exists = async () => false;
  M.TestAttempt.find = () => chain(() => []);
  M.TestAttempt.findOne = () => chain(() => null);
  M.TestAttempt.create = async (d) => ({ ...d, _id: new mongoose.Types.ObjectId(), startedAt: new Date(), tabSwitches: 0, answers: [] });
  M.Question.find = () => chain(() => []);
  M.Question.updateMany = async () => {};
  M.AiQuestion.find = () => chain(() => [{ _id: qid, text: 'Q?', options: ['a', 'b', 'c', 'd'], skill: 'Java' }]);
  const app = createApp();
  const start = () => request(app).post('/api/tests/start').set('Authorization', `Bearer ${signToken(cand)}`).send({ jobId: String(job._id) });
  const wait = await start();
  assert.equal(wait.status, 409);
  assert.equal(wait.body.details.preparing, true);
  job.aiTest.status = 'ready'; job.aiTest.questions = [qid];
  assert.deepEqual(jobTestIds(job), [String(qid)]);
  const ok = await start();
  assert.equal(ok.status, 201);
  assert.equal(ok.body.attempt.questions[0].text, 'Q?');
  assert.equal(ok.body.attempt.durationSec, 900);
});
