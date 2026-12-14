// AI Resume Builder + ATS Checker, for candidates on a paid plan or a promo code plan (not the free trial).
// Check: upload a resume (or use the profile resume, or paste text) and get an ATS score, missing keywords and fixes.
// Tailor: rewrite a checked resume for one job. Build: make a resume from the profile. Every resume can be edited and printed.
const router = require('express').Router();
const multer = require('multer');
const mongoose = require('mongoose');
const { ResumeReview, ResumeFile, ResumeDownload, Job } = require('../models');
const { renderPdf, fileNameFor } = require('../utils/resumePdf');
const { ah, HttpError } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { isPremium, isActive, resumeAiMonthly, resumeGenMonthly, resumeDownloadMonthly } = require('../utils/plans');
const { checkResume, tailorResume, buildResume, cleanResume, resumeToText, MAX_TEXT, MAX_JOB } = require('../utils/resumeAi');

const perDay = () => Number(process.env.RESUME_AI_PER_DAY) || 10;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

router.use(requireAuth, requireRole('candidate'));

// What the candidate's plan allows. reason: why it is locked, for the page.
function accessOf(user) {
  const sub = user.subscription;
  if (isPremium(sub)) return { allowed: true, plan: sub.name || sub.plan, endsAt: sub.endsAt || null };
  const reason = !isActive(sub) ? 'no_plan' : sub.plan === 'trial' ? 'trial' : 'free';
  return { allowed: false, reason, plan: sub && sub.plan ? sub.name || sub.plan : null };
}
const LOCKED = 'AI Resume Builder and ATS Checker are for paid plans and promo code plans. Upgrade your plan or apply a promo code to use them.';
const requirePremium = (req, _res, next) => next(accessOf(req.user).allowed ? undefined : new HttpError(403, LOCKED, { needsUpgrade: true }));

const mine = (req, id) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Resume report not found');
  return { _id: id, candidate: req.user._id, status: 'done' };
};

const MONTH = 30 * 86400000;
const GEN = ['build', 'tailor'];
const since = (ms) => ({ $gt: new Date(Date.now() - ms) });
const usedSince = (user, ms, kind) => ResumeReview.countDocuments({ candidate: user._id, createdAt: since(ms), ...(kind ? { kind } : {}) });
const downloadsSince = (user, ms) => ResumeDownload.countDocuments({ candidate: user._id, createdAt: since(ms) });

// Monthly limits by plan (see utils/plans.js): ATS checks (6 months 10, 1 year 30) and AI resume generations
// (build + tailor: 6 months 2, 1 year 5). Everyone: a daily fair-use cap on all AI runs.
async function checkLimit(user, what = 'check') {
  const gen = what === 'generate';
  const monthly = gen ? resumeGenMonthly(user.subscription) : resumeAiMonthly(user.subscription);
  if (monthly && (await usedSince(user, MONTH, gen ? { $in: GEN } : 'check')) >= monthly) {
    throw new HttpError(429, gen
      ? `Your plan includes ${monthly} AI resume ${monthly === 1 ? 'generation' : 'generations'} every 30 days and you have used them.${monthly < 5 ? ' The 1 year plan gives 5 a month.' : ' Come back later for more.'}`
      : `Your plan includes ${monthly} ATS checks every 30 days and you have used them.${monthly < 30 ? ' The 1 year plan gives 30 a month.' : ' Come back later for more.'}`, { needsUpgrade: true });
  }
  if ((await usedSince(user, 86400000)) >= perDay()) throw new HttpError(429, `You can run Resume AI up to ${perDay()} times in 24 hours. Come back later for more.`);
}

// The target job: a TekTitans job (jobId), or a title and description the candidate pasted. null when neither is given.
async function targetJob(body) {
  const b = body || {};
  if (b.jobId) {
    if (!mongoose.isValidObjectId(b.jobId)) throw new HttpError(400, 'Job not found');
    const j = await Job.findOne({ _id: b.jobId, status: 'approved' }).populate('company', 'name').lean();
    if (!j) throw new HttpError(404, 'This job is not open any more');
    const text = [
      j.company && j.company.name && `Company: ${j.company.name}`,
      `Experience: ${j.experienceMin ?? 0}–${j.experienceMax ?? 2} years`,
      (j.skills || []).length && `Skills: ${j.skills.join(', ')}`,
      j.description,
      (j.responsibilities || []).length && `Responsibilities:\n${j.responsibilities.map((x) => `- ${x}`).join('\n')}`,
      (j.requirements || []).length && `Requirements:\n${j.requirements.map((x) => `- ${x}`).join('\n')}`,
      j.eligibility && `Eligibility: ${j.eligibility}`
    ].filter(Boolean).join('\n');
    return { job: j._id, title: j.title, text: text.slice(0, MAX_JOB) };
  }
  const title = String(b.jobTitle || '').trim().slice(0, 120);
  const text = String(b.jobDescription || '').trim().slice(0, MAX_JOB);
  if (!title && !text) return null;
  if (text && text.length < 40) throw new HttpError(400, 'Paste the full job description (at least a few lines), or leave it empty');
  return { title, text };
}

// Plain text from a Word .docx file.
async function docxText(buffer) {
  try {
    const { value } = await require('mammoth').extractRawText({ buffer });
    return value;
  } catch {
    throw new HttpError(400, 'We could not open this Word file. Save it as PDF and upload it again.');
  }
}

// The resume to check: { pdf } or { text }, and where it came from.
async function resumeSource(req) {
  const b = req.body || {};
  const from = req.file ? 'upload' : String(b.source || 'profile');
  let file;
  if (from === 'text') {
    const text = String(b.text || '').trim();
    if (text.length < 200) throw new HttpError(400, 'Paste your full resume text (at least a few lines)');
    return { source: { text: text.slice(0, MAX_TEXT) }, from };
  }
  if (from === 'upload') {
    if (!req.file || !req.file.buffer || !req.file.buffer.length) throw new HttpError(400, 'Choose a resume file to upload');
    file = { name: req.file.originalname, data: req.file.buffer };
  } else if (from === 'profile') {
    const f = await ResumeFile.findOne({ user: req.user._id });
    if (!f) throw new HttpError(400, 'Upload a resume here, or add one to your profile first');
    file = { name: f.name, data: f.data };
  } else throw new HttpError(400, 'Choose your resume');
  const ext = String(file.name || '').toLowerCase().split('.').pop();
  const b0 = file.data;
  if (ext === 'pdf' && b0.slice(0, 5).toString('latin1') === '%PDF-') return { source: { pdf: b0 }, from, fileName: file.name };
  if (ext === 'docx' && b0[0] === 0x50 && b0[1] === 0x4b) {
    const text = (await docxText(b0)).trim();
    if (text.length < 100) throw new HttpError(400, 'This Word file has very little text. Upload a PDF or paste your resume text.');
    return { source: { text: text.slice(0, MAX_TEXT) }, from, fileName: file.name };
  }
  if (ext === 'doc') throw new HttpError(400, 'Old Word (.doc) files cannot be read. Save your resume as PDF or .docx, or paste the text.');
  throw new HttpError(400, 'Upload your resume as a PDF or Word (.docx) file');
}

const summaryOf = (r) => ({
  _id: r._id, kind: r.kind, source: r.source, fileName: r.fileName || null, jobTitle: r.jobTitle || null,
  name: (r.resume && r.resume.name) || null, score: r.ats ? r.ats.score : null, parent: r.parent || null, createdAt: r.createdAt
});
const fullOf = (r) => ({
  ...summaryOf(r), job: r.job || null, jobText: r.jobText || '', resume: r.resume, ats: r.ats, changes: r.changes || [], notAdded: r.notAdded || [], updatedAt: r.updatedAt
});

// GET /api/resume-ai — access for the candidate's plan, their reports (newest first) and the daily limit.
router.get('/', ah(async (req, res) => {
  const access = accessOf(req.user);
  const items = access.allowed
    ? await ResumeReview.find({ candidate: req.user._id, status: 'done' }).sort({ createdAt: -1 }).limit(50).select('kind source fileName jobTitle resume.name ats.score parent createdAt').lean()
    : [];
  const used = access.allowed ? await usedSince(req.user, 86400000) : 0;
  const sub = req.user.subscription;
  const limits = access.allowed ? {
    checks: { per: resumeAiMonthly(sub), used: await usedSince(req.user, MONTH, 'check') },
    generate: { per: resumeGenMonthly(sub), used: await usedSince(req.user, MONTH, { $in: GEN }) },
    downloads: { per: resumeDownloadMonthly(sub), used: await downloadsSince(req.user, MONTH) }
  } : null;
  res.json({ access, items: items.map(summaryOf), perDay: perDay(), usedToday: used, limits, hasProfileResume: !!(req.user.resume && req.user.resume.name) });
}));

// POST /api/resume-ai/check (multipart: file optional; source=profile|upload|text, text, jobId | jobTitle + jobDescription)
router.post('/check', requirePremium, upload.single('file'), ah(async (req, res) => {
  const { source, from, fileName } = await resumeSource(req);
  const job = await targetJob(req.body);
  await checkLimit(req.user);
  const out = await checkResume({ source, job });
  const r = await ResumeReview.create({
    candidate: req.user._id, kind: 'check', source: from, fileName, job: job && job.job, jobTitle: job && job.title, jobText: job && job.text, resume: out.resume, ats: out.ats
  });
  res.status(201).json({ report: fullOf(r) });
}));

// POST /api/resume-ai/:id/tailor { jobId | jobTitle + jobDescription } — the job defaults to the one the report was checked against.
router.post('/:id/tailor', requirePremium, ah(async (req, res) => {
  const base = await ResumeReview.findOne(mine(req, req.params.id)).lean();
  if (!base) throw new HttpError(404, 'Resume report not found');
  const job = (await targetJob(req.body)) || (base.jobText || base.jobTitle ? { job: base.job, title: base.jobTitle, text: base.jobText } : null);
  if (!job) throw new HttpError(400, 'Choose a job or paste the job description to tailor your resume for');
  await checkLimit(req.user, 'generate');
  const out = await tailorResume({ resume: base.resume, job });
  const r = await ResumeReview.create({
    candidate: req.user._id, kind: 'tailor', source: 'review', parent: base._id, fileName: base.fileName,
    job: job.job, jobTitle: job.title, jobText: job.text, resume: out.resume, ats: out.ats, changes: out.changes, notAdded: out.notAdded
  });
  res.status(201).json({ report: fullOf(r) });
}));

// POST /api/resume-ai/:id/recheck — a fresh ATS score for the resume as it is now (after the candidate's edits), against the same job.
router.post('/:id/recheck', requirePremium, ah(async (req, res) => {
  const base = await ResumeReview.findOne(mine(req, req.params.id)).lean();
  if (!base) throw new HttpError(404, 'Resume report not found');
  await checkLimit(req.user);
  const job = base.jobText || base.jobTitle ? { title: base.jobTitle, text: base.jobText } : null;
  const out = await checkResume({ source: { text: resumeToText(cleanResume(base.resume)) }, job });
  const r = await ResumeReview.create({
    candidate: req.user._id, kind: 'check', source: 'review', parent: base._id, fileName: base.fileName,
    job: base.job, jobTitle: base.jobTitle, jobText: base.jobText, resume: out.resume, ats: out.ats
  });
  res.status(201).json({ report: fullOf(r) });
}));

// POST /api/resume-ai/build { extra, jobId | jobTitle + jobDescription } — a new resume from the profile and the candidate's notes.
router.post('/build', requirePremium, ah(async (req, res) => {
  const u = req.user;
  if (!u.name || !((u.skills || []).length || (u.education || []).length || u.degree)) throw new HttpError(400, 'Add your skills and education to your profile first, so AI has something to build from');
  const job = await targetJob(req.body);
  await checkLimit(u, 'generate');
  const out = await buildResume({ user: u, extra: (req.body || {}).extra, job });
  const r = await ResumeReview.create({
    candidate: u._id, kind: 'build', source: 'builder', job: job && job.job, jobTitle: job && job.title, jobText: job && job.text, resume: out.resume, ats: out.ats
  });
  res.status(201).json({ report: fullOf(r) });
}));

// GET /api/resume-ai/:id
router.get('/:id', requirePremium, ah(async (req, res) => {
  const r = await ResumeReview.findOne(mine(req, req.params.id)).lean();
  if (!r) throw new HttpError(404, 'Resume report not found');
  res.json({ report: fullOf(r) });
}));

// PUT /api/resume-ai/:id/resume { resume } — the candidate's own edits. The ATS score stays the one AI gave; /recheck scores it again.
router.put('/:id/resume', requirePremium, ah(async (req, res) => {
  const r = await ResumeReview.findOne(mine(req, req.params.id));
  if (!r) throw new HttpError(404, 'Resume report not found');
  const resume = cleanResume((req.body || {}).resume);
  if (!resume.name) throw new HttpError(400, 'Your name cannot be empty');
  await ResumeReview.updateOne({ _id: r._id }, { resume });
  res.json({ report: fullOf({ ...r.toObject(), resume, updatedAt: new Date() }) });
}));

// POST /api/resume-ai/:id/pdf { resume? } — download the resume as PDF (saving the candidate's edits first, if sent).
// Counts toward the plan's monthly download limit (6 months 2, 1 year 5).
router.post('/:id/pdf', requirePremium, ah(async (req, res) => {
  const r = await ResumeReview.findOne(mine(req, req.params.id));
  if (!r) throw new HttpError(404, 'Resume report not found');
  let resume = r.resume;
  if (req.body && req.body.resume) {
    resume = cleanResume(req.body.resume);
    if (!resume.name) throw new HttpError(400, 'Your name cannot be empty');
    await ResumeReview.updateOne({ _id: r._id }, { resume });
  }
  const monthly = resumeDownloadMonthly(req.user.subscription);
  if ((await downloadsSince(req.user, MONTH)) >= monthly) {
    throw new HttpError(429, `Your plan includes ${monthly} resume ${monthly === 1 ? 'download' : 'downloads'} every 30 days and you have used them.${monthly < 5 ? ' The 1 year plan gives 5 a month.' : ' Come back later for more.'}`, { needsUpgrade: true });
  }
  const pdf = await renderPdf(resume);
  await ResumeDownload.create({ candidate: req.user._id, review: r._id });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Content-Disposition': `attachment; filename="${fileNameFor(resume)}"`, 'Cache-Control': 'private, no-store' });
  res.send(pdf);
}));

// DELETE /api/resume-ai/:id — hidden, but still counts towards the daily limit.
router.delete('/:id', requirePremium, ah(async (req, res) => {
  const r = await ResumeReview.findOne(mine(req, req.params.id)).select('_id');
  if (!r) throw new HttpError(404, 'Resume report not found');
  await ResumeReview.updateOne({ _id: r._id }, { status: 'deleted' });
  res.json({ deleted: true });
}));

module.exports = router;
