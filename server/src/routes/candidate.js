const router = require('express').Router();
const multer = require('multer');
const { Job, Application, TestAttempt, ResumeFile } = require('../models');
const { closeOverdue } = require('../utils/attempts');
const { readResume } = require('../utils/resume');
const { profileResume, renderPdf, fileNameFor } = require('../utils/resumePdf');
const { ah, HttpError, pick, toList } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { computeMatch, applyModeOf } = require('../utils/match');
const { expectedQuestions } = require('../utils/jobAiTest');
const { findDomain, personalSkills } = require('../utils/domains');
const { ensureSubjects } = require('../utils/aiTests');
const { clean } = require('../utils/questions');

router.use(requireAuth, requireRole('candidate'));

const PROFILE_FIELDS = ['domain', 'name', 'phone', 'city', 'country', 'state', 'pinCode', 'address', 'degree', 'college', 'graduationYear', 'experienceYears',
  'projectLink', 'resumeUrl', 'githubUrl', 'linkedinUrl', 'about'];

const str = (v, max = 200) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));
const year = (v) => { const n = Number(v); return v !== '' && Number.isInteger(n) && n >= 1950 && n <= 2100 ? n : undefined; };

function nudgesFor(user) {
  const n = [];
  if (!user.projectLink && !(user.projects || []).length) n.push({ key: 'project', title: 'Add your projects', text: 'Show employers what you have built, with a GitHub or live link.', cta: 'Add project', to: '/candidate/profile#projects' });
  if (!(user.resume && user.resume.name)) n.push({ key: 'resume', title: 'Upload your resume', text: 'You need a resume (PDF or Word) to apply for jobs.', cta: 'Upload resume', to: '/candidate/profile#resume' });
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
    .populate({ path: 'job', select: 'title location workMode selectionSteps', populate: { path: 'company', select: 'name' } });
  const appliedIds = applications.map((a) => a.job && a.job._id).filter(Boolean);

  const live = await Job.find({ status: 'approved', _id: { $nin: appliedIds }, $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: new Date() } }] })
    .sort({ createdAt: -1 }).limit(200).populate('company', 'name type city');
  const recommended = live
    .map((j) => { const m = computeMatch(j, user); return { ...j.toObject(), match: m.match, qualifies: m.qualifies, saved: user.savedJobs.some((id) => String(id) === String(j._id)) }; })
    .sort((a, b) => b.match - a.match)
    .slice(0, 4);

  // Last two saved jobs for the dashboard card; the full list is on /candidate/saved.
  const savedIds = (user.savedJobs || []).map(String);
  const savedJobs = (await Job.find({ _id: { $in: savedIds.slice(-2) } }).populate('company', 'name type city'))
    .sort((a, b) => savedIds.indexOf(String(b._id)) - savedIds.indexOf(String(a._id)))
    .map((j) => { const m = computeMatch(j, user); return { ...j.toObject(), match: m.match, qualifies: m.qualifies, saved: true, applied: appliedIds.some((id) => String(id) === String(j._id)), applyMode: applyModeOf(j), testBlocks: undefined, aiTest: undefined }; });

  await closeOverdue(user._id);
  const recentAttempts = await TestAttempt.find({ candidate: user._id, status: { $ne: 'in_progress' } }).sort({ createdAt: -1 }).limit(5).select('skill topic level score submittedAt');
  const upcoming = applications.find((a) => a.status === 'interview' && a.interviewAt && a.interviewAt >= new Date());
  const counts = applications.reduce((acc, a) => { acc[a.status] = (acc[a.status] || 0) + 1; return acc; }, {});

  res.json({
    user: user.toSafeJSON(),
    nudges: nudgesFor(user),
    applications,
    counts,
    recommended,
    savedJobs,
    savedCount: savedIds.length,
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
  if (Array.isArray(body.projects)) {
    update.projects = body.projects.slice(0, 10)
      .map((p) => ({ title: str(p && p.title, 120), link: str(p && p.link, 300), technologies: str(p && p.technologies, 200), description: str(p && p.description, 1000) }))
      .filter((p) => p.title || p.link || p.description);
    if (update.projects.some((p) => !p.title)) throw new HttpError(400, 'Give every project a title');
    if (update.projects.some((p) => p.link && !/^https?:\/\//i.test(p.link))) throw new HttpError(400, 'Project links must start with http:// or https://');
    // Older screens, search and matching read projectLink: keep it as the first project link.
    update.projectLink = (update.projects.find((p) => p.link) || {}).link || undefined;
  }
  if (update.domain !== undefined) {
    update.domain = clean(update.domain, 80) || undefined;
    if (update.domain && !findDomain(update.domain)) throw new HttpError(400, 'Choose your domain from the list');
    if (update.domain) update.domain = findDomain(update.domain).name;
  }
  if (update.name !== undefined && !String(update.name).trim()) throw new HttpError(400, 'Name cannot be empty');
  Object.assign(req.user, update);
  if (body.complete) req.user.profilePending = undefined; // "Submit" with all required fields: first-time setup done
  await req.user.save();
  // Get tests ready for the candidate's skills and domain in the background (AI writes the topic list once per subject).
  if (update.skills || update.domain) ensureSubjects(personalSkills(req.user).map((x) => x.name)).catch(() => {});
  res.json({ user: req.user.toSafeJSON() });
}));

// POST /api/candidate/resume — upload or replace the resume (field "file": PDF, DOC or DOCX, up to 2 MB)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
router.post('/resume', upload.single('file'), ah(async (req, res) => {
  const file = readResume(req.file);
  await ResumeFile.findOneAndUpdate({ user: req.user._id }, { ...file, user: req.user._id }, { upsert: true, setDefaultsOnInsert: true });
  req.user.resume = { name: file.name, mime: file.mime, size: file.size, uploadedAt: new Date() };
  await req.user.save();
  res.json({ user: req.user.toSafeJSON() });
}));

// ---------- Resume from profile (free for every candidate) ----------
// GET /api/candidate/resume/from-profile — the profile as a structured resume, and what is missing for a better one.
router.get('/resume/from-profile', ah(async (req, res) => res.json(profileResume(req.user))));

const resumeOf = (body) => {
  const r = body && body.resume;
  if (!r || typeof r !== 'object' || !String(r.name || '').trim()) throw new HttpError(400, 'Your resume needs your name');
  return r;
};

// POST /api/candidate/resume/pdf { resume } — the resume as a PDF file to download.
router.post('/resume/pdf', ah(async (req, res) => {
  const resume = resumeOf(req.body);
  const pdf = await renderPdf(resume);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Content-Disposition': `attachment; filename="${fileNameFor(resume)}"`, 'Cache-Control': 'private, no-store' });
  res.send(pdf);
}));

// POST /api/candidate/resume/generate { resume } — makes the PDF and sets it as the profile resume (the one used to apply for jobs).
router.post('/resume/generate', ah(async (req, res) => {
  const resume = resumeOf(req.body);
  const data = await renderPdf(resume);
  const file = { name: fileNameFor(resume), mime: 'application/pdf', size: data.length, data };
  await ResumeFile.findOneAndUpdate({ user: req.user._id }, { ...file, user: req.user._id }, { upsert: true, setDefaultsOnInsert: true });
  req.user.resume = { name: file.name, mime: file.mime, size: file.size, uploadedAt: new Date() };
  await req.user.save();
  res.json({ user: req.user.toSafeJSON() });
}));

// DELETE /api/candidate/resume
router.delete('/resume', ah(async (req, res) => {
  await ResumeFile.deleteOne({ user: req.user._id });
  req.user.resume = undefined;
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
    .populate({ path: 'job', select: 'title location workMode ctcMin ctcMax status selectionSteps', populate: { path: 'company', select: 'name' } });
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

// GET /api/candidate/saved — the candidate's bookmarked jobs, last saved first.
// Jobs that were removed are skipped; closed ones (rejected, or past the deadline) come back with closed: true.
router.get('/saved', ah(async (req, res) => {
  const ids = (req.user.savedJobs || []).map(String);
  const jobs = await Job.find({ _id: { $in: ids } }).populate('company', 'name type city');
  const applied = new Set((await Application.find({ candidate: req.user._id, job: { $in: ids } }).select('job')).map((a) => String(a.job)));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const order = new Map(ids.map((id, i) => [id, i]));
  const items = jobs
    .sort((a, b) => order.get(String(b._id)) - order.get(String(a._id)))
    .map((j) => {
      const o = j.toObject();
      const m = computeMatch(o, req.user);
      return {
        ...o,
        match: m.match,
        qualifies: m.qualifies,
        saved: true,
        applied: applied.has(String(j._id)),
        closed: o.status !== 'approved' || (!!o.deadline && new Date(o.deadline) < today),
        applyMode: applyModeOf(o),
        testQuestions: expectedQuestions(o),
        // The job test's questions stay private, as on the job pages.
        testBlocks: undefined,
        aiTest: undefined
      };
    });
  res.json({ items });
}));

module.exports = router;
