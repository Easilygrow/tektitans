const router = require('express').Router();
const { hasResume } = require('../utils/resume');
const { Job, Application, Company, User, TestAttempt } = require('../models');
const { ah, HttpError, escapeRegex, toList } = require('../utils/http');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');
const { computeMatch, applyModeOf } = require('../utils/match');
const { notifyStatus, notifyNewApplicant } = require('../utils/notify');
const { closeOverdue } = require('../utils/attempts');
const { isActive } = require('../utils/plans');
const { hasJobTest, expectedQuestions } = require('../utils/jobAiTest');
const { relatedQuery, rankRelated } = require('../utils/relatedJobs');
const { jobPostingFor } = require('../utils/seo');
const { isExpired } = require('../utils/jobPosting');

const LIVE = () => ({ status: 'approved', $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: startOfToday() } }] });
function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }

function shapeJob(job, user, extra = {}) {
  const o = job.toObject ? job.toObject() : job;
  const m = user && user.role === 'candidate' ? computeMatch(o, user) : null;
  return {
    ...o,
    match: m ? m.match : null,
    qualifies: m ? m.qualifies : null,
    matchBreakdown: m ? m.breakdown : null,
    saved: user && user.role === 'candidate' ? (user.savedJobs || []).some((id) => String(id) === String(o._id)) : false,
    applyMode: applyModeOf(o),
    // The job test's picked questions stay private; candidates only see how many there are.
    testBlocks: undefined,
    aiTest: undefined,
    testQuestions: expectedQuestions(o),
    ...extra
  };
}

// GET /api/jobs  — public search
router.get('/', optionalAuth, ah(async (req, res) => {
  const { q, location, experience, workMode, ctcMin, skills, companyType, postedWithin, qualifyOnly, sort = 'recent' } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));

  const and = [LIVE()];
  if (q) {
    // One box, several comma-separated terms: "Java, React, Infosys, Noida".
    // Terms naming a place jobs are posted in become a location filter; the rest match title, skills, description or company.
    // A job matches if it matches any keyword term AND (when places are given) any of the places.
    const terms = String(q).split(/[,;|]+/).map((t) => t.trim()).filter(Boolean).slice(0, 10);
    const places = (await Job.distinct('location', LIVE())).filter(Boolean).map((l) => String(l).toLowerCase());
    const isPlace = (t) => { const s = t.toLowerCase(); return places.some((l) => l === s || l.split(/[\s,/]+/).includes(s)); };
    const placeTerms = terms.filter(isPlace);
    const keywordTerms = terms.filter((t) => !isPlace(t));
    if (keywordTerms.length) {
      const rxs = keywordTerms.map((t) => new RegExp(escapeRegex(t), 'i'));
      const companies = await Company.find({ name: { $in: rxs } }).select('_id');
      and.push({ $or: [{ title: { $in: rxs } }, { skills: { $in: rxs } }, { description: { $in: rxs } }, { company: { $in: companies.map((c) => c._id) } }] });
    }
    if (placeTerms.length) and.push({ location: { $in: placeTerms.map((t) => new RegExp(escapeRegex(t), 'i')) } });
  }
  if (location) and.push({ location: new RegExp(escapeRegex(location), 'i') });
  if (experience !== undefined && experience !== '') {
    const y = Number(experience);
    if (!Number.isNaN(y)) and.push({ experienceMin: { $lte: y }, experienceMax: { $gte: y } });
  }
  const modes = toList(workMode);
  if (modes.length) and.push({ workMode: { $in: modes } });
  if (ctcMin) and.push({ ctcMax: { $gte: Number(ctcMin) } });
  const skillList = toList(skills);
  if (skillList.length) and.push({ skills: { $in: skillList.map((s) => new RegExp(`^${escapeRegex(s)}$`, 'i')) } });
  if (companyType) {
    const ids = await Company.find({ type: { $in: toList(companyType) } }).select('_id');
    and.push({ company: { $in: ids.map((c) => c._id) } });
  }
  if (postedWithin) and.push({ createdAt: { $gte: new Date(Date.now() - Number(postedWithin) * 86400000) } });

  const filter = { $and: and };
  const sortBy = sort === 'ctc' ? { ctcMax: -1 } : { plan: -1, createdAt: -1 };
  const user = req.user;
  const needsMatchSort = user && user.role === 'candidate' && (qualifyOnly === 'true' || sort === 'match');

  let items; let total;
  if (needsMatchSort) {
    // Match is computed per candidate, so filter/sort in memory over the live set.
    const all = await Job.find(filter).sort(sortBy).populate('company', 'name type city verification').limit(1000);
    let shaped = all.map((j) => shapeJob(j, user));
    if (qualifyOnly === 'true') shaped = shaped.filter((j) => j.qualifies);
    if (sort === 'match') shaped.sort((a, b) => b.match - a.match);
    total = shaped.length;
    items = shaped.slice((page - 1) * limit, page * limit);
  } else {
    total = await Job.countDocuments(filter);
    const docs = await Job.find(filter).sort(sortBy).skip((page - 1) * limit).limit(limit).populate('company', 'name type city verification');
    items = docs.map((j) => shapeJob(j, user));
  }
  if (user && user.role === 'candidate' && items.length) {
    // Flag jobs this candidate already applied to, so cards can show "Applied" instead of an Apply button.
    const applied = await Application.find({ candidate: user._id, job: { $in: items.map((j) => j._id) } }).select('job');
    const ids = new Set(applied.map((a) => String(a.job)));
    items = items.map((j) => ({ ...j, applied: ids.has(String(j._id)) }));
  }
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}));

// GET /api/jobs/:id — public detail (owner employer and admin can see non-live jobs)
router.get('/:id', optionalAuth, ah(async (req, res) => {
  const job = await Job.findById(req.params.id).populate('company', 'name type city state website about verification size industry');
  if (!job) throw new HttpError(404, 'Job not found');
  const u = req.user;
  const isOwner = u && u.role === 'employer' && String(u.company) === String(job.company._id);
  const isAdmin = u && u.role === 'superadmin';
  if (job.status !== 'approved' && !isOwner && !isAdmin) throw new HttpError(404, 'Job not found');
  // timestamps off: a view is not an edit, and updatedAt is the job's <lastmod> in sitemap.xml.
  if (!isOwner && !isAdmin) await Job.updateOne({ _id: job._id }, { $inc: { views: 1 } }, { timestamps: false });

  let application = null;
  if (u && u.role === 'candidate') {
    application = await Application.findOne({ job: job._id, candidate: u._id }).select('status stage history createdAt interviewAt interviewNote');
  }
  // Related jobs: live jobs sharing skills, title words or the city (see utils/relatedJobs.js), best matches first.
  const relQ = relatedQuery(job);
  const [applicants, pool, moreFromCompany] = await Promise.all([
    Application.countDocuments({ job: job._id }),
    relQ
      ? Job.find({ $and: [LIVE(), relQ] }).sort({ plan: -1, createdAt: -1 }).limit(200)
        .select('-description -responsibilities -requirements -perks -testBlocks -aiTest').populate('company', 'name verification')
      : [],
    Job.countDocuments({ ...LIVE(), company: job.company._id, _id: { $ne: job._id } })
  ]);
  const similarDocs = rankRelated(job, pool, 6);
  // Applicant counts for the similar jobs, in one query.
  const simCounts = similarDocs.length
    ? await Application.aggregate([{ $match: { job: { $in: similarDocs.map((j) => j._id) } } }, { $group: { _id: '$job', n: { $sum: 1 } } }])
    : [];
  const simApplicants = new Map(simCounts.map((c) => [String(c._id), c.n]));
  const similar = similarDocs.map((j) => {
    const s = shapeJob(j, u);
    return {
      _id: s._id, title: s.title, location: s.location, workMode: s.workMode, experienceMin: s.experienceMin, experienceMax: s.experienceMax,
      ctcMin: s.ctcMin, ctcMax: s.ctcMax, createdAt: s.createdAt, skills: s.skills, openings: s.openings, applicants: simApplicants.get(String(s._id)) || 0,
      company: s.company, minScores: s.minScores, qualifies: s.qualifies, matchBreakdown: s.matchBreakdown,
      plan: s.plan, applyMode: s.applyMode, applyUrl: s.applyUrl, testMinutes: s.testMinutes, saved: s.saved
    };
  });
  if (u && u.role === 'candidate' && similar.length) {
    // So the cards show "Applied" instead of an Apply button.
    const done = new Set((await Application.find({ candidate: u._id, job: { $in: similar.map((j) => j._id) } }).select('job')).map((a) => String(a.job)));
    similar.forEach((j) => { j.applied = done.has(String(j._id)); });
  }
  res.json({ job: shapeJob(job, u, { application, applicants, moreFromCompany, expired: isExpired(job) }), similar, jobPosting: await jobPostingFor(job) });
}));

// POST /api/jobs/:id/save — toggle bookmark
router.post('/:id/save', requireAuth, requireRole('candidate'), ah(async (req, res) => {
  const job = await Job.findById(req.params.id).select('_id');
  if (!job) throw new HttpError(404, 'Job not found');
  const has = req.user.savedJobs.some((id) => String(id) === String(job._id));
  await User.updateOne({ _id: req.user._id }, has ? { $pull: { savedJobs: job._id } } : { $addToSet: { savedJobs: job._id } });
  res.json({ saved: !has });
}));

// POST /api/jobs/:id/apply
router.post('/:id/apply', requireAuth, requireRole('candidate'), ah(async (req, res) => {
  const job = await Job.findOne({ _id: req.params.id, ...LIVE() });
  if (!job) throw new HttpError(404, 'This job is no longer accepting applications');
  const m = computeMatch(job, req.user);
  const mode = applyModeOf(job);
  if (mode === 'external') throw new HttpError(400, 'This job takes applications on the company website', { applyUrl: job.applyUrl });
  if (!isActive(req.user.subscription)) throw new HttpError(403, req.user.subscription && req.user.subscription.plan ? 'Your plan has ended. Choose a plan to keep applying for jobs' : 'Choose a plan to apply for jobs', { needsPlan: true });
  if (!hasResume(req.user)) throw new HttpError(403, 'Upload your resume to apply for jobs', { needsResume: true });
  let jobTest;
  if (mode === 'test' && hasJobTest(job)) {
    // The job's own test: one taken attempt is needed (any score). Scores below the cutoff still apply; they are highlighted.
    await closeOverdue(req.user._id);
    const attempt = await TestAttempt.findOne({ candidate: req.user._id, job: job._id, status: { $in: ['submitted', 'expired'] } }).sort({ submittedAt: -1 });
    if (!attempt) {
      const questions = expectedQuestions(job);
      throw new HttpError(403, 'Take this job’s test to apply', { needsJobTest: true, questions });
    }
    jobTest = { attempt: attempt._id, score: attempt.score, passed: attempt.score >= (job.testCutoff ?? 60), endReason: attempt.endReason };
  } else if (mode === 'test') {
    // Older jobs: every test skill needs a submitted attempt (any score).
    const has = new Set(req.user.skillScores.map((s) => s.skill.toLowerCase()));
    const missing = job.minScores.map((x) => x.skill).filter((s) => !has.has(s.toLowerCase()));
    if (missing.length) throw new HttpError(403, `Take the ${missing[0]} test to apply for this job`, { needsTest: missing[0], remaining: missing });
  }
  if (await Application.exists({ job: job._id, candidate: req.user._id })) throw new HttpError(409, 'You have already applied to this job');
  const app = await Application.create({
    jobTest,
    job: job._id,
    candidate: req.user._id,
    company: job.company,
    // A job with its own test: the test score counts towards the match, so a good test result is not shown as 0%.
    match: jobTest && jobTest.score != null ? Math.max(m.match, jobTest.score) : m.match,
    coverNote: (req.body && req.body.coverNote) || undefined,
    scoresAtApply: req.user.skillScores.map((s) => ({ skill: s.skill, score: s.score })),
    history: [{ status: 'applied', by: req.user._id }]
  });
  // The poster chose to reject applicants below the pass mark automatically.
  if (jobTest && !jobTest.passed && job.testAutoReject) {
    app.status = 'rejected';
    app.history.push({ status: 'rejected' });
    await app.save();
    notifyStatus(app._id);
  }
  // Email the company with what to do next. Applicants below the job test's pass mark are left out.
  if (!jobTest || jobTest.passed) notifyNewApplicant(app._id);
  res.status(201).json({ application: app });
}));

module.exports = router;
