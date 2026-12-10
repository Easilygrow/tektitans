// Skill tests written by AI, with no admin step: the subject and topic list, and new questions for every test.
// Everything falls back to the question bank while AI is not set up or not answering.
const { AiCatalog, AiQuestion, AiTest, Question } = require('../models');
const { HttpError } = require('./http');
const { IN_SKILL_TEST, clean, keyOf } = require('./questions');
const { generateCatalog, generateSubjectTopics, generateQuestions, checkAnswers } = require('./ai');

// A few more than a test needs (20 -> 26): questions that fail the answer check are dropped.
const askFor = (size) => Math.ceil(size * 1.3);
const REFRESH_DAYS = 30;
const MAX_SUBJECTS = 400; // grows with candidates' own skills
const MAX_TOPICS = 12;
const STALE_MIN = 4; // a test still "preparing" after this was cut off (for example by a server restart)
const perDay = () => Number(process.env.AI_TESTS_PER_DAY) || 10;

// After "AI is not set up", go straight to the question bank for a minute instead of asking again on every page.
let pausedUntil = 0;
const noteError = (where, e) => { if (e.status === 503) pausedUntil = Date.now() + 60000; console.error(`[ai-tests] ${where}:`, e.message); };

// ---------- subjects and topics ----------
// Adds new subjects and topics to a list. Nothing is renamed or removed: scores and jobs refer to these names.
function mergeCatalog(base, extra) {
  const out = base.map((s) => ({ name: s.name, topics: [...s.topics] }));
  for (const s of extra) {
    const name = clean(s.name, 40);
    if (!name) continue;
    let cur = out.find((x) => keyOf(x.name) === keyOf(name));
    if (!cur) { if (out.length >= MAX_SUBJECTS) continue; cur = { name, topics: [] }; out.push(cur); }
    for (const t of s.topics || []) {
      const topic = clean(t, 80);
      if (topic && cur.topics.length < MAX_TOPICS && !cur.topics.some((x) => keyOf(x) === keyOf(topic))) cur.topics.push(topic);
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

let building = null;
function buildCatalog(stored) {
  building ||= (async () => {
    const bank = await Question.aggregate([{ $match: IN_SKILL_TEST }, { $group: { _id: '$skill', topics: { $addToSet: '$topic' } } }]);
    const base = mergeCatalog(stored ? stored.subjects : [], bank.map((b) => ({ name: b._id, topics: b.topics.filter(Boolean) })));
    const subjects = mergeCatalog(base, await generateCatalog(base)).filter((s) => s.topics.length);
    await AiCatalog.updateOne({ _id: 'skill-tests' }, { subjects, refreshedAt: new Date() }, { upsert: true });
    return subjects;
  })().finally(() => { building = null; });
  return building;
}

// The subjects, or null when there is no AI list. create: make the list now if there is none yet.
async function getCatalog({ create = false } = {}) {
  const stored = await AiCatalog.findById('skill-tests').lean();
  const paused = Date.now() < pausedUntil;
  if (stored) {
    if (create && !paused && Date.now() - stored.refreshedAt > REFRESH_DAYS * 86400000) buildCatalog(stored).catch((e) => noteError('refresh', e));
    return stored.subjects;
  }
  if (!create || paused) return null;
  try { return await buildCatalog(null); } catch (e) { noteError('subjects', e); return null; }
}
// Adds subjects for names that are not on the list yet (a candidate's skills and domain), with AI-written topics.
// Each name is asked about at most once an hour, so a name AI cannot use does not cost a call on every page.
const ENSURE_BATCH = 10;
const asked = new Map(); // keyOf(name) -> time asked
let ensuring = Promise.resolve();
function ensureSubjects(names) {
  const run = async () => {
    if (Date.now() < pausedUntil) return;
    const stored = await AiCatalog.findById('skill-tests').lean();
    if (!stored) return; // the first list is built by getCatalog
    const hour = Date.now() - 3600000;
    const missing = [...new Set(names.map((n) => clean(n, 40)).filter(Boolean))]
      .filter((n) => !findSubject(stored.subjects, n) && !((asked.get(keyOf(n)) || 0) > hour))
      .slice(0, ENSURE_BATCH);
    if (!missing.length) return;
    missing.forEach((n) => asked.set(keyOf(n), Date.now()));
    const found = await generateSubjectTopics(missing);
    // Keep the spelling the candidate used; drop anything AI added on its own.
    const extra = found.map((s) => ({ name: missing.find((n) => keyOf(n) === keyOf(s.name)), topics: s.topics })).filter((s) => s.name);
    if (!extra.length) return;
    const latest = await AiCatalog.findById('skill-tests').lean();
    const subjects = mergeCatalog(latest ? latest.subjects : stored.subjects, extra).filter((s) => s.topics.length);
    await AiCatalog.updateOne({ _id: 'skill-tests' }, { subjects });
  };
  // One at a time, so two writers never overwrite each other's new subjects.
  busy += 1;
  ensuring = ensuring.then(run).catch((e) => noteError('own subjects', e)).finally(() => { busy -= 1; });
  return ensuring;
}
let busy = 0;
const ensuringNow = () => busy > 0;

const findSubject = (subjects, name) => (subjects || []).find((s) => keyOf(s.name) === keyOf(name)) || null;

// ---------- questions ----------
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function shuffleOptions(q) {
  const order = shuffle(q.options.map((_, i) => i));
  return { ...q, options: order.map((i) => q.options[i]), correctIndex: order.indexOf(q.correctIndex) };
}

// Asks AI for questions on one skill, keeps those that pass the answer check, and saves them as AiQuestions.
async function makeQuestions({ skill, topic = '', topics = [], level = 'mixed', size, min, existing = [], createdBy }) {
  const drafts = await generateQuestions({ skill, topic, topics: topic ? [] : topics, difficulty: level, count: askFor(size), existing, effort: 'low' });
  const usable = drafts.filter((q) => q.options.length === 4 && new Set(q.options.map(keyOf)).size === 4);
  const good = usable.length ? (await checkAnswers(skill, usable)).slice(0, size) : [];
  if (good.length < min) throw new HttpError(502, `only ${good.length} of ${drafts.length} questions passed the answer check`);
  return AiQuestion.insertMany(good.map((q) => ({
    ...shuffleOptions(q), skill, topic: topic || q.topic, difficulty: level === 'mixed' ? q.difficulty : level, type: 'single', createdBy
  })));
}

// Writes the questions for one waiting test. Runs after the request has been answered, as it can take a minute.
async function writeTest(test, subject, { size, min }) {
  try {
    const before = await AiTest.find({ candidate: test.candidate, skill: test.skill, _id: { $ne: test._id } }).sort({ createdAt: -1 }).limit(6).select('questions').lean();
    const seen = await AiQuestion.find({ _id: { $in: before.flatMap((t) => t.questions || []) } }).select('text').lean();
    const docs = await makeQuestions({
      skill: test.skill, topic: test.topic || '', topics: subject.topics, level: test.level || 'mixed',
      size, min, existing: seen.map((q) => q.text.slice(0, 200)), createdBy: test.candidate
    });
    await AiTest.updateOne({ _id: test._id, status: 'preparing' }, { status: 'ready', questions: docs.map((d) => d._id) });
  } catch (e) {
    noteError(`${test.skill}${test.topic ? ` > ${test.topic}` : ''}`, e);
    // Not set up: nothing was spent, so it does not count towards the daily limit.
    if (e.status === 503) await AiTest.updateOne({ _id: test._id }, { status: 'failed', free: true }).catch(() => {});
    else await AiTest.updateOne({ _id: test._id, status: 'preparing' }, { status: 'failed' }).catch(() => {});
  }
}

// Called each time the candidate's page asks to start. Returns { questions }, { preparing } (ask again shortly) or { failed }.
async function takeTest(candidate, subject, { topic = null, level = null }, limits) {
  const key = { candidate, skill: subject.name, topic, level };
  const ago = (ms) => new Date(Date.now() - ms);
  await AiTest.updateMany({ candidate, status: 'preparing', createdAt: { $lt: ago(STALE_MIN * 60000) } }, { status: 'failed' });

  const ready = await AiTest.findOneAndUpdate({ ...key, status: 'ready' }, { status: 'used' });
  if (ready) {
    const qs = await AiQuestion.find({ _id: { $in: ready.questions } });
    return { questions: ready.questions.map((id) => qs.find((q) => String(q._id) === String(id))).filter(Boolean) };
  }
  // A second request (double click, two tabs) while the first one is creating the attempt.
  if (await AiTest.exists({ ...key, status: 'used', updatedAt: { $gt: ago(10000) } })) return { preparing: true };

  const waiting = await AiTest.findOne({ candidate, status: 'preparing' });
  if (waiting) {
    if (waiting.skill === key.skill && (waiting.topic || null) === topic && (waiting.level || null) === level) return { preparing: true };
    throw new HttpError(409, `We are still preparing your ${waiting.skill}${waiting.topic ? ` > ${waiting.topic}` : ''} test. Try this one in a minute.`);
  }
  const failed = await AiTest.findOneAndUpdate({ ...key, status: 'failed' }, { status: 'reported' });
  if (failed && failed.updatedAt > ago(5 * 60000)) return { failed: true };
  if (Date.now() < pausedUntil) return { failed: true };

  if (await AiTest.countDocuments({ candidate, createdAt: { $gt: ago(86400000) }, free: { $ne: true } }) >= perDay()) {
    throw new HttpError(429, `You can start up to ${perDay()} new tests in 24 hours. Come back later for more.`);
  }
  try {
    const test = await AiTest.create({ ...key, status: 'preparing' });
    writeTest(test, subject, limits);
  } catch (e) { if (e.code !== 11000) throw e; } // another request just created it
  return { preparing: true };
}

module.exports = { getCatalog, findSubject, mergeCatalog, shuffleOptions, takeTest, ensureSubjects, ensuringNow, makeQuestions };
