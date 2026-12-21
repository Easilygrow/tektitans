require('dotenv').config();
const mongoose = require('mongoose');
const { createApp } = require('./app');
const { User, Job } = require('./models');
const { startJobAlerts } = require('./utils/jobAlerts');

// The first super admin account is the main one (manages roles). Set once if no account has it yet.
async function ensureOwner() {
  if (await User.exists({ isOwner: true, role: 'superadmin' })) return;
  const first = await User.findOne({ role: 'superadmin' }).sort({ createdAt: 1, _id: 1 });
  if (first) await User.updateOne({ _id: first._id }, { isOwner: true });
}

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

// Jobs saved with skills as one text ("Java, SQL") become a list, so every page reads skills the same way. Safe to run every start.
async function fixJobSkills() {
  const r = await Job.collection.updateMany({ skills: { $type: 'string' } }, [{ $set: { skills: {
    $filter: { input: { $map: { input: { $split: ['$skills', ','] }, in: { $trim: { input: '$$this' } } } }, cond: { $ne: ['$$this', ''] } }
  } } }]);
  if (r.modifiedCount) console.log(`Job skills: ${r.modifiedCount} job(s) changed from text to a list`);
}

const port = Number(process.env.PORT) || 5000;
mongoose
  .connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/portal')
  .then(async () => {
    await ensureOwner().catch((e) => console.error('Could not set the main super admin:', e.message));
    await fixJobSkills().catch((e) => console.error('Could not fix job skills:', e.message));
    createApp().listen(port, () => console.log(`API running on http://localhost:${port}`));
    startJobAlerts(); // new-job alert emails, every 10 minutes
  })
  .catch((err) => { console.error('MongoDB connection failed:', err.message); process.exit(1); });
