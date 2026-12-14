// AI writing help on the post-a-job form: fills one field (description, what you'll do, what we're looking for, perks)
// from the details already entered. Nothing is saved here; the employer reviews and edits the text before posting.
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { ah, HttpError } = require('../utils/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { guard } = require('../utils/access');
const { askJson } = require('../utils/ai');

router.use(requireAuth, requireRole('employer', 'superadmin'));
// Employer team members need the post or jobs menu; admin team members need jobs.
router.use(guard((req) => (req.user.role === 'employer' ? ['post', 'jobs'] : ['jobs'])));
if (process.env.NODE_ENV !== 'test') {
  router.use(rateLimit({
    windowMs: 60 * 60 * 1000, limit: Number(process.env.JOB_AI_PER_HOUR) || 40, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => String(req.user._id), message: { error: 'You have used AI writing a lot this hour. Try again later.' }
  }));
}

const FIELDS = {
  description: { list: false, ask: 'Write the job description: 2 short paragraphs (about 80 to 140 words in all) about the role, the team and the impact. Plain text, no headings, no bullet points, no list of skills or perks (those have their own fields).' },
  responsibilities: { list: true, ask: 'Write "What you’ll do": 4 to 6 day-to-day responsibilities for this role.' },
  requirements: { list: true, ask: 'Write "What we’re looking for": 4 to 6 skills, knowledge or qualities the candidate should have, matching the experience level.' },
  perks: { list: true, ask: 'Write "Perks": 3 to 5 believable perks and benefits for this kind of job in India. Do not invent salary numbers.' }
};

const SYSTEM = `You help Indian companies write clear job posts on TekTitans, a job portal for freshers and experienced professionals.
Write in simple, professional English. Use only what the details support; do not invent the company name, salary figures, locations or facts not given.
For list fields, each item is one short line (under 90 characters), starting with a verb or a noun, with no bullet characters or numbering.`;

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const lakh = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v) / 100000);

function detailsOf(j, field) {
  const sal = [lakh(j.ctcMin), lakh(j.ctcMax)].filter((x) => x != null);
  const listText = (v) => (Array.isArray(v) ? v.join('\n') : String(v || '')).trim().slice(0, 1200);
  const rows = [
    j.title && `Job title: ${clip(j.title, 120)}`,
    Array.isArray(j.skills) && j.skills.length && `Skills: ${j.skills.slice(0, 15).map((s) => clip(s, 40)).join(', ')}`,
    j.eligibility && `Eligibility: ${clip(j.eligibility, 200)}`,
    (j.experienceMin !== undefined && j.experienceMin !== '') && `Experience: ${Number(j.experienceMin) || 0}–${j.experienceMax === '' || j.experienceMax == null ? Number(j.experienceMin) || 0 : Number(j.experienceMax)} years`,
    j.employmentType && `Employment type: ${clip(j.employmentType, 30)}`,
    j.workMode && `Work mode: ${clip(j.workMode, 20)}`,
    j.location && `Location: ${clip(j.location, 80)}`,
    sal.length && `CTC: ${sal.join('–')} LPA`,
    j.joining && `Joining: ${clip(j.joining, 60)}`,
    j.companyName && `Company: ${clip(j.companyName, 120)}`,
    field !== 'description' && j.description && `Description: ${clip(j.description, 2000)}`,
    field !== 'responsibilities' && listText(j.responsibilities) && `What you’ll do:\n${listText(j.responsibilities)}`,
    field !== 'requirements' && listText(j.requirements) && `What we’re looking for:\n${listText(j.requirements)}`
  ];
  return rows.filter(Boolean).join('\n');
}

router.post('/generate', ah(async (req, res) => {
  const { field, job = {} } = req.body || {};
  const spec = FIELDS[field];
  if (!spec) throw new HttpError(400, 'Unknown field');
  if (!clip(job.title, 120)) throw new HttpError(400, 'Enter the job title first, then AI can write this.');
  const current = field === 'description' ? clip(job.description, 2000) : (Array.isArray(job[field]) ? job[field].join('\n') : clip(job[field], 1200));
  const prompt = [
    spec.ask,
    '',
    'Job details:',
    detailsOf(job, field),
    current ? `\nThe employer's current draft for this field (improve and complete it, keep what is good):\n${current}` : ''
  ].join('\n');
  const schema = spec.list
    ? { type: 'object', properties: { items: { type: 'array', items: { type: 'string' } } }, required: ['items'], additionalProperties: false }
    : { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false };
  const out = await askJson({ system: SYSTEM, prompt, schema, effort: 'low' });
  const text = spec.list
    ? (out.items || []).map((s) => String(s).replace(/^[\s•\-*\d.)]+/, '').trim()).filter(Boolean).slice(0, 8).join('\n')
    : String(out.text || '').trim();
  if (!text) throw new HttpError(502, 'AI did not write anything. Try again.');
  res.json({ text });
}));

module.exports = router;
