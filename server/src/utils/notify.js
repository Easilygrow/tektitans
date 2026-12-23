// Emails about applications.
// notifyStatus tells a candidate their application moved: a bell notification plus an email to their registered address.
// notifyNewApplicant tells the company about a new applicant, unless they scored below the job test's pass mark.
// Neither throws: a failed email must not undo a status change or an application.
const { Application, Notification, User } = require('../models');
const { sendMail } = require('./mail');
const { applicationStatusEmail, newApplicantEmail, siteUrl } = require('./emails');

const LABEL = { applied: 'Applied', shortlisted: 'Shortlisted', interview: 'Interview', offer: 'Offer', rejected: 'Not selected' };

async function notifyStatus(appId) {
  try {
    const app = await Application.findById(appId)
      .populate('candidate', 'name email')
      .populate({ path: 'job', select: 'title company', populate: { path: 'company', select: 'name' } });
    if (!app || !app.candidate || !app.job) return;
    const job = app.job.title;
    const company = app.job.company?.name || 'The employer';
    const step = app.status === 'rejected' ? LABEL.rejected : app.stage || LABEL[app.status] || app.status;
    const when = app.status === 'interview' && app.interviewAt
      ? new Date(app.interviewAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
      : '';
    const title = app.status === 'rejected' ? `Update on your ${job} application` : `${job}: moved to ${step}`;
    const text = app.status === 'rejected'
      ? `${company} has decided not to move forward with your application for ${job}.`
      : `${company} moved your application for ${job} to ${step}.${when ? ` Interview: ${when}.` : ''}${app.status === 'interview' && app.interviewNote ? ` ${app.interviewNote}` : ''}`;
    const link = `/jobs/${app.job._id}`;
    await Notification.create({ user: app.candidate._id, title, text, link });

    const mail = applicationStatusEmail({
      name: app.candidate.name, job, company, status: app.status, step, when,
      note: app.status === 'interview' ? app.interviewNote : '', link: siteUrl() + link
    });
    await sendMail({ to: app.candidate.email, ...mail });
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.error('[notify] application update not sent:', e.message);
  }
}

// Who hears about a job's applicants: the person who posted it, or the company's main account if that person is blocked or gone.
async function jobContact(job) {
  const ok = { status: 'active', emailVerified: { $ne: false }, role: { $in: ['employer', 'superadmin'] } };
  const find = (id) => (id ? User.findOne({ _id: id, ...ok }).select('name email role') : null);
  return (await find(job.postedBy)) || find(job.company?.owner);
}

async function notifyNewApplicant(appId) {
  try {
    const app = await Application.findById(appId)
      .populate('candidate', 'name')
      .populate({ path: 'job', select: 'title company postedBy testCutoff selectionSteps', populate: { path: 'company', select: 'name owner' } });
    if (!app || !app.candidate || !app.job || (app.jobTest?.score != null && !app.jobTest.passed)) return;
    const to = await jobContact(app.job);
    if (!to) return;
    const area = to.role === 'superadmin' ? 'admin' : 'employer';
    const mail = newApplicantEmail({
      name: to.name, candidate: app.candidate.name, job: app.job.title, company: app.job.company?.name || 'Your company',
      score: app.jobTest?.score, match: app.match, cutoff: app.job.testCutoff ?? 60, appliedAt: app.createdAt, steps: app.job.selectionSteps,
      link: `${siteUrl()}/${area}/jobs/${app.job._id}/applicants?applicant=${app._id}`
    });
    await sendMail({ to: to.email, ...mail });
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.error('[notify] new applicant email not sent:', e.message);
  }
}

module.exports = { notifyStatus, notifyNewApplicant };
