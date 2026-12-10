const { PromoCode } = require('../models');
const { sendMail } = require('./mail');
const { promoEmail } = require('./emails');

// The promo code marked "Send after sign-up" is emailed to each new user once they verify their email.
// Picks the code meant for this user's role (or for everyone), if it is on and not expired.
async function autoPromoFor(user) {
  if (!user || !['candidate', 'employer'].includes(user.role)) return null;
  const now = new Date();
  return PromoCode.findOne({
    autoSend: true,
    active: true,
    audience: { $in: ['all', user.role] },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    emailed: { $ne: user._id }
  }).lean();
}

// Sends it and records the user, so the admin's "Email to all" never sends it twice. Never throws.
async function sendWelcomePromo(user) {
  try {
    const promo = await autoPromoFor(user);
    if (!promo) return false;
    // claim first: a double click on the verify link must not send two emails
    const claimed = await PromoCode.updateOne({ _id: promo._id, emailed: { $ne: user._id } }, { $addToSet: { emailed: user._id }, $inc: { emailedCount: 1 }, $set: { lastEmailedAt: new Date() } });
    if (!claimed.modifiedCount) return false;
    try {
      await sendMail({ to: user.email, ...promoEmail({ name: user.name, code: promo.code, days: promo.days, role: user.role, expiresAt: promo.expiresAt }) });
    } catch (e) {
      // not sent: take the user back off the list so the admin's bulk email still reaches them
      await PromoCode.updateOne({ _id: promo._id }, { $pull: { emailed: user._id }, $inc: { emailedCount: -1 }, $set: { lastError: `Auto email failed: ${e.message}`.slice(0, 300) } });
      console.error('[promo-auto]', String(user._id), e.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error('[promo-auto]', e.message);
    return false;
  }
}

module.exports = { autoPromoFor, sendWelcomePromo };
