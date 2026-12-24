const router = require('express').Router();
const multer = require('multer');
const bcrypt = require('bcryptjs');
const { readJobBody, requireJobBasics, checkJobTest, setStage, REJECTED_FINAL, ALL_REJECTED } = require('../utils/job');
const { nextAiTest, prepareJobTest } = require('../utils/jobAiTest');
const mongoose = require('mongoose');
const { User, Company, Job, Application, Question, TestAttempt, AiTest, AiQuestion, Skill, Subject, Topic, Notification, Role, Plan, SubscriptionLog, PromoCode, CompanyDoc, Testimonial, ReviewLink, APP_STATUSES } = require('../models');
const { listPlans, shape: planShape } = require('../utils/plans');
const { LEVELS, keyOf: qKey, clean: qClean, ensureSubjectsSeeded, resolvePlacement, buildQuestion } = require('../utils/questions');
const { addSkills, cleanSkill, skillKey, ensureSkillsSeeded } = require('../utils/skills');
const { ah, HttpError, pick, escapeRegex, isEmail } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { notifyStatus } = require('../utils/notify');
const { MENUS, guard, adminRules, isFullAdmin } = require('../utils/access');
const { sendApplicantMessage } = require('../utils/message');
const { parseCSV, toCSV } = require('../utils/csv');
const { generateQuestions } = require('../utils/ai');
const { sendMail } = require('../utils/mail');
const { promoEmail } = require('../utils/emails');
const whatsapp = require('../utils/whatsapp');
const { liveJobs } = require('../utils/liveJobs');

router.use(requireAuth, requireRole('superadmin'), guard(adminRules));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });
const page = (req) => ({ p: Math.max(1, parseInt(req.query.page, 10) || 1), l: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)) });

// ---------- KPIs ----------
// Daily counts for the dashboard charts, in India time: [{ date: 'YYYY-MM-DD', n }], oldest first.
const TREND_DAYS = [7, 14, 30];
async function dailySeries(Model, match, days) {
  const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (days - 1));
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
}
const TRENDS = { applications: () => [Application, {}], signups: () => [User, { role: { $ne: 'superadmin' } }] };

router.get('/stats', ah(async (_req, res) => {
  const days = 14;
  const [candidates, employers, activeJobs, pendingJobs, applications, tests, pendingCompanies, plans] = await Promise.all([
    User.countDocuments({ role: 'candidate' }),
    User.countDocuments({ role: 'employer' }),
    Job.countDocuments({ status: 'approved' }),
    Job.countDocuments({ status: 'pending' }),
    Application.countDocuments(),
    TestAttempt.countDocuments({ status: { $ne: 'in_progress' } }),
    Company.countDocuments({ verification: 'pending' }),
    SubscriptionLog.aggregate([{ $group: { _id: '$plan', n: { $sum: 1 }, amount: { $sum: '$price' } } }])
  ]);
  res.json({
    kpis: { candidates, employers, activeJobs, pendingJobs, applications, tests, pendingCompanies },
    // Subscriptions chosen per plan, and the amount they add up to (not collected until online payment is added).
    plans: Object.fromEntries(plans.map((p) => [p._id, p.n])),
    revenue: plans.reduce((s, p) => s + (p.amount || 0), 0),
    paidSubscriptions: plans.filter((p) => p._id !== 'trial').reduce((s, p) => s + p.n, 0),
    trend: { applications: await dailySeries(...TRENDS.applications(), days), signups: await dailySeries(...TRENDS.signups(), days) }
  });
}));

// GET /api/admin/stats/trend?kind=applications|signups&days=7|14|30 — one dashboard chart for another range.
router.get('/stats/trend', ah(async (req, res) => {
  const kind = TRENDS[req.query.kind] ? req.query.kind : null;
  const days = Number(req.query.days);
  if (!kind || !TREND_DAYS.includes(days)) throw new HttpError(400, 'Choose applications or signups, and 7, 14 or 30 days');
  res.json({ kind, days, series: await dailySeries(...TRENDS[kind](), days) });
}));

// ---------- job approval ----------
router.get('/jobs', ah(async (req, res) => {
  const { p, l } = page(req);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.spam === 'true') filter.spamFlag = true;
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');
  if (req.query.company && mongoose.isValidObjectId(req.query.company)) filter.company = req.query.company;
  const [items, total] = await Promise.all([
    Job.find(filter).sort({ spamFlag: -1, createdAt: -1 }).skip((p - 1) * l).limit(l)
      .populate('company', 'name verification gstNumber').populate('postedBy', 'name email'),
    Job.countDocuments(filter)
  ]);
  const counts = items.length ? await Application.aggregate([{ $match: { job: { $in: items.map((j) => j._id) } } }, { $group: { _id: '$job', n: { $sum: 1 } } }]) : [];
  const n = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: items.map((j) => ({ ...j.toObject(), applicants: n.get(String(j._id)) || 0 })), total, page: p, pages: Math.max(1, Math.ceil(total / l)) });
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

// ---------- job posting by super admin ----------
// The job is posted for an existing company (companyId) or a new one created here (companyName).
// Super admin jobs are posted as the portal itself, under one verified "TekTitans" company (created on first use).
const PORTAL_COMPANY = 'TekTitans';
async function portalCompany() {
  const existing = await Company.findOne({ name: new RegExp(`^${escapeRegex(PORTAL_COMPANY)}$`, 'i') });
  if (existing) return existing;
  return Company.create({ name: PORTAL_COMPANY, verification: 'verified' });
}

router.post('/jobs', ah(async (req, res) => {
  const data = readJobBody(req.body);
  requireJobBasics(data);
  await checkJobTest(data);
  const company = await portalCompany();
  // Admin posts skip review and go live straight away.
  if (data.aiTest) data.aiTest = nextAiTest(data.aiTest, null);
  const job = await Job.create({ ...data, company: company._id, postedBy: req.user._id, status: 'approved', spamFlag: false });
  if (job.aiTest && job.aiTest.status === 'preparing') prepareJobTest(job._id).catch(() => {});
  res.status(201).json({ job });
}));

// ---------- applicants ----------
// The super admin can view applicants for any job. Moving them through the pipeline is
// only for TekTitans jobs: other companies manage their own candidates.
async function portalJob(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Job not found');
  const job = await Job.findById(id);
  if (!job) throw new HttpError(404, 'Job not found');
  return job;
}

async function portalApplicants(req, job) {
  const filter = { job: job._id };
  if (req.query.status) filter.status = req.query.status;
  let apps = await Application.find(filter).sort({ match: -1, createdAt: 1 })
    .populate('candidate', 'name email phone city degree college graduationYear skills skillScores projectLink projects resumeUrl resume experienceYears')
    .populate('jobTest.attempt', 'startedAt submittedAt correct questions');
  // Older applications saved only the profile match: count the job test score too.
  for (const a of apps) if (a.jobTest?.score != null && (a.match ?? 0) < a.jobTest.score) a.match = a.jobTest.score;
  apps.sort((x, y) => (y.match ?? 0) - (x.match ?? 0) || x.createdAt - y.createdAt);
  // Job test marks filter: ?minTest=60
  const minTest = Number(req.query.minTest);
  if (minTest > 0) apps = apps.filter((a) => a.jobTest?.score != null && a.jobTest.score >= minTest);
  // Score filters: ?min_Java=70&min_SQL=60
  const mins = Object.entries(req.query).filter(([k]) => k.startsWith('min_')).map(([k, v]) => [k.slice(4).toLowerCase(), Number(v)]).filter(([, v]) => v > 0);
  if (mins.length) {
    apps = apps.filter((a) => mins.every(([skill, min]) => {
      const s = (a.candidate?.skillScores || []).find((x) => x.skill.toLowerCase() === skill);
      return s && s.score >= min;
    }));
  }
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    apps = apps.filter((a) => rx.test(a.candidate?.name || '') || rx.test(a.candidate?.college || '') || rx.test(a.candidate?.city || ''));
  }
  return apps;
}

// ?company= lists that company's jobs (for the job switcher); default TekTitans.
router.get('/portal/jobs', ah(async (req, res) => {
  const company = mongoose.isValidObjectId(req.query.company) ? await Company.findById(req.query.company) : await portalCompany();
  if (!company) throw new HttpError(404, 'Company not found');
  const jobs = await Job.find({ company: company._id }).sort({ createdAt: -1 });
  const counts = await Application.aggregate([{ $match: { company: company._id } }, { $group: { _id: '$job', n: { $sum: 1 } } }]);
  const m = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: jobs.map((j) => ({ ...j.toObject(), applicants: m.get(String(j._id)) || 0 })) });
}));

router.get('/portal/jobs/:id/applicants', ah(async (req, res) => {
  const job = await portalJob(req.params.id);
  const items = await portalApplicants(req, job);
  const funnel = await Application.aggregate([{ $match: { job: job._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const skills = [...new Set([...(job.minScores || []).map((m) => m.skill), ...(job.skills || [])])].slice(0, 4);
  const portal = await portalCompany();
  const company = await Company.findById(job.company).select('name');
  res.json({
    job, items, funnel: Object.fromEntries(APP_STATUSES.map((s) => [s, (funnel.find((f) => f._id === s) || {}).n || 0])), scoreColumns: skills,
    company, canManage: true, isPortalJob: String(job.company) === String(portal._id)
  });
}));

router.get('/portal/jobs/:id/applicants.csv', ah(async (req, res) => {
  const job = await portalJob(req.params.id);
  const items = await portalApplicants(req, job);
  const skills = [...new Set([...(job.minScores || []).map((m) => m.skill), ...(job.skills || [])])];
  const score = (a, s) => ((a.candidate?.skillScores || []).find((x) => x.skill.toLowerCase() === s.toLowerCase()) || {}).score ?? '';
  const csv = toCSV(items, [
    { label: 'Name', get: (a) => a.candidate?.name },
    { label: 'Email', get: (a) => a.candidate?.email },
    { label: 'Phone', get: (a) => a.candidate?.phone },
    { label: 'City', get: (a) => a.candidate?.city },
    { label: 'College', get: (a) => a.candidate?.college },
    { label: 'Graduation year', get: (a) => a.candidate?.graduationYear },
    ...skills.map((s) => ({ label: `${s} score`, get: (a) => score(a, s) })),
    { label: 'Job test %', get: (a) => a.jobTest?.score ?? 'NA' },
    { label: 'Job test marks', get: (a) => (a.jobTest?.attempt ? `${a.jobTest.attempt.correct}/${a.jobTest.attempt.questions.length}` : 'NA') },
    { label: 'Test time (min)', get: (a) => (a.jobTest?.attempt?.submittedAt ? Math.round((a.jobTest.attempt.submittedAt - a.jobTest.attempt.startedAt) / 6000) / 10 : 'NA') },
    { label: 'Resume', get: (a) => (a.candidate?.resume?.name ? `Uploaded: ${a.candidate.resume.name}` : a.candidate?.resumeUrl || '') },
    { label: 'Match %', get: (a) => a.match },
    { label: 'Status', get: (a) => a.status },
    { label: 'Applied on', get: (a) => a.createdAt.toISOString().slice(0, 10) }
  ]);
  const safeName = job.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="applicants-${safeName}.csv"`);
  res.send('﻿' + csv);
}));

// The super admin can move applicants of any job through its selection process.
router.patch('/portal/applications/:id/stage', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Application not found');
  const app = await Application.findById(req.params.id);
  if (!app) throw new HttpError(404, 'Application not found');
  if (app.status === 'rejected') throw new HttpError(400, REJECTED_FINAL);
  const job = await Job.findById(app.job);
  const b = req.body || {};
  const before = `${app.status}|${app.stage || ''}|${app.interviewAt ? app.interviewAt.getTime() : ''}`;
  setStage(app, job, b.stage, req.user._id, b);
  await app.save();
  if (before !== `${app.status}|${app.stage || ''}|${app.interviewAt ? app.interviewAt.getTime() : ''}`) notifyStatus(app._id);
  res.json({ application: app });
}));

router.post('/portal/applications/message', ah(async (req, res) => {
  res.json(await sendApplicantMessage({ ids: (req.body || {}).ids, filter: {}, sender: req.user, fromName: 'TekTitans', body: req.body || {} }));
}));

router.post('/portal/applications/bulk', ah(async (req, res) => {
  const { ids, status, interviewAt, interviewNote } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, 'Select at least one candidate');
  if (!APP_STATUSES.includes(status)) throw new HttpError(400, 'Invalid status');
  if (status === 'interview' && interviewAt && Number.isNaN(new Date(interviewAt).getTime())) throw new HttpError(400, 'Invalid interview date');
  const found = await Application.find({ _id: { $in: ids.slice(0, 500).filter((id) => mongoose.isValidObjectId(id)) } });
  const apps = found.filter((a) => a.status !== 'rejected'); // rejection is final
  if (found.length && !apps.length) throw new HttpError(400, found.length === 1 ? REJECTED_FINAL : ALL_REJECTED);
  for (const a of apps) {
    const changed = a.status !== status || !!a.stage || (status === 'interview' && !!interviewAt);
    if (a.status !== status) a.history.push({ status, by: req.user._id });
    a.status = status;
    a.stage = undefined; // bulk moves use the overall status, not a selection step
    if (status === 'interview') {
      if (interviewAt) a.interviewAt = new Date(interviewAt);
      if (interviewNote !== undefined) a.interviewNote = interviewNote;
    }
    await a.save();
    if (changed) notifyStatus(a._id);
  }
  res.json({ updated: apps.length, skipped: found.length - apps.length });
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
        website: !!c.website,
        document: !!(c.document && c.document.name)
      }
    }))
  });
}));

// GET /api/admin/companies/:id/document — download a company's business document
router.get('/companies/:id/document', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Document not found');
  const doc = await CompanyDoc.findOne({ company: req.params.id });
  if (!doc) throw new HttpError(404, 'This company has not uploaded a document');
  res.set({ 'Content-Type': doc.mime, 'Content-Disposition': `attachment; filename="${doc.name.replace(/"/g, '')}"` });
  res.send(doc.data);
}));

// PATCH /api/admin/companies/:id — the super admin corrects a company's details.
// Same checks as the company's own form for the values given; the business document is not required here.
const COMPANY_EDIT = ['name', 'website', 'gstNumber', 'type', 'typeOther', 'industry', 'size', 'about', 'country', 'state', 'city', 'pinCode', 'address', 'domainEmail'];
router.patch('/companies/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Company not found');
  const c = await Company.findById(req.params.id);
  if (!c) throw new HttpError(404, 'Company not found');
  const data = {};
  for (const k of COMPANY_EDIT) if ((req.body || {})[k] !== undefined) data[k] = String(req.body[k] ?? '').trim();
  if (data.name !== undefined && !data.name) throw new HttpError(400, 'Company name is required');
  if (data.gstNumber) { data.gstNumber = data.gstNumber.toUpperCase(); if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(data.gstNumber)) throw new HttpError(400, 'Enter a valid 15-character GSTIN'); }
  if (data.website && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(data.website)) throw new HttpError(400, 'Website must start with http:// or https://');
  if (data.pinCode && !/^[1-9][0-9]{5}$/.test(data.pinCode)) throw new HttpError(400, 'PIN code must be 6 digits');
  if (data.domainEmail && !isEmail(data.domainEmail)) throw new HttpError(400, 'Enter a valid email');
  if (data.type !== undefined && !['startup', 'product', 'service', 'mnc', 'other'].includes(data.type)) throw new HttpError(400, 'Choose a company type');
  if (data.type && data.type !== 'other') data.typeOther = '';
  if (data.address && data.address.length > 300) throw new HttpError(400, 'Address can be up to 300 characters');
  for (const [k, v] of Object.entries(data)) c[k] = v === '' && k !== 'name' ? undefined : v;
  await c.save();
  res.json({ company: c });
}));

// POST /api/admin/companies/:id/status { status: 'active' | 'inactive' }
// Inactive: the company's people cannot log in and its live jobs are closed. Active again: those jobs reopen.
router.post('/companies/:id/status', ah(async (req, res) => {
  const status = String((req.body || {}).status || '');
  if (!['active', 'inactive'].includes(status)) throw new HttpError(400, 'Status must be active or inactive');
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Company not found');
  const c = await Company.findByIdAndUpdate(req.params.id, { status }, { new: true });
  if (!c) throw new HttpError(404, 'Company not found');
  const r = status === 'inactive'
    ? await Job.updateMany({ company: c._id, status: 'approved' }, { status: 'closed', pausedByAdmin: true })
    : await Job.updateMany({ company: c._id, pausedByAdmin: true }, { status: 'approved', $unset: { pausedByAdmin: 1 } });
  res.json({ company: c, jobs: r.modifiedCount || 0 });
}));

// POST /api/admin/companies/:id/payment-due { due: true | false }
// Due: a free trial or promo plan stops counting; at their next login the company sees Pricing and must buy a paid plan.
router.post('/companies/:id/payment-due', ah(async (req, res) => {
  const due = !!(req.body || {}).due;
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Company not found');
  const c = await Company.findByIdAndUpdate(req.params.id, due ? { paymentDue: true } : { $unset: { paymentDue: 1 } }, { new: true });
  if (!c) throw new HttpError(404, 'Company not found');
  res.json({ company: c });
}));

// POST /api/admin/companies/:id/home { show: true | false } — show the company's logo on the home page or not
router.post('/companies/:id/home', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Company not found');
  const c = await Company.findByIdAndUpdate(req.params.id, { showOnHome: !!(req.body || {}).show }, { new: true });
  if (!c) throw new HttpError(404, 'Company not found');
  res.json({ company: c });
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
// The main super admin (owner) is never listed here: that account is not managed from this page.
async function userFilter(query) {
  const filter = { isOwner: { $ne: true } };
  if (query.role && String(query.role).startsWith('role:')) {
    const id = String(query.role).slice(5);
    filter.accessRole = mongoose.isValidObjectId(id) ? id : null;
  } else if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.company && mongoose.isValidObjectId(query.company)) filter.company = query.company;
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
  const notOwner = { isOwner: { $ne: true } };
  const [items, total, candidate, employer, superadmin] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l).populate('company', 'name').populate('accessRole', 'name base'),
    User.countDocuments(filter),
    // Tab counts on Manage users (owner never counted).
    ...['candidate', 'employer', 'superadmin'].map((role) => User.countDocuments({ ...notOwner, role }))
  ]);
  res.json({ items, total, page: p, pages: Math.max(1, Math.ceil(total / l)), counts: { candidate, employer, superadmin } });
}));

// GET /api/admin/users/:id/details — everything about one candidate or employer, for the View window
router.get('/users/:id/details', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const u = await User.findById(req.params.id).populate('company').populate('accessRole', 'name base');
  if (!u || u.isOwner) throw new HttpError(404, 'User not found');
  const user = u.toSafeJSON();
  const extra = {};
  if (u.role === 'candidate') {
    const [applications, tests] = await Promise.all([Application.countDocuments({ candidate: u._id }), TestAttempt.countDocuments({ candidate: u._id, status: { $in: ['submitted', 'expired'] } })]);
    Object.assign(extra, { applications, tests });
  }
  if (u.role === 'employer' && u.company) {
    const [jobs, team] = await Promise.all([Job.countDocuments({ company: u.company._id }), User.countDocuments({ company: u.company._id })]);
    Object.assign(extra, { jobs, team });
  }
  res.json({ user, ...extra });
}));

// GET /api/admin/users/export.csv — same filters as the list, every matching user
// GET /api/admin/users/companies — company names for the Organization filter
router.get('/users/companies', ah(async (_req, res) => {
  res.json({ items: await Company.find().sort({ name: 1 }).select('name').limit(2000).lean() });
}));

router.get('/users/export.csv', ah(async (req, res) => {
  const items = await User.find(await userFilter(req.query)).sort({ createdAt: -1 }).limit(5000).populate('company', 'name').populate('accessRole', 'name').lean();
  const csv = toCSV(items, [
    { label: 'Name', get: (u) => u.name },
    { label: 'Email', get: (u) => u.email },
    { label: 'Phone', get: (u) => u.phone },
    { label: 'Role', get: (u) => (u.accessRole ? u.accessRole.name : u.role === 'superadmin' ? 'Super admin' : u.role) },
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

// The form's role value: 'candidate' | 'employer' | 'superadmin' | 'role:<custom role id>'.
async function readRoleChoice(value) {
  const v = String(value || '');
  if (['candidate', 'employer', 'superadmin'].includes(v)) return { role: v, accessRole: null };
  if (v.startsWith('role:') && mongoose.isValidObjectId(v.slice(5))) {
    const r = await Role.findById(v.slice(5));
    if (r) return { role: r.base === 'admin' ? 'superadmin' : 'employer', accessRole: r._id };
  }
  throw new HttpError(400, 'Choose a role');
}

// Validates the Add/Edit user form. `existing` is the user being edited (undefined when creating).
async function readUserForm(body, existing) {
  const b = body || {};
  const creating = !existing;
  const out = {};
  let role = creating ? undefined : existing.role;
  if (creating || (b.role !== undefined && b.role !== '')) {
    const choice = await readRoleChoice(b.role);
    // After creation the role can move between the plain and custom versions of the same type only.
    if (!creating && choice.role !== existing.role) throw new HttpError(400, 'A user can only move to a role of the same type (employer or admin)');
    role = choice.role;
    out.accessRole = choice.accessRole || undefined;
  }
  const str = (k) => (b[k] === undefined || b[k] === null ? undefined : String(b[k]).trim());

  if (creating || b.name !== undefined) { out.name = str('name'); if (!out.name) throw new HttpError(400, 'Full name is required'); }
  // The login email is set when the account is created and cannot be changed afterwards.
  if (!creating && b.email !== undefined && String(b.email).trim().toLowerCase() !== existing.email) throw new HttpError(400, 'The login email cannot be changed');
  if (creating) {
    out.email = (str('email') || '').toLowerCase();
    if (!isEmail(out.email)) throw new HttpError(400, 'Enter a valid email');
    if ((!existing || out.email !== existing.email) && await User.exists({ email: out.email })) throw new HttpError(409, 'Another account already uses this email');
  }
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

// POST /api/admin/users — create an employer (with a new company) or super admin. Candidates sign up themselves.
router.post('/users', ah(async (req, res) => {
  if (String((req.body && req.body.role) || '') === 'candidate') throw new HttpError(400, 'Candidates cannot be added here. They sign up themselves.');
  const { out, role, org } = await readUserForm(req.body);
  if (role === 'candidate') throw new HttpError(400, 'Candidates cannot be added here. They sign up themselves.');
  if (role === 'superadmin' && !isFullAdmin(req.user)) throw new HttpError(403, 'Only a full super admin can add admins');
  const u = new User({ ...out, role });
  if (role === 'candidate' && org) u.college = org;
  if (role === 'superadmin' && org) u.organization = org;
  let newCompany = null;
  if (role === 'employer') {
    // A company with this name already: the user joins it as a team member. Otherwise create it, verified (an admin made it).
    const existingCompany = await Company.findOne({ name: new RegExp(`^${escapeRegex(org)}$`, 'i') });
    if (existingCompany) u.company = existingCompany._id;
    else { newCompany = await Company.create({ name: org, owner: u._id, verification: 'verified' }); u.company = newCompany._id; }
  }
  try { await u.save(); } catch (e) { if (newCompany) await Company.deleteOne({ _id: newCompany._id }); throw e; }
  await u.populate('accessRole', 'name menus base');
  res.status(201).json({ user: u.toSafeJSON() });
}));

// PATCH /api/admin/users/:id — edit account, status and profile. The role is fixed once created.
router.patch('/users/:id', ah(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  if (u.role === 'superadmin' && !isFullAdmin(req.user) && String(u._id) !== String(req.user._id)) throw new HttpError(403, 'Only a full super admin can change admins');
  if (u.isOwner && String(u._id) !== String(req.user._id)) throw new HttpError(403, 'Only the main super admin can change their own account');
  const isSelf = String(u._id) === String(req.user._id);
  // People cannot change their own role (that would let a limited admin give themselves full access).
  if (isSelf && req.body) delete req.body.role;
  const { out, org } = await readUserForm(req.body, u);
  if (out.accessRole === undefined && req.body && req.body.role !== undefined && req.body.role !== '') out.accessRole = null;
  if (out.status && out.status !== u.status && String(u._id) === String(req.user._id)) throw new HttpError(400, 'You cannot block your own account');
  Object.assign(u, out);
  if (org !== undefined) {
    if (u.role === 'candidate') u.college = org || undefined;
    if (u.role === 'superadmin') u.organization = org || undefined;
    if (u.role === 'employer' && org && u.company) await Company.updateOne({ _id: u.company }, { name: org });
  }
  await u.save();
  await u.populate('accessRole', 'name menus base');
  res.json({ user: u.toSafeJSON() });
}));

// DELETE /api/admin/users/:id — only for accounts with no history; otherwise block them instead
router.delete('/users/:id', ah(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  if (String(u._id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete your own account');
  if (u.role === 'superadmin' && !isFullAdmin(req.user)) throw new HttpError(403, 'Only a full super admin can remove admins');
  if (u.isOwner) throw new HttpError(400, 'The main super admin account cannot be deleted');
  if (u.role === 'superadmin' && await User.countDocuments({ role: 'superadmin' }) <= 1) throw new HttpError(400, 'Keep at least one super admin');
  if (u.role === 'candidate') {
    if (await Application.exists({ candidate: u._id })) throw new HttpError(400, 'This candidate has applied to jobs. Block the account instead of deleting it.');
    await TestAttempt.deleteMany({ candidate: u._id });
    await AiTest.deleteMany({ candidate: u._id });
    await AiQuestion.deleteMany({ createdBy: u._id });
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
  if (!isFullAdmin(req.user)) throw new HttpError(403, 'Only a full super admin can add admins');
  const { name, email, password } = req.body || {};
  if (!name || !isEmail(email) || !password || String(password).length < 8) throw new HttpError(400, 'Name, a valid email and an 8+ character password are required');
  if (await User.exists({ email: String(email).toLowerCase() })) throw new HttpError(409, 'An account with this email already exists');
  const u = await User.create({ name, email, role: 'superadmin', password: await bcrypt.hash(String(password), 10) });
  res.status(201).json({ user: u.toSafeJSON() });
}));

// ---------- roles & access ----------
// Custom roles: a name, a type (employer or admin) and the menus it may open. Listed in the user form's role dropdown.
router.get('/roles', ah(async (_req, res) => {
  const [items, counts] = await Promise.all([
    Role.find().sort({ base: 1, name: 1 }).lean(),
    User.aggregate([{ $match: { accessRole: { $ne: null } } }, { $group: { _id: '$accessRole', n: { $sum: 1 } } }])
  ]);
  const m = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: items.map((r) => ({ ...r, users: m.get(String(r._id)) || 0 })), menus: { admin: MENUS.admin, employer: MENUS.employer } });
}));

function readRole(b, existing) {
  const name = qClean(b && b.name, 60);
  if (!name) throw new HttpError(400, 'Enter the role name');
  if (['candidate', 'employer', 'super admin', 'superadmin', 'admin'].includes(name.toLowerCase())) throw new HttpError(400, 'Pick a name that is not one of the built-in roles');
  const base = existing ? existing.base : b && b.base;
  if (!['employer', 'admin'].includes(base)) throw new HttpError(400, 'Choose whether this role is for employers or admins');
  const allowed = MENUS[base].map(([k]) => k);
  const menus = [...new Set((Array.isArray(b && b.menus) ? b.menus : []).map(String))].filter((k) => allowed.includes(k));
  if (!menus.length) throw new HttpError(400, 'Give the role access to at least one menu');
  return { name, key: qKey(name), base, menus, description: String((b && b.description) || '').trim().slice(0, 300) || undefined };
}

router.post('/roles', ah(async (req, res) => {
  const data = readRole(req.body);
  if (await Role.exists({ key: data.key })) throw new HttpError(409, 'A role with this name already exists');
  res.status(201).json({ role: await Role.create({ ...data, addedBy: req.user._id }) });
}));

router.patch('/roles/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Role not found');
  const r = await Role.findById(req.params.id);
  if (!r) throw new HttpError(404, 'Role not found');
  const data = readRole(req.body, r);
  if (await Role.exists({ key: data.key, _id: { $ne: r._id } })) throw new HttpError(409, 'Another role has this name');
  Object.assign(r, data);
  await r.save();
  res.json({ role: r });
}));

router.delete('/roles/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Role not found');
  const n = await User.countDocuments({ accessRole: req.params.id });
  if (n) throw new HttpError(400, `${n} ${n === 1 ? 'user has' : 'users have'} this role. Move them to another role first.`);
  await Role.deleteOne({ _id: req.params.id });
  res.json({ deleted: true });
}));

// ---------- verified skills ----------
// Only verified skills appear in skill dropdowns. "Unverified" are skills users typed in via "Others".
router.get('/skills', ah(async (_req, res) => {
  await ensureSkillsSeeded();
  const [verified, candidateUse, jobUse] = await Promise.all([
    Skill.find().sort({ name: 1 }).select('name createdAt').lean(),
    User.aggregate([{ $match: { role: 'candidate', status: 'active' } }, { $unwind: '$skills' }, { $group: { _id: '$skills', n: { $sum: 1 } } }]),
    Job.aggregate([{ $match: { status: { $in: ['approved', 'pending'] } } }, { $unwind: '$skills' }, { $group: { _id: '$skills', n: { $sum: 1 } } }])
  ]);
  // One row per skill (any letter case): verified ones first, then skills in use that are not verified yet.
  const rows = new Map(verified.map((s) => [skillKey(s.name), { _id: s._id, name: s.name, verified: true, candidates: 0, jobs: 0 }]));
  for (const [list, field] of [[candidateUse, 'candidates'], [jobUse, 'jobs']]) {
    for (const r of list) {
      const name = cleanSkill(r._id); const k = skillKey(name);
      if (!name) continue;
      const cur = rows.get(k) || { name, verified: false, candidates: 0, jobs: 0 };
      cur[field] += r.n; rows.set(k, cur);
    }
  }
  const items = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  res.json({ items, verified: items.filter((s) => s.verified).length, unverified: items.filter((s) => !s.verified).length });
}));

// POST /api/admin/skills { names: ["Kafka", "Figma"] } — verify skills
router.post('/skills', ah(async (req, res) => {
  const names = Array.isArray(req.body && req.body.names) ? req.body.names : String((req.body && req.body.name) || '').split(',');
  if (!names.map(cleanSkill).filter(Boolean).length) throw new HttpError(400, 'Enter a skill name');
  if (names.length > 200) throw new HttpError(400, 'Add at most 200 skills at a time');
  res.status(201).json({ added: await addSkills(names, req.user._id) });
}));

router.patch('/skills/:id', ah(async (req, res) => {
  const name = cleanSkill(req.body && req.body.name);
  if (!name) throw new HttpError(400, 'Enter a skill name');
  const s = await Skill.findById(req.params.id);
  if (!s) throw new HttpError(404, 'Skill not found');
  if (await Skill.exists({ key: skillKey(name), _id: { $ne: s._id } })) throw new HttpError(409, 'This skill is already verified');
  s.name = name; s.key = skillKey(name);
  await s.save();
  res.json({ skill: s });
}));

// Removing a skill only takes it out of the dropdowns; profiles and jobs that list it keep it.
router.delete('/skills/:id', ah(async (req, res) => {
  const s = await Skill.findByIdAndDelete(req.params.id);
  if (!s) throw new HttpError(404, 'Skill not found');
  res.json({ deleted: true });
}));

// ---------- subjects & topics (question bank) ----------
const SUBJECT_FIELDS = (b) => ({ name: qClean(b && b.name, 60), description: String((b && b.description) || '').trim().slice(0, 500) });

router.get('/subjects', ah(async (_req, res) => {
  await ensureSubjectsSeeded();
  const [items, topicCounts, questionCounts] = await Promise.all([
    Subject.find().sort({ name: 1 }).populate('company', 'name').lean(),
    Topic.aggregate([{ $group: { _id: '$subject', n: { $sum: 1 } } }]),
    Question.aggregate([{ $group: { _id: '$subject', n: { $sum: 1 } } }])
  ]);
  const t = new Map(topicCounts.map((c) => [String(c._id), c.n]));
  const q = new Map(questionCounts.map((c) => [String(c._id), c.n]));
  res.json({ items: items.map((s) => ({ ...s, status: s.status || 'approved', topics: t.get(String(s._id)) || 0, questions: q.get(String(s._id)) || 0 })) });
}));

router.post('/subjects', ah(async (req, res) => {
  const { name, description } = SUBJECT_FIELDS(req.body);
  if (!name) throw new HttpError(400, 'Enter the subject name');
  if (await Subject.exists({ key: qKey(name) })) throw new HttpError(409, 'This subject already exists');
  res.status(201).json({ subject: await Subject.create({ name, key: qKey(name), description: description || undefined, addedBy: req.user._id }) });
}));

router.patch('/subjects/:id', ah(async (req, res) => {
  const s = await Subject.findById(req.params.id);
  if (!s) throw new HttpError(404, 'Subject not found');
  const { name, description } = SUBJECT_FIELDS(req.body);
  if (!name) throw new HttpError(400, 'Enter the subject name');
  if (await Subject.exists({ key: qKey(name), _id: { $ne: s._id } })) throw new HttpError(409, 'Another subject already has this name');
  const renamed = name !== s.name;
  Object.assign(s, { name, key: qKey(name), description: description || undefined });
  await s.save();
  // Tests are grouped by the subject name, so keep the questions in step.
  if (renamed) await Question.updateMany({ subject: s._id }, { skill: name });
  res.json({ subject: s });
}));

// Approve or reject a company's subject / topic request. { action: 'approve' | 'reject', note? }
async function reviewRequest(Model, req, what) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, `${what} not found`);
  const doc = what === 'Topic' ? await Model.findById(req.params.id).populate('subject', 'name status') : await Model.findById(req.params.id);
  if (!doc) throw new HttpError(404, `${what} not found`);
  const { action, note } = req.body || {};
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'Action must be approve or reject');
  if (action === 'reject' && !String(note || '').trim()) throw new HttpError(400, 'Add a reason for the company');
  if (action === 'approve' && what === 'Topic' && doc.subject && ['pending', 'rejected'].includes(doc.subject.status)) throw new HttpError(400, `Approve the subject "${doc.subject.name}" first`);
  doc.status = action === 'approve' ? 'approved' : 'rejected';
  doc.reviewNote = action === 'reject' ? String(note).trim().slice(0, 300) : undefined;
  await doc.save();
  // A rejected subject takes its waiting topics with it.
  if (what === 'Subject' && action === 'reject') await Topic.updateMany({ subject: doc._id, status: 'pending' }, { status: 'rejected', reviewNote: 'The subject was not approved' });
  if (doc.addedBy) {
    await Notification.create({
      user: doc.addedBy,
      title: action === 'approve' ? `${what} approved: ${doc.name}` : `${what} not approved: ${doc.name}`,
      text: action === 'approve' ? `"${doc.name}" is now available to all job posters.` : doc.reviewNote,
      link: what === 'Topic' ? '/employer/topics' : '/employer/subjects'
    });
  }
  return doc;
}
router.post('/subjects/:id/review', ah(async (req, res) => res.json({ subject: await reviewRequest(Subject, req, 'Subject') })));
router.post('/topics/:id/review', ah(async (req, res) => res.json({ topic: await reviewRequest(Topic, req, 'Topic') })));

router.delete('/subjects/:id', ah(async (req, res) => {
  const s = await Subject.findById(req.params.id);
  if (!s) throw new HttpError(404, 'Subject not found');
  if (await Question.exists({ subject: s._id })) throw new HttpError(400, 'This subject has questions. Move or delete them first.');
  if (await Topic.exists({ subject: s._id })) throw new HttpError(400, 'This subject has topics. Delete them first.');
  await s.deleteOne();
  res.json({ deleted: true });
}));

function topicFields(b) {
  const out = { name: qClean(b && b.name, 80), description: String((b && b.description) || '').trim().slice(0, 500) };
  out.severity = LEVELS.includes(b && b.severity) ? b.severity : '';
  if (!out.name) throw new HttpError(400, 'Enter the topic name');
  if (!out.severity) throw new HttpError(400, 'Choose a severity');
  return out;
}

router.get('/topics', ah(async (req, res) => {
  await ensureSubjectsSeeded();
  const filter = {};
  if (req.query.subject && mongoose.isValidObjectId(req.query.subject)) filter.subject = req.query.subject;
  const [items, counts] = await Promise.all([
    Topic.find(filter).sort({ name: 1 }).populate('subject', 'name status').populate('company', 'name').lean(),
    Question.aggregate([{ $group: { _id: '$topicRef', n: { $sum: 1 } } }])
  ]);
  const m = new Map(counts.map((c) => [String(c._id), c.n]));
  items.sort((a, b) => (a.subject?.name || '').localeCompare(b.subject?.name || '') || a.name.localeCompare(b.name));
  res.json({ items: items.map((t) => ({ ...t, status: t.status || 'approved', questions: m.get(String(t._id)) || 0 })) });
}));

router.post('/topics', ah(async (req, res) => {
  const b = req.body || {};
  if (!mongoose.isValidObjectId(b.subject) || !await Subject.exists({ _id: b.subject })) throw new HttpError(400, 'Choose a subject');
  const { name, severity, description } = topicFields(b);
  if (await Topic.exists({ subject: b.subject, key: qKey(name) })) throw new HttpError(409, 'This topic already exists under the subject');
  res.status(201).json({ topic: await Topic.create({ subject: b.subject, name, key: qKey(name), severity, description: description || undefined, addedBy: req.user._id }) });
}));

router.patch('/topics/:id', ah(async (req, res) => {
  const t = await Topic.findById(req.params.id);
  if (!t) throw new HttpError(404, 'Topic not found');
  const { name, severity, description } = topicFields(req.body);
  if (await Topic.exists({ subject: t.subject, key: qKey(name), _id: { $ne: t._id } })) throw new HttpError(409, 'Another topic under this subject has this name');
  const renamed = name !== t.name;
  Object.assign(t, { name, key: qKey(name), severity, description: description || undefined });
  await t.save();
  if (renamed) await Question.updateMany({ topicRef: t._id }, { topic: name });
  res.json({ topic: t });
}));

router.delete('/topics/:id', ah(async (req, res) => {
  const t = await Topic.findById(req.params.id);
  if (!t) throw new HttpError(404, 'Topic not found');
  if (await Question.exists({ topicRef: t._id })) throw new HttpError(400, 'This topic has questions. Move or delete them first.');
  await t.deleteOne();
  res.json({ deleted: true });
}));

// ---------- question bank ----------
// Super admin's choice: may candidate skill tests use this question? On unless switched off ("false" comes from the upload form).
const skillTestChoice = (b) => b.inSkillTest !== false && b.inSkillTest !== 'false';

router.get('/questions', ah(async (req, res) => {
  await ensureSubjectsSeeded();
  const { p, l } = page(req);
  const filter = {};
  for (const k of ['skill', 'difficulty', 'status', 'topic']) if (req.query[k]) filter[k] = req.query[k];
  if (req.query.type) filter.type = req.query.type === 'single' ? { $in: ['single', 'mcq'] } : req.query.type;
  if (req.query.q) filter.text = new RegExp(escapeRegex(req.query.q), 'i');
  if (req.query.owner === 'tektitans') filter.company = null;
  if (req.query.owner === 'company') filter.company = { $ne: null };
  const [items, total, skills, topics] = await Promise.all([
    Question.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l).populate('company', 'name'),
    Question.countDocuments(filter),
    Question.distinct('skill'),
    Question.distinct('topic')
  ]);
  res.json({ items, total, page: p, pages: Math.max(1, Math.ceil(total / l)), skills: skills.sort(), topics: topics.filter(Boolean).sort() });
}));

router.post('/questions', ah(async (req, res) => {
  const b = req.body || {};
  const q = buildQuestion(b, await resolvePlacement(b.subjectId, b.topicId));
  res.status(201).json({ question: await Question.create({ ...q, inSkillTest: skillTestChoice(b), createdBy: req.user._id }) });
}));

router.put('/questions/:id', ah(async (req, res) => {
  const existing = await Question.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Question not found');
  const b = req.body || {};
  Object.assign(existing, buildQuestion(b, await resolvePlacement(b.subjectId, b.topicId)));
  if (b.inSkillTest !== undefined) existing.inSkillTest = skillTestChoice(b);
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

// Subject, topic, severity and question type are chosen in the upload form; the file holds only the questions.
const BULK_TYPES = ['single', 'multiple'];
const TEMPLATE_COLUMNS = ['question', 'marks', 'option_a', 'option_b', 'option_c', 'option_d', 'correct'];
const TEMPLATE_SAMPLES = {
  single: [{ question: 'Which keyword is used to inherit a class in Java?', marks: 1, option_a: 'implements', option_b: 'extends', option_c: 'inherits', option_d: 'super', correct: 'B' }],
  multiple: [{ question: 'Which of these are Java access modifiers?', marks: 2, option_a: 'public', option_b: 'private', option_c: 'friend', option_d: 'protected', correct: 'A,B,D' }]
};

// GET /api/admin/questions/template.csv?type=single|multiple
router.get('/questions/template.csv', (req, res) => {
  const type = req.query.type;
  if (!BULK_TYPES.includes(type)) throw new HttpError(400, 'Choose Single Answer or Multiple Answer to download its template');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="question-template-${type}.csv"`);
  res.send(toCSV(TEMPLATE_SAMPLES[type], TEMPLATE_COLUMNS.map((c) => ({ label: c, get: (r) => r[c] }))));
});

// POST /api/admin/questions/bulk  (multipart: "file" = CSV, plus subjectId, topicId, difficulty, type, inSkillTest)
router.post('/questions/bulk', upload.single('file'), ah(async (req, res) => {
  const b = req.body || {};
  const place = await resolvePlacement(b.subjectId, b.topicId);
  if (!LEVELS.includes(b.difficulty)) throw new HttpError(400, 'Choose a severity');
  if (!BULK_TYPES.includes(b.type)) throw new HttpError(400, 'Choose a question type');
  const type = b.type;
  const text = req.file ? req.file.buffer.toString('utf8') : b.csv;
  if (!text) throw new HttpError(400, 'Upload a CSV file');
  if (req.file && !/\.csv$/i.test(req.file.originalname)) throw new HttpError(400, 'Save your Excel sheet as CSV (File › Save as › CSV) and upload that');
  const rows = parseCSV(text);
  if (!rows.length) throw new HttpError(400, 'The file has no rows');
  if (rows.length > 1000) throw new HttpError(400, 'Upload at most 1000 questions at a time');
  const missing = ['question', 'option_a', 'option_b', 'correct'].filter((c) => !(c in rows[0]));
  if (missing.length) throw new HttpError(400, `Missing columns: ${missing.join(', ')}. Download the template.`);

  const good = []; const errors = [];
  rows.forEach((r, i) => {
    try {
      const options = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'].map((k) => r[k]).filter((v) => v && String(v).trim());
      // "B", "2", or for multiple answers "A,C" / "A;C"
      const picks = String(r.correct || '').toUpperCase().split(/[,;|\s]+/).filter(Boolean)
        .map((x) => (/^[A-F]$/.test(x) ? x.charCodeAt(0) - 65 : Number(x) - 1));
      if (type === 'single' && picks.length > 1) throw new HttpError(400, 'A single-answer question has one correct option. Upload it with Multiple Answer instead.');
      const q = buildQuestion({ type, text: r.question, marks: r.marks || 1, options, correctIndex: picks[0], correctIndexes: picks, difficulty: b.difficulty }, place);
      good.push({ ...q, inSkillTest: skillTestChoice(b), createdBy: req.user._id });
    } catch (e) { errors.push({ row: i + 2, error: e.message }); }
  });
  if (good.length) await Question.insertMany(good);
  res.json({ inserted: good.length, failed: errors.length, errors: errors.slice(0, 50) });
}));

// POST /api/admin/questions/generate — AI drafts (the AI tab is switched off in the admin UI for now)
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

// POST /api/admin/questions/batch { subjectId, topicId, questions: [...] } — saves reviewed drafts
router.post('/questions/batch', ah(async (req, res) => {
  const b = req.body || {};
  const list = Array.isArray(b.questions) ? b.questions : [];
  if (!list.length) throw new HttpError(400, 'Select at least one question to save');
  if (list.length > 100) throw new HttpError(400, 'Save at most 100 questions at a time');
  const place = await resolvePlacement(b.subjectId, b.topicId);
  const good = []; const errors = [];
  list.forEach((raw, i) => {
    try { good.push({ ...buildQuestion({ type: 'single', ...raw }, place), createdBy: req.user._id }); } catch (e) { errors.push({ row: i + 1, error: e.message }); }
  });
  if (good.length) await Question.insertMany(good);
  res.status(201).json({ inserted: good.length, failed: errors.length, errors });
}));


// ---------- plans & pricing ----------
// GET /api/admin/plans — the three plans, with how many chose each
router.get('/plans', ah(async (_req, res) => {
  const plans = await listPlans({ all: true });
  const counts = await SubscriptionLog.aggregate([{ $group: { _id: { plan: '$plan', audience: '$audience' }, n: { $sum: 1 }, amount: { $sum: '$price' } } }]);
  const stat = (k, a) => counts.find((c) => c._id.plan === k && c._id.audience === a) || { n: 0, amount: 0 };
  res.json({ items: plans.map((p) => ({ ...planShape(p), candidates: stat(p.key, 'candidate').n, companies: stat(p.key, 'employer').n, amount: stat(p.key, 'candidate').amount + stat(p.key, 'employer').amount, updatedAt: p.updatedAt })) });
}));

// PATCH /api/admin/plans/:key { name, description, days, candidatePrice, employerPrice, active }
// New prices apply to plans chosen from now on; existing subscriptions keep the price they were taken at.
router.patch('/plans/:key', ah(async (req, res) => {
  await listPlans();
  const p = await Plan.findOne({ key: req.params.key });
  if (!p) throw new HttpError(404, 'Plan not found');
  const b = req.body || {};
  const money = (v, label) => { const n = Number(v); if (v === '' || !Number.isInteger(n) || n < 0 || n > 1000000) throw new HttpError(400, `${label} must be a whole number of rupees, 0 or more`); return n; };
  if (b.name !== undefined) { p.name = String(b.name).trim().slice(0, 40); if (!p.name) throw new HttpError(400, 'Plan name is required'); }
  if (b.description !== undefined) p.description = String(b.description).trim().slice(0, 200);
  if (b.days !== undefined) { const d = Number(b.days); if (!Number.isInteger(d) || d < 1 || d > 3650) throw new HttpError(400, 'Duration must be 1 to 3650 days'); p.days = d; }
  if (b.candidatePrice !== undefined) p.candidatePrice = money(b.candidatePrice, 'Candidate price');
  if (b.employerPrice !== undefined) p.employerPrice = money(b.employerPrice, 'Company price');
  if (b.active !== undefined) {
    p.active = !!b.active;
    if (!p.active && !(await Plan.exists({ _id: { $ne: p._id }, active: true }))) throw new HttpError(400, 'Keep at least one plan available');
  }
  await p.save();
  res.json({ plan: planShape(p) });
}));

// ---------- promo codes ----------
const PROMO_CODE_RX = /^[A-Z0-9][A-Z0-9-]{3,29}$/;
const SEND_GAP_MS = Number(process.env.PROMO_SEND_GAP_MS || 1200); // pause between emails, to stay inside SMTP limits
const STALE_MS = 30 * 60 * 1000; // a send that has not finished in 30 minutes (server restart) may be started again
const promoShape = (c) => ({ _id: c._id, code: c.code, days: c.days, audience: c.audience, expiresAt: c.expiresAt, active: c.active, autoSend: !!c.autoSend, redemptions: c.redemptions, emailedCount: c.emailedCount, lastEmailedAt: c.lastEmailedAt, sending: !!(c.sendingSince && Date.now() - c.sendingSince < STALE_MS), lastError: c.lastError, createdAt: c.createdAt });

// Who a promo email goes to: active, verified candidates and/or employers who have not had this code's email yet.
async function promoRecipients(promo) {
  const roles = promo.audience === 'all' ? ['candidate', 'employer'] : [promo.audience];
  const full = await PromoCode.findById(promo._id).select('+emailed').lean();
  return User.find({ role: { $in: roles }, status: 'active', emailVerified: { $ne: false }, _id: { $nin: full.emailed || [] } }).select('name email role').lean();
}

async function sendPromoEmails(promo, users) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = 0; let lastError = '';
  for (const [i, u] of users.entries()) {
    try {
      await sendMail({ to: u.email, ...promoEmail({ name: u.name, code: promo.code, days: promo.days, role: u.role, expiresAt: promo.expiresAt }) });
      await PromoCode.updateOne({ _id: promo._id }, { $addToSet: { emailed: u._id }, $inc: { emailedCount: 1 }, $set: { lastEmailedAt: new Date(), sendingSince: new Date() } });
    } catch (e) { failed += 1; lastError = e.message; console.error('[promo-email]', u._id.toString(), e.message); }
    if (i < users.length - 1) await sleep(SEND_GAP_MS);
  }
  await PromoCode.updateOne({ _id: promo._id }, { $unset: { sendingSince: 1 }, $set: { lastError: failed ? `${failed} email(s) failed: ${lastError}`.slice(0, 300) : '' } });
}

// GET /api/admin/promos — promo codes, newest first, with how many were emailed and applied
router.get('/promos', ah(async (_req, res) => {
  const items = await PromoCode.find().sort({ createdAt: -1 }).lean();
  res.json({ items: items.map(promoShape) });
}));

// POST /api/admin/promos { code, days, audience, expiresAt, autoSend }
router.post('/promos', ah(async (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!PROMO_CODE_RX.test(code)) throw new HttpError(400, 'Code: 4 to 30 letters, numbers or dashes');
  const days = Number(b.days ?? 90);
  if (!Number.isInteger(days) || days < 1 || days > 730) throw new HttpError(400, 'Free days must be 1 to 730');
  const audience = ['all', 'candidate', 'employer'].includes(b.audience) ? b.audience : 'all';
  let expiresAt;
  if (b.expiresAt) { expiresAt = new Date(b.expiresAt); if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) throw new HttpError(400, 'The last date must be in the future'); }
  if (await PromoCode.exists({ code })) throw new HttpError(400, 'This code already exists');
  const autoSend = b.autoSend === true;
  const promo = await PromoCode.create({ code, days, audience, expiresAt, autoSend, createdBy: req.user._id });
  if (autoSend) await PromoCode.updateMany({ _id: { $ne: promo._id }, autoSend: true }, { $set: { autoSend: false } }); // only one default code
  res.status(201).json({ promo: promoShape(promo) });
}));

// PATCH /api/admin/promos/:id { active, autoSend } — autoSend marks the code emailed to every new user after they verify
router.patch('/promos/:id', ah(async (req, res) => {
  const promo = await PromoCode.findById(req.params.id);
  if (!promo) throw new HttpError(404, 'Promo code not found');
  const b = req.body || {};
  if (b.active !== undefined) promo.active = !!b.active;
  if (b.autoSend !== undefined) {
    promo.autoSend = !!b.autoSend;
    if (promo.autoSend && !promo.active) throw new HttpError(400, 'Turn the code on first');
    if (promo.autoSend && promo.expiresAt && promo.expiresAt <= new Date()) throw new HttpError(400, 'This code has expired');
  }
  if (!promo.active) promo.autoSend = false; // a code that is off is never sent
  await promo.save();
  if (promo.autoSend) await PromoCode.updateMany({ _id: { $ne: promo._id }, autoSend: true }, { $set: { autoSend: false } }); // only one default code
  res.json({ promo: promoShape(promo) });
}));

// GET /api/admin/promos/:id/recipients — how many people the email would go to now
router.get('/promos/:id/recipients', ah(async (req, res) => {
  const promo = await PromoCode.findById(req.params.id).lean();
  if (!promo) throw new HttpError(404, 'Promo code not found');
  const users = await promoRecipients(promo);
  res.json({ total: users.length, candidates: users.filter((u) => u.role === 'candidate').length, employers: users.filter((u) => u.role === 'employer').length });
}));

// POST /api/admin/promos/:id/email { confirm: true } — email the code to everyone who has not had it yet.
// Runs in the background, one email at a time; the list shows progress.
router.post('/promos/:id/email', ah(async (req, res) => {
  if ((req.body || {}).confirm !== true) throw new HttpError(400, 'Confirm before sending');
  const promo = await PromoCode.findById(req.params.id).lean();
  if (!promo) throw new HttpError(404, 'Promo code not found');
  if (!promo.active) throw new HttpError(400, 'Turn the code on before emailing it');
  if (promo.expiresAt && promo.expiresAt <= new Date()) throw new HttpError(400, 'This code has expired');
  const claimed = await PromoCode.findOneAndUpdate(
    { _id: promo._id, $or: [{ sendingSince: null }, { sendingSince: { $lt: new Date(Date.now() - STALE_MS) } }] },
    { $set: { sendingSince: new Date(), lastError: '' } }
  );
  if (!claimed) throw new HttpError(409, 'Emails for this code are already going out');
  const users = await promoRecipients(promo);
  if (!users.length) { await PromoCode.updateOne({ _id: promo._id }, { $unset: { sendingSince: 1 } }); return res.json({ queued: 0 }); }
  sendPromoEmails(promo, users).catch((e) => console.error('[promo-email] run failed:', e.message));
  res.json({ queued: users.length });
}));

// GET /api/admin/subscriptions?audience=&plan=&q= — who chose which plan, newest first
router.get('/subscriptions', ah(async (req, res) => {
  const { p, l } = page(req);
  const filter = {};
  if (['candidate', 'employer'].includes(req.query.audience)) filter.audience = req.query.audience;
  if (req.query.plan) filter.plan = String(req.query.plan);
  const q = String(req.query.q || '').trim();
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const [users, companies] = await Promise.all([User.find({ $or: [{ name: rx }, { email: rx }] }).select('_id').limit(500), Company.find({ name: rx }).select('_id').limit(500)]);
    filter.$or = [{ user: { $in: users.map((u) => u._id) } }, { company: { $in: companies.map((c) => c._id) } }];
  }
  const [items, total] = await Promise.all([
    SubscriptionLog.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l).populate('user', 'name email').populate('company', 'name'),
    SubscriptionLog.countDocuments(filter)
  ]);
  res.json({ items, total, page: p, pages: Math.max(1, Math.ceil(total / l)) });
}));

// ---------- WhatsApp channel ----------
// The messages are written here; the super admin pastes them in the channel (see utils/whatsapp.js).
const forWhatsapp = (j) => ({ _id: j._id, title: j.title, company: j.company?.name || '', location: j.location, liveAt: j.alertsFrom || j.createdAt, sharedAt: j.whatsappSharedAt || null, message: whatsapp.jobMessage(j) });

// GET /api/admin/whatsapp — live jobs not posted yet, one message with the newest of them, and the last posted jobs
router.get('/whatsapp', ah(async (_req, res) => {
  const [jobs, total, shared] = await Promise.all([
    whatsapp.waitingJobs(100),
    Job.countDocuments(whatsapp.waiting()),
    Job.find({ ...liveJobs(), whatsappSharedAt: { $ne: null } }).sort({ whatsappSharedAt: -1 }).limit(50).select(whatsapp.FIELDS).populate('company', 'name').lean()
  ]);
  const inDigest = jobs.slice(0, whatsapp.DIGEST_MAX);
  res.json({
    channel: whatsapp.CHANNEL_URL, total,
    digest: { message: whatsapp.digestMessage(inDigest), ids: inDigest.map((j) => j._id) },
    waiting: jobs.map(forWhatsapp), shared: shared.map(forWhatsapp)
  });
}));

// GET /api/admin/whatsapp/jobs/:id — the message for one live job (share button on Job approvals)
router.get('/whatsapp/jobs/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Job not found');
  const j = await Job.findOne({ _id: req.params.id, ...liveJobs() }).select(whatsapp.FIELDS).populate('company', 'name').lean();
  if (!j) throw new HttpError(404, 'This job is not live now, so it cannot be shared');
  res.json({ channel: whatsapp.CHANNEL_URL, job: forWhatsapp(j) });
}));

// POST /api/admin/whatsapp/shared { ids, shared } — mark jobs as posted on the channel, or put them back
router.post('/whatsapp/shared', ah(async (req, res) => {
  const { ids, shared } = req.body || {};
  const list = (Array.isArray(ids) ? ids : []).filter((id) => mongoose.isValidObjectId(id)).slice(0, 100);
  if (!list.length || typeof shared !== 'boolean') throw new HttpError(400, 'Choose at least one job');
  // No timestamps: sharing is not an edit of the job (the sitemap reads updatedAt).
  const r = await Job.updateMany({ _id: { $in: list } }, shared ? { $set: { whatsappSharedAt: new Date() } } : { $unset: { whatsappSharedAt: 1 } }, { timestamps: false });
  res.json({ updated: r.modifiedCount || 0 });
}));

// ---------- testimonials (home page "What our users say") ----------
const testimonialBody = (b = {}) => {
  const t = (k, n) => String(b[k] ?? '').trim().slice(0, n);
  const data = { quote: t('quote', 400), name: t('name', 60), role: t('role', 60), org: t('org', 60), field: t('field', 30) };
  if (!data.quote) throw new HttpError(400, 'Write the testimonial text');
  if (!data.name) throw new HttpError(400, 'Enter the person\'s name');
  const rating = parseInt(b.rating, 10);
  data.rating = rating >= 1 && rating <= 5 ? rating : 5;
  if (b.visible !== undefined) data.visible = !!b.visible;
  if (b.order !== undefined) data.order = parseInt(b.order, 10) || 0;
  return data;
};

router.get('/testimonials', ah(async (_req, res) => {
  res.json({ items: await Testimonial.find().sort({ order: 1, createdAt: -1 }).populate('link', 'label').lean() });
}));

router.post('/testimonials', ah(async (req, res) => {
  res.status(201).json({ testimonial: await Testimonial.create({ ...testimonialBody(req.body), createdBy: req.user._id }) });
}));

// PATCH /api/admin/testimonials/:id — edit, or { visible } alone to show/hide it on the home page
router.patch('/testimonials/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Testimonial not found');
  const b = req.body || {};
  const data = Object.keys(b).length === 1 && b.visible !== undefined ? { visible: !!b.visible } : testimonialBody(b);
  const t = await Testimonial.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!t) throw new HttpError(404, 'Testimonial not found');
  res.json({ testimonial: t });
}));

router.delete('/testimonials/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Testimonial not found');
  const t = await Testimonial.findByIdAndDelete(req.params.id);
  if (!t) throw new HttpError(404, 'Testimonial not found');
  res.json({ deleted: true });
}));

// ---------- review share links ----------
// The super admin makes a link and shares it; people open /review/<token>, give stars and a comment.
router.get('/review-links', ah(async (_req, res) => {
  res.json({ items: await ReviewLink.find().sort({ createdAt: -1 }).lean() });
}));

router.post('/review-links', ah(async (req, res) => {
  const label = String((req.body || {}).label || '').trim().slice(0, 80);
  const token = require('crypto').randomBytes(9).toString('base64url');
  res.status(201).json({ link: await ReviewLink.create({ token, label, createdBy: req.user._id }) });
}));

// PATCH /api/admin/review-links/:id { active } — turn a link off (it then shows "This link is closed") or on again
router.patch('/review-links/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Link not found');
  const l = await ReviewLink.findByIdAndUpdate(req.params.id, { active: !!(req.body || {}).active }, { new: true });
  if (!l) throw new HttpError(404, 'Link not found');
  res.json({ link: l });
}));

module.exports = router;
