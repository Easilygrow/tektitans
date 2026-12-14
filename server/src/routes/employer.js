const router = require('express').Router();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { Job, Application, Company, CompanyDoc, User, Role, APP_STATUSES } = require('../models');
const { readCompanyDoc, DOC_KINDS } = require('../utils/resume');
const { ah, HttpError, pick, escapeRegex, isEmail } = require('../utils/http');
const { isLimited } = require('../utils/access');
const { readJobBody, requireJobBasics, checkJobTest, setStage, REJECTED_FINAL, ALL_REJECTED } = require('../utils/job');
const { nextAiTest, prepareJobTest } = require('../utils/jobAiTest');
const { requireAuth, requireRole } = require('../middleware/auth');
const { notifyStatus } = require('../utils/notify');
const { guard, employerRules } = require('../utils/access');
const { sendApplicantMessage } = require('../utils/message');
const { toCSV } = require('../utils/csv');
const { spamCheck } = require('../utils/spam');
const { subscriptionOf, unlocksJobTest, isActive, isTopCandidate } = require('../utils/plans');
const { jobQuota, extraJobPrice, MAX_EXTRA_PER_ORDER } = require('../utils/jobQuota');
const { featuredFields } = require('../utils/featuredJobs');
const razorpay = require('../utils/razorpay');
const { questionScope } = require('../utils/questions');
const { jobAiAccess } = require('./jobAi');

const jobOpts = async (req) => ({ canTest: unlocksJobTest(await subscriptionOf(req.user)) });

router.use(requireAuth, requireRole('employer'), guard(employerRules));

async function myCompany(req) {
  const company = await Company.findById(req.user.company);
  if (!company) throw new HttpError(400, 'No company is linked to this account');
  return company;
}

async function myJob(req, id) {
  const job = await Job.findOne({ _id: id, company: req.user.company });
  if (!job) throw new HttpError(404, 'Job not found');
  return job;
}

// ---------- dashboard & company ----------
router.get('/dashboard', ah(async (req, res) => {
  const company = await myCompany(req);
  const jobs = await Job.find({ company: company._id }).sort({ createdAt: -1 });
  const counts = await Application.aggregate([
    { $match: { company: company._id } },
    { $group: { _id: { job: '$job', status: '$status' }, n: { $sum: 1 } } }
  ]);
  const perJob = {}; const totals = Object.fromEntries(APP_STATUSES.map((s) => [s, 0]));
  for (const c of counts) {
    const j = String(c._id.job);
    perJob[j] = perJob[j] || Object.fromEntries(APP_STATUSES.map((s) => [s, 0]));
    perJob[j][c._id.status] = c.n; totals[c._id.status] += c.n;
  }
  const recent = await Application.find({ company: company._id }).sort({ createdAt: -1 }).limit(6)
    .populate('candidate', 'name city skillScores').populate('job', 'title');
  // The dashboard cards: totals, and how many were added in the last 7 days (the small "↑ n" badges).
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [candidates, newCandidates, moved] = await Promise.all([
    Application.distinct('candidate', { company: company._id }),
    Application.distinct('candidate', { company: company._id, createdAt: { $gte: weekAgo } }),
    Application.aggregate([
      { $match: { company: company._id, 'history.at': { $gte: weekAgo } } },
      { $unwind: '$history' },
      { $match: { 'history.at': { $gte: weekAgo }, 'history.status': { $in: ['shortlisted', 'offer'] } } },
      { $group: { _id: '$history.status', apps: { $addToSet: '$_id' } } }
    ])
  ]);
  const movedTo = (s) => ((moved.find((m) => m._id === s) || {}).apps || []).length;
  res.json({
    company,
    jobs: jobs.map((j) => ({ ...j.toObject(), counts: perJob[String(j._id)] || Object.fromEntries(APP_STATUSES.map((s) => [s, 0])) })),
    totals,
    candidates: candidates.length,
    week: {
      activeJobs: jobs.filter((j) => j.status === 'approved' && j.createdAt >= weekAgo).length,
      candidates: newCandidates.length,
      shortlisted: movedTo('shortlisted'),
      offer: movedTo('offer')
    },
    recent
  });
}));

router.get('/company', ah(async (req, res) => {
  const company = await Company.findById(req.user.company).select('+logo');
  if (!company) throw new HttpError(400, 'No company is linked to this account');
  res.json({ company });
}));

// Every company profile field is required, plus a business document.
const COMPANY_REQUIRED = [['name', 'Company name'], ['website', 'Website'], ['gstNumber', 'GSTIN'], ['type', 'Company type'], ['industry', 'Industry'], ['size', 'Team size'],
  ['country', 'Country'], ['state', 'State'], ['city', 'City'], ['pinCode', 'PIN code'], ['address', 'Address'], ['about', 'About the company']];

router.put('/company', ah(async (req, res) => {
  const company = await myCompany(req);
  const data = pick(req.body || {}, ['name', 'website', 'gstNumber', 'industry', 'size', 'city', 'state', 'country', 'pinCode', 'address', 'about', 'type', 'typeOther', 'logo']);
  for (const k of ['name', 'website', 'gstNumber', 'industry', 'size', 'city', 'state', 'country', 'pinCode', 'address', 'about', 'type', 'typeOther']) if (data[k] !== undefined) data[k] = String(data[k]).trim();
  if (data.logo !== undefined) {
    data.logo = String(data.logo || '') || undefined; // empty string removes the logo
    if (data.logo && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data.logo) || data.logo.length > 300000)) throw new HttpError(400, 'Logo must be a JPEG, PNG or WEBP image under 200 KB');
  }
  const next = { ...company.toObject(), ...data };
  const missing = COMPANY_REQUIRED.filter(([k]) => !String(next[k] ?? '').trim()).map(([, label]) => label);
  if (missing.length) throw new HttpError(400, `Fill in: ${missing.join(', ')}`, { missing });
  if (next.type === 'other' && !String(next.typeOther || '').trim()) throw new HttpError(400, 'Fill in: Company type (other)', { missing: ['Company type (other)'] });
  if (data.type && data.type !== 'other') data.typeOther = undefined;
  if (data.typeOther) data.typeOther = data.typeOther.slice(0, 60);
  if (!(company.document && company.document.name)) throw new HttpError(400, 'Upload a business document (for example your GST certificate)', { missing: ['Business document'] });
  if (data.gstNumber !== undefined) data.gstNumber = data.gstNumber.toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(next.gstNumber).toUpperCase())) throw new HttpError(400, 'Enter a valid 15-character GSTIN');
  if (!/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(next.website)) throw new HttpError(400, 'Website must start with http:// or https://');
  if (!/^[1-9][0-9]{5}$/.test(next.pinCode)) throw new HttpError(400, 'PIN code must be 6 digits');
  if (String(next.address).length > 300) throw new HttpError(400, 'Address can be up to 300 characters');
  const identityChanged = ['name', 'gstNumber', 'website'].some((k) => data[k] !== undefined && data[k] !== company[k]);
  Object.assign(company, data);
  if (identityChanged && company.verification === 'rejected') company.verification = 'pending';
  await company.save();
  if (req.user.profilePending) { req.user.profilePending = undefined; await req.user.save(); } // first-time setup done
  res.json({ company });
}));

// POST /api/employer/company/document — upload or replace the business document (field "file", plus "kind")
const docUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
router.post('/company/document', (req, res, next) => docUpload.single('file')(req, res, (e) => next(e && e.code === 'LIMIT_FILE_SIZE' ? new HttpError(400, 'The file is too large. Upload a file under 5 MB.') : e)), ah(async (req, res) => {
  const company = await myCompany(req);
  const kind = String((req.body || {}).kind || '');
  if (!DOC_KINDS.includes(kind)) throw new HttpError(400, 'Choose the document type');
  const file = readCompanyDoc(req.file);
  await CompanyDoc.findOneAndUpdate({ company: company._id }, { ...file, company: company._id }, { upsert: true, setDefaultsOnInsert: true });
  company.document = { name: file.name, mime: file.mime, size: file.size, kind, uploadedAt: new Date() };
  if (company.verification === 'rejected') company.verification = 'pending'; // a new document is checked again
  await company.save();
  res.json({ company });
}));

// GET /api/employer/company/document — download your own business document
router.get('/company/document', ah(async (req, res) => {
  const doc = await CompanyDoc.findOne({ company: req.user.company });
  if (!doc) throw new HttpError(404, 'No document uploaded');
  res.set({ 'Content-Type': doc.mime, 'Content-Disposition': `attachment; filename="${doc.name.replace(/"/g, '')}"` });
  res.send(doc.data);
}));

// ---------- jobs ----------
router.get('/jobs', ah(async (req, res) => {
  const filter = { company: req.user.company };
  if (req.query.status) filter.status = req.query.status;
  const jobs = await Job.find(filter).sort({ createdAt: -1 });
  const counts = await Application.aggregate([{ $match: { company: req.user.company } }, { $group: { _id: '$job', n: { $sum: 1 } } }]);
  const m = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: jobs.map((j) => ({ ...j.toObject(), applicants: m.get(String(j._id)) || 0 })) });
}));

// The form says it used AI writing: noted on the job (once, from the first such save).
async function aiWrittenOf(req, job) {
  if (!req.body || req.body.aiWritten !== true || (job && job.aiWrittenAt)) return {};
  const { allowed } = await jobAiAccess(req.user, job && job._id);
  return allowed ? { aiWrittenAt: new Date() } : {};
}

router.post('/jobs', ah(async (req, res) => {
  await myCompany(req);
  if (!isActive(await subscriptionOf(req.user))) throw new HttpError(403, 'Choose a plan for your company to post jobs', { needsPlan: true });
  const quota = await jobQuota(req.user);
  if (quota.left <= 0) throw new HttpError(403, `Your plan includes ${quota.limit} job ${quota.limit === 1 ? 'post' : 'posts'} and all are used. Buy more job posts or upgrade your plan.`, { needsJobPosts: true, quota });
  const data = readJobBody(req.body, await jobOpts(req));
  requireJobBasics(data);
  await checkJobTest(data, questionScope(req.user));
  // Jobs go live immediately; only spam-flagged jobs wait for admin review.
  const spamFlag = spamCheck(data);
  if (data.aiTest) data.aiTest = nextAiTest(data.aiTest, null);
  const job = await Job.create({ ...data, company: req.user.company, postedBy: req.user._id, status: spamFlag ? 'pending' : 'approved', spamFlag, ...(await aiWrittenOf(req, null)), ...(await featuredFields(req.user)) });
  if (job.aiTest && job.aiTest.status === 'preparing') prepareJobTest(job._id).catch(() => {});
  res.status(201).json({ job });
}));

// GET /api/employer/job-quota — job posts in the current plan period: plan's own + bought, used and left.
router.get('/job-quota', ah(async (req, res) => res.json({ ...(await jobQuota(req.user)), price: extraJobPrice(), maxPerOrder: MAX_EXTRA_PER_ORDER, payments: razorpay.paymentsEnabled() })));

router.get('/jobs/:id', ah(async (req, res) => res.json({ job: await myJob(req, req.params.id) })));

router.put('/jobs/:id', ah(async (req, res) => {
  const job = await myJob(req, req.params.id);
  const wasInactive = job.status === 'closed'; // an inactive job can be edited; it stays inactive
  const data = readJobBody(req.body, await jobOpts(req));
  await checkJobTest(data, questionScope(req.user));
  if (data.aiTest) { const next = nextAiTest(data.aiTest, job.aiTest); if (next) data.aiTest = next; else delete data.aiTest; }
  Object.assign(job, data, await aiWrittenOf(req, job));
  // Edits stay live unless the spam check flags them; rejected jobs go back to admin review.
  job.spamFlag = spamCheck(job);
  job.status = wasInactive ? 'closed' : job.spamFlag || job.status === 'rejected' ? 'pending' : 'approved';
  job.reviewNote = undefined;
  await job.save();
  if (job.aiTest && job.aiTest.status === 'preparing') prepareJobTest(job._id).catch(() => {});
  res.json({ job });
}));

router.post('/jobs/:id/close', ah(async (req, res) => {
  const job = await myJob(req, req.params.id);
  job.status = 'closed';
  await job.save();
  res.json({ job });
}));

// Jobs cannot be deleted once posted (they count toward the plan's job posts): make them inactive instead.
router.delete('/jobs/:id', ah(async () => { throw new HttpError(400, 'Posted jobs cannot be deleted. Make the job inactive instead.'); }));

// ---------- applicants ----------
async function applicantQuery(req, job) {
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

router.get('/jobs/:id/applicants', ah(async (req, res) => {
  const job = await myJob(req, req.params.id);
  const items = await applicantQuery(req, job);
  const funnel = await Application.aggregate([{ $match: { job: job._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const skills = [...new Set([...(job.minScores || []).map((m) => m.skill), ...(job.skills || [])])].slice(0, 4);
  const company = await Company.findById(req.user.company).select('name');
  res.json({ job, items, funnel: Object.fromEntries(APP_STATUSES.map((s) => [s, (funnel.find((f) => f._id === s) || {}).n || 0])), scoreColumns: skills, company });
}));

router.get('/jobs/:id/applicants.csv', ah(async (req, res) => {
  const job = await myJob(req, req.params.id);
  const items = await applicantQuery(req, job);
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

// Returns { updated, skipped }: rejected applications are skipped.
async function setStatus(req, ids, status, interviewAt, interviewNote) {
  if (!APP_STATUSES.includes(status)) throw new HttpError(400, 'Invalid status');
  if (status === 'interview' && interviewAt && Number.isNaN(new Date(interviewAt).getTime())) throw new HttpError(400, 'Invalid interview date');
  const valid = ids.filter((id) => mongoose.isValidObjectId(id));
  const found = await Application.find({ _id: { $in: valid }, company: req.user.company });
  const apps = found.filter((a) => a.status !== 'rejected');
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
  return { updated: apps.length, skipped: found.length - apps.length };
}

router.patch('/applications/:id', ah(async (req, res) => {
  const { status, interviewAt, interviewNote } = req.body || {};
  const r = await setStatus(req, [req.params.id], status, interviewAt, interviewNote);
  if (!r.updated) throw new HttpError(404, 'Application not found');
  res.json(r);
}));

// PATCH /api/employer/applications/:id/stage { stage: <selection step> | 'applied' | 'rejected', interviewAt?, interviewNote? }
router.patch('/applications/:id/stage', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Application not found');
  const app = await Application.findOne({ _id: req.params.id, company: req.user.company });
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

// POST /api/employer/applications/message { ids, subject, html, cc, bcc }
router.post('/applications/message', ah(async (req, res) => {
  const company = await myCompany(req);
  res.json(await sendApplicantMessage({ ids: (req.body || {}).ids, filter: { company: company._id }, sender: req.user, fromName: company.name, body: req.body || {} }));
}));

router.post('/applications/bulk', ah(async (req, res) => {
  const { ids, status, interviewAt, interviewNote } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, 'Select at least one candidate');
  res.json(await setStatus(req, ids.slice(0, 500), status, interviewAt, interviewNote));
}));

// ---------- candidate search (pre-assessed talent) ----------
router.get('/candidates', ah(async (req, res) => {
  const filter = { role: 'candidate', status: 'active', 'skillScores.0': { $exists: true } };
  if (req.query.city) filter.city = new RegExp(escapeRegex(req.query.city), 'i');
  if (req.query.skill) {
    filter.skillScores = { $elemMatch: { skill: new RegExp(`^${escapeRegex(req.query.skill)}$`, 'i'), score: { $gte: Number(req.query.minScore) || 0 } } };
    delete filter['skillScores.0'];
  }
  // 1 year plan candidates come first, with a "Top candidate" badge (isTopCandidate). The rest follow, newest first.
  const pick = 'name city degree college graduationYear skills skillScores projectLink';
  const top = (await User.find({ ...filter, 'subscription.price': { $gt: 0 }, 'subscription.endsAt': { $gt: new Date() } }).select(`${pick} subscription`).limit(100).sort({ updatedAt: -1 }).lean())
    .filter((u) => isTopCandidate(u.subscription));
  const topIds = top.map((u) => u._id);
  const rest = await User.find({ ...filter, _id: { $nin: topIds } }).select(pick).limit(100 - top.length).sort({ updatedAt: -1 }).lean();
  const items = [...top.map(({ subscription, ...u }) => ({ ...u, topCandidate: true })), ...rest];
  res.json({ items });
}));


// ---------- company team (Manage users) ----------
// A company adds its own team members (employer accounts in the same company). The list shows only
// people the company added here, not the company's main account or accounts the super admin created.
const teamFilter = (req) => ({ company: req.user.company, createdByCompany: req.user.company, role: 'employer' });
const teamPage = (req) => ({ p: Math.max(1, parseInt(req.query.page, 10) || 1), l: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10)) });

// The role choice: 'employer' (full company access) or 'role:<id>' (an employer custom role).
// A member who has a custom role can only hand out custom roles, so nobody gives themselves more access.
async function teamRole(req, value) {
  const v = String(value || '');
  if (v === 'employer') {
    if (isLimited(req.user)) throw new HttpError(403, 'Only a full company admin can add users with full access');
    return null;
  }
  if (v.startsWith('role:') && mongoose.isValidObjectId(v.slice(5))) {
    const r = await Role.findOne({ _id: v.slice(5), base: 'employer' }).select('_id');
    if (r) return r._id;
  }
  throw new HttpError(400, 'Choose a role');
}

function readTeamBody(b, creating) {
  const out = {};
  const str = (k, max = 120) => (b[k] === undefined || b[k] === null ? undefined : String(b[k]).trim().slice(0, max));
  if (creating || b.name !== undefined) { out.name = str('name', 80); if (!out.name) throw new HttpError(400, 'Full name is required'); }
  if (creating || b.email !== undefined) { out.email = (str('email', 120) || '').toLowerCase(); if (!isEmail(out.email)) throw new HttpError(400, 'Enter a valid email'); }
  if (b.phone !== undefined) {
    out.phone = str('phone', 20) || undefined;
    if (out.phone && !/^(\+91)?[6-9]\d{9}$/.test(out.phone.replace(/[\s-]/g, ''))) throw new HttpError(400, 'Enter a valid Indian mobile number');
  }
  if (b.designation !== undefined) out.designation = str('designation', 80) || undefined;
  if (b.status !== undefined) { if (!['active', 'blocked'].includes(b.status)) throw new HttpError(400, 'Choose a status'); out.status = b.status; }
  return out;
}

router.get('/team/roles', ah(async (_req, res) => {
  res.json({ items: await Role.find({ base: 'employer' }).sort({ name: 1 }).select('name description menus').lean() });
}));

router.get('/team', ah(async (req, res) => {
  const { p, l } = teamPage(req);
  const filter = teamFilter(req);
  if (req.query.role === 'employer') filter.accessRole = null;
  else if (String(req.query.role || '').startsWith('role:') && mongoose.isValidObjectId(String(req.query.role).slice(5))) filter.accessRole = String(req.query.role).slice(5);
  if (['active', 'blocked'].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.q) { const rx = new RegExp(escapeRegex(String(req.query.q).trim()), 'i'); filter.$or = [{ name: rx }, { email: rx }, { phone: rx }, { designation: rx }]; }
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((p - 1) * l).limit(l).select('name email phone designation status accessRole createdAt').populate('accessRole', 'name').lean(),
    User.countDocuments(filter)
  ]);
  res.json({ items, total, page: p, pages: Math.max(1, Math.ceil(total / l)) });
}));

router.post('/team', ah(async (req, res) => {
  const b = req.body || {};
  const out = readTeamBody(b, true);
  if (!b.password || String(b.password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  if (await User.exists({ email: out.email })) throw new HttpError(409, 'Another account already uses this email');
  const accessRole = await teamRole(req, b.role);
  const u = await User.create({ ...out, role: 'employer', company: req.user.company, createdByCompany: req.user.company, addedBy: req.user._id, accessRole: accessRole || undefined, password: await bcrypt.hash(String(b.password), 10) });
  res.status(201).json({ user: { _id: u._id, name: u.name, email: u.email } });
}));

async function teamMember(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const u = await User.findOne({ _id: req.params.id, ...teamFilter(req) });
  if (!u) throw new HttpError(404, 'User not found');
  if (String(u._id) === String(req.user._id)) throw new HttpError(400, 'Ask your company admin to change your own account');
  return u;
}

router.patch('/team/:id', ah(async (req, res) => {
  const u = await teamMember(req);
  const b = req.body || {};
  // A limited member cannot change someone who has full company access.
  if (isLimited(req.user) && !u.accessRole) throw new HttpError(403, 'Only a full company admin can change this user');
  const out = readTeamBody(b, false);
  if (out.email && out.email !== u.email) throw new HttpError(400, 'The login email cannot be changed');
  if (b.role !== undefined && b.role !== '') out.accessRole = await teamRole(req, b.role);
  if (b.password) { if (String(b.password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters'); out.password = await bcrypt.hash(String(b.password), 10); }
  Object.assign(u, out);
  await u.save();
  res.json({ user: { _id: u._id } });
}));

router.delete('/team/:id', ah(async (req, res) => {
  const u = await teamMember(req);
  if (isLimited(req.user) && !u.accessRole) throw new HttpError(403, 'Only a full company admin can remove this user');
  if (await Job.exists({ postedBy: u._id })) throw new HttpError(400, 'This user has posted jobs. Block the account instead of deleting it.');
  await u.deleteOne();
  res.json({ deleted: true });
}));

module.exports = router;
