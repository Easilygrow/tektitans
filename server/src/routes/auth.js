const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { User, Company } = require('../models');
const { ah, HttpError, isEmail } = require('../utils/http');
const { signToken, requireAuth } = require('../middleware/auth');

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
  await user.save();
  res.status(201).json({ token: signToken(user), user: user.toSafeJSON() });
}));

router.post('/login', ah(async (req, res) => {
  const { email, password, role } = req.body || {};
  if (!email || !password) throw new HttpError(400, 'Email and password are required');
  const user = await User.findOne({ email: String(email).toLowerCase() }).select('+password');
  if (!user || !(await bcrypt.compare(String(password), user.password))) throw new HttpError(401, 'Incorrect email or password');
  if (user.status !== 'active') throw new HttpError(403, 'This account has been blocked. Contact support.');
  // The login page has a candidate/employer toggle; the super admin may log in from either.
  if (role && user.role !== 'superadmin' && role !== user.role) {
    throw new HttpError(400, `This email is registered as ${user.role === 'employer' ? 'an employer' : 'a candidate'}. Switch the toggle and try again.`);
  }
  res.json({ token: signToken(user), user: user.toSafeJSON() });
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

module.exports = router;
