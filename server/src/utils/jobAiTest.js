// Job tests written by AI: the poster picks skills, a level and how many questions per skill;
// AI writes the questions once, in the background, and every applicant gets the same set (in their own order).
const { Job } = require('../models');
const { HttpError } = require('./http');
const { LEVELS, clean, keyOf } = require('./questions');
const { getCatalog, findSubject, makeQuestions } = require('./aiTests');

const AI_LEVELS = ['mixed', ...LEVELS];
const MAX_SKILLS = 5;
const MAX_QUESTIONS = 60;
const RETRY_AFTER_MS = 5 * 60 * 1000;

// Shape check of { skills, level, perSkill } from the job form.
function readAiTest(raw) {
  const r = raw || {};
  const skills = [];
  for (const s of Array.isArray(r.skills) ? r.skills : []) {
    const name = clean(s, 40);
    if (name && !skills.some((x) => keyOf(x) === keyOf(name))) skills.push(name);
  }
  if (!skills.length) throw new HttpError(400, 'Job test: choose at least one skill');
  if (skills.length > MAX_SKILLS) throw new HttpError(400, `Job test: choose up to ${MAX_SKILLS} skills`);
  const level = AI_LEVELS.includes(r.level) ? r.level : 'mixed';
  const perSkill = Number(r.perSkill ?? 10);
  if (!Number.isInteger(perSkill) || perSkill < 5 || perSkill > 20) throw new HttpError(400, 'Job test: questions per skill must be from 5 to 20');
  if (skills.length * perSkill > MAX_QUESTIONS) throw new HttpError(400, `Job test: at most ${MAX_QUESTIONS} questions in all. Choose fewer skills or fewer questions per skill.`);
  return { skills, level, perSkill, key: [skills.map(keyOf).sort().join('|'), level, perSkill].join('#') };
}

// For a job about to be saved: keep the questions already written for the same skills, level and count; otherwise start again.
function nextAiTest(incoming, current) {
  if (current && current.key === incoming.key && current.status !== 'failed') return null; // unchanged: keep as is
  return { ...incoming, status: 'preparing', questions: [], error: undefined, preparedAt: undefined };
}

const running = new Set();
// Writes the questions for a job whose test is 'preparing' (or 'failed' a while ago). Safe to call more than once.
async function prepareJobTest(jobId) {
  const id = String(jobId);
  if (running.has(id)) return;
  running.add(id);
  let job;
  try {
    job = await Job.findById(id).select('aiTest postedBy');
    const t = job && job.aiTest;
    if (!t || !t.key || t.status === 'ready') return;
    const key = t.key;
    if (t.status === 'failed') await Job.updateOne({ _id: id, 'aiTest.key': key }, { $set: { 'aiTest.status': 'preparing' }, $unset: { 'aiTest.error': 1 } });
    const catalog = await getCatalog({ create: true });
    const ids = [];
    for (const skill of t.skills) {
      const subject = findSubject(catalog, skill);
      const docs = await makeQuestions({ skill: subject ? subject.name : skill, topics: subject ? subject.topics : [], level: t.level, size: t.perSkill, min: Math.ceil(t.perSkill / 2), createdBy: job.postedBy });
      ids.push(...docs.map((d) => d._id));
    }
    // Only if the poster has not changed the test meanwhile.
    await Job.updateOne({ _id: id, 'aiTest.key': key }, { $set: { 'aiTest.status': 'ready', 'aiTest.questions': ids, 'aiTest.preparedAt': new Date() }, $unset: { 'aiTest.error': 1 } });
  } catch (e) {
    console.error(`[job-test] ${id}:`, e.message);
    if (job && job.aiTest) await Job.updateOne({ _id: id, 'aiTest.key': job.aiTest.key }, { $set: { 'aiTest.status': 'failed', 'aiTest.error': e.status === 503 ? 'AI is not set up' : 'AI could not write the questions', 'aiTest.preparedAt': new Date() } }).catch(() => {});
  } finally { running.delete(id); }
}

// The question ids of a job's test: AI questions when ready, else the ones picked from the bank (older jobs).
function jobTestIds(job) {
  if (job.aiTest && job.aiTest.key) return job.aiTest.status === 'ready' ? (job.aiTest.questions || []).map(String) : [];
  return [...new Set((job.testBlocks || []).flatMap((b) => (b.questions || []).map(String)))];
}
const hasJobTest = (job) => !!((job.aiTest && job.aiTest.key) || (job.testBlocks || []).length);
// Not ready yet: start (again) if it failed a while ago, so a failure heals itself.
function nudgeJobTest(job) {
  const t = job.aiTest;
  if (!t || !t.key || t.status === 'ready') return;
  if (t.status === 'failed' && t.preparedAt && Date.now() - new Date(t.preparedAt).getTime() < RETRY_AFTER_MS) return;
  prepareJobTest(job._id).catch(() => {});
}
const expectedQuestions = (job) => (job.aiTest && job.aiTest.key ? job.aiTest.skills.length * job.aiTest.perSkill : jobTestIds(job).length);

module.exports = { readAiTest, nextAiTest, prepareJobTest, jobTestIds, hasJobTest, nudgeJobTest, expectedQuestions, AI_LEVELS };
