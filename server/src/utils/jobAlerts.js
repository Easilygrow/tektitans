// New-job alert emails (and a bell notification) to candidates whose skills match a job that went live.
// 1 year plan candidates (isTopCandidate) get them straight away; everyone else 24 hours later.
// runJobAlerts() is called every few minutes by the server (startJobAlerts); it never throws. The same timer
// also takes the Featured badge off jobs whose company's 1 year plan ended, and sends the daily WhatsApp channel email.
const { Job, User, Notification } = require('../models');
const { sendMail } = require('./mail');
const { jobAlertEmail, siteUrl } = require('./emails');
const { isTopCandidate } = require('./plans');
const { unfeatureExpired } = require('./featuredJobs');
const { runWhatsappDigest } = require('./whatsapp');

const HOUR = 3600000;
const EARLY_HOURS = 24;
const MAX_AGE = 7 * 24 * HOUR; // jobs older than this get no alerts (e.g. if the server was down for long)
const maxPerJob = () => Number(process.env.JOB_ALERTS_MAX_PER_JOB) || 200; // keeps within the mail provider's daily limits
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Candidates who want job emails and list one of the job's skills (on the profile or as a verified score).
async function matchingCandidates(job) {
  const skills = (job.skills || []).map((s) => String(s).trim()).filter(Boolean);
  if (!skills.length) return [];
  const rx = skills.map((s) => new RegExp(`^${escapeRegex(s)}$`, 'i'));
  return User.find({
    role: 'candidate', status: 'active', emailVerified: { $ne: false }, 'alerts.email': { $ne: false },
    $or: [{ skills: { $in: rx } }, { 'skillScores.skill': { $in: rx } }]
  }).select('name email subscription').limit(2000).lean();
}

async function alertOne(user, job, early) {
  const link = `/jobs/${job._id}`;
  const company = (job.company && job.company.name) || 'A company';
  try {
    await Notification.create({ user: user._id, title: `New job: ${job.title}`, text: `${company} posted a job that matches your skills${early ? ' (early access)' : ''}.`, link });
    await sendMail({ to: user.email, ...jobAlertEmail({ name: user.name, job: job.title, company, location: job.location, skills: job.skills, link: siteUrl() + link, early }) });
    return true;
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.error('[job-alerts] not sent:', e.message);
    return false;
  }
}

// One round. early: the 1 year group of newly live jobs; late: everyone else, once a job has been live 24 hours.
async function runJobAlerts(now = new Date()) {
  const sent = { early: 0, late: 0 };
  try {
    const oldest = new Date(now - MAX_AGE);
    const dueLate = new Date(now - EARLY_HOURS * HOUR);
    for (const early of [true, false]) {
      const field = early ? 'alertsEarlyAt' : 'alertsLateAt';
      const jobs = await Job.find({ status: 'approved', alertsFrom: { $gt: oldest, ...(early ? {} : { $lte: dueLate }) }, [field]: { $exists: false } })
        .populate('company', 'name').limit(20).lean();
      for (const job of jobs) {
        // Mark first, so a crash never sends the same alert twice.
        const claimed = await Job.updateOne({ _id: job._id, [field]: { $exists: false } }, { $set: { [field]: now } });
        if (claimed && claimed.modifiedCount === 0) continue;
        const people = (await matchingCandidates(job)).filter((u) => isTopCandidate(u.subscription, now) === early).slice(0, maxPerJob());
        for (const u of people) if (await alertOne(u, job, early)) sent[early ? 'early' : 'late'] += 1;
      }
    }
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.error('[job-alerts] round failed:', e.message);
  }
  return sent;
}

let timer = null;
let running = false;
function startJobAlerts(everyMs = 10 * 60000) {
  if (timer) return;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await runJobAlerts(); await unfeatureExpired().catch(() => {}); await runWhatsappDigest(); } finally { running = false; }
  };
  timer = setInterval(tick, everyMs);
  timer.unref();
  setTimeout(tick, 60000).unref();
}

module.exports = { runJobAlerts, startJobAlerts, matchingCandidates, EARLY_HOURS };
