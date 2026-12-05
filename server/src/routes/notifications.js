// The signed-in user's bell notifications.
const router = require('express').Router();
const mongoose = require('mongoose');
const { Notification } = require('../models');
const { ah } = require('../utils/http');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

router.get('/', ah(async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30).lean(),
    Notification.countDocuments({ user: req.user._id, read: false })
  ]);
  res.json({ items, unread });
}));

router.post('/read-all', ah(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
}));

router.post('/:id/read', ah(async (req, res) => {
  if (mongoose.isValidObjectId(req.params.id)) await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { read: true });
  res.json({ ok: true });
}));

module.exports = router;
