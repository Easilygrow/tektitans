const router = require('express').Router();
const mongoose = require('mongoose');
const { Job, Application, Company, User, APP_STATUSES } = require('../models');
const { ah, HttpError, pick, toList, escapeRegex } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { toCSV } = require('../utils/csv');
const { spamCheck } = require('../utils/spam');

router.use(requireAuth, requireRole('employer'));

const JOB_FIELDS = ['title', 'description', 'location', 'workMode', 'ctcMin', 'ctcMax', 'experienceMin', 'experienceMax', 'openings', 'deadline', 'eligibility', 'hiringProcess', 'screening', 'plan', 'employmentType', 'joining', 'applyMode', 'applyUrl'];
const JOB_LISTS = ['responsibilities', 'requirements', 'perks', 'selectionSteps'];
const EMPLOYMENT_TYPES = ['full-time', 'internship', 'contract', 'part-time'];
// Accepts an array or one-item-per-line text; trims, drops blanks, caps count and length.
const cleanList = (v, max = 12) => (Array.isArray(v) ? v : String(v || '').split('\n'))
  .map((s) => String(s).replace(/^[\s•*-]+/, '').trim().slice(0, 200)).filter(Boolean).slice(0, max);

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

function readJobBody(body) {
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
  for (const k of JOB_LISTS) if (body[k] !== undefined) data[k] = cleanList(body[k], k === 'selectionSteps' ? 8 : 12);
  if (data.employmentType !== undefined && !EMPLOYMENT_TYPES.includes(data.employmentType)) throw new HttpError(400, 'Choose a valid employment type');
  if (data.joining !== undefined) data.joining = String(data.joining).trim().slice(0, 60);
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
    if (data.applyMode === 'test' && !(data.minScores || []).length) throw new HttpError(400, 'Add at least one skill test, or choose another way to apply');
  }
  if (data.screening === 'none') data.minScores = [];
  if ((data.screening === 'minScore' || data.screening === 'test') && data.minScores && !data.minScores.length) throw new HttpError(400, 'Add at least one minimum skill score, or choose no screening');
  return data;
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
  res.json({
    company,
    jobs: jobs.map((j) => ({ ...j.toObject(), counts: perJob[String(j._id)] || Object.fromEntries(APP_STATUSES.map((s) => [s, 0])) })),
    totals,
    recent
  });
}));

router.get('/company', ah(async (req, res) => res.json({ company: await myCompany(req) })));

router.put('/company', ah(async (req, res) => {
  const company = await myCompany(req);
  const data = pick(req.body || {}, ['name', 'website', 'gstNumber', 'industry', 'size', 'city', 'about', 'type']);
  if (data.gstNumber && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(data.gstNumber).toUpperCase())) throw new HttpError(400, 'Enter a valid 15-character GSTIN');
  if (data.gstNumber) data.gstNumber = String(data.gstNumber).toUpperCase();
  if (data.website && !/^https?:\/\//i.test(data.website)) throw new HttpError(400, 'Website must start with http:// or https://');
  const identityChanged = ['name', 'gstNumber', 'website'].some((k) => data[k] !== undefined && data[k] !== company[k]);
  Object.assign(company, data);
  if (identityChanged && company.verification === 'rejected') company.verification = 'pending';
  await company.save();
  res.json({ company });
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

router.post('/jobs', ah(async (req, res) => {
  await myCompany(req);
  const data = readJobBody(req.body);
  for (const k of ['title', 'description', 'location']) if (!data[k]) throw new HttpError(400, `${k[0].toUpperCase() + k.slice(1)} is required`);
  if (!data.skills || !data.skills.length) throw new HttpError(400, 'Add at least one skill');
  // Jobs go live immediately; only spam-flagged jobs wait for admin review.
  const spamFlag = spamCheck(data);
  const job = await Job.create({ ...data, company: req.user.company, postedBy: req.user._id, status: spamFlag ? 'pending' : 'approved', spamFlag });
  res.status(201).json({ job });
}));

router.get('/jobs/:id', ah(async (req, res) => res.json({ job: await myJob(req, req.params.id) })));

router.put('/jobs/:id', ah(async (req, res) => {
  const job = await myJob(req, req.params.id);
  if (job.status === 'closed') throw new HttpError(400, 'Reopen is not supported: post a new job instead');
  const data = readJobBody(req.body);
  Object.assign(job, data);
  // Edits stay live unless the spam check flags them; rejected jobs go back to admin review.
  job.spamFlag = spamCheck(job);
  job.status = job.spamFlag || job.status === 'rejected' ? 'pending' : 'approved';
  job.reviewNote = undefined;
  await job.save();
  res.json({ job });
}));

router.post('/jobs/:id/close', ah(async (req, res) => {
  const job = await myJob(req, req.params.id);
  job.status = 'closed';
  await job.save();
  res.json({ job });
}));

router.delete('/jobs/:id', ah(async (req, res) => {
  const job = await myJob(req, req.params.id);
  if (await Application.exists({ job: job._id })) throw new HttpError(400, 'This job has applicants. Close it instead of deleting.');
  await job.deleteOne();
  res.json({ ok: true });
}));

// ---------- applicants ----------
async function applicantQuery(req, job) {
  const filter = { job: job._id };
  if (req.query.status) filter.status = req.query.status;
  let apps = await Application.find(filter).sort({ match: -1, createdAt: 1 })
    .populate('candidate', 'name email phone city degree college graduationYear skills skillScores projectLink resumeUrl experienceYears');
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
  res.json({ job, items, funnel: Object.fromEntries(APP_STATUSES.map((s) => [s, (funnel.find((f) => f._id === s) || {}).n || 0])), scoreColumns: skills });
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
    { label: 'Match %', get: (a) => a.match },
    { label: 'Status', get: (a) => a.status },
    { label: 'Applied on', get: (a) => a.createdAt.toISOString().slice(0, 10) }
  ]);
  const safeName = job.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="applicants-${safeName}.csv"`);
  res.send('﻿' + csv);
}));

async function setStatus(req, ids, status, interviewAt, interviewNote) {
  if (!APP_STATUSES.includes(status)) throw new HttpError(400, 'Invalid status');
  if (status === 'interview' && interviewAt && Number.isNaN(new Date(interviewAt).getTime())) throw new HttpError(400, 'Invalid interview date');
  const valid = ids.filter((id) => mongoose.isValidObjectId(id));
  const apps = await Application.find({ _id: { $in: valid }, company: req.user.company });
  for (const a of apps) {
    if (a.status !== status) a.history.push({ status, by: req.user._id });
    a.status = status;
    if (status === 'interview') {
      if (interviewAt) a.interviewAt = new Date(interviewAt);
      if (interviewNote !== undefined) a.interviewNote = interviewNote;
    }
    await a.save();
  }
  return apps.length;
}

router.patch('/applications/:id', ah(async (req, res) => {
  const { status, interviewAt, interviewNote } = req.body || {};
  const n = await setStatus(req, [req.params.id], status, interviewAt, interviewNote);
  if (!n) throw new HttpError(404, 'Application not found');
  res.json({ updated: n });
}));

router.post('/applications/bulk', ah(async (req, res) => {
  const { ids, status, interviewAt, interviewNote } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, 'Select at least one candidate');
  res.json({ updated: await setStatus(req, ids.slice(0, 500), status, interviewAt, interviewNote) });
}));

// ---------- candidate search (pre-assessed talent) ----------
router.get('/candidates', ah(async (req, res) => {
  const filter = { role: 'candidate', status: 'active', 'skillScores.0': { $exists: true } };
  if (req.query.city) filter.city = new RegExp(escapeRegex(req.query.city), 'i');
  if (req.query.skill) {
    filter.skillScores = { $elemMatch: { skill: new RegExp(`^${escapeRegex(req.query.skill)}$`, 'i'), score: { $gte: Number(req.query.minScore) || 0 } } };
    delete filter['skillScores.0'];
  }
  const items = await User.find(filter).select('name city degree college graduationYear skills skillScores projectLink').limit(100).sort({ updatedAt: -1 });
  res.json({ items });
}));

module.exports = router;
