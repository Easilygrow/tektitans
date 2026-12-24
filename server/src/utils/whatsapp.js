// New jobs for the TekTitans WhatsApp channel. WhatsApp has no API to post to a channel, so the server only
// writes the messages; the super admin pastes them in the channel (admin > WhatsApp sharing).
// Once a day, after 7 PM India time, the main super admin gets an email with the jobs still to be posted.
const { Job, User } = require('../models');
const { ctcRange, expRange, jobPath } = require('./seo');
const { siteUrl, whatsappDigestEmail } = require('./emails');
const { sendMail } = require('./mail');
const { liveJobs } = require('./liveJobs');

const CHANNEL_URL = 'https://whatsapp.com/channel/0029VbE6iTkEquiSifY6ab3P';
const DIGEST_MAX = 30; // keeps the message, and the wa.me link made from it, to a sane length
const MODE = { hybrid: 'Hybrid', remote: 'Remote' };
const TYPE = { internship: 'Internship', contract: 'Contract', 'part-time': 'Part-time' };

// Employer text on one line, without the characters WhatsApp turns into bold, italic, strike or code.
const clean = (s) => String(s ?? '').replace(/[*_~`]/g, ' ').replace(/\s+/g, ' ').trim();
const place = (j) => [clean(j.location), !/remote|hybrid/i.test(j.location || '') && MODE[j.workMode]].filter(Boolean).join(', ');
const pay = (j) => (j.ctcMin || j.ctcMax ? ctcRange(j) : '');
const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const link = (j) => siteUrl() + jobPath(j);
const footer = `📲 Join our channel for new jobs: ${CHANNEL_URL}`;

// One job. The job link comes first, so WhatsApp makes its preview from it.
function jobMessage(j) {
  const company = clean(j.company?.name);
  const facts = [
    company && `🏢 ${company}`,
    `📍 ${place(j)}`,
    `💼 ${[expRange(j), TYPE[j.employmentType]].filter(Boolean).join(', ')}`,
    pay(j) && `💰 ${pay(j)}`,
    j.skills?.length && `🛠️ ${j.skills.slice(0, 5).map(clean).join(', ')}`,
    j.deadline && `⏳ Apply by ${day(j.deadline)}`
  ].filter(Boolean);
  return [`🔔 *New job: ${clean(j.title)}*`, facts.join('\n'), `👉 Apply: ${link(j)}`, footer].join('\n\n');
}

// Several jobs in one message.
function digestMessage(jobs) {
  if (!jobs.length) return '';
  const rows = jobs.map((j, i) => [
    `*${i + 1}. ${clean(j.title)}*`,
    [clean(j.company?.name), place(j), expRange(j), pay(j)].filter(Boolean).join(' | '),
    `👉 ${link(j)}`
  ].join('\n'));
  return [`🔔 *${jobs.length === 1 ? 'New job' : `${jobs.length} new jobs`} on TekTitans*`, ...rows, footer].join('\n\n');
}

const FIELDS = 'title location workMode employmentType experienceMin experienceMax ctcMin ctcMax skills deadline createdAt alertsFrom whatsappSharedAt company';
const waiting = () => ({ ...liveJobs(), whatsappSharedAt: null }); // null also matches jobs without the field
// Live jobs not posted on the channel yet, newest first.
const waitingJobs = (limit) => Job.find(waiting()).sort({ createdAt: -1 }).limit(limit).select(FIELDS).populate('company', 'name').lean();

// ---------- daily email ----------
const HOUR = 3600000;
const IST = 5.5 * HOUR;
const MAIL_HOUR = 19;
// Today's 7 PM in India, as a Date.
const mailTime = (now) => new Date(Math.floor((now.getTime() + IST) / (24 * HOUR)) * 24 * HOUR - IST + MAIL_HOUR * HOUR);

// Called every few minutes; sends at most one email a day, and only when a job went live that no earlier email had.
async function runWhatsappDigest(now = new Date()) {
  let claimed = [];
  try {
    const from = mailTime(now);
    if (now < from) return false;
    if (await Job.exists({ whatsappMailedAt: { $gte: from } })) return false;
    const [jobs, total] = await Promise.all([waitingJobs(DIGEST_MAX), Job.countDocuments(waiting())]);
    if (!jobs.length || !await Job.exists({ ...waiting(), whatsappMailedAt: null })) return false;
    const owner = await User.findOne({ role: 'superadmin', isOwner: true, status: 'active' }).select('name email').lean();
    if (!owner) return false;
    // Mark first, so a restart never sends the same email twice.
    claimed = (await Job.find({ ...waiting(), whatsappMailedAt: null }).select('_id').lean()).map((j) => j._id);
    await Job.updateMany({ _id: { $in: claimed } }, { $set: { whatsappMailedAt: now } }, { timestamps: false });
    await sendMail({ to: owner.email, ...whatsappDigestEmail({ name: owner.name, message: digestMessage(jobs), count: total, included: jobs.length, link: `${siteUrl()}/admin/whatsapp`, channel: CHANNEL_URL }) });
    return true;
  } catch (e) {
    // Not sent: free the jobs, so the next round tries again.
    if (claimed.length) await Job.updateMany({ _id: { $in: claimed } }, { $unset: { whatsappMailedAt: 1 } }, { timestamps: false }).catch(() => {});
    if (process.env.NODE_ENV !== 'test') console.error('[whatsapp-digest] not sent:', e.message);
    return false;
  }
}

module.exports = { CHANNEL_URL, DIGEST_MAX, FIELDS, jobMessage, digestMessage, waiting, waitingJobs, runWhatsappDigest };
