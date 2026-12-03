const router = require('express').Router();
const { Question, TestAttempt, User } = require('../models');
const { ah, HttpError } = require('../utils/http');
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
    { $match: { status: 'active' } },
    { $group: { _id: '$skill', count: { $sum: 1 }, topics: { $addToSet: '$topic' } } },
    { $sort: { _id: 1 } }
  ]);
  const last = await TestAttempt.aggregate([
    { $match: { candidate: req.user._id, status: { $ne: 'in_progress' } } },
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
  const inProgress = await TestAttempt.findOne({ candidate: req.user._id, status: 'in_progress' }).select('skill startedAt durationSec');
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

// POST /api/tests/start { skill }
router.post('/start', ah(async (req, res) => {
  const skill = String((req.body && req.body.skill) || '').trim();
  if (!skill) throw new HttpError(400, 'Choose a skill');

  const existing = await TestAttempt.findOne({ candidate: req.user._id, status: 'in_progress' });
  if (existing) {
    const expired = Date.now() > existing.startedAt.getTime() + (existing.durationSec + GRACE_SEC) * 1000;
    if (!expired && existing.skill === skill) {
      const qs = await Question.find({ _id: { $in: existing.questions } });
      const ordered = existing.questions.map((id) => qs.find((q) => String(q._id) === String(id))).filter(Boolean);
      return res.json({ attempt: publicAttempt(existing, ordered), resumed: true });
    }
    if (!expired) throw new HttpError(409, `Finish your ${existing.skill} test first`);
    existing.status = 'expired';
    await existing.save();
  }

  const last = await TestAttempt.findOne({ candidate: req.user._id, skill, status: { $ne: 'in_progress' } }).sort({ submittedAt: -1 });
  if (last && last.submittedAt && RETAKE_COOLDOWN_HOURS > 0) {
    const next = last.submittedAt.getTime() + RETAKE_COOLDOWN_HOURS * 3600000;
    if (Date.now() < next) throw new HttpError(429, `You can retake the ${skill} test after ${new Date(next).toLocaleString('en-IN')}`);
  }

  const pool = await Question.aggregate([
    { $match: { status: 'active', skill: { $regex: `^${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } } },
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

  const others = await TestAttempt.find({ skill: attempt.skill, status: { $in: ['submitted', 'expired'] }, _id: { $ne: attempt._id } }).select('score');
  const below = others.filter((o) => o.score < score).length;
  const percentile = others.length ? Math.round((below / others.length) * 100) : 100;

  attempt.answers = answers.slice(0, total).map((a) => (Number.isInteger(a) ? a : -1));
  attempt.correct = correct;
  attempt.score = score;
  attempt.percentile = percentile;
  attempt.submittedAt = new Date();
  attempt.status = late ? 'expired' : 'submitted';
  attempt.topicBreakdown = [...topics.values()];
  await attempt.save();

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
  const qs = await Question.find({ _id: { $in: attempt.questions } });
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
      tabSwitches: attempt.tabSwitches, topicBreakdown: attempt.topicBreakdown
    },
    review
  });
}));

module.exports = router;
