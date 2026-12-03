const router = require('express').Router();
const multer = require('multer');
const bcrypt = require('bcryptjs');
const { User, Company, Job, Application, Question, TestAttempt } = require('../models');
const { ah, HttpError, pick, escapeRegex, isEmail } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { parseCSV, toCSV } = require('../utils/csv');
const { generateQuestions } = require('../utils/ai');

router.use(requireAuth, requireRole('superadmin'));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });
const page = (req) => ({ p: Math.max(1, parseInt(req.query.page, 10) || 1), l: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)) });

// ---------- KPIs ----------
router.get('/stats', ah(async (_req, res) => {
  const days = 14;
  const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (days - 1));
  const [candidates, employers, activeJobs, pendingJobs, applications, tests, pendingCompanies, plans] = await Promise.all([
    User.countDocuments({ role: 'candidate' }),
    User.countDocuments({ role: 'employer' }),
    Job.countDocuments({ status: 'approved' }),
    Job.countDocuments({ status: 'pending' }),
    Application.countDocuments(),
    TestAttempt.countDocuments({ status: { $ne: 'in_progress' } }),
    Company.countDocuments({ verification: 'pending' }),
    Job.aggregate([{ $match: { status: { $in: ['approved', 'closed'] } } }, { $group: { _id: '$plan', n: { $sum: 1 } } }])
  ]);
  const series = async (Model, match = {}) => {
    const rows = await Model.aggregate([
      { $match: { ...match, createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }, n: { $sum: 1 } } }
    ]);
    const m = new Map(rows.map((r) => [r._id, r.n]));
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(since); d.setDate(since.getDate() + i);
      const key = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      return { date: key, n: m.get(key) || 0 };
    });
  };
  res.json({
    kpis: { candidates, employers, activeJobs, pendingJobs, applications, tests, pendingCompanies },
    plans: Object.fromEntries(plans.map((p) => [p._id, p.n])),
    trend: { applications: await series(Application), signups: await series(User, { role: { $ne: 'superadmin' } }) }
  });
}));

// ---------- job approval ----------
router.get('/jobs', ah(async (req, res) => {
  const { p, l } = page(req);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.spam === 'true') filter.spamFlag = true;
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');
  const [items, total] = await Promise.all([
    Job.find(filter).sort({ spamFlag: -1, createdAt: -1 }).skip((p - 1) * l).limit(l)
      .populate('company', 'name verification gstNumber').populate('postedBy', 'name email'),
    Job.countDocuments(filter)
  ]);
  res.json({ items, total, page: p, pages: Math.max(1, Math.ceil(total / l)) });
}));

router.post('/jobs/:id/review', ah(async (req, res) => {
  const { action, note } = req.body || {};
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'Action must be approve or reject');
  if (action === 'reject' && !note) throw new HttpError(400, 'Add a reason so the employer can fix the post');
  const job = await Job.findById(req.params.id);
  if (!job) throw new HttpError(404, 'Job not found');
  job.status = action === 'approve' ? 'approved' : 'rejected';
  job.reviewNote = note || undefined;
  if (action === 'approve') job.spamFlag = false;
  await job.save();
  res.json({ job });
}));

router.patch('/jobs/:id/spam', ah(async (req, res) => {
  const job = await Job.findByIdAndUpdate(req.params.id, { spamFlag: !!(req.body && req.body.spamFlag) }, { new: true });
  if (!job) throw new HttpError(404, 'Job not found');
  res.json({ job });
}));

// ---------- employer verification ----------
router.get('/companies', ah(async (req, res) => {
  const filter = {};
  if (req.query.verification) filter.verification = req.query.verification;
  if (req.query.q) filter.name = new RegExp(escapeRegex(req.query.q), 'i');
  const items = await Company.find(filter).sort({ createdAt: -1 }).limit(200).populate('owner', 'name email phone');
  const jobCounts = await Job.aggregate([{ $group: { _id: '$company', n: { $sum: 1 } } }]);
  const m = new Map(jobCounts.map((j) => [String(j._id), j.n]));
  const FREE_MAIL = /@(gmail|yahoo|outlook|hotmail|rediffmail|ymail|live|icloud)\./i;
  res.json({
    items: items.map((c) => ({
      ...c.toObject(),
      jobs: m.get(String(c._id)) || 0,
      checks: {
        gst: !!c.gstNumber && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(c.gstNumber),
        domainEmail: !!c.domainEmail && !FREE_MAIL.test(c.domainEmail),
        website: !!c.website
      }
    }))
  });
}));

router.post('/companies/:id/verify', ah(async (req, res) => {
  const { action, note } = req.body || {};
  if (!['verify', 'reject'].includes(action)) throw new HttpError(400, 'Action must be verify or reject');
  const c = await Company.findByIdAndUpdate(req.params.id, { verification: action === 'verify' ? 'verified' : 'rejected', verificationNote: note }, { new: true });
  if (!c) throw new HttpError(404, 'Company not found');
  res.json({ company: c });
}));

// ---------- users ----------
// Search covers name, email, phone and organization (employer's company or candidate's college).
async function userFilter(query) {
  const filter = {};
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.q) {
    const rx = new RegExp(escapeRegex(String(query.q).trim()), 'i');
    const companies = await Company.find({ name: rx }).select('_id');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }, { college: rx }, { company: { $in: companies.map((c) => c._id) } }];
  }
  return filter;
}

router.get('/users', ah(async (req, res) => {
  const { p, l } = page(req);
  const filter = await userFilter(req.query);
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l).populate('company', 'name'),
    User.countDocuments(filter)
  ]);
  res.json({ items, total, page: p, pages: Math.max(1, Math.ceil(total / l)) });
}));

// GET /api/admin/users/export.csv — same filters as the list, every matching user
router.get('/users/export.csv', ah(async (req, res) => {
  const items = await User.find(await userFilter(req.query)).sort({ createdAt: -1 }).limit(5000).populate('company', 'name').lean();
  const csv = toCSV(items, [
    { label: 'Name', get: (u) => u.name },
    { label: 'Email', get: (u) => u.email },
    { label: 'Phone', get: (u) => u.phone },
    { label: 'Role', get: (u) => (u.role === 'superadmin' ? 'Super admin' : u.role) },
    { label: 'Organization', get: (u) => (u.role === 'employer' ? u.company && u.company.name : u.role === 'candidate' ? u.college : u.organization) },
    { label: 'Designation', get: (u) => u.designation },
    { label: 'City', get: (u) => u.city },
    { label: 'Status', get: (u) => u.status },
    { label: 'Joined', get: (u) => new Date(u.createdAt).toISOString().slice(0, 10) }
  ]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="users.csv"');
  res.send('﻿' + csv);
}));

// Validates the Add/Edit user form. `existing` is the user being edited (undefined when creating).
async function readUserForm(body, existing) {
  const b = body || {};
  const creating = !existing;
  const role = creating ? b.role : existing.role;
  const out = {};
  const str = (k) => (b[k] === undefined || b[k] === null ? undefined : String(b[k]).trim());

  if (creating || b.name !== undefined) { out.name = str('name'); if (!out.name) throw new HttpError(400, 'Full name is required'); }
  if (creating || b.email !== undefined) {
    out.email = (str('email') || '').toLowerCase();
    if (!isEmail(out.email)) throw new HttpError(400, 'Enter a valid email');
    if ((!existing || out.email !== existing.email) && await User.exists({ email: out.email })) throw new HttpError(409, 'Another account already uses this email');
  }
  if (creating && !['candidate', 'employer', 'superadmin'].includes(role)) throw new HttpError(400, 'Choose a role');
  const pw = b.password ? String(b.password) : '';
  if (creating && !pw) throw new HttpError(400, 'Password is required');
  if (pw) { if (pw.length < 8) throw new HttpError(400, 'Password must be at least 8 characters'); out.password = await bcrypt.hash(pw, 10); }
  if (b.status !== undefined) {
    if (!['active', 'blocked'].includes(b.status)) throw new HttpError(400, 'Status must be active or blocked');
    if (b.status === 'blocked' && role === 'superadmin') throw new HttpError(400, 'Super admin accounts cannot be blocked');
    out.status = b.status;
  }
  if (b.phone !== undefined) {
    // Accept "+91 98765 43210" style input; store the 10 digits.
    const digits = (str('phone') || '').replace(/\D/g, '');
    out.phone = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    if (out.phone && !/^\d{10}$/.test(out.phone)) throw new HttpError(400, 'Phone must be a 10-digit mobile number');
  }
  if (b.designation !== undefined) out.designation = (str('designation') || '').slice(0, 80);
  if (b.avatar !== undefined) {
    out.avatar = str('avatar') || undefined;
    if (out.avatar && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(out.avatar) || out.avatar.length > 300000)) throw new HttpError(400, 'Profile photo must be a JPEG, PNG or WEBP image under 200 KB');
  }
  // "Organization" means the company for employers, the college for candidates, free text for admins.
  const org = str('organization');
  if (role === 'employer' && creating && !org) throw new HttpError(400, 'Company name is required for an employer');
  return { out, role, org };
}

// POST /api/admin/users — create a candidate, employer (with a new company) or super admin
router.post('/users', ah(async (req, res) => {
  const { out, role, org } = await readUserForm(req.body);
  const u = new User({ ...out, role });
  if (role === 'candidate' && org) u.college = org;
  if (role === 'superadmin' && org) u.organization = org;
  if (role === 'employer') {
    // Created by an admin, so the company starts verified.
    const company = await Company.create({ name: org, owner: u._id, verification: 'verified' });
    u.company = company._id;
  }
  try { await u.save(); } catch (e) { if (u.company) await Company.deleteOne({ _id: u.company }); throw e; }
  res.status(201).json({ user: u.toSafeJSON() });
}));

// PATCH /api/admin/users/:id — edit account, status and profile. The role is fixed once created.
router.patch('/users/:id', ah(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  const { out, org } = await readUserForm(req.body, u);
  if (out.status && out.status !== u.status && String(u._id) === String(req.user._id)) throw new HttpError(400, 'You cannot block your own account');
  Object.assign(u, out);
  if (org !== undefined) {
    if (u.role === 'candidate') u.college = org || undefined;
    if (u.role === 'superadmin') u.organization = org || undefined;
    if (u.role === 'employer' && org && u.company) await Company.updateOne({ _id: u.company }, { name: org });
  }
  await u.save();
  res.json({ user: u.toSafeJSON() });
}));

// DELETE /api/admin/users/:id — only for accounts with no history; otherwise block them instead
router.delete('/users/:id', ah(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  if (String(u._id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete your own account');
  if (u.role === 'superadmin' && await User.countDocuments({ role: 'superadmin' }) <= 1) throw new HttpError(400, 'Keep at least one super admin');
  if (u.role === 'candidate') {
    if (await Application.exists({ candidate: u._id })) throw new HttpError(400, 'This candidate has applied to jobs. Block the account instead of deleting it.');
    await TestAttempt.deleteMany({ candidate: u._id });
  }
  if (u.role === 'employer' && u.company) {
    if (await Job.exists({ company: u.company })) throw new HttpError(400, 'This employer has posted jobs. Block the account instead of deleting it.');
    const others = await User.countDocuments({ company: u.company, _id: { $ne: u._id } });
    if (!others) await Company.deleteOne({ _id: u.company });
  }
  await u.deleteOne();
  res.json({ deleted: true });
}));

router.patch('/users/:id/status', ah(async (req, res) => {
  const { status } = req.body || {};
  if (!['active', 'blocked'].includes(status)) throw new HttpError(400, 'Status must be active or blocked');
  if (String(req.params.id) === String(req.user._id)) throw new HttpError(400, 'You cannot block your own account');
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  if (u.role === 'superadmin') throw new HttpError(400, 'Super admin accounts cannot be blocked here');
  u.status = status;
  await u.save();
  res.json({ user: u.toSafeJSON() });
}));

router.post('/admins', ah(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !isEmail(email) || !password || String(password).length < 8) throw new HttpError(400, 'Name, a valid email and an 8+ character password are required');
  if (await User.exists({ email: String(email).toLowerCase() })) throw new HttpError(409, 'An account with this email already exists');
  const u = await User.create({ name, email, role: 'superadmin', password: await bcrypt.hash(String(password), 10) });
  res.status(201).json({ user: u.toSafeJSON() });
}));

// ---------- question bank ----------
function readQuestion(body) {
  const q = pick(body || {}, ['skill', 'topic', 'difficulty', 'text', 'explanation', 'status']);
  if (body.options !== undefined) q.options = (Array.isArray(body.options) ? body.options : []).map((o) => String(o).trim()).filter(Boolean);
  if (body.correctIndex !== undefined) q.correctIndex = Number(body.correctIndex);
  return q;
}
function validateQuestion(q) {
  if (!q.skill || !q.text) throw new HttpError(400, 'Skill and question text are required');
  if (!q.options || q.options.length < 2) throw new HttpError(400, 'Add at least two options');
  if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length) throw new HttpError(400, 'Pick which option is correct');
}

router.get('/questions', ah(async (req, res) => {
  const { p, l } = page(req);
  const filter = {};
  for (const k of ['skill', 'difficulty', 'status', 'topic']) if (req.query[k]) filter[k] = req.query[k];
  if (req.query.q) filter.text = new RegExp(escapeRegex(req.query.q), 'i');
  const [items, total, skills, topics] = await Promise.all([
    Question.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l),
    Question.countDocuments(filter),
    Question.distinct('skill'),
    Question.distinct('topic')
  ]);
  res.json({ items, total, page: p, pages: Math.max(1, Math.ceil(total / l)), skills: skills.sort(), topics: topics.filter(Boolean).sort() });
}));

router.post('/questions', ah(async (req, res) => {
  const q = readQuestion(req.body);
  validateQuestion(q);
  res.status(201).json({ question: await Question.create({ ...q, createdBy: req.user._id }) });
}));

router.put('/questions/:id', ah(async (req, res) => {
  const existing = await Question.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Question not found');
  const merged = { ...existing.toObject(), ...readQuestion(req.body) };
  validateQuestion(merged);
  Object.assign(existing, readQuestion(req.body));
  await existing.save();
  res.json({ question: existing });
}));

router.delete('/questions/:id', ah(async (req, res) => {
  const q = await Question.findById(req.params.id);
  if (!q) throw new HttpError(404, 'Question not found');
  // Questions used in past tests are deactivated so old results stay reviewable.
  if (q.usage > 0) { q.status = 'inactive'; await q.save(); return res.json({ deactivated: true }); }
  await q.deleteOne();
  res.json({ deleted: true });
}));

const TEMPLATE_COLUMNS = ['skill', 'topic', 'difficulty', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'correct', 'explanation'];

router.get('/questions/template.csv', (_req, res) => {
  const sample = [{ skill: 'Java', topic: 'OOP', difficulty: 'easy', question: 'Which keyword is used to inherit a class in Java?', option_a: 'implements', option_b: 'extends', option_c: 'inherits', option_d: 'super', correct: 'B', explanation: 'A class extends another class; it implements interfaces.' }];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="question-template.csv"');
  res.send(toCSV(sample, TEMPLATE_COLUMNS.map((c) => ({ label: c, get: (r) => r[c] }))));
});

// POST /api/admin/questions/bulk  (multipart "file" = CSV, or JSON { csv: "..." })
router.post('/questions/bulk', upload.single('file'), ah(async (req, res) => {
  let text = req.file ? req.file.buffer.toString('utf8') : (req.body && req.body.csv);
  if (!text) throw new HttpError(400, 'Upload a CSV file');
  if (req.file && !/\.csv$/i.test(req.file.originalname)) throw new HttpError(400, 'Save your Excel sheet as CSV (File › Save as › CSV) and upload that');
  const rows = parseCSV(text);
  if (!rows.length) throw new HttpError(400, 'The file has no rows');
  if (rows.length > 1000) throw new HttpError(400, 'Upload at most 1000 questions at a time');
  const missing = ['skill', 'question', 'option_a', 'option_b', 'correct'].filter((c) => !(c in rows[0]));
  if (missing.length) throw new HttpError(400, `Missing columns: ${missing.join(', ')}. Download the template.`);

  const good = []; const errors = [];
  rows.forEach((r, i) => {
    const options = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'].map((k) => r[k]).filter((v) => v);
    const letter = String(r.correct || '').trim().toUpperCase();
    const correctIndex = /^[A-F]$/.test(letter) ? letter.charCodeAt(0) - 65 : Number(letter) - 1;
    const difficulty = ['easy', 'medium', 'hard'].includes(String(r.difficulty).toLowerCase()) ? String(r.difficulty).toLowerCase() : 'easy';
    const q = { skill: r.skill, topic: r.topic || undefined, difficulty, text: r.question, options, correctIndex, explanation: r.explanation || undefined, createdBy: req.user._id };
    try { validateQuestion(q); good.push(q); } catch (e) { errors.push({ row: i + 2, error: e.message }); }
  });
  if (good.length) await Question.insertMany(good);
  res.json({ inserted: good.length, failed: errors.length, errors: errors.slice(0, 50) });
}));

// POST /api/admin/questions/generate  { skill, topic?, difficulty: easy|medium|hard|mixed, count }
// Returns AI drafts for review; nothing is saved until the admin posts them to /questions/batch.
router.post('/questions/generate', ah(async (req, res) => {
  const { skill, topic } = req.body || {};
  const difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(req.body && req.body.difficulty) ? req.body.difficulty : 'mixed';
  const count = Math.min(20, Math.max(1, parseInt(req.body && req.body.count, 10) || 5));
  if (!skill || !String(skill).trim()) throw new HttpError(400, 'Enter a skill to generate questions for');
  const cleanSkill = String(skill).trim().slice(0, 60);
  const existing = await Question.find({ skill: new RegExp(`^${escapeRegex(cleanSkill)}$`, 'i') }).sort({ createdAt: -1 }).limit(80).select('text').lean();
  const questions = await generateQuestions({ skill: cleanSkill, topic: topic ? String(topic).trim().slice(0, 80) : '', difficulty, count, existing: existing.map((q) => q.text.slice(0, 160)) });
  if (!questions.length) throw new HttpError(502, 'The AI did not return usable questions. Try again.');
  res.json({ questions });
}));

// POST /api/admin/questions/batch  { questions: [...] } — saves reviewed questions (e.g. AI drafts)
router.post('/questions/batch', ah(async (req, res) => {
  const list = Array.isArray(req.body && req.body.questions) ? req.body.questions : [];
  if (!list.length) throw new HttpError(400, 'Select at least one question to save');
  if (list.length > 100) throw new HttpError(400, 'Save at most 100 questions at a time');
  const good = []; const errors = [];
  list.forEach((raw, i) => {
    const q = { ...readQuestion(raw), createdBy: req.user._id };
    try { validateQuestion(q); good.push(q); } catch (e) { errors.push({ row: i + 1, error: e.message }); }
  });
  if (good.length) await Question.insertMany(good);
  res.status(201).json({ inserted: good.length, failed: errors.length, errors });
}));

module.exports = router;
