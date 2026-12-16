const router = require('express').Router();
const { Testimonial, ReviewLink } = require('../models');
const { ah, HttpError } = require('../utils/http');

// Public review page behind a share link the super admin made. Answers are saved hidden;
// the super admin chooses which ones show on the home page (admin > Testimonials).
const findLink = async (token) => {
  const t = String(token || '');
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(t)) throw new HttpError(404, 'This link is not valid');
  const link = await ReviewLink.findOne({ token: t }).lean();
  if (!link) throw new HttpError(404, 'This link is not valid');
  if (!link.active) throw new HttpError(410, 'This review link is closed');
  return link;
};

router.get('/:token', ah(async (req, res) => {
  await findLink(req.params.token);
  res.json({ ok: true });
}));

// POST /api/reviews/:token { rating, comment, name, role, org, field }
router.post('/:token', ah(async (req, res) => {
  const link = await findLink(req.params.token);
  const b = req.body || {};
  const t = (k, n) => String(b[k] ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
  const rating = parseInt(b.rating, 10);
  if (!(rating >= 1 && rating <= 5)) throw new HttpError(400, 'Choose a star rating');
  const quote = String(b.comment ?? '').trim().slice(0, 400);
  if (quote.length < 10) throw new HttpError(400, 'Write a short comment (at least 10 characters)');
  const name = t('name', 60);
  if (!name) throw new HttpError(400, 'Enter your name');
  await Testimonial.create({ quote, name, role: t('role', 60), org: t('org', 60), field: t('field', 30), rating, visible: false, source: 'link', link: link._id });
  await ReviewLink.updateOne({ _id: link._id }, { $inc: { submissions: 1 } });
  res.status(201).json({ ok: true });
}));

module.exports = router;
