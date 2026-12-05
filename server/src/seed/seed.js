// Seeds a super admin, the starter question bank and (unless --admin-only) demo data.
// Usage: npm run seed            -> admin + questions + demo employer/candidate/jobs
//        npm run seed -- --admin-only
//        npm run seed -- --reset  -> wipes ALL portal collections first (development only)
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User, Company, Job, Question, Application, TestAttempt } = require('../models');
const bank = require('./questions');

async function seed({ reset = false, adminOnly = false, log = console.log } = {}) {
  if (reset) {
    await Promise.all([User, Company, Job, Question, Application, TestAttempt].map((M) => M.deleteMany({})));
    log('Cleared all collections');
  }

  const adminEmail = (process.env.SUPERADMIN_EMAIL || 'admin@portal.local').toLowerCase();
  const adminPass = process.env.SUPERADMIN_PASSWORD || 'Admin@12345';
  let admin = await User.findOne({ email: adminEmail });
  if (!admin) {
    admin = await User.create({ name: 'Super Admin', email: adminEmail, role: 'superadmin', isOwner: true, password: await bcrypt.hash(adminPass, 10) });
    log(`Super admin created: ${adminEmail}`);
  } else log(`Super admin exists: ${adminEmail}`);

  if (!(await Question.exists({}))) {
    const docs = [];
    for (const [skill, list] of Object.entries(bank)) {
      for (const [topic, difficulty, text, options, correctIndex, explanation] of list) {
        docs.push({ skill, topic, difficulty, text, options, correctIndex, explanation, createdBy: admin._id });
      }
    }
    await Question.insertMany(docs);
    log(`Inserted ${docs.length} questions`);
  }
  if (adminOnly) return;

  if (await User.exists({ email: 'hr@demo-company.in' })) { log('Demo data already present'); return; }
  const pass = await bcrypt.hash('Demo@12345', 10);

  const employer = new User({ name: 'Neha Verma', email: 'hr@demo-company.in', phone: '9876543210', role: 'employer', password: pass });
  const company = await Company.create({
    name: 'Demo Technologies Pvt Ltd', website: 'https://example.com', domainEmail: 'hr@demo-company.in', gstNumber: '27AABCD1234E1Z5',
    industry: 'IT services', size: '51-200', city: 'Pune', type: 'service', verification: 'verified', owner: employer._id,
    about: 'Demo employer created by the seed script. Replace with real company details.'
  });
  employer.company = company._id;
  await employer.save();

  const employer2 = new User({ name: 'Rohit Gupta', email: 'talent@sample-startup.in', role: 'employer', password: pass });
  const company2 = await Company.create({
    name: 'Sample Startup Labs', website: 'https://example.org', domainEmail: 'talent@sample-startup.in', gstNumber: '09AAECS5678K1Z2',
    industry: 'SaaS', size: '11-50', city: 'Noida', type: 'startup', verification: 'pending', owner: employer2._id
  });
  employer2.company = company2._id;
  await employer2.save();

  const candidate = await User.create({
    name: 'Aarav Sharma', email: 'aarav@demo-candidate.in', phone: '9123456780', role: 'candidate', password: pass,
    city: 'Pune', degree: 'B.Tech CSE', college: 'Demo Institute of Technology', graduationYear: 2026,
    skills: ['Java', 'SQL', 'React', 'Aptitude'],
    skillScores: [{ skill: 'Java', score: 80 }, { skill: 'SQL', score: 70 }, { skill: 'Aptitude', score: 70 }]
  });

  const day = 86400000;
  const in30 = new Date(Date.now() + 30 * day);
  const jobs = [
    { title: 'Java Backend Developer — Fresher', skills: ['Java', 'SQL', 'Spring Boot'], location: 'Pune', workMode: 'hybrid', ctcMin: 350000, ctcMax: 500000, experienceMin: 0, experienceMax: 1, screening: 'minScore', minScores: [{ skill: 'Java', score: 70 }, { skill: 'SQL', score: 60 }], company: company._id, postedBy: employer._id, plan: 'featured' },
    { title: 'React Developer Trainee', skills: ['React', 'JavaScript', 'REST APIs'], location: 'Remote', workMode: 'remote', ctcMin: 300000, ctcMax: 450000, experienceMin: 0, experienceMax: 2, screening: 'minScore', minScores: [{ skill: 'React', score: 65 }], company: company2._id, postedBy: employer2._id },
    { title: 'QA Engineer — Fresher', skills: ['Manual testing', 'SQL', 'Aptitude'], location: 'Noida', workMode: 'onsite', ctcMin: 250000, ctcMax: 360000, experienceMin: 0, experienceMax: 1, screening: 'none', minScores: [], company: company._id, postedBy: employer._id },
    { title: 'Data Analyst Intern', skills: ['SQL', 'Excel', 'Aptitude'], location: 'Pune', workMode: 'onsite', ctcMin: 240000, ctcMax: 300000, experienceMin: 0, experienceMax: 0, screening: 'minScore', minScores: [{ skill: 'SQL', score: 60 }, { skill: 'Aptitude', score: 60 }], company: company._id, postedBy: employer._id },
    { title: 'Associate Software Engineer', skills: ['Java', 'JavaScript', 'SQL'], location: 'Noida', workMode: 'hybrid', ctcMin: 400000, ctcMax: 600000, experienceMin: 0, experienceMax: 2, screening: 'none', minScores: [], company: company2._id, postedBy: employer2._id, plan: 'standard' }
  ].map((j) => ({
    ...j, status: 'approved', openings: 3, deadline: in30,
    description: `We are hiring ${j.title.toLowerCase()} candidates to join our engineering team. You will work with senior developers on real client projects, write clean code, review pull requests and learn our delivery process.`,
    eligibility: 'B.Tech / BCA / MCA, 2024–2026 graduates. No active backlogs.',
    hiringProcess: 'Skill score screening → Technical interview (online) → HR discussion'
  }));
  const created = await Job.insertMany(jobs);
  await Job.create({
    title: 'Work from home data entry — earn daily', skills: ['Typing'], location: 'Remote', workMode: 'remote', ctcMin: 100000, ctcMax: 200000,
    description: 'Pay registration fee Rs 999 to start. WhatsApp 9999999999 for joining.', company: company2._id, postedBy: employer2._id, status: 'pending', spamFlag: true
  });
  await Job.create({
    title: 'Frontend Developer (React)', skills: ['React', 'JavaScript', 'CSS'], location: 'Pune', workMode: 'hybrid', ctcMin: 350000, ctcMax: 500000,
    description: 'Build responsive web interfaces with React. Pending admin review (seed data).', company: company._id, postedBy: employer._id, status: 'pending'
  });

  await Application.create({
    job: created[0]._id, candidate: candidate._id, company: company._id, status: 'shortlisted', match: 100,
    scoresAtApply: candidate.skillScores.map((s) => ({ skill: s.skill, score: s.score })),
    history: [{ status: 'applied', by: candidate._id }, { status: 'shortlisted', by: employer._id }]
  });
  log('Demo employer, candidate, jobs and an application created (password for demo users: Demo@12345)');
}

module.exports = { seed };

if (require.main === module) {
  const args = process.argv.slice(2);
  mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/portal')
    .then(() => seed({ reset: args.includes('--reset'), adminOnly: args.includes('--admin-only') }))
    .then(() => mongoose.disconnect())
    .catch((e) => { console.error(e); process.exit(1); });
}
