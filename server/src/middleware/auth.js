const jwt = require('jsonwebtoken');
const { User } = require('../models');
const { HttpError } = require('../utils/http');

function signToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  });
}

// A token issued before the last password reset no longer counts (iat is in seconds).
const staleToken = (payload, user) => !!user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000);

// Attaches req.user when a valid token is sent; never rejects.
async function optionalAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (token) {
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(payload.id).populate('accessRole', 'name menus base');
      if (user && user.status === 'active' && !staleToken(payload, user)) req.user = user;
    }
  } catch (_e) { /* invalid token: treat as anonymous */ }
  next();
}

async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Please log in to continue');
    let payload;
    try { payload = jwt.verify(token, process.env.JWT_SECRET); } catch (_e) { throw new HttpError(401, 'Session expired. Please log in again'); }
    const user = await User.findById(payload.id).populate('accessRole', 'name menus base');
    if (!user) throw new HttpError(401, 'Account not found');
    if (user.status !== 'active') throw new HttpError(403, 'This account has been blocked. Contact support.');
    if (staleToken(payload, user)) throw new HttpError(401, 'Your password was reset. Please log in again');
    req.user = user;
    next();
  } catch (e) { next(e); }
}

const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have access to this'));
  next();
};

module.exports = { signToken, optionalAuth, requireAuth, requireRole };
