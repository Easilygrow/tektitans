const { TestAttempt, User } = require('../models');
const { findQuestions } = require('./questions');

const GRACE_SEC = 30;
const isExpired = (a) => Date.now() > a.startedAt.getTime() + (a.durationSec + GRACE_SEC) * 1000;
// Answers as stored: an option number, or -1 for a question left blank.
const cleanAnswers = (answers, total) => Array.from({ length: total }, (_, i) => (Array.isArray(answers) && Number.isInteger(answers[i]) ? answers[i] : -1));

// Grades an attempt, closes it and, for a full subject test, updates the candidate's verified score.
async function finishAttempt(attempt, { answers, status, endReason, submittedAt = new Date() }) {
  const total = attempt.questions.length;
  const given = cleanAnswers(answers, total);
  const qs = await findQuestions(attempt.questions);
  const byId = new Map(qs.map((q) => [String(q._id), q]));

  let correct = 0;
  const topics = new Map();
  attempt.questions.forEach((id, i) => {
    const q = byId.get(String(id));
    if (!q) return;
    const ok = given[i] === q.correctIndex;
    if (ok) correct++;
    const t = q.topic || 'General';
    const cur = topics.get(t) || { topic: t, correct: 0, total: 0 };
    cur.total++; if (ok) cur.correct++;
    topics.set(t, cur);
  });
  const score = total ? Math.round((correct / total) * 100) : 0;

  // Percentile among the same job's test takers, or the same skill (and topic) test's.
  const peers = attempt.job ? { job: attempt.job } : { skill: attempt.skill, topic: attempt.topic || null, level: attempt.level || null, job: null };
  const others = await TestAttempt.find({ ...peers, status: { $in: ['submitted', 'expired'] }, _id: { $ne: attempt._id } }).select('score');
  const below = others.filter((o) => o.score < score).length;
  const percentile = others.length ? Math.round((below / others.length) * 100) : 100;

  Object.assign(attempt, { answers: given, correct, score, percentile, submittedAt, status, endReason, topicBreakdown: [...topics.values()] });
  await attempt.save();

  const result = { resultId: attempt._id, score, correct, total, percentile, badgeEarned: false };
  // A job's own test does not change verified skill scores, nor does a topic test: it can be only a few questions long.
  if (attempt.job || attempt.topic) return result;
  // A test left without answering anything says nothing about the skill.
  if (status === 'expired' && given.every((a) => a < 0)) return result;

  // Verified score = the candidate's best score for that skill.
  const user = await User.findById(attempt.candidate);
  const prev = user.skillScores.find((s) => s.skill.toLowerCase() === attempt.skill.toLowerCase());
  if (!prev) { user.skillScores.push({ skill: attempt.skill, score, attempt: attempt._id }); result.badgeEarned = true; }
  else if (score > prev.score) { prev.score = score; prev.verifiedAt = new Date(); prev.attempt = attempt._id; result.badgeEarned = true; }
  if (!user.skills.some((s) => s.toLowerCase() === attempt.skill.toLowerCase())) user.skills.push(attempt.skill);
  await user.save();
  return result;
}

// Tests the candidate left until time ran out: grade them with the answers saved so far.
// Also repairs older ones that were closed without a score.
// Pages ask for several lists at once, so calls for the same candidate share one run.
const closing = new Map();
function closeOverdue(candidate) {
  const key = String(candidate);
  if (!closing.has(key)) closing.set(key, gradeOverdue(candidate).finally(() => closing.delete(key)));
  return closing.get(key);
}
async function gradeOverdue(candidate) {
  const list = await TestAttempt.find({ candidate, $or: [{ status: 'in_progress' }, { status: 'expired', submittedAt: null }] });
  for (const a of list) {
    if (a.status === 'in_progress' && !isExpired(a)) continue;
    await finishAttempt(a, { answers: a.answers, status: 'expired', endReason: 'time', submittedAt: new Date(a.startedAt.getTime() + a.durationSec * 1000) });
  }
}

module.exports = { isExpired, cleanAnswers, finishAttempt, closeOverdue };
