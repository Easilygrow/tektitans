const router = require('express').Router();
const { hasResume } = require('../utils/resume');
const mongoose = require('mongoose');
const { Question, TestAttempt, Job, Application } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { LEVELS, TESTABLE, IN_SKILL_TEST, findQuestions } = require('../utils/questions');
const { getCatalog, findSubject, takeTest } = require('../utils/aiTests');
const { isExpired, cleanAnswers, finishAttempt, closeOverdue } = require('../utils/attempts');
const { requireAuth, requireRole } = require('../middleware/auth');

const QUESTIONS_PER_TEST = 20;
const DEFAULT_TEST_MINUTES = 20; // practice tests, and job tests without their own time
const MIN_QUESTIONS = 5;
const RETAKE_COOLDOWN_HOURS = Number(process.env.RETAKE_COOLDOWN_HOURS ?? 24);

router.use(requireAuth, requireRole('candidate'));

const skillIs = (skill) => ({ $regex: `^${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' });
const testName = (a) => (a.topic ? `${a.skill} > ${a.topic}` : a.skill);
// The test the candidate can still resume, if any.
async function openAttempt(candidate) {
  const a = await TestAttempt.findOne({ candidate, status: 'in_progress' }).select('skill topic level job startedAt durationSec');
  return a && !isExpired(a) ? a : null;
}
const retakeAt = (lastAt) => {
  const next = lastAt ? new Date(new Date(lastAt).getTime() + RETAKE_COOLDOWN_HOURS * 3600000) : null;
  return next && next > new Date() ? next : null;
};

// GET /api/tests — AI's subjects (or, without AI, skills that have enough active questions), with the candidate's score.
router.get('/', ah(async (req, res) => {
  await closeOverdue(req.user._id);
  const catalog = await getCatalog({ create: true });
  const groups = catalog ? catalog.map((s) => ({ _id: s.name, count: QUESTIONS_PER_TEST, topics: s.topics })) : await Question.aggregate([
    { $match: { ...IN_SKILL_TEST } },
    { $group: { _id: '$skill', count: { $sum: 1 }, topics: { $addToSet: '$topic' } } },
    { $sort: { _id: 1 } }
  ]);
  const last = await TestAttempt.aggregate([
    { $match: { candidate: req.user._id, job: null, topic: null, status: { $ne: 'in_progress' } } },
    { $group: { _id: '$skill', lastAt: { $max: '$submittedAt' }, attempts: { $sum: 1 } } }
  ]);
  const lastMap = new Map(last.map((l) => [l._id, l]));
  const items = groups
    .filter((g) => g.count >= MIN_QUESTIONS)
    .map((g) => {
      const sc = req.user.skillScores.find((s) => s.skill.toLowerCase() === g._id.toLowerCase());
      const l = lastMap.get(g._id);
      return {
        skill: g._id,
        questionCount: Math.min(g.count, QUESTIONS_PER_TEST),
        minutes: DEFAULT_TEST_MINUTES,
        topics: g.topics.filter(Boolean),
        score: sc ? sc.score : null,
        verifiedAt: sc ? sc.verifiedAt : null,
        attempts: l ? l.attempts : 0,
        retakeAvailableAt: retakeAt(l && l.lastAt)
      };
    });
  res.json({ items, inProgress: await openAttempt(req.user._id) });
}));

// GET /api/tests/topics?skill= — the tests inside a subject: the full test first, then one per topic and level.
router.get('/topics', ah(async (req, res) => {
  const skill = String(req.query.skill || '').trim();
  if (!skill) throw new HttpError(400, 'Choose a skill');
  await closeOverdue(req.user._id);
  const subject = findSubject(await getCatalog({ create: true }), skill);
  const groups = subject ? subject.topics.flatMap((topic) => LEVELS.map((level) => ({ _id: { topic, level }, count: QUESTIONS_PER_TEST, skill: subject.name }))) : await Question.aggregate([
    { $match: { ...IN_SKILL_TEST, skill: skillIs(skill) } },
    { $group: { _id: { topic: '$topic', level: '$difficulty' }, count: { $sum: 1 }, skill: { $first: '$skill' } } }
  ]);
  if (!groups.length) throw new HttpError(404, `There are no ${skill} tests yet`);
  const name = groups[0].skill;

  const [done, open] = await Promise.all([
    TestAttempt.find({ candidate: req.user._id, job: null, skill: skillIs(name), status: { $ne: 'in_progress' }, submittedAt: { $ne: null } })
      .sort({ submittedAt: -1 }).select('topic level score submittedAt').lean(),
    openAttempt(req.user._id)
  ]);
  const card = (topic, level, count) => {
    const same = (a) => (a.topic || null) === topic && (a.level || null) === level;
    const mine = done.filter(same);
    const running = !!open && !open.job && open.skill.toLowerCase() === name.toLowerCase() && same(open);
    return {
      topic, level,
      questionCount: Math.min(count, QUESTIONS_PER_TEST),
      minutes: DEFAULT_TEST_MINUTES,
      status: running ? 'in_progress' : mine.length ? 'completed' : 'new',
      score: mine.length ? Math.max(...mine.map((a) => a.score || 0)) : null,
      attempts: mine.length,
      lastAt: mine.length ? mine[0].submittedAt : null,
      resultId: mine.length ? mine[0]._id : null,
      retakeAvailableAt: retakeAt(mine.length && mine[0].submittedAt)
    };
  };
  const total = groups.reduce((n, g) => n + g.count, 0);
  const items = groups
    .filter((g) => g._id.topic)
    .sort((a, b) => a._id.topic.localeCompare(b._id.topic) || LEVELS.indexOf(a._id.level) - LEVELS.indexOf(b._id.level))
    .map((g) => card(g._id.topic, g._id.level, g.count));
  if (total >= MIN_QUESTIONS) items.unshift(card(null, null, total));
  res.json({ skill: name, items, inProgress: open });
}));

function publicAttempt(attempt, questions) {
  const elapsed = Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000);
  return {
    _id: attempt._id,
    skill: attempt.skill,
    topic: attempt.topic,
    level: attempt.level,
    durationSec: attempt.durationSec,
    remainingSec: Math.max(0, attempt.durationSec - elapsed),
    tabSwitches: attempt.tabSwitches,
    answers: attempt.answers, // saved so far, for resuming
    questions: questions.map((q) => ({ _id: q._id, text: q.text, options: q.options, skill: q.skill, topic: q.topic, difficulty: q.difficulty }))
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
    if (String(existing.job) === String(job._id)) {
      const qs = await Question.find({ _id: { $in: existing.questions } });
      const ordered = existing.questions.map((id) => qs.find((q) => String(q._id) === String(id))).filter(Boolean);
      return res.json({ attempt: publicAttempt(existing, ordered), resumed: true });
    }
    throw new HttpError(409, `Finish your ${testName(existing)} test first`);
  }

  const ids = [...new Set(job.testBlocks.flatMap((b) => b.questions.map(String)))];
  const pool = await Question.find({ _id: { $in: ids }, status: 'active', ...TESTABLE });
  if (!pool.length) throw new HttpError(400, 'This job’s test is not available right now');
  // Shuffle the order for each candidate.
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const attempt = await TestAttempt.create({
    candidate: req.user._id, skill: job.title, job: job._id,
    questions: pool.map((q) => q._id), durationSec: (job.testMinutes || DEFAULT_TEST_MINUTES) * 60
  });
  await Question.updateMany({ _id: { $in: attempt.questions } }, { $inc: { usage: 1 } });
  res.status(201).json({ attempt: publicAttempt(attempt, pool) });
}

// POST /api/tests/start { skill }, { skill, topic, level } or { jobId }
router.post('/start', ah(async (req, res) => {
  await closeOverdue(req.user._id);
  if (req.body && req.body.jobId) return startJobTest(req, res, req.body.jobId);
  let skill = String((req.body && req.body.skill) || '').trim();
  if (!skill) throw new HttpError(400, 'Choose a skill');
  // One topic at one level, or the full subject test (the only one that gives a verified score).
  const topic = String(req.body.topic || '').trim() || null;
  const level = topic ? String(req.body.level || '') : null;
  if (topic && !LEVELS.includes(level)) throw new HttpError(400, 'Choose a level');
  // Only subjects and topics on AI's list are sent to AI; anything else can only come from the question bank.
  const subject = findSubject(await getCatalog({ create: true }), skill);
  if (subject) skill = subject.name;

  const existing = await TestAttempt.findOne({ candidate: req.user._id, status: 'in_progress' });
  if (existing) {
    if (!existing.job && existing.skill.toLowerCase() === skill.toLowerCase() && (existing.topic || null) === topic && (existing.level || null) === level) {
      const qs = await findQuestions(existing.questions);
      const ordered = existing.questions.map((id) => qs.find((q) => String(q._id) === String(id))).filter(Boolean);
      return res.json({ attempt: publicAttempt(existing, ordered), resumed: true });
    }
    throw new HttpError(409, `Finish your ${testName(existing)} test first`);
  }

  const last = await TestAttempt.findOne({ candidate: req.user._id, skill, topic, level, job: null, status: { $ne: 'in_progress' } }).sort({ submittedAt: -1 });
  if (last && last.submittedAt && RETAKE_COOLDOWN_HOURS > 0) {
    const next = last.submittedAt.getTime() + RETAKE_COOLDOWN_HOURS * 3600000;
    if (Date.now() < next) throw new HttpError(429, `You can retake the ${testName({ skill, topic })} test after ${new Date(next).toLocaleString('en-IN')}`);
  }

  let pool = null;
  const byAi = !!subject && (!topic || subject.topics.includes(topic));
  if (byAi) {
    const r = await takeTest(req.user._id, subject, { topic, level }, { size: QUESTIONS_PER_TEST, min: MIN_QUESTIONS });
    if (r.preparing) return res.status(202).json({ preparing: true }); // the page asks again every few seconds
    pool = r.questions || null;
  }
  const fromAi = !!pool;
  pool ||= await Question.aggregate([
    { $match: { ...IN_SKILL_TEST, skill: skillIs(skill), ...(topic ? { topic, difficulty: level } : {}) } },
    { $sample: { size: QUESTIONS_PER_TEST } }
  ]);
  if (pool.length < (topic ? 1 : MIN_QUESTIONS)) throw byAi ? new HttpError(503, 'We could not prepare this test right now. Please try again in a few minutes.') : new HttpError(400, 'This test is not available yet');

  const attempt = await TestAttempt.create({
    candidate: req.user._id,
    skill: pool[0].skill,
    ...(topic ? { topic, level } : {}),
    questions: pool.map((q) => q._id),
    durationSec: DEFAULT_TEST_MINUTES * 60
  });
  if (!fromAi) await Question.updateMany({ _id: { $in: attempt.questions } }, { $inc: { usage: 1 } });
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

// PUT /api/tests/:id/answers { answers } — saved as the candidate goes, so a test left until time runs out can be graded
router.put('/:id/answers', ah(async (req, res) => {
  const attempt = await TestAttempt.findOne({ _id: req.params.id, candidate: req.user._id, status: 'in_progress' }).select('questions startedAt durationSec');
  if (!attempt || isExpired(attempt)) throw new HttpError(404, 'This test is closed');
  // Checks the status again: a submit may have come in between.
  await TestAttempt.updateOne({ _id: attempt._id, status: 'in_progress' }, { answers: cleanAnswers(req.body && req.body.answers, attempt.questions.length) });
  res.json({ saved: true });
}));

// POST /api/tests/:id/submit { answers: [optionIndex|null...] }
router.post('/:id/submit', ah(async (req, res) => {
  const attempt = await TestAttempt.findOne({ _id: req.params.id, candidate: req.user._id });
  if (!attempt) throw new HttpError(404, 'Test not found');
  if (attempt.status !== 'in_progress') throw new HttpError(400, 'This test was already submitted');

  const late = isExpired(attempt);
  const reason = req.body && req.body.reason;
  const result = await finishAttempt(attempt, {
    answers: req.body && req.body.answers,
    status: late ? 'expired' : 'submitted',
    endReason: late ? 'time' : ['time', 'tab-switch', 'fullscreen-exit'].includes(reason) ? reason : 'manual'
  });
  res.json({ ...result, late, jobId: attempt.job });
}));

// GET /api/tests/attempts — history
router.get('/attempts', ah(async (req, res) => {
  await closeOverdue(req.user._id);
  const items = await TestAttempt.find({ candidate: req.user._id, status: { $ne: 'in_progress' } })
    .sort({ submittedAt: -1 }).select('skill topic level job score correct percentile startedAt submittedAt questions answers status').lean();
  // Topics and levels the candidate actually answered questions from; a topic test has just its own.
  const qs = await findQuestions(items.flatMap((a) => a.questions), 'topic difficulty');
  const byId = new Map(qs.map((q) => [String(q._id), q]));
  res.json({
    items: items.map(({ questions, answers, ...a }) => {
      const answered = questions.filter((_, i) => answers && answers[i] >= 0).map((id) => byId.get(String(id))).filter(Boolean);
      return {
        ...a,
        total: questions.length,
        topics: a.topic ? [a.topic] : [...new Set(answered.map((q) => q.topic).filter(Boolean))].sort(),
        levels: a.level ? [a.level] : LEVELS.filter((l) => answered.some((q) => q.difficulty === l))
      };
    })
  });
}));

// GET /api/tests/attempts/:id — result with answers revealed
router.get('/attempts/:id', ah(async (req, res) => {
  await closeOverdue(req.user._id);
  const attempt = await TestAttempt.findOne({ _id: req.params.id, candidate: req.user._id });
  if (!attempt) throw new HttpError(404, 'Result not found');
  if (attempt.status === 'in_progress') throw new HttpError(400, 'Submit the test to see the result');
  // A job's own test keeps its answers hidden, so the job's questions don't spread to other applicants.
  const qs = attempt.job ? [] : await findQuestions(attempt.questions);
  const review = attempt.questions.map((id, i) => {
    const q = qs.find((x) => String(x._id) === String(id));
    if (!q) return null;
    return { text: q.text, options: q.options, topic: q.topic, correctIndex: q.correctIndex, yourAnswer: attempt.answers[i], explanation: q.explanation };
  }).filter(Boolean);
  const durationTaken = attempt.submittedAt ? Math.round((attempt.submittedAt - attempt.startedAt) / 1000) : null;
  res.json({
    attempt: {
      _id: attempt._id, skill: attempt.skill, topic: attempt.topic, level: attempt.level, score: attempt.score, correct: attempt.correct, total: attempt.questions.length,
      percentile: attempt.percentile, status: attempt.status, submittedAt: attempt.submittedAt, durationTaken,
      tabSwitches: attempt.tabSwitches, topicBreakdown: attempt.topicBreakdown, job: attempt.job, endReason: attempt.endReason
    },
    review
  });
}));

module.exports = router;
