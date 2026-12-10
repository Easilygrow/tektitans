// POST /api/contact — the public "Contact us" form. Emails the team (CONTACT_TO, else SUPPORT_EMAIL, else info@tektitans.in)
// with Reply-To set to the sender, so a reply from the inbox goes straight to them.
const router = require('express').Router();
const { ah, HttpError, isEmail } = require('../utils/http');
const { sendMail } = require('../utils/mail');

const TOPICS = { company: 'Hiring / company', candidate: 'Candidate', billing: 'Payment or refund', other: 'Other' };
const clean = (v, n) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);
const inbox = () => process.env.CONTACT_TO || process.env.SUPPORT_EMAIL || 'info@tektitans.in';

router.post('/', ah(async (req, res) => {
  const b = req.body || {};
  // Honeypot: the hidden "website" field is empty for people. Answer OK so bots learn nothing.
  if (b.website) return res.json({ ok: true });
  const name = clean(b.name, 80);
  const email = clean(b.email, 120).toLowerCase();
  const phone = clean(b.phone, 20);
  const company = clean(b.company, 120);
  const topic = TOPICS[b.topic] ? b.topic : 'other';
  const message = String(b.message ?? '').trim().slice(0, 3000);
  if (!name) throw new HttpError(400, 'Please enter your name');
  if (!isEmail(email) || /[<>"]/.test(email)) throw new HttpError(400, 'Please enter a valid email address');
  if (message.length < 10) throw new HttpError(400, 'Please write a message of at least 10 characters');

  const lines = [`Topic: ${TOPICS[topic]}`, `Name: ${name}`, `Email: ${email}`, phone && `Phone: ${phone}`, company && `Company: ${company}`]
    .filter(Boolean).concat('', message);
  try {
    await sendMail({
      to: inbox(),
      replyTo: `"${name.replace(/"/g, '')}" <${email}>`,
      subject: `[Contact] ${TOPICS[topic]}: ${name}${company ? ` (${company})` : ''}`,
      text: lines.join('\n')
    });
  } catch (e) {
    console.error('contact form mail failed:', e.message);
    throw new HttpError(503, `We could not send your message right now. Please email ${inbox()} directly.`);
  }
  res.json({ ok: true });
}));

module.exports = router;
