// GET /sitemap.xml: public pages plus every live job, for search engines.
// The site address comes from SITE_URL (e.g. https://tektitans.in), else the first CLIENT_ORIGIN.
const router = require('express').Router();
const { Job } = require('../models');
const { ah } = require('../utils/http');

const STATIC_PAGES = [
  ['/', 'daily', '1.0'],
  ['/jobs', 'hourly', '0.9'],
  ['/practice', 'weekly', '0.8'],
  ['/employers', 'monthly', '0.7'],
  ['/register', 'monthly', '0.5']
];
const xmlEscape = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const siteUrl = () => (process.env.SITE_URL || (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, '');

router.get('/sitemap.xml', ah(async (_req, res) => {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const jobs = await Job.find({ status: 'approved', $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: today } }] })
    .select('_id updatedAt').sort({ updatedAt: -1 }).limit(45000).lean();
  const base = siteUrl();
  const url = (loc, lastmod, changefreq, priority) =>
    `<url><loc>${xmlEscape(base + loc)}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString()}</lastmod>` : ''}${changefreq ? `<changefreq>${changefreq}</changefreq>` : ''}${priority ? `<priority>${priority}</priority>` : ''}</url>`;
  const body = [
    ...STATIC_PAGES.map(([p, f, pr]) => url(p, null, f, pr)),
    ...jobs.map((j) => url(`/jobs/${j._id}`, j.updatedAt, 'weekly', '0.8'))
  ].join('\n');
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
}));

module.exports = router;
