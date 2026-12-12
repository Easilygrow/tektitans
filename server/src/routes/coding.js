// Coding practice for tech candidates (the Coding tab of the practice hub). AI writes a function-based problem
// (data structures and algorithms) for a level; the candidate solves it in JavaScript or Python in the browser, where their code also runs
// against the tests. The server keeps the problem, the code and the scores. Practice only: not shown to employers.
const router = require('express').Router();
const mongoose = require('mongoose');
const { CodingAttempt } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { LEVELS } = require('../utils/questions');
const { LANGUAGES, LANGUAGE_NAMES, generateProblem, generateSqlProblem, starters } = require('../utils/coding');
const { requireAuth, requireRole } = require('../middleware/auth');

const perDay = () => Number(process.env.CODING_PER_DAY) || 10;
const MAX_CODE = 50000;
const generating = new Set(); // candidates whose problem is being written now (one at a time)

router.use(requireAuth, requireRole('candidate'));

const mine = (req, id) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Problem not found');
  return { _id: id, candidate: req.user._id, status: 'open' };
};

function shape(a) {
  const p = a.problem || {};
  return {
    _id: a._id, skill: a.skill, track: p.kind === 'sql' ? 'sql' : 'dsa', level: a.level, language: a.language, title: p.title, topic: p.topic,
    submissions: a.submissions, lastScore: a.lastScore, bestScore: a.bestScore, solved: a.solved, createdAt: a.createdAt, submittedAt: a.submittedAt || null
  };
}
const full = (a) => ({
  ...shape(a), track: a.problem && a.problem.kind === 'sql' ? 'sql' : 'dsa', problem: a.problem, starters: starters(a.problem),
  code: { javascript: (a.code && a.code.javascript) || '', python: (a.code && a.code.python) || '', sql: (a.code && a.code.sql) || '' }, lastResults: a.lastResults || []
});

// GET /api/coding — the candidate's problems and the daily limit.
router.get('/', ah(async (req, res) => {
  const items = await CodingAttempt.find({ candidate: req.user._id, status: 'open' }).sort({ createdAt: -1 }).limit(100)
    .select('skill level language problem.title problem.topic problem.kind submissions lastScore bestScore solved createdAt submittedAt').lean();
  const used = await CodingAttempt.countDocuments({ candidate: req.user._id, createdAt: { $gt: new Date(Date.now() - 86400000) } });
  res.json({ items: items.map(shape), languages: LANGUAGES, perDay: perDay(), usedToday: used });
}));

// POST /api/coding { level, language } — AI writes a new problem.
router.post('/', ah(async (req, res) => {
  const b = req.body || {};
  const level = String(b.level || 'easy');
  if (!LEVELS.includes(level)) throw new HttpError(400, 'Choose a level');
  const language = LANGUAGES.includes(b.language) ? b.language : 'javascript';
  // No skill to choose: general problem solving (data structures and algorithms), like HackerRank. Stored as the language.
  const skill = LANGUAGE_NAMES[language];
  const key = String(req.user._id);
  if (generating.has(key)) throw new HttpError(409, 'Your last problem is still being written. Wait a few seconds.');
  if (await CodingAttempt.countDocuments({ candidate: req.user._id, createdAt: { $gt: new Date(Date.now() - 86400000) } }) >= perDay()) {
    throw new HttpError(429, `You can start up to ${perDay()} coding problems in 24 hours. Come back later for more.`);
  }
  generating.add(key);
  try {
    const before = await CodingAttempt.find({ candidate: req.user._id }).sort({ createdAt: -1 }).limit(20).select('problem.title').lean();
    const existing = before.map((x) => x.problem && x.problem.title).filter(Boolean);
    const problem = language === 'sql' ? await generateSqlProblem({ level, existing }) : await generateProblem({ level, language, existing });
    const a = await CodingAttempt.create({ candidate: req.user._id, skill, level, language, problem });
    res.status(201).json({ attempt: full(a) });
  } finally { generating.delete(key); }
}));

// GET /api/coding/:id
router.get('/:id', ah(async (req, res) => {
  const a = await CodingAttempt.findOne(mine(req, req.params.id)).lean();
  if (!a) throw new HttpError(404, 'Problem not found');
  res.json({ attempt: full(a) });
}));

// A SQL problem takes SQL only; a DSA problem takes JavaScript or Python.
const codeOf = (b, a) => {
  if (a && (a.problem && a.problem.kind === 'sql') !== (b && b.language === 'sql')) throw new HttpError(400, 'Use the language of this problem');
  const language = LANGUAGES.includes(b && b.language) ? b.language : null;
  if (!language) throw new HttpError(400, 'Choose a language');
  return { language, code: String((b && b.code) || '').slice(0, MAX_CODE) };
};

// PUT /api/coding/:id/code { language, code } — saved as the candidate types.
router.put('/:id/code', ah(async (req, res) => {
  const a = await CodingAttempt.findOne(mine(req, req.params.id)).select('_id problem.kind');
  if (!a) throw new HttpError(404, 'Problem not found');
  const { language, code } = codeOf(req.body, a);
  await CodingAttempt.updateOne({ _id: a._id }, { $set: { [`code.${language}`]: code, language } });
  res.json({ saved: true });
}));

// POST /api/coding/:id/submit { language, code, results: [true|false per test] } — the browser ran every test.
router.post('/:id/submit', ah(async (req, res) => {
  const a = await CodingAttempt.findOne(mine(req, req.params.id)).lean();
  if (!a) throw new HttpError(404, 'Problem not found');
  const { language, code } = codeOf(req.body, a);
  const total = a.problem.tests.length;
  const results = (req.body && req.body.results) || [];
  if (!Array.isArray(results) || results.length !== total) throw new HttpError(400, 'Run all the tests before you submit');
  if (!code.trim()) throw new HttpError(400, 'Write your code before you submit');
  const passed = results.filter((x) => x === true).length;
  const submissions = (a.submissions || 0) + 1;
  const score = Math.round((passed / total) * 100);
  const update = {
    $set: { [`code.${language}`]: code, language, lastScore: score, lastResults: results.map((x) => x === true), submittedAt: new Date(), bestScore: Math.max(a.bestScore || 0, score), solved: a.solved || passed === total },
    $inc: { submissions: 1 }
  };
  await CodingAttempt.updateOne({ _id: a._id }, update);
  res.json({ attempt: shape({ ...a, ...update.$set, submissions }), passed, total, score });
}));

// DELETE /api/coding/:id — remove from the list (still counts towards the daily limit).
router.delete('/:id', ah(async (req, res) => {
  const a = await CodingAttempt.findOne(mine(req, req.params.id)).select('_id');
  if (!a) throw new HttpError(404, 'Problem not found');
  await CodingAttempt.updateOne({ _id: a._id }, { status: 'discarded' });
  res.json({ deleted: true });
}));

module.exports = router;
