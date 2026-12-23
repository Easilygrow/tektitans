const router = require('express').Router();
const mongoose = require('mongoose');
const { Job, Question, Company, User, Testimonial } = require('../models');
const { ah } = require('../utils/http');
const { optionalAuth } = require('../middleware/auth');
const { computeMatch } = require('../utils/match');
const { verifiedSkillNames } = require('../utils/skills');
const { IN_SKILL_TEST } = require('../utils/questions');
const { getCatalog } = require('../utils/aiTests');
const { liveJobs } = require('../utils/liveJobs');

// "Companies Associated with Us" (home and For Companies pages): companies the super admin chose to show, while active. Logo or initials.
async function partnerCompanies() {
  const items = await Company.aggregate([
    { $match: { showOnHome: true, status: 'active' } },
    { $sort: { verification: -1, createdAt: 1 } },
    { $limit: 40 },
    { $project: { _id: 0, id: '$_id', name: 1, industry: 1, city: 1, hasLogo: { $gt: [{ $strLenCP: { $ifNull: ['$logo', ''] } }, 0] } } }
  ]);
  return items.map(({ hasLogo, ...c }) => ({ ...c, logo: hasLogo ? `/api/meta/companies/${c.id}/logo` : '' }));
}

// GET /api/meta/partners — the same companies, for the For Companies page
router.get('/partners', ah(async (_req, res) => res.json({ partners: await partnerCompanies() })));

// GET /api/meta/home — landing page data (real counts only, no marketing numbers)
router.get('/home', optionalAuth, ah(async (req, res) => {
  const latest = await Job.find(liveJobs()).sort({ plan: -1, createdAt: -1 }).limit(6).populate('company', 'name type city');
  const topCompanies = await Job.aggregate([
    { $match: liveJobs() },
    { $group: { _id: '$company', jobs: { $sum: 1 } } },
    { $sort: { jobs: -1 } },
    { $limit: 8 },
    { $lookup: { from: 'companies', localField: '_id', foreignField: '_id', as: 'company' } },
    { $unwind: '$company' },
    { $project: { _id: 0, id: '$company._id', name: '$company.name', verification: '$company.verification', jobs: 1 } }
  ]);
  const popularSkills = await Job.aggregate([
    { $match: liveJobs() }, { $unwind: '$skills' }, { $group: { _id: '$skills', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }
  ]);
  const catalog = await getCatalog();
  const testSkills = catalog ? catalog.map((s) => ({ _id: s.name })) : await Question.aggregate([{ $match: IN_SKILL_TEST }, { $group: { _id: '$skill', n: { $sum: 1 } } }, { $match: { n: { $gte: 5 } } }, { $sort: { _id: 1 } }]);
  const partners = await partnerCompanies();
  const testimonials = await Testimonial.find({ visible: true }).sort({ order: 1, createdAt: -1 }).limit(6).select('quote name role org field rating').lean();
  const u = req.user;
  res.json({
    partners,
    testimonials,
    latest: latest.map((j) => {
      const m = u && u.role === 'candidate' ? computeMatch(j, u) : null;
      return { ...j.toObject(), match: m ? m.match : null, qualifies: m ? m.qualifies : null };
    }),
    topCompanies,
    popularSkills: popularSkills.map((s) => s._id),
    testSkills: testSkills.map((s) => s._id)
  });
}));

router.get('/skills', ah(async (_req, res) => {
  const [verifiedSkills, jobSkills, testSkills, locations, candidateSkills] = await Promise.all([
    verifiedSkillNames(), // the only skills offered in skill dropdowns
    Job.distinct('skills', { status: 'approved' }),
    getCatalog().then((c) => (c ? c.map((s) => s.name) : Question.distinct('skill', IN_SKILL_TEST))),
    Job.distinct('location', { status: 'approved' }),
    // Skills candidates added themselves (via "Others"), so everyone can pick them. Blocked accounts are left out.
    User.distinct('skills', { role: 'candidate', status: 'active' })
  ]);
  res.json({
    verifiedSkills,
    jobSkills: jobSkills.sort(), testSkills: testSkills.sort(), locations: locations.sort(),
    candidateSkills: candidateSkills.filter((s) => s && s.length <= 40).sort()
  });
}));

// GET /api/meta/jobs/:id/logo — the company's logo, or for jobs a super admin posted, their profile photo.
// 404 when there is none; the job card then shows the company's first letter.
router.get('/jobs/:id/logo', ah(async (req, res) => {
  const none = () => res.status(404).set('Cache-Control', 'public, max-age=300').end();
  if (!mongoose.isValidObjectId(req.params.id)) return none();
  const job = await Job.findById(req.params.id).select('company postedBy').lean();
  if (!job) return none();
  let src = (await Company.findById(job.company).select('+logo').lean())?.logo;
  if (!src) {
    const poster = await User.findById(job.postedBy).select('role avatar').lean();
    if (poster && poster.role === 'superadmin') src = poster.avatar;
  }
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(src || '');
  if (!m) return none();
  res.set({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=300' }).send(Buffer.from(m[2], 'base64'));
}));

// GET /api/meta/companies/:id/logo — a company's logo, for the home page partner strip. 404 when there is none.
router.get('/companies/:id/logo', ah(async (req, res) => {
  const none = () => res.status(404).set('Cache-Control', 'public, max-age=300').end();
  if (!mongoose.isValidObjectId(req.params.id)) return none();
  const src = (await Company.findById(req.params.id).select('+logo').lean())?.logo;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(src || '');
  if (!m) return none();
  res.set({ 'Content-Type': m[1], 'Cache-Control': 'public, max-age=300' }).send(Buffer.from(m[2], 'base64'));
}));

router.get('/companies/:id', ah(async (req, res) => {
  const company = await Company.findById(req.params.id).select('name website about city industry size type verification');
  if (!company) return res.status(404).json({ error: 'Company not found' });
  const jobs = await Job.find({ company: company._id, ...liveJobs() }).sort({ createdAt: -1 });
  res.json({ company, jobs });
}));

module.exports = router;
