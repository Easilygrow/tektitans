const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { sendMail, isMailConfigured } = require('../utils/mail');
const { loginOtpEmail, resetOtpEmail, loginAlertEmail, verifyEmail, siteUrl } = require('../utils/emails');
const { User, Company } = require('../models');
const { sendWelcomePromo } = require('../utils/promoAuto');
const { ah, HttpError, isEmail } = require('../utils/http');
const { signToken, requireAuth, companyInactive, INACTIVE_COMPANY } = require('../middleware/auth');

// Public sign-up: candidates and employers only. Super admins come from the seed script.
router.post('/register', ah(async (req, res) => {
  const { name, email, password, phone, role = 'candidate', companyName, companyWebsite, gstNumber } = req.body || {};
  if (!name || !email || !password) throw new HttpError(400, 'Name, email and password are required');
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  if (String(password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  if (!['candidate', 'employer'].includes(role)) throw new HttpError(400, 'Choose candidate or employer');
  if (phone && !/^(\+91)?[6-9]\d{9}$/.test(String(phone).replace(/[\s-]/g, ''))) throw new HttpError(400, 'Enter a valid Indian mobile number');
  if (role === 'employer' && !companyName) throw new HttpError(400, 'Company name is required');
  if (await User.exists({ email: String(email).toLowerCase() })) throw new HttpError(409, 'An account with this email already exists');

  const user = new User({
    name, email, phone, role,
    password: await bcrypt.hash(String(password), 10)
  });
  if (role === 'employer') {
    const company = await Company.create({
      name: companyName,
      website: companyWebsite,
      gstNumber,
      domainEmail: String(email).toLowerCase(),
      owner: user._id
    });
    user.company = company._id;
  }
  user.emailVerified = false; // no login until the link in the email is opened
  user.profilePending = true; // first login opens the profile page
  await user.save();
  const sent = await sendVerification(user);
  res.status(201).json({
    needsVerification: true, email: user.email, user: user.toSafeJSON(), emailSent: sent,
    message: sent ? `We sent a verification link to ${user.email}. Open it to activate your account.` : 'Your account was created, but we could not send the verification email. Use "Resend link" to try again.'
  });
}));

// ---------- email verification (sign-up link) ----------
const VERIFY_HOURS = 24;
const VERIFY_RESEND_SEC = 60;
const tokenHash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Makes a new link (the old one stops working) and emails it. Returns false when the email could not be sent.
async function sendVerification(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const verifyToken = { hash: tokenHash(token), expiresAt: new Date(Date.now() + VERIFY_HOURS * 3600000), sentAt: new Date() };
  await User.updateOne({ _id: user._id }, { $set: { verifyToken } });
  const link = `${siteUrl()}/verify-email?token=${token}`;
  try { await sendMail({ to: user.email, ...verifyEmail({ name: user.name, link, hours: VERIFY_HOURS }) }); return true; }
  catch (e) { console.error('[verify-email] email failed:', e.message); return false; }
}

// Accounts made through sign-up can't log in before the email link is opened.
function checkVerified(user) {
  if (user.emailVerified === false) {
    throw new HttpError(403, 'Please verify your email first. Open the link we sent to your inbox, or ask for a new one.', { needsVerification: true, email: user.email });
  }
}

// The login page has a candidate/employer toggle; the super admin may log in from either.
function checkRole(user, role) {
  if (role && user.role !== 'superadmin' && role !== user.role) {
    throw new HttpError(400, `This email is registered as ${user.role === 'employer' ? 'an employer' : 'a candidate'}. Switch the toggle and try again.`);
  }
}
// "You just logged in" email. Sent after the answer, and never fails the login.
function sendLoginAlert(req, user) {
  sendMail({ to: user.email, ...loginAlertEmail({ name: user.name, email: user.email, userAgent: req.get('user-agent') }) })
    .catch((e) => console.error('[login-alert] email failed:', e.message));
}
async function sendSession(res, user) {
  if (await companyInactive(user)) throw new HttpError(403, INACTIVE_COMPANY, { companyInactive: true });
  await user.populate([{ path: 'accessRole', select: 'name menus base' }, { path: 'company', select: 'name verification subscription paymentDue status' }]);
  res.json({ token: signToken(user), user: user.toSafeJSON() });
}

router.post('/login', ah(async (req, res) => {
  const { email, password, role } = req.body || {};
  if (!email || !password) throw new HttpError(400, 'Email and password are required');
  const user = await User.findOne({ email: String(email).toLowerCase() }).select('+password');
  if (!user || !(await bcrypt.compare(String(password), user.password))) throw new HttpError(401, 'Incorrect email or password');
  if (user.status !== 'active') throw new HttpError(403, 'This account has been blocked. Contact support.');
  checkRole(user, role);
  checkVerified(user);
  await sendSession(res, user);
  sendLoginAlert(req, user);
}));

router.get('/me', requireAuth, ah(async (req, res) => {
  await req.user.populate('company');
  res.json({ user: req.user.toSafeJSON() });
}));

router.post('/change-password', requireAuth, ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 8) throw new HttpError(400, 'New password must be at least 8 characters');
  const user = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(String(currentPassword || ''), user.password))) throw new HttpError(400, 'Current password is incorrect');
  user.password = await bcrypt.hash(String(newPassword), 10);
  await user.save();
  res.json({ ok: true });
}));

// ---------- forgot password (6-digit code by email) ----------
const OTP_TTL_MIN = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SEC = 60;
const GENERIC_SENT = `If an account exists for this email, we sent a 6-digit code. It expires in ${OTP_TTL_MIN} minutes.`;
const INVALID_CODE = 'This code is invalid or has expired. Request a new one.';

// Only a keyed hash of the code is stored, tied to the user, so a database leak does not reveal live codes.
const otpHash = (userId, otp) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${userId}:${otp}`).digest('hex');
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Tighter limits than the rest of /api/auth: codes are short, so guessing must stay slow.
const limit = (max) => (process.env.NODE_ENV === 'test'
  ? (_req, _res, next) => next()
  : rateLimit({ windowMs: 15 * 60 * 1000, limit: max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please wait a few minutes and try again.' } }));

// POST /api/auth/forgot-password { email } — always answers the same way, so it cannot reveal who has an account.
router.post('/forgot-password', limit(5), ah(async (req, res) => {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  if (process.env.NODE_ENV === 'production' && !isMailConfigured()) throw new HttpError(503, 'Password reset by email is not available right now. Contact support.');

  const user = await User.findOne({ email }).select('+resetOtp');
  const recentlySent = user?.resetOtp?.sentAt && Date.now() - user.resetOtp.sentAt.getTime() < OTP_RESEND_SEC * 1000;
  if (user && user.status === 'active' && !recentlySent) {
    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    user.resetOtp = { hash: otpHash(user._id, otp), expiresAt: new Date(Date.now() + OTP_TTL_MIN * 60000), attempts: 0, sentAt: new Date() };
    await user.save();
    try { await sendMail({ to: user.email, ...resetOtpEmail({ name: user.name, otp, minutes: OTP_TTL_MIN }) }); }
    catch (e) { console.error('[forgot-password] email failed:', e.message); }
  }
  res.json({ ok: true, message: GENERIC_SENT, resendIn: OTP_RESEND_SEC, expiresInMin: OTP_TTL_MIN });
}));

// Checks a code; each wrong guess counts, and too many wrong guesses cancel the code.
async function checkOtp(emailIn, otpIn) {
  const email = String(emailIn || '').trim().toLowerCase();
  const otp = String(otpIn || '').trim();
  if (!/^\d{6}$/.test(otp)) throw new HttpError(400, 'Enter the 6-digit code from the email');
  const user = await User.findOne({ email }).select('+resetOtp +password');
  const r = user?.resetOtp;
  if (!user || user.status !== 'active' || !r?.hash || !r.expiresAt || r.expiresAt < new Date() || r.attempts >= OTP_MAX_ATTEMPTS) throw new HttpError(400, INVALID_CODE);
  if (!sameHash(otpHash(user._id, otp), r.hash)) {
    r.attempts += 1;
    const left = OTP_MAX_ATTEMPTS - r.attempts;
    if (left <= 0) user.resetOtp = undefined;
    await user.save();
    throw new HttpError(400, left > 0 ? `Incorrect code. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.` : 'Too many incorrect attempts. Request a new code.');
  }
  return user;
}

// POST /api/auth/verify-reset-otp { email, otp } — lets the page confirm the code before asking for a new password.
router.post('/verify-reset-otp', limit(20), ah(async (req, res) => {
  await checkOtp(req.body?.email, req.body?.otp);
  res.json({ ok: true });
}));

// POST /api/auth/reset-password { email, otp, newPassword } — sets the password, signs out other sessions, logs in.
router.post('/reset-password', limit(20), ah(async (req, res) => {
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  const user = await checkOtp(req.body?.email, req.body?.otp);
  user.password = await bcrypt.hash(newPassword, 10);
  user.resetOtp = undefined;
  user.loginOtp = undefined; // a login code sent before the reset stops working too
  user.passwordChangedAt = new Date();
  const justVerified = user.emailVerified === false;
  if (justVerified) { user.emailVerified = true; user.verifyToken = undefined; } // the emailed code proves the address too
  await user.save();
  if (justVerified) sendWelcomePromo(user);
  res.json({ token: signToken(user), user: user.toSafeJSON() });
  sendLoginAlert(req, user);
}));

// ---------- log in with OTP (6-digit code by email) ----------
const LOGIN_CODE_WRONG = 'This code is incorrect or has expired. Check the latest email or request a new code.';
const loginHash = (userId, otp) => otpHash(`login:${userId}`, otp);

// POST /api/auth/login-otp { email, role } — sends a code only when the email is registered with that role; otherwise says why not.
router.post('/login-otp', limit(10), ah(async (req, res) => {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  if (process.env.NODE_ENV === 'production' && !isMailConfigured()) throw new HttpError(503, 'Login by OTP is not available right now. Use your password.');

  const user = await User.findOne({ email }).select('+loginOtp');
  if (!user) throw new HttpError(404, 'No account found with this email. Check the email or create an account.');
  if (user.status !== 'active') throw new HttpError(403, 'This account has been blocked. Contact support.');
  checkRole(user, req.body.role);
  checkVerified(user); // no code for an account that still has to open its sign-up link
  const recentlySent = user.loginOtp?.sentAt && Date.now() - user.loginOtp.sentAt.getTime() < OTP_RESEND_SEC * 1000;
  if (!recentlySent) {
    const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const loginOtp = { hash: loginHash(user._id, otp), expiresAt: new Date(Date.now() + OTP_TTL_MIN * 60000), attempts: 0, sentAt: new Date() };
    await User.updateOne({ _id: user._id }, { $set: { loginOtp } });
    try { await sendMail({ to: user.email, ...loginOtpEmail({ name: user.name, otp, minutes: OTP_TTL_MIN }) }); }
    catch (e) {
      console.error('[login-otp] email failed:', e.message);
      await User.updateOne({ _id: user._id }, { $unset: { loginOtp: 1 } }); // so they can try again straight away
      throw new HttpError(502, 'We could not send the OTP email. Try again or log in with your password.');
    }
  }
  res.json({ ok: true, message: `We sent a 6-digit code to your email. It expires in ${OTP_TTL_MIN} minutes.`, resendIn: OTP_RESEND_SEC });
}));

// POST /api/auth/login-otp/verify { email, otp, role } — logs in. A code works once and allows five tries.
router.post('/login-otp/verify', limit(20), ah(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const otp = String(req.body?.otp || '').trim();
  if (!/^\d{6}$/.test(otp)) throw new HttpError(400, 'Enter the 6-digit code from the email');
  // Count the try before checking it, in one step, so parallel guesses cannot get past the limit.
  const user = await User.findOneAndUpdate(
    { email, status: 'active', 'loginOtp.expiresAt': { $gt: new Date() }, 'loginOtp.attempts': { $lt: OTP_MAX_ATTEMPTS } },
    { $inc: { 'loginOtp.attempts': 1 } },
    { new: true }
  ).select('+loginOtp');
  const hash = user && loginHash(user._id, otp);
  if (!user || !sameHash(hash, user.loginOtp.hash)) throw new HttpError(400, LOGIN_CODE_WRONG);
  checkRole(user, req.body?.role); // before the code is used up, so switching the toggle and retrying works
  checkVerified(user);
  const used = await User.updateOne({ _id: user._id, 'loginOtp.hash': hash }, { $unset: { loginOtp: 1 } });
  if (!used.modifiedCount) throw new HttpError(400, LOGIN_CODE_WRONG);
  await sendSession(res, user);
  sendLoginAlert(req, user);
}));

// POST /api/auth/verify-email { token } — the link from the sign-up email. Activates the account and logs in.
router.post('/verify-email', limit(20), ah(async (req, res) => {
  const token = String(req.body?.token || '');
  if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, 'This verification link is not valid. Ask for a new one from the login page.');
  const user = await User.findOne({ 'verifyToken.hash': tokenHash(token) }).select('+verifyToken');
  if (!user) throw new HttpError(400, 'This verification link is not valid or was already used. If you verified already, just log in.', { invalidLink: true });
  if (!user.verifyToken.expiresAt || user.verifyToken.expiresAt < new Date()) throw new HttpError(400, 'This verification link has expired. Ask for a new one below.', { expired: true, email: user.email });
  if (user.status !== 'active') throw new HttpError(403, 'This account has been blocked. Contact support.');
  user.emailVerified = true;
  user.verifyToken = undefined;
  await user.save();
  await sendSession(res, user);
  sendWelcomePromo(user); // the default promo code, if the admin set one (in the background)
}));

// POST /api/auth/resend-verification { email } — always answers the same way, so it cannot reveal who has an account.
router.post('/resend-verification', limit(5), ah(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  const user = await User.findOne({ email }).select('+verifyToken');
  const recent = user?.verifyToken?.sentAt && Date.now() - user.verifyToken.sentAt.getTime() < VERIFY_RESEND_SEC * 1000;
  if (user && user.emailVerified === false && user.status === 'active' && !recent) await sendVerification(user);
  res.json({ ok: true, message: `If ${email} is waiting for verification, we sent a new link. It expires in ${VERIFY_HOURS} hours.`, resendIn: VERIFY_RESEND_SEC });
}));

module.exports = router;
