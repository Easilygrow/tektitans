// GET /api/resumes/:userId — download a candidate's uploaded resume.
// Allowed for the candidate, super admins (with the Jobs or Users menu), and employers the candidate applied to.
const router = require('express').Router();
const mongoose = require('mongoose');
const { ResumeFile, Application } = require('../models');
const { ah, HttpError } = require('../utils/http');
const { requireAuth } = require('../middleware/auth');
const { hasMenu } = require('../utils/access');

router.get('/:userId', requireAuth, ah(async (req, res) => {
  const id = req.params.userId;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Resume not found');
  const u = req.user;
  let allowed = String(u._id) === id;
  if (!allowed && u.role === 'superadmin') allowed = hasMenu(u, 'jobs', 'users');
  if (!allowed && u.role === 'employer' && u.company && hasMenu(u, 'jobs')) allowed = !!(await Application.exists({ candidate: id, company: u.company }));
  if (!allowed) throw new HttpError(403, 'You cannot open this resume');
  const file = await ResumeFile.findOne({ user: id });
  if (!file) throw new HttpError(404, 'This candidate has not uploaded a resume');
  res.set({
    'Content-Type': file.mime || 'application/octet-stream',
    'Content-Length': file.data.length,
    'Content-Disposition': `attachment; filename="${(file.name || 'resume').replace(/"/g, '')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.send(file.data);
}));

module.exports = router;
