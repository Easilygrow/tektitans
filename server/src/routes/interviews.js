// AI mock interview: AI (Claude Haiku 5.5) asks open questions on a subject, the candidate answers in their own words
// (typed, or spoken and transcribed in the browser), and AI marks each answer with feedback. There is no question bank here.
const router = require('express').Router();
const mongoose = require('mongoose');
const { MockInterview } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { LEVELS, clean, keyOf } = require('../utils/questions');
const { getCatalog } = require('../utils/aiTests');
const { personalSkills } = require('../utils/domains');
const { generateInterviewQuestions, reviewInterview, COMMUNICATION } = require('../utils/ai');
const { requireAuth, requireRole } = require('../middleware/auth');

const QUESTIONS = 5;
const MAX_ANSWER = 3000;
const perDay = () => Number(process.env.MOCK_INTERVIEWS_PER_DAY) || 5;
const REVIEW_STALE_MS = 5 * 60000; // a review cut off (for example by a server restart) can be tried again after this

router.use(requireAuth, requireRole('candidate'));

const mine = (req, id) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Interview not found');
  return { _id: id, candidate: req.user._id };
};
const cleanAnswers = (list, n) => Array.from({ length: n }, (_, i) => String((Array.isArray(list) && list[i]) || '').trim().slice(0, MAX_ANSWER));

function publicInterview(iv) {
  const done = iv.status === 'completed';
  return {
    _id: iv._id, skill: iv.skill, level: iv.level, status: iv.status,
    questions: iv.questions.map((q, i) => ({
      text: q.text, topic: q.topic, answer: (iv.answers && iv.answers[i]) || '',
      ...(done && iv.feedback[i] ? iv.feedback[i] : {})
    })),
    score: done ? iv.score : null, summary: done ? iv.summary : null,
    createdAt: iv.createdAt, submittedAt: iv.submittedAt || null
  };
}

// GET /api/interviews — the candidate's interviews (newest first) and the subjects they can pick.
router.get('/', ah(async (req, res) => {
  const items = await MockInterview.find({ candidate: req.user._id, status: { $ne: 'discarded' } }).sort({ createdAt: -1 }).limit(50)
    .select('skill level status score questions createdAt submittedAt').lean();
  const own = personalSkills(req.user).map((o) => o.name).filter((n) => keyOf(n) !== keyOf(COMMUNICATION));
  const catalog = (await getCatalog()) || [];
  const seen = new Set([COMMUNICATION, ...own].map(keyOf));
  const others = catalog.map((s) => s.name).filter((n) => !seen.has(keyOf(n)));
  res.json({
    items: items.map((i) => ({ _id: i._id, skill: i.skill, level: i.level, status: i.status, score: i.status === 'completed' ? i.score : null, questionCount: i.questions.length, createdAt: i.createdAt, submittedAt: i.submittedAt || null })),
    subjects: { general: [COMMUNICATION], own, others }, // Communication (HR round) is the default
    questionsPerInterview: QUESTIONS,
    perDay: perDay()
  });
}));

// POST /api/interviews { skill, level } — AI writes the questions; the interview starts at once.
router.post('/', ah(async (req, res) => {
  const level = String((req.body && req.body.level) || 'easy');
  if (!LEVELS.includes(level)) throw new HttpError(400, 'Choose a level');
  const asked = clean(req.body && req.body.skill, 40);
  if (!asked) throw new HttpError(400, 'Choose a subject');
  // Only the candidate's own skills or the skill test subjects: the name goes into the AI's instructions.
  const known = [COMMUNICATION, ...personalSkills(req.user).map((o) => o.name), ...((await getCatalog()) || []).map((s) => s.name)];
  const skill = known.find((n) => keyOf(n) === keyOf(asked));
  if (!skill) throw new HttpError(400, 'Pick a subject from the list, or add it to your profile skills first');

  const open = await MockInterview.findOne({ candidate: req.user._id, status: { $in: ['in_progress', 'reviewing'] } });
  if (open) throw new HttpError(409, `Finish or discard your ${open.skill} interview first`, { interviewId: open._id });
  if (await MockInterview.countDocuments({ candidate: req.user._id, createdAt: { $gt: new Date(Date.now() - 86400000) } }) >= perDay()) {
    throw new HttpError(429, `You can start up to ${perDay()} mock interviews in 24 hours. Come back later for more.`);
  }

  const before = await MockInterview.find({ candidate: req.user._id, skill }).sort({ createdAt: -1 }).limit(4).select('questions').lean();
  const existing = before.flatMap((b) => b.questions.map((q) => q.text.slice(0, 200)));
  const questions = await generateInterviewQuestions({ skill, level, count: QUESTIONS, existing });
  if (questions.length < 3) throw new HttpError(502, 'We could not prepare the interview right now. Please try again.');
  const iv = await MockInterview.create({ candidate: req.user._id, skill, level, questions, answers: questions.map(() => '') });
  res.status(201).json({ interview: publicInterview(iv) });
}));

// GET /api/interviews/:id
router.get('/:id', ah(async (req, res) => {
  const iv = await MockInterview.findOne(mine(req, req.params.id)).lean();
  if (!iv) throw new HttpError(404, 'Interview not found');
  res.json({ interview: publicInterview(iv) });
}));

// PUT /api/interviews/:id/answers { answers } — saved as the candidate goes, so they can come back to it.
router.put('/:id/answers', ah(async (req, res) => {
  const iv = await MockInterview.findOne({ ...mine(req, req.params.id), status: 'in_progress' }).select('questions');
  if (!iv) throw new HttpError(404, 'This interview is closed');
  await MockInterview.updateOne({ _id: iv._id, status: 'in_progress' }, { answers: cleanAnswers(req.body && req.body.answers, iv.questions.length) });
  res.json({ saved: true });
}));

// POST /api/interviews/:id/submit { answers } — AI marks the answers. If AI fails, the interview stays open to try again.
router.post('/:id/submit', ah(async (req, res) => {
  const q = mine(req, req.params.id);
  const iv = await MockInterview.findOne(q).lean();
  if (!iv) throw new HttpError(404, 'Interview not found');
  if (iv.status === 'completed') throw new HttpError(400, 'This interview was already reviewed');
  const answers = cleanAnswers(req.body && req.body.answers, iv.questions.length);
  if (!answers.some(Boolean)) throw new HttpError(400, 'Answer at least one question before you finish');

  // Takes the interview for review once, so a double click does not mark it twice.
  const taken = await MockInterview.findOneAndUpdate(
    { ...q, $or: [{ status: 'in_progress' }, { status: 'reviewing', updatedAt: { $lt: new Date(Date.now() - REVIEW_STALE_MS) } }] },
    { status: 'reviewing', answers }
  );
  if (!taken) throw new HttpError(409, 'This interview is being reviewed. Wait a moment and open it again.');

  let review;
  try {
    review = await reviewInterview({ skill: iv.skill, level: iv.level, items: iv.questions.map((x, i) => ({ text: x.text, answer: answers[i] })) });
  } catch (e) {
    await MockInterview.updateOne({ _id: iv._id, status: 'reviewing' }, { status: 'in_progress' }).catch(() => {});
    throw e;
  }
  const total = review.feedback.reduce((n, f) => n + f.score, 0);
  const update = {
    status: 'completed', feedback: review.feedback, summary: review.summary,
    score: Math.round((total / (10 * iv.questions.length)) * 100), submittedAt: new Date()
  };
  await MockInterview.updateOne({ _id: iv._id }, update);
  res.json({ interview: publicInterview({ ...iv, ...update, answers }) });
}));

// DELETE /api/interviews/:id — discard an unfinished interview.
router.delete('/:id', ah(async (req, res) => {
  const iv = await MockInterview.findOne({ ...mine(req, req.params.id), status: 'in_progress' }).select('_id');
  if (!iv) throw new HttpError(404, 'Only an unfinished interview can be discarded');
  // Kept (not deleted), so it still counts towards the daily limit.
  await MockInterview.updateOne({ _id: iv._id, status: 'in_progress' }, { status: 'discarded' });
  res.json({ deleted: true });
}));

module.exports = router;
