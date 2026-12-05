const router = require('express').Router();
const { hasResume } = require('../utils/resume');
const mongoose = require('mongoose');
const { Question, TestAttempt, User, Job, Application } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { TESTABLE } = require('../utils/questions');
const { requireAuth, requireRole } = require('../middleware/auth');

const QUESTIONS_PER_TEST = 10;
const SECONDS_PER_QUESTION = 60;
const MIN_QUESTIONS = 5;
const GRACE_SEC = 30;
const RETAKE_COOLDOWN_HOURS = Number(process.env.RETAKE_COOLDOWN_HOURS ?? 24);

router.use(requireAuth, requireRole('candidate'));

// GET /api/tests — skills that have enough active questions, with the candidate's score.
router.get('/', ah(async (req, res) => {
  const groups = await Question.aggregate([
    { $match: { status: 'active', ...TESTABLE, company: null } },
    { $group: { _id: '$skill', count: { $sum: 1 }, topics: { $addToSet: '$topic' } } },
    { $sort: { _id: 1 } }
  ]);
  const last = await TestAttempt.aggregate([
    { $match: { candidate: req.user._id, job: null, status: { $ne: 'in_progress' } } },
    { $group: { _id: '$skill', lastAt: { $max: '$submittedAt' }, attempts: { $sum: 1 } } }
  ]);
  const lastMap = new Map(last.map((l) => [l._id, l]));
  const items = groups
    .filter((g) => g.count >= MIN_QUESTIONS)
    .map((g) => {
      const sc = req.user.skillScores.find((s) => s.skill.toLowerCase() === g._id.toLowerCase());
      const l = lastMap.get(g._id);
      const nextAt = l && l.lastAt ? new Date(new Date(l.lastAt).getTime() + RETAKE_COOLDOWN_HOURS * 3600000) : null;
      return {
        skill: g._id,
        questionCount: Math.min(g.count, QUESTIONS_PER_TEST),
        minutes: Math.round((Math.min(g.count, QUESTIONS_PER_TEST) * SECONDS_PER_QUESTION) / 60),
        topics: g.topics.filter(Boolean),
        score: sc ? sc.score : null,
        verifiedAt: sc ? sc.verifiedAt : null,
        attempts: l ? l.attempts : 0,
        retakeAvailableAt: nextAt && nextAt > new Date() ? nextAt : null
      };
    });
  const inProgress = await TestAttempt.findOne({ candidate: req.user._id, status: 'in_progress' }).select('skill job startedAt durationSec');
  res.json({ items, inProgress });
}));

function publicAttempt(attempt, questions) {
  const elapsed = Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000);
  return {
    _id: attempt._id,
    skill: attempt.skill,
    durationSec: attempt.durationSec,
    remainingSec: Math.max(0, attempt.durationSec - elapsed),
    tabSwitches: attempt.tabSwitches,
    questions: questions.map((q) => ({ _id: q._id, text: q.text, options: q.options, topic: q.topic, difficulty: q.difficulty }))
  };
}

// A job's own test: the questions the employer (or admin) picked, once per job.
async function startJobTest(req, res, jobId) {
  if (!mongoose.isValidObjectId(jobId)) throw new HttpError(404, 'Job not found');
  const job = await Job.findOne({ _id: jobId, status: 'approved' });
  if (!job || !(job.testBlocks || []).length) throw new HttpError(404, 'This job has no test');
  if (await Application.exists({ job: job._id, candidate: req.user._id })) throw new HttpError(409, 'You have already applied to this job');
  if (await TestAttempt.exists({ candidate: req.user._id, job: job._id, status: { $ne: 'in_progress' } })) throw new HttpError(409, 'You have already taken this job’s test');
  if (!hasResume(req.user)) throw new HttpError(403, 'Upload your resume before taking this job’s test', { needsResume: true });

  const existing = await TestAttempt.findOne({ candidate: req.user._id, status: 'in_progress' });
  if (existing) {
    const expired = Date.now() > existing.startedAt.getTime() + (existing.durationSec + GRACE_SEC) * 1000;
    if (!expired && String(existing.job) === String(job._id)) {
      const qs = await Question.find({ _id: { $in: existing.questions } });
      const ordered = existing.questions.map((id) => qs.find((q) => String(q._id) === String(id))).filter(Boolean);
      return res.json({ attempt: publicAttempt(existing, ordered), resumed: true });
    }
    if (!expired) throw new HttpError(409, `Finish your ${existing.skill} test first`);
    existing.status = 'expired';
    await existing.save();
  }

  const ids = [...new Set(job.testBlocks.flatMap((b) => b.questions.map(String)))];
  const pool = await Question.find({ _id: { $in: ids }, status: 'active', ...TESTABLE });
  if (!pool.length) throw new HttpError(400, 'This job’s test is not available right now');
  // Shuffle the order for each candidate.
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const attempt = await TestAttempt.create({
    candidate: req.user._id, skill: job.title, job: job._id,
    questions: pool.map((q) => q._id), durationSec: (job.testMinutes || pool.length) * 60
  });
  await Question.updateMany({ _id: { $in: attempt.questions } }, { $inc: { usage: 1 } });
  res.status(201).json({ attempt: publicAttempt(attempt, pool) });
}

// POST /api/tests/start { skill } or { jobId }
router.post('/start', ah(async (req, res) => {
  if (req.body && req.body.jobId) return startJobTest(req, res, req.body.jobId);
  const skill = String((req.body && req.body.skill) || '').trim();
  if (!skill) throw new HttpError(400, 'Choose a skill');

  const existing = await TestAttempt.findOne({ candidate: req.user._id, status: 'in_progress' });
  if (existing) {
    const expired = Date.now() > existing.startedAt.getTime() + (existing.durationSec + GRACE_SEC) * 1000;
    if (!expired && !existing.job && existing.skill === skill) {
      const qs = await Question.find({ _id: { $in: existing.questions } });
      const ordered = existing.questions.map((id) => qs.find((q) => String(q._id) === String(id))).filter(Boolean);
      return res.json({ attempt: publicAttempt(existing, ordered), resumed: true });
    }
    if (!expired) throw new HttpError(409, `Finish your ${existing.skill} test first`);
    existing.status = 'expired';
    await existing.save();
  }

  const last = await TestAttempt.findOne({ candidate: req.user._id, skill, job: null, status: { $ne: 'in_progress' } }).sort({ submittedAt: -1 });
  if (last && last.submittedAt && RETAKE_COOLDOWN_HOURS > 0) {
    const next = last.submittedAt.getTime() + RETAKE_COOLDOWN_HOURS * 3600000;
    if (Date.now() < next) throw new HttpError(429, `You can retake the ${skill} test after ${new Date(next).toLocaleString('en-IN')}`);
  }

  const pool = await Question.aggregate([
    { $match: { status: 'active', ...TESTABLE, company: null, skill: { $regex: `^${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } } },
    { $sample: { size: QUESTIONS_PER_TEST } }
  ]);
  if (pool.length < MIN_QUESTIONS) throw new HttpError(400, 'This test is not available yet');

  const attempt = await TestAttempt.create({
    candidate: req.user._id,
    skill: pool[0].skill,
    questions: pool.map((q) => q._id),
    durationSec: pool.length * SECONDS_PER_QUESTION
  });
  await Question.updateMany({ _id: { $in: attempt.questions } }, { $inc: { usage: 1 } });
  res.status(201).json({ attempt: publicAttempt(attempt, pool) });
}));

// POST /api/tests/:id/tab-switch — proctoring signal from the browser
router.post('/:id/tab-switch', ah(async (req, res) => {
  const attempt = await TestAttempt.findOneAndUpdate(
    { _id: req.params.id, candidate: req.user._id, status: 'in_progress' },
    { $inc: { tabSwitches: 1 } },
    { new: true }
  );
  if (!attempt) throw new HttpError(404, 'Test not found');
  res.json({ tabSwitches: attempt.tabSwitches });
}));

// POST /api/tests/:id/submit { answers: [optionIndex|null...] }
router.post('/:id/submit', ah(async (req, res) => {
  const attempt = await TestAttempt.findOne({ _id: req.params.id, candidate: req.user._id });
  if (!attempt) throw new HttpError(404, 'Test not found');
  if (attempt.status !== 'in_progress') throw new HttpError(400, 'This test was already submitted');

  const late = Date.now() > attempt.startedAt.getTime() + (attempt.durationSec + GRACE_SEC) * 1000;
  const answers = Array.isArray(req.body && req.body.answers) ? req.body.answers : [];
  const qs = await Question.find({ _id: { $in: attempt.questions } });
  const byId = new Map(qs.map((q) => [String(q._id), q]));

  let correct = 0;
  const topics = new Map();
  attempt.questions.forEach((id, i) => {
    const q = byId.get(String(id));
    if (!q) return;
    const a = answers[i];
    const ok = Number.isInteger(a) && a === q.correctIndex;
    if (ok) correct++;
    const t = q.topic || 'General';
    const cur = topics.get(t) || { topic: t, correct: 0, total: 0 };
    cur.total++; if (ok) cur.correct++;
    topics.set(t, cur);
  });
  const total = attempt.questions.length;
  const score = Math.round((correct / total) * 100);

  // Percentile among the same job's test takers, or the same skill test's.
  const peers = attempt.job ? { job: attempt.job } : { skill: attempt.skill, job: null };
  const others = await TestAttempt.find({ ...peers, status: { $in: ['submitted', 'expired'] }, _id: { $ne: attempt._id } }).select('score');
  const below = others.filter((o) => o.score < score).length;
  const percentile = others.length ? Math.round((below / others.length) * 100) : 100;

  attempt.answers = answers.slice(0, total).map((a) => (Number.isInteger(a) ? a : -1));
  attempt.correct = correct;
  attempt.score = score;
  attempt.percentile = percentile;
  attempt.submittedAt = new Date();
  attempt.status = late ? 'expired' : 'submitted';
  const reason = req.body && req.body.reason;
  attempt.endReason = late ? 'time' : ['time', 'tab-switch', 'fullscreen-exit'].includes(reason) ? reason : 'manual';
  attempt.topicBreakdown = [...topics.values()];
  await attempt.save();

  // A job's own test does not change verified skill scores.
  if (attempt.job) return res.json({ resultId: attempt._id, score, correct, total, percentile, badgeEarned: false, late, jobId: attempt.job });

  // Verified score = the candidate's best score for that skill.
  const user = await User.findById(req.user._id);
  const prev = user.skillScores.find((s) => s.skill.toLowerCase() === attempt.skill.toLowerCase());
  let badgeEarned = false;
  if (!prev) { user.skillScores.push({ skill: attempt.skill, score, attempt: attempt._id }); badgeEarned = true; }
  else if (score > prev.score) { prev.score = score; prev.verifiedAt = new Date(); prev.attempt = attempt._id; badgeEarned = true; }
  if (!user.skills.some((s) => s.toLowerCase() === attempt.skill.toLowerCase())) user.skills.push(attempt.skill);
  await user.save();

  res.json({ resultId: attempt._id, score, correct, total, percentile, badgeEarned, late });
}));

// GET /api/tests/attempts — history
router.get('/attempts', ah(async (req, res) => {
  const items = await TestAttempt.find({ candidate: req.user._id, status: { $ne: 'in_progress' } })
    .sort({ submittedAt: -1 }).select('skill score correct percentile submittedAt questions status');
  res.json({ items: items.map((a) => ({ ...a.toObject(), total: a.questions.length, questions: undefined })) });
}));

// GET /api/tests/attempts/:id — result with answers revealed
router.get('/attempts/:id', ah(async (req, res) => {
  const attempt = await TestAttempt.findOne({ _id: req.params.id, candidate: req.user._id });
  if (!attempt) throw new HttpError(404, 'Result not found');
  if (attempt.status === 'in_progress') throw new HttpError(400, 'Submit the test to see the result');
  // A job's own test keeps its answers hidden, so the job's questions don't spread to other applicants.
  const qs = attempt.job ? [] : await Question.find({ _id: { $in: attempt.questions } });
  const review = attempt.questions.map((id, i) => {
    const q = qs.find((x) => String(x._id) === String(id));
    if (!q) return null;
    return { text: q.text, options: q.options, topic: q.topic, correctIndex: q.correctIndex, yourAnswer: attempt.answers[i], explanation: q.explanation };
  }).filter(Boolean);
  const durationTaken = attempt.submittedAt ? Math.round((attempt.submittedAt - attempt.startedAt) / 1000) : null;
  res.json({
    attempt: {
      _id: attempt._id, skill: attempt.skill, score: attempt.score, correct: attempt.correct, total: attempt.questions.length,
      percentile: attempt.percentile, status: attempt.status, submittedAt: attempt.submittedAt, durationTaken,
      tabSwitches: attempt.tabSwitches, topicBreakdown: attempt.topicBreakdown, job: attempt.job, endReason: attempt.endReason
    },
    review
  });
}));

module.exports = router;
