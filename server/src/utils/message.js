// Messages from a job poster (company or super admin) to selected applicants.
const { Application, Notification } = require('../models');
const { HttpError } = require('./http');
const { sendMail } = require('./mail');

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const MAX_RECIPIENTS = 200;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ALLOWED = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'ul', 'ol', 'li', 'p', 'br', 'div', 'span', 'blockquote', 'sub', 'sup']);

// Keeps simple formatting only: allowed tags, no attributes except text alignment. Everything else is dropped.
function cleanHtml(html) {
  return String(html || '').slice(0, 50000)
    .replace(/<(script|style|iframe|object|embed|head|title)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (m, tag, attrs) => {
      const t = tag.toLowerCase();
      if (!ALLOWED.has(t)) return '';
      if (m.startsWith('</')) return `</${t}>`;
      const align = /text-align\s*:\s*(left|right|center|justify)/i.exec(attrs);
      return align ? `<${t} style="text-align:${align[1].toLowerCase()}">` : `<${t}>`;
    });
}
const htmlToText = (html) => html.replace(/<br\s*\/?>(?!$)/gi, '\n').replace(/<\/(p|div|li|blockquote)>/gi, '\n').replace(/<li>/gi, '• ')
  .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n').trim();

function readEmails(v, label) {
  const list = (Array.isArray(v) ? v : String(v || '').split(/[,;\s]+/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const bad = list.find((e) => !EMAIL.test(e));
  if (bad) throw new HttpError(400, `${label}: "${bad}" is not a valid email address`);
  if (list.length > 10) throw new HttpError(400, `${label}: add up to 10 addresses`);
  return [...new Set(list)];
}

// filter limits which applications the sender may message (e.g. their own company's).
async function sendApplicantMessage({ ids, filter, sender, fromName, body }) {
  const subject = String(body.subject || '').trim().slice(0, 200);
  const html = cleanHtml(body.html);
  const text = htmlToText(html);
  if (!subject) throw new HttpError(400, 'Add a subject');
  if (!text) throw new HttpError(400, 'Write a message');
  const cc = readEmails(body.cc, 'Cc');
  const bcc = readEmails(body.bcc, 'Bcc');
  const valid = (Array.isArray(ids) ? ids : []).filter((id) => /^[a-f0-9]{24}$/i.test(String(id))).slice(0, MAX_RECIPIENTS);
  if (!valid.length) throw new HttpError(400, 'Select at least one candidate');
  const apps = await Application.find({ _id: { $in: valid }, ...filter })
    .populate('candidate', 'name email').populate('job', 'title');
  const targets = apps.filter((a) => a.candidate?.email);
  if (!targets.length) throw new HttpError(404, 'No candidates found');

  const footer = `<p style="text-align:left">—<br>${esc(fromName)} via TekTitans. Reply to this email to reach them.</p>`;
  // One email per candidate, so applicants never see each other's addresses.
  let sent = 0; const failed = [];
  for (let i = 0; i < targets.length; i += 5) {
    const batch = targets.slice(i, i + 5);
    const results = await Promise.allSettled(batch.map((a) => sendMail({
      to: a.candidate.email, replyTo: sender.email, subject,
      html: html + footer, text: `${text}\n\n—\n${fromName} via TekTitans. Reply to this email to reach them.`
    })));
    results.forEach((r, k) => (r.status === 'fulfilled' ? sent++ : failed.push(batch[k].candidate.email)));
  }
  // Cc / Bcc get one copy, listing who it went to.
  if (cc.length || bcc.length) {
    const who = targets.map((a) => a.candidate.email).join(', ');
    await sendMail({
      to: cc.length ? cc.join(', ') : sender.email, cc: undefined, bcc: bcc.length ? bcc.join(', ') : undefined, replyTo: sender.email,
      subject, html: `<p><em>Copy of a message sent to: ${esc(who)}</em></p>` + html + footer, text: `Copy of a message sent to: ${who}\n\n${text}`
    }).catch(() => failed.push('cc/bcc copy'));
  }
  await Notification.insertMany(targets.map((a) => ({
    user: a.candidate._id, title: `Message from ${fromName}`, text: subject, link: a.job ? `/jobs/${a.job._id}` : '/candidate/applications'
  })));
  return { sent, failed };
}

module.exports = { sendApplicantMessage, cleanHtml };
