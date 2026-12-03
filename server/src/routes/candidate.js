const router = require('express').Router();
const { Job, Application, TestAttempt } = require('../models');
const { ah, HttpError, pick, toList } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { computeMatch } = require('../utils/match');

router.use(requireAuth, requireRole('candidate'));

const PROFILE_FIELDS = ['name', 'phone', 'city', 'degree', 'college', 'graduationYear', 'experienceYears', 'projectLink', 'resumeUrl', 'about'];

function nudgesFor(user) {
  const n = [];
  if (!user.projectLink) n.push({ key: 'project', title: 'Add a project link', text: 'Show employers code you have built, e.g. on GitHub.', cta: 'Add project', to: '/candidate/profile' });
  if (!user.resumeUrl) n.push({ key: 'resume', title: 'Add your resume link', text: 'A Google Drive or portfolio link to your resume PDF.', cta: 'Add resume', to: '/candidate/profile' });
  if (!user.skillScores.length) n.push({ key: 'test', title: 'Get your first verified score', text: 'Employers filter candidates by verified skill scores.', cta: 'Take a test', to: '/candidate/tests' });
  const unverified = (user.skills || []).find((s) => !user.skillScores.some((sc) => sc.skill.toLowerCase() === s.toLowerCase()));
  if (unverified) n.push({ key: 'verify', title: `Verify your ${unverified} skill`, text: 'Unlock jobs that set a minimum score.', cta: 'Start test', to: '/candidate/tests' });
  if (!user.phone) n.push({ key: 'phone', title: 'Add your mobile number', text: 'Recruiters use it to schedule interviews.', cta: 'Add number', to: '/candidate/profile' });
  return n.slice(0, 3);
}

router.get('/dashboard', ah(async (req, res) => {
  const user = req.user;
  const applications = await Application.find({ candidate: user._id })
    .sort({ updatedAt: -1 })
    .populate({ path: 'job', select: 'title location workMode', populate: { path: 'company', select: 'name' } });
  const appliedIds = applications.map((a) => a.job && a.job._id).filter(Boolean);

  const live = await Job.find({ status: 'approved', _id: { $nin: appliedIds }, $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: new Date() } }] })
    .sort({ createdAt: -1 }).limit(200).populate('company', 'name type city');
  const recommended = live
    .map((j) => { const m = computeMatch(j, user); return { ...j.toObject(), match: m.match, qualifies: m.qualifies, saved: user.savedJobs.some((id) => String(id) === String(j._id)) }; })
    .sort((a, b) => b.match - a.match)
    .slice(0, 4);

  const recentAttempts = await TestAttempt.find({ candidate: user._id, status: { $ne: 'in_progress' } }).sort({ createdAt: -1 }).limit(5).select('skill score submittedAt');
  const upcoming = applications.find((a) => a.status === 'interview' && a.interviewAt && a.interviewAt >= new Date());
  const counts = applications.reduce((acc, a) => { acc[a.status] = (acc[a.status] || 0) + 1; return acc; }, {});

  res.json({
    user: user.toSafeJSON(),
    nudges: nudgesFor(user),
    applications,
    counts,
    recommended,
    recentAttempts,
    upcomingInterview: upcoming || null
  });
}));

router.get('/profile', ah(async (req, res) => res.json({ user: req.user.toSafeJSON() })));

router.put('/profile', ah(async (req, res) => {
  const body = req.body || {};
  const update = pick(body, PROFILE_FIELDS);
  if (update.phone && !/^(\+91)?[6-9]\d{9}$/.test(String(update.phone).replace(/[\s-]/g, ''))) throw new HttpError(400, 'Enter a valid Indian mobile number');
  for (const k of ['projectLink', 'resumeUrl']) {
    if (update[k] && !/^https?:\/\//i.test(update[k])) throw new HttpError(400, 'Links must start with http:// or https://');
  }
  if (body.skills !== undefined) update.skills = [...new Set(toList(body.skills))].slice(0, 30);
  if (update.name !== undefined && !String(update.name).trim()) throw new HttpError(400, 'Name cannot be empty');
  Object.assign(req.user, update);
  await req.user.save();
  res.json({ user: req.user.toSafeJSON() });
}));

router.put('/alerts', ah(async (req, res) => {
  const a = req.body || {};
  for (const k of ['email', 'whatsapp', 'sms']) if (typeof a[k] === 'boolean') req.user.alerts[k] = a[k];
  await req.user.save();
  res.json({ alerts: req.user.alerts });
}));

router.get('/applications', ah(async (req, res) => {
  const filter = { candidate: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  const items = await Application.find(filter)
    .sort({ updatedAt: -1 })
    .populate({ path: 'job', select: 'title location workMode ctcMin ctcMax status', populate: { path: 'company', select: 'name' } });
  const all = await Application.aggregate([{ $match: { candidate: req.user._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  res.json({ items, counts: Object.fromEntries(all.map((x) => [x._id, x.n])) });
}));

router.delete('/applications/:id', ah(async (req, res) => {
  const app = await Application.findOne({ _id: req.params.id, candidate: req.user._id });
  if (!app) throw new HttpError(404, 'Application not found');
  if (app.status !== 'applied') throw new HttpError(400, 'You can withdraw only before the employer reviews your application');
  await app.deleteOne();
  res.json({ ok: true });
}));

router.get('/saved', ah(async (req, res) => {
  const jobs = await Job.find({ _id: { $in: req.user.savedJobs } }).populate('company', 'name type city');
  res.json({ items: jobs.map((j) => { const m = computeMatch(j, req.user); return { ...j.toObject(), match: m.match, qualifies: m.qualifies, saved: true }; }) });
}));

module.exports = router;
