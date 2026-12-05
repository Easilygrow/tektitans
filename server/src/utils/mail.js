// Outgoing email. Configure SMTP in .env:
//   SMTP_HOST, SMTP_PORT (587 or 465), SMTP_USER, SMTP_PASS, MAIL_FROM ("Portal <no-reply@example.com>")
// Without SMTP_HOST, development prints the message to the server console instead of sending it;
// production refuses, so codes are never silently lost.
const nodemailer = require('nodemailer');

// A login without its password (e.g. a Gmail address whose app password is not filled in yet) counts as not configured,
// so development keeps printing codes to the console instead of failing.
const isMailConfigured = () => !!process.env.SMTP_HOST && !(process.env.SMTP_USER && !process.env.SMTP_PASS);

let transport = null;
function getTransport() {
  if (!isMailConfigured()) return null;
  if (!transport) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    });
  }
  return transport;
}

async function sendMail({ to, cc, bcc, replyTo, subject, text, html }) {
  const t = getTransport();
  if (!t) {
    if (process.env.NODE_ENV === 'production') throw new Error('Email is not configured (set SMTP_HOST)');
    if (process.env.NODE_ENV !== 'test') console.log(`\n[mail:dev] To: ${to}${cc ? ` Cc: ${cc}` : ''}${bcc ? ` Bcc: ${bcc}` : ''}\n[mail:dev] Subject: ${subject}\n${text}\n`);
    return { dev: true };
  }
  return t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, cc, bcc, replyTo, subject, text, html });
}

module.exports = { sendMail, isMailConfigured };
