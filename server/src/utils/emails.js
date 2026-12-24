// Account emails (login OTP, password reset OTP, new login alert) in the TekTitans look:
// a dark header with the wordmark, a white card, teal accent. Inline styles and tables, as email apps need.
const BRAND = 'TekTitans';
const C = { ink: '#0e1116', muted: '#4b5462', line: '#e4e7ec', page: '#f5f6f8', accent: '#0f766e', accentSoft: '#e6f4f2', dark: '#0e1116', darkText: '#f3f4f6', teal: '#2dd4bf', danger: '#b42318' };
const FONT = "Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The address people can write to: SUPPORT_EMAIL, else the address in MAIL_FROM.
const supportEmail = () => {
  const v = process.env.SUPPORT_EMAIL || process.env.MAIL_FROM || process.env.SMTP_USER || '';
  const m = v.match(/<([^>]+)>/);
  return (m ? m[1] : v).trim();
};

const p = (html, extra = '') => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${C.ink};${extra}">${html}</p>`;
const muted = (html) => p(html, `color:${C.muted};font-size:14px;`);

// team: who signs the email. footerLink: the link under the name (the support address, unless given).
function layout({ preheader, body, team = `${BRAND} Team`, footerLink }) {
  const email = supportEmail();
  const under = footerLink || (email ? { href: `mailto:${email}`, label: email } : null);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${BRAND}</title></head>
<body style="margin:0;padding:0;background:${C.page};">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};font-family:${FONT};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${C.line};border-radius:16px;overflow:hidden;">
      <tr><td style="background:${C.dark};padding:22px 32px;">
        <span style="font-family:${FONT};font-size:24px;font-weight:800;letter-spacing:-0.3px;color:${C.darkText};">Tek<span style="color:${C.teal};">Titans</span></span>
        <div style="font-size:12px;color:#a9b1be;margin-top:2px;">Learn. Practice. Get Hired.</div>
      </td></tr>
      <tr><td style="height:4px;background:${C.accent};line-height:4px;font-size:0;">&nbsp;</td></tr>
      <tr><td style="padding:32px;font-family:${FONT};">
        ${body}
        <p style="margin:24px 0 0;font-size:15px;line-height:1.6;color:${C.ink};">Best regards,<br><strong>${esc(team)}</strong>${under ? `<br><a href="${esc(under.href)}" style="color:${C.accent};text-decoration:none;">${esc(under.label)}</a>` : ''}</p>
      </td></tr>
      <tr><td style="padding:16px 32px;border-top:1px solid ${C.line};background:#fafbfc;font-size:12px;line-height:1.5;color:${C.muted};font-family:${FONT};">
        This is an automated message from ${BRAND}. Please do not reply to it.
      </td></tr>
    </table>
  </td></tr>
</table></body></html>`;
}

const otpBox = (otp) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr>
  <td style="background:${C.accentSoft};border:1px dashed ${C.accent};border-radius:10px;padding:14px 28px;font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:${C.accent};">${esc(otp)}</td>
</tr></table>`;

function loginOtpEmail({ name, otp, minutes }) {
  const subject = `Your Login OTP | ${BRAND}`;
  const text = `Hi ${name},

We received a request to log in to your ${BRAND} account.

Your One-Time Password (OTP) is: ${otp}

This OTP is valid for ${minutes} minutes.

Please do not share this OTP with anyone.

If you did not initiate this login request, please ignore this email.

Best regards,
${BRAND} Team
${supportEmail()}`;
  const html = layout({
    preheader: `${otp} is your ${BRAND} login OTP. Valid for ${minutes} minutes.`,
    body: `${p(`Hi ${esc(name)},`)}
      ${p(`We received a request to log in to your ${BRAND} account.`)}
      ${p('Your One-Time Password (OTP) is:', 'margin-bottom:4px;')}
      ${otpBox(otp)}
      ${p(`This OTP is valid for <strong>${minutes} minutes</strong>.`)}
      ${p('<strong>Please do not share this OTP with anyone.</strong>')}
      ${muted('If you did not initiate this login request, please ignore this email.')}`
  });
  return { subject, text, html };
}

function resetOtpEmail({ name, otp, minutes }) {
  const subject = `Password Reset OTP | ${BRAND}`;
  const text = `Hi ${name},

We received a request to reset the password associated with your ${BRAND} account.

Your password reset OTP is: ${otp}

This OTP is valid for ${minutes} minutes.

If you did not request a password reset, please ignore this email. Your account password will remain unchanged.

For security reasons, never share your OTP with anyone.

Best regards,
${BRAND} Team
${supportEmail()}`;
  const html = layout({
    preheader: `${otp} is your ${BRAND} password reset OTP. Valid for ${minutes} minutes.`,
    body: `${p(`Hi ${esc(name)},`)}
      ${p(`We received a request to reset the password associated with your ${BRAND} account.`)}
      ${p('Your password reset OTP is:', 'margin-bottom:4px;')}
      ${otpBox(otp)}
      ${p(`This OTP is valid for <strong>${minutes} minutes</strong>.`)}
      ${muted('If you did not request a password reset, please ignore this email. Your account password will remain unchanged.')}
      ${p('<strong>For security reasons, never share your OTP with anyone.</strong>')}`
  });
  return { subject, text, html };
}

// Device and browser from the User-Agent header, in plain words.
function readAgent(ua = '') {
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Windows/.test(ua) ? 'Windows computer' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux computer' : 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Microsoft Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Unknown browser';
  return { device, browser };
}

function loginAlertEmail({ name, email, at = new Date(), userAgent }) {
  const subject = `Successful Login Notification | ${BRAND}`;
  const { device, browser } = readAgent(userAgent);
  const tz = { timeZone: 'Asia/Kolkata' };
  const date = at.toLocaleDateString('en-IN', { ...tz, day: 'numeric', month: 'long', year: 'numeric' });
  const time = `${at.toLocaleTimeString('en-IN', { ...tz, hour: 'numeric', minute: '2-digit', hour12: true })} IST`;
  const rows = [['Account', email], ['Login date', date], ['Login time', time], ['Device', device], ['Browser', browser]];
  const text = `Hi ${name},

You have successfully logged in to your ${BRAND} account.

Login details:
${rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}

If this was you, no further action is required.

If you don't recognize this activity, we recommend changing your password immediately and contacting our support team.

Thank you for using ${BRAND}.

Best regards,
${BRAND} Security Team
${supportEmail()}`;
  const html = layout({
    preheader: `New login to your ${BRAND} account on ${date} at ${time}.`,
    body: `${p(`Hi ${esc(name)},`)}
      ${p(`You have successfully logged in to your ${BRAND} account.`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border:1px solid ${C.line};border-radius:10px;border-collapse:separate;">
        <tr><td colspan="2" style="padding:12px 16px;background:${C.accentSoft};border-radius:10px 10px 0 0;font-size:14px;font-weight:700;color:${C.accent};">Login details</td></tr>
        ${rows.map(([k, v], i) => `<tr>
          <td style="padding:10px 16px;font-size:14px;color:${C.muted};width:38%;${i ? `border-top:1px solid ${C.line};` : ''}">${k}</td>
          <td style="padding:10px 16px;font-size:14px;color:${C.ink};font-weight:600;word-break:break-all;${i ? `border-top:1px solid ${C.line};` : ''}">${esc(v)}</td></tr>`).join('')}
      </table>
      ${p('If this was you, no further action is required.')}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;"><tr>
        <td style="border-left:4px solid ${C.danger};background:#fdf2f1;border-radius:6px;padding:12px 16px;font-size:14px;line-height:1.6;color:${C.ink};">
          If you don't recognize this activity, we recommend <strong>changing your password immediately</strong> and contacting our support team.
        </td></tr></table>
      ${p(`Thank you for using ${BRAND}.`)}`,
    team: `${BRAND} Security Team`
  });
  return { subject, text, html };
}

// The site's address, for links in emails: SITE_URL, else the first CLIENT_ORIGIN.
const siteUrl = () => (process.env.SITE_URL || (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, '');

function verifyEmail({ name, link, hours }) {
  const subject = `Verify your email | ${BRAND}`;
  const site = siteUrl();
  const text = `Hello ${name},

Thank you for signing up with ${BRAND}!

To complete your registration and activate your account, please verify your email address by opening this link:
${link}

This verification link will expire in ${hours} hours.

If you did not create an account with us, please ignore this email. No further action is required.

If you experience any issues, please contact our support team at ${supportEmail()}.

Best regards,
Team ${BRAND}
${site}`;
  const email = supportEmail();
  const html = layout({
    preheader: `Verify your email to activate your ${BRAND} account. The link expires in ${hours} hours.`,
    body: `${p(`Hello ${esc(name)},`)}
      ${p(`Thank you for signing up with <strong>${BRAND}</strong>!`)}
      ${p('To complete your registration and activate your account, please verify your email address by clicking the button below.')}
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr>
        <td style="border-radius:10px;background:${C.accent};">
          <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">Verify Email Address</a>
        </td></tr></table>
      ${p(`This verification link will expire in <strong>${hours} hours</strong>.`)}
      ${muted('If you did not create an account with us, please ignore this email. No further action is required.')}
      ${p(`If you experience any issues, please contact our support team${email ? ` at <a href="mailto:${esc(email)}" style="color:${C.accent};text-decoration:none;">${esc(email)}</a>` : ''}.`)}`
  ,
    team: `Team ${BRAND}`,
    footerLink: { href: site, label: site.replace(/^https?:\/\//, '') }
  });
  return { subject, text, html };
}

// Promo code email, in the same look and wording style as the sign-up (verify) email:
// greeting, the code in a box, a button to the Plans page with the code filled in, support line, signature.
function promoEmail({ name, code, days, role, expiresAt }) {
  const site = siteUrl();
  const link = `${site}/plans?promo=${encodeURIComponent(code)}`;
  const loginLink = `${site}/login?role=${role === 'employer' ? 'employer' : 'candidate'}`;
  const len = days % 30 === 0 ? `${days / 30} ${days === 30 ? 'month' : 'months'}` : `${days} days`;
  const forWho = role === 'employer' ? 'your company' : 'you';
  const what = role === 'employer' ? 'post jobs, add job tests and track applicants' : 'apply to jobs, take skill tests and track your applications';
  const until = expiresAt ? new Date(expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';
  const email = supportEmail();
  const subject = `Your promo code: ${len} free | ${BRAND}`;
  const text = `Hello ${name},

Thank you for being part of ${BRAND}!

Here is your promo code. It gives ${forWho} ${len} of ${BRAND} free:

${code}

Login here: ${loginLink}

Then open this link to apply the code (it is filled in for you):
${link}

With it ${forWho === 'you' ? 'you can' : 'your team can'} ${what}.${until ? `\n\nThis code can be applied until ${until}.` : ''}

After the ${len}, you can continue by choosing a paid plan.

If you experience any issues, please contact our support team at ${email}.

Best regards,
Team ${BRAND}
${site}`;
  const html = layout({
    preheader: `Your promo code ${code} gives ${forWho} ${len} of ${BRAND} free.`,
    body: `${p(`Hello ${esc(name)},`)}
      ${p(`Thank you for being part of <strong>${BRAND}</strong>!`)}
      ${p(`Here is your promo code. It gives ${forWho} <strong>${len} of ${BRAND} free</strong>.`)}
      ${otpBox(code).replace('letter-spacing:10px', 'letter-spacing:4px')}
      ${p(`To apply it, <a href="${esc(loginLink)}" target="_blank" style="color:${C.accent};font-weight:700;">Login here</a>, then click the button below. The code is filled in for you.`)}
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr>
        <td style="border-radius:10px;background:${C.accent};">
          <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">Apply Promo Code</a>
        </td></tr></table>
      ${p(`With it ${forWho === 'you' ? 'you can' : 'your team can'} ${what}.${until ? ` This code can be applied until <strong>${esc(until)}</strong>.` : ''}`)}
      ${muted(`After the ${len}, you can continue by choosing a paid plan.`)}
      ${p(`If you experience any issues, please contact our support team${email ? ` at <a href="mailto:${esc(email)}" style="color:${C.accent};text-decoration:none;">${esc(email)}</a>` : ''}.`)}`,
    team: `Team ${BRAND}`,
    footerLink: { href: site, label: site.replace(/^https?:\/\//, '') }
  });
  return { subject, text, html };
}

// Application status change email (shortlisted, each selection step, interview, offer, not selected),
// in the same look as the other emails: greeting, a details card with job / company / new status, a button to the application.
const STATUS_STYLE = {
  rejected: { bg: '#fdf2f1', fg: C.danger },
  offer: { bg: '#ecfdf3', fg: '#067647' },
  default: { bg: C.accentSoft, fg: C.accent }
};
function applicationStatusEmail({ name, job, company, status, step, when, note, link }) {
  const rejected = status === 'rejected';
  const subject = rejected ? `Update on your ${job} application | ${BRAND}` : `${job}: moved to ${step} | ${BRAND}`;
  const email = supportEmail();
  const site = siteUrl();
  const intro = rejected
    ? `Thank you for applying for <strong>${esc(job)}</strong> at <strong>${esc(company)}</strong>. After careful review, ${esc(company)} has decided not to move forward with your application at this time.`
    : status === 'offer'
      ? `Congratulations! <strong>${esc(company)}</strong> has moved your application for <strong>${esc(job)}</strong> to <strong>${esc(step)}</strong>.`
      : `Good news! <strong>${esc(company)}</strong> has moved your application for <strong>${esc(job)}</strong> to the next step.`;
  const introText = rejected
    ? `Thank you for applying for ${job} at ${company}. After careful review, ${company} has decided not to move forward with your application at this time.`
    : status === 'offer'
      ? `Congratulations! ${company} has moved your application for ${job} to ${step}.`
      : `Good news! ${company} has moved your application for ${job} to the next step.`;
  const outro = rejected
    ? 'Please do not be discouraged. Keep your profile updated, take skill tests and apply to other jobs that match you.'
    : status === 'interview'
      ? 'Please be on time and keep an eye on your email and notifications for any changes.'
      : 'We will let you know as soon as there is another update.';
  const rows = [['Job', job], ['Company', company], ['New status', step]];
  if (when) rows.push(['Interview', when]);
  if (note) rows.push(['Note', note]);
  const look = STATUS_STYLE[rejected ? 'rejected' : status === 'offer' ? 'offer' : 'default'];
  const text = `Hi ${name},

${introText}

Application details:
${rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}

See your application: ${link}

${outro}

If you have any questions, please contact our support team at ${email}.

Best regards,
Team ${BRAND}
${site}`;
  const html = layout({
    preheader: rejected ? `An update on your ${job} application at ${company}.` : `Your ${job} application at ${company} moved to ${step}.`,
    body: `${p(`Hi ${esc(name)},`)}
      ${p(intro)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border:1px solid ${C.line};border-radius:10px;border-collapse:separate;">
        <tr><td colspan="2" style="padding:12px 16px;background:${C.accentSoft};border-radius:10px 10px 0 0;font-size:14px;font-weight:700;color:${C.accent};">Application details</td></tr>
        ${rows.map(([k, v], i) => `<tr>
          <td style="padding:10px 16px;font-size:14px;color:${C.muted};width:32%;border-top:1px solid ${C.line};">${k}</td>
          <td style="padding:10px 16px;font-size:14px;color:${C.ink};font-weight:600;border-top:1px solid ${C.line};">${k === 'New status'
            ? `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${look.bg};color:${look.fg};font-weight:700;">${esc(v)}</span>`
            : esc(v)}</td></tr>`).join('')}
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr>
        <td style="border-radius:10px;background:${C.accent};">
          <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">See your application</a>
        </td></tr></table>
      ${muted(outro)}
      ${p(`If you have any questions, please contact our support team${email ? ` at <a href="mailto:${esc(email)}" style="color:${C.accent};text-decoration:none;">${esc(email)}</a>` : ''}.`)}`,
    team: `Team ${BRAND}`,
    footerLink: { href: site, label: site.replace(/^https?:\/\//, '') }
  });
  return { subject, text, html };
}

// New job alert: a job that matches the candidate's skills went live. early: sent to 1 year plan candidates 24 hours first.
function jobAlertEmail({ name, job, company, location, skills, link, early }) {
  const subject = `New job for you: ${job} at ${company} | ${BRAND}`;
  const site = siteUrl();
  const rows = [['Job', job], ['Company', company], ['Location', location], ['Skills', (skills || []).join(', ')]].filter(([, v]) => v);
  const earlyLine = early ? 'As a 1 year plan member, you get this alert 24 hours before other candidates.' : '';
  const text = `Hi ${name},

A new job that matches your skills is live on ${BRAND}.

${rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}
${earlyLine ? `\n${earlyLine}\n` : ''}
See the job and apply: ${link}

You can turn off job alert emails from your dashboard.

Best regards,
Team ${BRAND}
${site}`;
  const html = layout({
    preheader: `${job} at ${company} matches your skills.`,
    body: `${p(`Hi ${esc(name)},`)}
      ${p(`A new job that matches your skills is live on ${BRAND}.`)}
      ${early ? `<p style="margin:0 0 16px;"><span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${C.accentSoft};color:${C.accent};font-size:13px;font-weight:700;">Early access: 24 hours before others</span></p>` : ''}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border:1px solid ${C.line};border-radius:10px;border-collapse:separate;">
        ${rows.map(([k, v], i) => `<tr>
          <td style="padding:10px 16px;font-size:14px;color:${C.muted};width:32%;${i ? `border-top:1px solid ${C.line};` : ''}">${k}</td>
          <td style="padding:10px 16px;font-size:14px;color:${C.ink};font-weight:600;${i ? `border-top:1px solid ${C.line};` : ''}">${esc(v)}</td></tr>`).join('')}
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr>
        <td style="border-radius:10px;background:${C.accent};">
          <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">See the job</a>
        </td></tr></table>
      ${muted('You can turn off job alert emails from your dashboard.')}`
  });
  return { subject, text, html };
}

// To the company: a new applicant. For a job with a skill test (score given) the candidate has cleared it; other jobs
// show the profile match instead. What to do next, and a button to the applicant.
function newApplicantEmail({ name, candidate, job, company, score, cutoff, match, appliedAt, steps, link }) {
  const site = siteUrl();
  const email = supportEmail();
  const tested = score !== undefined && score !== null;
  const subject = `New ${tested ? 'qualified ' : ''}applicant: ${candidate} for ${job} | ${BRAND}`;
  const rows = [['Candidate', candidate], ['Job', job], ['Company', company]];
  if (tested) rows.push(['Test score', `${score}% (pass mark ${cutoff}%)`]);
  else if (match !== undefined && match !== null) rows.push(['Profile match', `${match}%`]);
  rows.push(['Applied on', new Date(appliedAt || Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })]);
  if (steps && steps.length) rows.push(['Your hiring steps', steps.join(' > ')]);
  const next = [
    ['Review the profile', `Open the applicant to see the ${tested ? 'test result, ' : ''}skills and resume.`],
    ['Shortlist', 'If the profile fits, move the candidate to Shortlisted.'],
    ['Schedule the interview', 'Select the candidate, click Schedule interview, then add the date, time and a note.'],
    ['Make your decision', 'Move the candidate to Offer, or reject if it is not a match. A rejection is final and cannot be changed.']
  ];
  const outro = `The candidate gets an email from ${BRAND} each time you update the status, so you do not need to inform them separately.`;
  const text = `Hi ${name},

${tested ? `Good news! ${candidate} has cleared the skill test for ${job} and applied for the job.` : `Good news! ${candidate} has applied for ${job}.`}

Applicant details:
${rows.map(([k, v]) => `- ${k}: ${v}`).join('\n')}

View the applicant: ${link}

What to do next:
${next.map(([t, d], i) => `${i + 1}. ${t}: ${d}`).join('\n')}

${outro}

If you have any questions, please contact our support team at ${email}.

Best regards,
Team ${BRAND}
${site}`;
  const html = layout({
    preheader: `${candidate} ${tested ? `scored ${score}% in your ${job} test` : `applied for ${job}`}. Review the profile and take the next step.`,
    body: `${p(`Hi ${esc(name)},`)}
      ${p(tested
        ? `Good news! <strong>${esc(candidate)}</strong> has cleared the skill test for <strong>${esc(job)}</strong> and applied for the job.`
        : `Good news! <strong>${esc(candidate)}</strong> has applied for <strong>${esc(job)}</strong>.`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border:1px solid ${C.line};border-radius:10px;border-collapse:separate;">
        <tr><td colspan="2" style="padding:12px 16px;background:${C.accentSoft};border-radius:10px 10px 0 0;font-size:14px;font-weight:700;color:${C.accent};">Applicant details</td></tr>
        ${rows.map(([k, v]) => `<tr>
          <td style="padding:10px 16px;font-size:14px;color:${C.muted};width:32%;border-top:1px solid ${C.line};">${k}</td>
          <td style="padding:10px 16px;font-size:14px;color:${C.ink};font-weight:600;border-top:1px solid ${C.line};">${k === 'Test score'
            ? `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${STATUS_STYLE.offer.bg};color:${STATUS_STYLE.offer.fg};font-weight:700;">${score}% &middot; Passed</span> <span style="color:${C.muted};font-weight:400;white-space:nowrap;">Pass mark ${cutoff}%</span>`
            : esc(v)}</td></tr>`).join('')}
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 28px;"><tr>
        <td style="border-radius:10px;background:${C.accent};">
          <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">View Applicant</a>
        </td></tr></table>
      ${p('<strong>What to do next</strong>', 'margin-bottom:8px;')}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">
        ${next.map(([t, d], i) => `<tr>
          <td valign="top" style="width:28px;padding:6px 12px 6px 0;font-size:15px;line-height:1.6;font-weight:700;color:${C.accent};">${i + 1}.</td>
          <td style="padding:6px 0;font-size:15px;line-height:1.6;color:${C.ink};"><strong>${t}</strong><br><span style="color:${C.muted};font-size:14px;">${d}</span></td></tr>`).join('')}
      </table>
      ${muted(outro)}
      ${p(`If you have any questions, please contact our support team${email ? ` at <a href="mailto:${esc(email)}" style="color:${C.accent};text-decoration:none;">${esc(email)}</a>` : ''}.`)}`,
    team: `Team ${BRAND}`,
    footerLink: { href: site, label: site.replace(/^https?:\/\//, '') }
  });
  return { subject, text, html };
}

// Daily email to the main super admin: the message to paste in the WhatsApp channel.
function whatsappDigestEmail({ name, message, count, included, link, channel }) {
  const jobs = `${count} ${count === 1 ? 'job' : 'jobs'}`;
  const subject = `${jobs} to post on your WhatsApp channel | ${BRAND}`;
  const more = count > included ? `This message has the newest ${included}. The others come next, after you post it from the admin page.` : '';
  const intro = `${count === 1 ? '1 live job is' : `${count} live jobs are`} not on your WhatsApp channel yet. Copy this message and paste it in the channel, or post it from the admin page.`;
  const text = `Hi ${name},

${intro}${more ? ` ${more}` : ''}

----------
${message}
----------

Open the admin page: ${link}
Open the channel: ${channel}

Team ${BRAND}`;
  const html = layout({
    preheader: `${jobs} not on your WhatsApp channel yet. The message is ready.`,
    body: `${p(`Hi ${esc(name)},`)}
      ${p(esc(intro))}
      ${more ? muted(esc(more)) : ''}
      <div style="margin:4px 0 20px;padding:16px;border:1px solid ${C.line};border-radius:10px;background:#fafbfc;font-size:14px;line-height:1.6;color:${C.ink};word-break:break-word;">${esc(message).replace(/\n/g, '<br>')}</div>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr>
        <td style="border-radius:10px;background:${C.accent};">
          <a href="${esc(link)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">Open WhatsApp sharing</a>
        </td></tr></table>`,
    team: `Team ${BRAND}`
  });
  return { subject, text, html };
}

module.exports = { whatsappDigestEmail, newApplicantEmail, jobAlertEmail, loginOtpEmail, resetOtpEmail, loginAlertEmail, verifyEmail, promoEmail, applicationStatusEmail, readAgent, siteUrl };
