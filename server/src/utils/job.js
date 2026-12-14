const mongoose = require('mongoose');
const { HttpError, pick, toList } = require('./http');
const { LEVELS, TESTABLE } = require('./questions');

// Shared by the employer and super admin job forms.
const JOB_FIELDS = ['title', 'description', 'location', 'workMode', 'ctcMin', 'ctcMax', 'experienceMin', 'experienceMax', 'openings', 'deadline', 'eligibility', 'hiringProcess', 'screening', 'employmentType', 'joining', 'applyMode', 'applyUrl'];
const JOB_LISTS = ['responsibilities', 'requirements', 'perks', 'selectionSteps'];
const EMPLOYMENT_TYPES = ['full-time', 'internship', 'contract', 'part-time'];
// Accepts an array or one-item-per-line text; trims, drops blanks, caps count and length.
const cleanList = (v, max = 12) => (Array.isArray(v) ? v : String(v || '').split('\n'))
  .map((s) => String(s).replace(/^[\s•*-]+/, '').trim().slice(0, 200)).filter(Boolean).slice(0, max);

// opts.canTest: the poster may use the job test (a company with any plan, or the super admin).
function readJobBody(body, { canTest = true } = {}) {
  const data = pick(body || {}, JOB_FIELDS);
  if (body.skills !== undefined) data.skills = [...new Set(toList(body.skills))].slice(0, 15);
  if (body.minScores !== undefined) {
    data.minScores = (Array.isArray(body.minScores) ? body.minScores : [])
      .filter((m) => m && m.skill && m.score !== '' && m.score !== undefined)
      .map((m) => ({ skill: String(m.skill).trim(), score: Math.max(0, Math.min(100, Number(m.score))) }));
  }
  for (const k of ['ctcMin', 'ctcMax', 'experienceMin', 'experienceMax', 'openings']) if (data[k] !== undefined && data[k] !== '') data[k] = Number(data[k]);
  if (data.deadline === '') data.deadline = null;
  if (data.ctcMin !== undefined && data.ctcMax !== undefined && data.ctcMin > data.ctcMax) throw new HttpError(400, 'Minimum CTC cannot be more than maximum CTC');
  if (data.experienceMin !== undefined && data.experienceMax !== undefined && data.experienceMin > data.experienceMax) throw new HttpError(400, 'Minimum experience cannot be more than maximum');
  for (const k of JOB_LISTS) if (body[k] !== undefined) data[k] = cleanList(body[k], k === 'selectionSteps' ? 16 : 12);
  if (data.employmentType !== undefined && !EMPLOYMENT_TYPES.includes(data.employmentType)) throw new HttpError(400, 'Choose a valid employment type');
  // Reject is always part of the selection process (shown by default); the old per-job switch is ignored.
  data.rejectStep = true;
  if (data.joining !== undefined) {
    data.joining = String(data.joining).trim().slice(0, 60);
    // The form sends a number of days: saved as "15 days" ("Immediate" for 0).
    if (/^\d+$/.test(data.joining)) { const n = Math.min(Number(data.joining), 365); data.joining = n === 0 ? 'Immediate' : `${n} ${n === 1 ? 'day' : 'days'}`; }
  }
  if (data.applyMode !== undefined) {
    if (!['direct', 'test', 'external'].includes(data.applyMode)) throw new HttpError(400, 'Choose how candidates apply');
    if (data.applyMode === 'external') {
      data.applyUrl = String(data.applyUrl || '').trim();
      if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(data.applyUrl) || data.applyUrl.length > 500) throw new HttpError(400, 'Enter the company application link, starting with https://');
      data.screening = 'none';
    } else {
      data.applyUrl = '';
      // Direct apply may still carry minimum scores, used only to highlight applicants.
      data.screening = data.applyMode === 'test' ? 'test' : (data.minScores || []).length ? 'minScore' : 'none';
    }
    if (data.applyMode === 'test') {
      if (!canTest) throw new HttpError(403, 'Choose a plan to use the job test', { needsPlan: true });
      // The job's own test replaces the old "tested skill + cutoff" rows.
      data.minScores = [];
      // New jobs: AI writes the test from the chosen skills. Older jobs may still send questions picked from the bank.
      if (body.aiTest) { data.aiTest = require('./jobAiTest').readAiTest(body.aiTest); data.testBlocks = []; }
      else { data.testBlocks = readTestBlocks(body.testBlocks); data.aiTest = undefined; }
      const cutoff = body.testCutoff === undefined || body.testCutoff === '' ? 60 : Number(body.testCutoff);
      if (!Number.isFinite(cutoff) || cutoff < 0 || cutoff > 100) throw new HttpError(400, 'The pass cutoff must be between 0 and 100');
      data.testCutoff = Math.round(cutoff);
      const minutes = Number(body.testMinutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) throw new HttpError(400, 'Set the test time in whole minutes, from 1 to 180');
      data.testMinutes = minutes;
      data.testAutoReject = body.testAutoReject === true || body.testAutoReject === 'true';
    } else {
      data.testBlocks = [];
      data.aiTest = undefined;
      data.testCutoff = undefined;
      data.testMinutes = undefined;
      data.testAutoReject = false;
    }
  }
  if (data.screening === 'none') data.minScores = [];
  if (data.screening === 'minScore' && data.minScores && !data.minScores.length) throw new HttpError(400, 'Add at least one minimum skill score, or choose no screening');
  return data;
}

const MAX_TEST_QUESTIONS = 60;
const isId = (v) => mongoose.isValidObjectId(v);

// Shape check only; checkJobTest() confirms the subjects, topics and questions exist.
function readTestBlocks(raw) {
  const blocks = (Array.isArray(raw) ? raw : []).slice(0, 20).map((b, i) => {
    const n = i + 1;
    if (!b || !isId(b.subject)) throw new HttpError(400, `Test ${n}: choose a subject`);
    if (!isId(b.topic)) throw new HttpError(400, `Test ${n}: choose a topic`);
    if (!LEVELS.includes(b.difficulty)) throw new HttpError(400, `Test ${n}: choose a severity`);
    const questions = [...new Set((Array.isArray(b.questions) ? b.questions : []).map(String))].filter(isId);
    if (!questions.length) throw new HttpError(400, `Test ${n}: add at least one question`);
    return { subject: String(b.subject), topic: String(b.topic), difficulty: b.difficulty, questions };
  });
  if (!blocks.length) throw new HttpError(400, 'Add at least one test with questions, or choose another way to apply');
  const all = blocks.flatMap((b) => b.questions);
  if (new Set(all).size > MAX_TEST_QUESTIONS) throw new HttpError(400, `A job test can have at most ${MAX_TEST_QUESTIONS} questions`);
  return blocks;
}

// Confirms every picked question is an active single-answer question in its block's subject and topic.
// scope: which questions the poster may use (see questionScope).
async function checkJobTest(data, scope = { company: null }) {
  if (!data.testBlocks || !data.testBlocks.length) return;
  const { Topic, Question } = require('../models');
  for (const [i, b] of data.testBlocks.entries()) {
    if (!await Topic.exists({ _id: b.topic, subject: b.subject })) throw new HttpError(400, `Test ${i + 1}: choose a topic under the selected subject`);
    const found = await Question.countDocuments({ _id: { $in: b.questions }, subject: b.subject, topicRef: b.topic, status: 'active', ...TESTABLE, ...scope });
    if (found !== b.questions.length) throw new HttpError(400, `Test ${i + 1}: some picked questions are no longer available. Open the question list and pick again.`);
  }
}

function requireJobBasics(data) {
  for (const k of ['title', 'description', 'location']) if (!data[k]) throw new HttpError(400, `${k[0].toUpperCase() + k.slice(1)} is required`);
  if (!data.skills || !data.skills.length) throw new HttpError(400, 'Add at least one skill');
}

module.exports = { readJobBody, requireJobBasics, checkJobTest };

// ---------- selection process ----------
// A job's steps, or a default pipeline for jobs posted without one.
const DEFAULT_STEPS = ['Shortlisted', 'Interview', 'Offer'];
const stepsOf = (job) => (job.selectionSteps && job.selectionSteps.length ? job.selectionSteps : DEFAULT_STEPS);
// The overall status a step counts as, for the funnel tiles and the candidate's view.
function statusForStep(step, i, steps) {
  if (/offer|hired|selected|joining/i.test(step) || i === steps.length - 1) return 'offer';
  if (/interview|round|discussion|hr|technical|assignment|meet/i.test(step)) return 'interview';
  return 'shortlisted';
}

// Moves an application to a step of the job's selection process, or to 'applied' / 'rejected'.
function setStage(app, job, stage, by, { interviewAt, interviewNote } = {}) {
  const steps = stepsOf(job);
  let status;
  if (stage === 'applied') { status = 'applied'; stage = undefined; }
  else if (stage === 'rejected') {
    status = 'rejected'; stage = undefined;
  }
  else {
    const i = steps.findIndex((s) => s.toLowerCase() === String(stage || '').toLowerCase());
    if (i < 0) throw new HttpError(400, 'Choose a step from this job’s selection process');
    stage = steps[i];
    status = statusForStep(stage, i, steps);
  }
  if (status === 'interview' && interviewAt) {
    const d = new Date(interviewAt);
    if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid interview date');
    app.interviewAt = d;
  }
  if (status === 'interview' && interviewNote !== undefined) app.interviewNote = String(interviewNote).slice(0, 300);
  if (app.status !== status || app.stage !== stage) app.history.push({ status, stage, by });
  app.status = status;
  app.stage = stage;
}

module.exports.stepsOf = stepsOf;
module.exports.setStage = setStage;

// Rejection is final, for the company and the super admin alike: a rejected application keeps that status.
module.exports.REJECTED_FINAL = 'This candidate has been rejected. A rejected application can’t be moved to another status.';
module.exports.ALL_REJECTED = 'All the selected candidates are already rejected, and rejected applications can’t be changed.';
