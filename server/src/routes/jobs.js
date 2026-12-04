const router = require('express').Router();
const { Job, Application, Company, User } = require('../models');
const { ah, HttpError, escapeRegex, toList } = require('../utils/http');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');
const { computeMatch, applyModeOf } = require('../utils/match');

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
    const rx = new RegExp(escapeRegex(q), 'i');
    const companies = await Company.find({ name: rx }).select('_id');
    and.push({ $or: [{ title: rx }, { skills: rx }, { description: rx }, { company: { $in: companies.map((c) => c._id) } }] });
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
  const job = await Job.findById(req.params.id).populate('company', 'name type city website about verification size industry');
  if (!job) throw new HttpError(404, 'Job not found');
  const u = req.user;
  const isOwner = u && u.role === 'employer' && String(u.company) === String(job.company._id);
  const isAdmin = u && u.role === 'superadmin';
  if (job.status !== 'approved' && !isOwner && !isAdmin) throw new HttpError(404, 'Job not found');
  if (!isOwner && !isAdmin) await Job.updateOne({ _id: job._id }, { $inc: { views: 1 } });

  let application = null;
  if (u && u.role === 'candidate') {
    application = await Application.findOne({ job: job._id, candidate: u._id }).select('status history createdAt interviewAt interviewNote');
  }
  const [applicants, similarDocs, moreFromCompany] = await Promise.all([
    Application.countDocuments({ job: job._id }),
    job.skills.length
      ? Job.find({ ...LIVE(), _id: { $ne: job._id }, skills: { $in: job.skills } }).sort({ plan: -1, createdAt: -1 }).limit(3).populate('company', 'name')
      : [],
    Job.countDocuments({ ...LIVE(), company: job.company._id, _id: { $ne: job._id } })
  ]);
  const similar = similarDocs.map((j) => {
    const s = shapeJob(j, u);
    return { _id: s._id, title: s.title, location: s.location, ctcMin: s.ctcMin, ctcMax: s.ctcMax, company: s.company, minScores: s.minScores, qualifies: s.qualifies, matchBreakdown: s.matchBreakdown };
  });
  res.json({ job: shapeJob(job, u, { application, applicants, moreFromCompany }), similar });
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
  if (mode === 'test') {
    // The employer asked for a test before applying: every test skill needs a submitted attempt (any score).
    // Scores below the cutoff still apply; employers see them highlighted.
    const has = new Set(req.user.skillScores.map((s) => s.skill.toLowerCase()));
    const missing = job.minScores.map((x) => x.skill).filter((s) => !has.has(s.toLowerCase()));
    if (missing.length) throw new HttpError(403, `Take the ${missing[0]} test to apply for this job`, { needsTest: missing[0], remaining: missing });
  }
  if (await Application.exists({ job: job._id, candidate: req.user._id })) throw new HttpError(409, 'You have already applied to this job');
  const app = await Application.create({
    job: job._id,
    candidate: req.user._id,
    company: job.company,
    match: m.match,
    coverNote: (req.body && req.body.coverNote) || undefined,
    scoresAtApply: req.user.skillScores.map((s) => ({ skill: s.skill, score: s.score })),
    history: [{ status: 'applied', by: req.user._id }]
  });
  res.status(201).json({ application: app });
}));

module.exports = router;
