// Tells a candidate their application moved: a bell notification plus an email to their registered address.
// Never throws: a failed email must not undo a status change.
const { Application, Notification } = require('../models');
const { sendMail } = require('./mail');

const siteUrl = () => (process.env.SITE_URL || (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, '');
const LABEL = { applied: 'Applied', shortlisted: 'Shortlisted', interview: 'Interview', offer: 'Offer', rejected: 'Not selected' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

    const url = siteUrl() + link;
    await sendMail({
      to: app.candidate.email,
      subject: `${title} | TekTitans`,
      text: `Hi ${app.candidate.name},\n\n${text}\n\nSee your application: ${url}\n\nTekTitans`,
      html: `<p>Hi ${esc(app.candidate.name)},</p><p>${esc(text)}</p><p><a href="${esc(url)}">See your application</a></p><p>TekTitans</p>`
    });
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.error('[notify] application update not sent:', e.message);
  }
}

module.exports = { notifyStatus };
