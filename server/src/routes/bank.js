// Question bank for job posters (employers and super admins): build a job's own test, and companies' own subjects, topics and questions.
const router = require('express').Router();
const mongoose = require('mongoose');
const { Subject, Topic, Question, Notification, User } = require('../models');
const { ah, HttpError, escapeRegex } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const multer = require('multer');
const { LEVELS, TESTABLE, ensureSubjectsSeeded, keyOf, clean, questionScope, buildQuestion } = require('../utils/questions');
const { parseCSV, toCSV } = require('../utils/csv');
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
    Question.aggregate([{ $match: { status: 'active', ...questionScope(req.user) } }, { $group: { _id: '$subject', n: { $sum: 1 } } }])
  ]);
  const t = new Map(tc.map((c) => [String(c._id), c.n])); const q = new Map(qc.map((c) => [String(c._id), c.n]));
  res.json({ items: items.map((s) => ({ ...s, status: s.status || 'approved', mine: String(s.company || '') === String(req.user.company), topics: t.get(String(s._id)) || 0, questions: q.get(String(s._id)) || 0 })) });
}));

router.get('/manage/topics', employerOnly, ah(async (req, res) => {
  const subjects = await Subject.find(visibleTo(req.user)).select('_id');
  const [items, qc] = await Promise.all([
    Topic.find({ ...visibleTo(req.user), subject: { $in: subjects.map((s) => s._id) } }).populate('subject', 'name status').lean(),
    Question.aggregate([{ $match: { status: 'active', ...questionScope(req.user) } }, { $group: { _id: '$topicRef', n: { $sum: 1 } } }])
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
    return res.json({ items: await Question.find({ _id: { $in: ids }, ...questionScope(req.user) }).select(QUESTION_FIELDS).lean() });
  }
  const { subject, topic, difficulty } = req.query;
  if (!mongoose.isValidObjectId(subject) || !mongoose.isValidObjectId(topic)) throw new HttpError(400, 'Choose a subject and topic');
  const filter = { ...base, ...questionScope(req.user), subject, topicRef: topic };
  if (LEVELS.includes(difficulty)) filter.difficulty = difficulty;
  if (req.query.q) filter.text = new RegExp(escapeRegex(String(req.query.q)), 'i');
  res.json({ items: await Question.find(filter).sort({ createdAt: -1 }).limit(300).select(QUESTION_FIELDS).lean() });
}));


// ---------- company question bank ----------
// A company sees TekTitans questions (read-only) and manages its own. Its own questions can be used in its
// job tests straight away; they never appear in candidate skill tests or to other companies.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });
const page = (req) => ({ p: Math.max(1, parseInt(req.query.page, 10) || 1), l: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)) });

// Subject and topic the company can use: approved ones plus its own pending requests.
async function placeFor(req, subjectId, topicId) {
  if (!mongoose.isValidObjectId(subjectId)) throw new HttpError(400, 'Choose a subject');
  if (!mongoose.isValidObjectId(topicId)) throw new HttpError(400, 'Choose a topic');
  const subject = await Subject.findOne({ _id: subjectId, ...visibleTo(req.user) });
  if (!subject) throw new HttpError(400, 'Choose a subject');
  const topic = await Topic.findOne({ _id: topicId, subject: subject._id, ...visibleTo(req.user) });
  if (!topic) throw new HttpError(400, 'Choose a topic under this subject');
  return { subject, topic };
}
async function ownQuestion(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Question not found');
  const q = await Question.findOne({ _id: req.params.id, company: req.user.company });
  if (!q) throw new HttpError(404, 'Only your company’s questions can be changed here');
  return q;
}

router.get('/manage/questions', employerOnly, ah(async (req, res) => {
  const { p, l } = page(req);
  const scope = questionScope(req.user);
  const filter = { ...scope };
  for (const k of ['skill', 'difficulty', 'status', 'topic']) if (req.query[k]) filter[k] = String(req.query[k]);
  if (req.query.type) filter.type = req.query.type === 'single' ? { $in: ['single', 'mcq'] } : String(req.query.type);
  if (req.query.owner === 'mine') filter.company = req.user.company;
  if (req.query.owner === 'tektitans') filter.company = null;
  if (req.query.q) filter.text = new RegExp(escapeRegex(String(req.query.q)), 'i');
  const [items, total, skills] = await Promise.all([
    Question.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l).lean(),
    Question.countDocuments(filter),
    Question.distinct('skill', scope)
  ]);
  const mine = String(req.user.company);
  res.json({ items: items.map((q) => ({ ...q, mine: String(q.company || '') === mine })), total, page: p, pages: Math.max(1, Math.ceil(total / l)), skills: skills.sort() });
}));

router.post('/manage/questions', employerOnly, ah(async (req, res) => {
  const b = req.body || {};
  const q = buildQuestion(b, await placeFor(req, b.subjectId, b.topicId));
  res.status(201).json({ question: await Question.create({ ...q, company: req.user.company, createdBy: req.user._id }) });
}));

router.put('/manage/questions/:id', employerOnly, ah(async (req, res) => {
  const existing = await ownQuestion(req);
  const b = req.body || {};
  Object.assign(existing, buildQuestion(b, await placeFor(req, b.subjectId, b.topicId)));
  await existing.save();
  res.json({ question: existing });
}));

router.delete('/manage/questions/:id', employerOnly, ah(async (req, res) => {
  const q = await ownQuestion(req);
  if (q.usage > 0) { q.status = 'inactive'; await q.save(); return res.json({ deactivated: true }); }
  await q.deleteOne();
  res.json({ deleted: true });
}));

const BULK_TYPES = ['single', 'multiple'];
const TEMPLATE_COLUMNS = ['question', 'marks', 'option_a', 'option_b', 'option_c', 'option_d', 'correct'];
const TEMPLATE_SAMPLES = {
  single: [{ question: 'Which keyword is used to inherit a class in Java?', marks: 1, option_a: 'implements', option_b: 'extends', option_c: 'inherits', option_d: 'super', correct: 'B' }],
  multiple: [{ question: 'Which of these are Java access modifiers?', marks: 2, option_a: 'public', option_b: 'private', option_c: 'friend', option_d: 'protected', correct: 'A,B,D' }]
};

router.get('/manage/questions/template.csv', employerOnly, (req, res) => {
  const type = req.query.type;
  if (!BULK_TYPES.includes(type)) throw new HttpError(400, 'Choose Single Answer or Multiple Answer to download its template');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="question-template-${type}.csv"`);
  res.send(toCSV(TEMPLATE_SAMPLES[type], TEMPLATE_COLUMNS.map((c) => ({ label: c, get: (r) => r[c] }))));
});

router.post('/manage/questions/bulk', employerOnly, upload.single('file'), ah(async (req, res) => {
  const b = req.body || {};
  const place = await placeFor(req, b.subjectId, b.topicId);
  if (!LEVELS.includes(b.difficulty)) throw new HttpError(400, 'Choose a severity');
  if (!BULK_TYPES.includes(b.type)) throw new HttpError(400, 'Choose a question type');
  if (!req.file) throw new HttpError(400, 'Upload a CSV file');
  if (!/\.csv$/i.test(req.file.originalname)) throw new HttpError(400, 'Save your Excel sheet as CSV (File › Save as › CSV) and upload that');
  const rows = parseCSV(req.file.buffer.toString('utf8'));
  if (!rows.length) throw new HttpError(400, 'The file has no rows');
  if (rows.length > 1000) throw new HttpError(400, 'Upload at most 1000 questions at a time');
  const missing = ['question', 'option_a', 'option_b', 'correct'].filter((c) => !(c in rows[0]));
  if (missing.length) throw new HttpError(400, `Missing columns: ${missing.join(', ')}. Download the template.`);
  const good = []; const errors = [];
  rows.forEach((r, i) => {
    try {
      const options = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'].map((k) => r[k]).filter((v) => v && String(v).trim());
      const picks = String(r.correct || '').toUpperCase().split(/[,;|\s]+/).filter(Boolean).map((x) => (/^[A-F]$/.test(x) ? x.charCodeAt(0) - 65 : Number(x) - 1));
      if (b.type === 'single' && picks.length > 1) throw new HttpError(400, 'A single-answer question has one correct option. Upload it with Multiple Answer instead.');
      const q = buildQuestion({ type: b.type, text: r.question, marks: r.marks || 1, options, correctIndex: picks[0], correctIndexes: picks, difficulty: b.difficulty }, place);
      good.push({ ...q, company: req.user.company, createdBy: req.user._id });
    } catch (e) { errors.push({ row: i + 2, error: e.message }); }
  });
  if (good.length) await Question.insertMany(good);
  res.json({ inserted: good.length, failed: errors.length, errors: errors.slice(0, 50) });
}));

module.exports = router;
