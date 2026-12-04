const router = require('express').Router();
const { Job, Application, TestAttempt } = require('../models');
const { ah, HttpError, pick, toList } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { computeMatch } = require('../utils/match');

router.use(requireAuth, requireRole('candidate'));

const PROFILE_FIELDS = ['name', 'phone', 'city', 'country', 'state', 'pinCode', 'address', 'degree', 'college', 'graduationYear', 'experienceYears',
  'projectLink', 'resumeUrl', 'githubUrl', 'linkedinUrl', 'about'];

const str = (v, max = 200) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));
const year = (v) => { const n = Number(v); return v !== '' && Number.isInteger(n) && n >= 1950 && n <= 2100 ? n : undefined; };

function nudgesFor(user) {
  const n = [];
  if (!user.projectLink) n.push({ key: 'project', title: 'Add a project link', text: 'Show employers code you have built, e.g. on GitHub.', cta: 'Add project', to: '/candidate/profile' });
  if (!user.resumeUrl) n.push({ key: 'resume', title: 'Add your resume link', text: 'A Google Drive or portfolio link to your resume PDF.', cta: 'Add resume', to: '/candidate/profile' });
  if (!user.skillScores.length) n.push({ key: 'test', title: 'Get your first verified score', text: 'Employers filter candidates by verified skill scores.', cta: 'Take a test', to: '/candidate/tests' });
  const unverified = (user.skills || []).find((s) => !user.skillScores.some((sc) => sc.skill.toLowerCase() === s.toLowerCase()));
  if (unverified) n.push({ key: 'verify', title: `Verify your ${unverified} skill`, text: 'A verified score helps you stand out to employers.', cta: 'Start test', to: '/candidate/tests' });
  if (!user.phone) n.push({ key: 'phone', title: 'Add your mobile number', text: 'Recruiters use it to schedule interviews.', cta: 'Add number', to: '/candidate/profile' });
  if (user.experienceYears > 0 && !(user.workExperience || []).length) n.push({ key: 'experience', title: 'Fill experience details', text: 'Highlight where you have worked.', cta: 'Add experience', to: '/candidate/profile' });
  if (!user.state || !user.address) n.push({ key: 'address', title: 'Add your address', text: 'Many jobs are filtered by location.', cta: 'Add address', to: '/candidate/profile' });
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
  for (const k of ['projectLink', 'resumeUrl', 'githubUrl', 'linkedinUrl']) {
    if (update[k] && !/^https?:\/\//i.test(update[k])) throw new HttpError(400, 'Links must start with http:// or https://');
  }
  if (update.pinCode && !/^[1-9]\d{5}$/.test(String(update.pinCode).trim())) throw new HttpError(400, 'Enter a valid 6-digit PIN code');
  if (body.avatar !== undefined) {
    update.avatar = str(body.avatar, 400000) || undefined;
    if (update.avatar && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(update.avatar) || update.avatar.length > 300000)) throw new HttpError(400, 'Profile photo must be a JPEG, PNG or WEBP image under 200 KB');
  }
  if (update.address !== undefined) update.address = str(update.address, 300);
  if (update.about !== undefined) update.about = str(update.about, 800);
  if (body.skills !== undefined) update.skills = [...new Set(toList(body.skills).map((s) => s.slice(0, 40)))].slice(0, 30);
  if (Array.isArray(body.workExperience)) {
    update.workExperience = body.workExperience.slice(0, 20)
      .map((w) => ({ company: str(w && w.company), designation: str(w && w.designation), from: year(w && w.from), to: year(w && w.to) }))
      .filter((w) => w.company);
    if (update.workExperience.some((w) => w.from && w.to && w.to < w.from)) throw new HttpError(400, 'A work experience ends before it starts');
  }
  if (Array.isArray(body.education)) {
    update.education = body.education.slice(0, 10)
      .map((e) => ({ qualification: str(e && e.qualification, 80), institution: str(e && e.institution), specialization: str(e && e.specialization, 120), passingYear: year(e && e.passingYear) }))
      .filter((e) => e.qualification || e.institution);
    // Keep the flat fields that search, matching and exports read in step with the highest qualification.
    const top = update.education[0];
    if (top) Object.assign(update, { degree: top.qualification || undefined, college: top.institution || undefined, graduationYear: top.passingYear });
  }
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
