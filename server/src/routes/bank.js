// Read-only question bank for job posters (employers and super admins), used to build a job's own test.
const router = require('express').Router();
const mongoose = require('mongoose');
const { Subject, Topic, Question, Notification, User } = require('../models');
const { ah, HttpError, escapeRegex } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { LEVELS, TESTABLE, ensureSubjectsSeeded, keyOf, clean } = require('../utils/questions');
const { LIVE, visibleTo } = require('../utils/bankAccess');
const { guard, bankRules } = require('../utils/access');

router.use(requireAuth, requireRole('employer', 'superadmin'), guard(bankRules));

const QUESTION_FIELDS = 'text options correctIndex marks difficulty topic skill subject topicRef';

// For building a job test: approved subjects and topics, plus the company's own pending ones.
router.get('/subjects', ah(async (req, res) => {
  await ensureSubjectsSeeded();
  res.json({ items: await Subject.find(visibleTo(req.user)).sort({ name: 1 }).select('name description status').lean() });
}));

router.get('/topics', ah(async (req, res) => {
  await ensureSubjectsSeeded();
  const subjects = await Subject.find(visibleTo(req.user)).select('_id');
  res.json({ items: await Topic.find({ ...visibleTo(req.user), subject: { $in: subjects.map((s) => s._id) } }).sort({ name: 1 }).select('subject name severity description status').lean() });
}));

// ---------- company requests for new subjects and topics ----------
// Companies add subjects and topics; they stay "pending" (visible only to that company) until the super admin approves them.
const employerOnly = (req, _res, next) => next(req.user.role === 'employer' && req.user.company ? undefined : new HttpError(403, 'Only companies request subjects and topics here'));
const readText = (b, max) => String((b && b.description) || '').trim().slice(0, max);

async function tellAdmins(title, text, link) {
  const admins = await User.find({ role: 'superadmin', status: 'active' }).select('_id');
  if (admins.length) await Notification.insertMany(admins.map((a) => ({ user: a._id, title, text, link })));
}

// Lists for the company's Subjects / Topics pages, with counts and who it belongs to.
router.get('/manage/subjects', employerOnly, ah(async (req, res) => {
  await ensureSubjectsSeeded();
  const [items, tc, qc] = await Promise.all([
    Subject.find(visibleTo(req.user)).sort({ name: 1 }).lean(),
    Topic.aggregate([{ $match: visibleTo(req.user) }, { $group: { _id: '$subject', n: { $sum: 1 } } }]),
    Question.aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$subject', n: { $sum: 1 } } }])
  ]);
  const t = new Map(tc.map((c) => [String(c._id), c.n])); const q = new Map(qc.map((c) => [String(c._id), c.n]));
  res.json({ items: items.map((s) => ({ ...s, status: s.status || 'approved', mine: String(s.company || '') === String(req.user.company), topics: t.get(String(s._id)) || 0, questions: q.get(String(s._id)) || 0 })) });
}));

router.get('/manage/topics', employerOnly, ah(async (req, res) => {
  const subjects = await Subject.find(visibleTo(req.user)).select('_id');
  const [items, qc] = await Promise.all([
    Topic.find({ ...visibleTo(req.user), subject: { $in: subjects.map((s) => s._id) } }).populate('subject', 'name status').lean(),
    Question.aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$topicRef', n: { $sum: 1 } } }])
  ]);
  const q = new Map(qc.map((c) => [String(c._id), c.n]));
  items.sort((a, b) => (a.subject?.name || '').localeCompare(b.subject?.name || '') || a.name.localeCompare(b.name));
  res.json({ items: items.map((t) => ({ ...t, status: t.status || 'approved', mine: String(t.company || '') === String(req.user.company), questions: q.get(String(t._id)) || 0 })) });
}));

async function ownRequest(Model, id, req, what) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, `${what} not found`);
  const doc = await Model.findOne({ _id: id, company: req.user.company });
  if (!doc) throw new HttpError(404, `${what} not found`);
  if (doc.status === 'approved') throw new HttpError(400, `This ${what.toLowerCase()} is approved. Ask the TekTitans team to change it.`);
  return doc;
}

router.post('/subjects', employerOnly, ah(async (req, res) => {
  const name = clean(req.body && req.body.name, 60);
  if (!name) throw new HttpError(400, 'Enter the subject name');
  const existing = await Subject.findOne({ key: keyOf(name) }).select('status company');
  if (existing) throw new HttpError(409, existing.status === 'pending' ? 'This subject is already waiting for approval' : 'This subject already exists');
  const subject = await Subject.create({ name, key: keyOf(name), description: readText(req.body, 500) || undefined, status: 'pending', company: req.user.company, addedBy: req.user._id });
  await tellAdmins('New subject to review', `A company asked to add the subject "${name}".`, '/admin/subjects?status=pending');
  res.status(201).json({ subject });
}));

router.patch('/subjects/:id', employerOnly, ah(async (req, res) => {
  const s = await ownRequest(Subject, req.params.id, req, 'Subject');
  const name = clean(req.body && req.body.name, 60);
  if (!name) throw new HttpError(400, 'Enter the subject name');
  if (await Subject.exists({ key: keyOf(name), _id: { $ne: s._id } })) throw new HttpError(409, 'Another subject already has this name');
  // Editing a rejected request sends it back for review.
  Object.assign(s, { name, key: keyOf(name), description: readText(req.body, 500) || undefined, status: 'pending', reviewNote: undefined });
  await s.save();
  res.json({ subject: s });
}));

router.delete('/subjects/:id', employerOnly, ah(async (req, res) => {
  const s = await ownRequest(Subject, req.params.id, req, 'Subject');
  if (await Topic.exists({ subject: s._id })) throw new HttpError(400, 'This subject has topics. Delete them first.');
  await s.deleteOne();
  res.json({ deleted: true });
}));

function readTopic(b) {
  const name = clean(b && b.name, 80);
  const severity = LEVELS.includes(b && b.severity) ? b.severity : '';
  if (!name) throw new HttpError(400, 'Enter the topic name');
  if (!severity) throw new HttpError(400, 'Choose a severity');
  return { name, severity, description: readText(b, 500) || undefined };
}

router.post('/topics', employerOnly, ah(async (req, res) => {
  const b = req.body || {};
  if (!mongoose.isValidObjectId(b.subject)) throw new HttpError(400, 'Choose a subject');
  const subject = await Subject.findOne({ _id: b.subject, ...visibleTo(req.user) });
  if (!subject) throw new HttpError(400, 'Choose a subject');
  const t = readTopic(b);
  const existing = await Topic.findOne({ subject: subject._id, key: keyOf(t.name) }).select('status');
  if (existing) throw new HttpError(409, existing.status === 'pending' ? 'This topic is already waiting for approval' : 'This topic already exists under the subject');
  const topic = await Topic.create({ ...t, subject: subject._id, key: keyOf(t.name), status: 'pending', company: req.user.company, addedBy: req.user._id });
  await tellAdmins('New topic to review', `A company asked to add the topic "${t.name}" under ${subject.name}.`, '/admin/topics?status=pending');
  res.status(201).json({ topic });
}));

router.patch('/topics/:id', employerOnly, ah(async (req, res) => {
  const topic = await ownRequest(Topic, req.params.id, req, 'Topic');
  const t = readTopic(req.body);
  if (await Topic.exists({ subject: topic.subject, key: keyOf(t.name), _id: { $ne: topic._id } })) throw new HttpError(409, 'Another topic under this subject has this name');
  Object.assign(topic, { ...t, key: keyOf(t.name), status: 'pending', reviewNote: undefined });
  await topic.save();
  res.json({ topic });
}));

router.delete('/topics/:id', employerOnly, ah(async (req, res) => {
  const topic = await ownRequest(Topic, req.params.id, req, 'Topic');
  if (await Question.exists({ topicRef: topic._id })) throw new HttpError(400, 'This topic has questions.');
  await topic.deleteOne();
  res.json({ deleted: true });
}));

// GET /api/bank/questions?subject=&topic=&difficulty=&q=   — or ?ids=a,b,c for questions already picked
router.get('/questions', ah(async (req, res) => {
  const base = { status: 'active', ...TESTABLE };
  if (req.query.ids) {
    const ids = String(req.query.ids).split(',').filter((id) => mongoose.isValidObjectId(id)).slice(0, 200);
    return res.json({ items: await Question.find({ _id: { $in: ids } }).select(QUESTION_FIELDS).lean() });
  }
  const { subject, topic, difficulty } = req.query;
  if (!mongoose.isValidObjectId(subject) || !mongoose.isValidObjectId(topic)) throw new HttpError(400, 'Choose a subject and topic');
  const filter = { ...base, subject, topicRef: topic };
  if (LEVELS.includes(difficulty)) filter.difficulty = difficulty;
  if (req.query.q) filter.text = new RegExp(escapeRegex(String(req.query.q)), 'i');
  res.json({ items: await Question.find(filter).sort({ createdAt: -1 }).limit(300).select(QUESTION_FIELDS).lean() });
}));

module.exports = router;
