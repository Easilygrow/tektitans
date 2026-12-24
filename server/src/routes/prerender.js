// Public pages served with their real <head> tags and readable content already in the HTML.
//
// The React app sets titles, canonical links and JobPosting data in the browser (components/Seo.jsx),
// but link previews (WhatsApp, LinkedIn, X, Facebook) and many crawlers never run JavaScript and
// only see client/dist/index.html. This route fills that file in on the server for:
//   /  /jobs  /jobs/:slug-id  /practice  /employers  /register  /about  /contact  /privacy  /terms  /refund-policy
//   /faq  /pricing  /blog  /blog/:slug
// Every tag carries data-rh="true", so react-helmet-async replaces it once the app loads, and React
// replaces the content inside #root, so visitors get the normal app.
//
// nginx must send these paths to the API (see README "SEO pages"). Without client/dist (local dev) it does nothing.
const fs = require('fs');
const path = require('path');
const router = require('express').Router();
const mongoose = require('mongoose');
const { Job } = require('../models');
const { ah } = require('../utils/http');
const { siteUrl, jobPath, idFromParam, ctcRange, expRange, jobPostingLd } = require('../utils/seo');
const { listPlans } = require('../utils/plans');

const SITE_NAME = 'TekTitans';
const HOME_TITLE = `${SITE_NAME} – Skill Tests & Jobs for Freshers and Experienced Professionals`;
const DEFAULT_DESC = 'TekTitans helps freshers and experienced professionals practise skill tests, earn verified scores and get hired. Employers post jobs and shortlist pre-assessed candidates.';
const OG_IMAGE = '/og-image.png';

const DIST = process.env.CLIENT_DIST || path.resolve(__dirname, '../../../client/dist');
// Re-read index.html when a deploy replaces it (the API restarts before the new build is copied).
let cache = { mtime: 0, html: null };
function template() {
  try {
    const file = path.join(DIST, 'index.html');
    const { mtimeMs } = fs.statSync(file);
    if (mtimeMs !== cache.mtime) cache = { mtime: mtimeMs, html: fs.readFileSync(file, 'utf8') };
    return cache.html;
  } catch {
    return null;
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const oneLine = (s, n = 300) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const LIVE = () => ({ status: 'approved', $or: [{ deadline: null }, { deadline: { $exists: false } }, { deadline: { $gte: startOfToday() } }] });

function headTags({ title, desc = DEFAULT_DESC, path: p, type = 'website', noindex = false, jsonLd, image = OG_IMAGE, imageAlt }) {
  const base = siteUrl();
  const fullTitle = title ? `${title} | ${SITE_NAME}` : HOME_TITLE;
  const url = base + p;
  const img = base + image;
  const d = oneLine(desc);
  const m = (attr, key, val) => `<meta ${attr}="${key}" content="${esc(val)}" data-rh="true">`;
  return [
    `<title>${esc(fullTitle)}</title>`,
    m('name', 'description', d),
    noindex ? m('name', 'robots', 'noindex, nofollow') : `<link rel="canonical" href="${esc(url)}" data-rh="true">`,
    m('property', 'og:site_name', SITE_NAME),
    m('property', 'og:type', type),
    m('property', 'og:title', fullTitle),
    m('property', 'og:description', d),
    m('property', 'og:url', url),
    m('property', 'og:image', img),
    m('property', 'og:image:width', '1200'),
    m('property', 'og:image:height', '630'),
    m('property', 'og:image:alt', imageAlt || `${SITE_NAME}: Learn. Practice. Get Hired.`),
    m('name', 'twitter:card', 'summary_large_image'),
    m('name', 'twitter:title', fullTitle),
    m('name', 'twitter:description', d),
    m('name', 'twitter:image', img),
    // "<" escaped so text like "</script>" in a job description cannot end the tag early.
    jsonLd ? `<script type="application/ld+json" data-rh="true">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''
  ].filter(Boolean).join('\n');
}

function render(html, head, body) {
  const cleaned = html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\b[^>]*\bdata-rh="true"[^>]*>\s*/gi, '')
    .replace(/<link\b[^>]*rel="canonical"[^>]*>\s*/gi, '');
  return cleaned
    .replace('</head>', `${head}\n</head>`)
    .replace(/<div id="root">\s*<\/div>/, `<div id="root">${body}</div>`);
}

// Plain, readable version of the page. React replaces it as soon as the app starts; until then
// client/index.html covers it (html.booting), so visitors do not see it unstyled.
const NAV = `<nav aria-label="Main"><a href="/">${SITE_NAME}</a> · <a href="/jobs">Jobs</a> · <a href="/practice">Practice tests</a> · <a href="/employers">For companies</a> · <a href="/blog">Blog</a> · <a href="/register">Sign up free</a></nav>`;
const wrap = (inner) => `<div class="ssr-page" style="max-width:960px;margin:0 auto;padding:24px 16px;font-family:Inter,system-ui,sans-serif;line-height:1.6">${NAV}<main>${inner}</main></div>`;

function jobListHtml(jobs) {
  if (!jobs.length) return '<p>New jobs appear here as soon as they are approved.</p>';
  return `<ul>${jobs.map((j) => `<li><a href="${esc(jobPath(j))}">${esc(j.title)}</a> at ${esc(j.company?.name || 'Company')}, ${esc(j.location)} · ${esc(expRange(j))} · ${esc(ctcRange(j))}</li>`).join('')}</ul>`;
}
const liveJobs = (limit) => Job.find(LIVE()).sort({ plan: -1, createdAt: -1 }).limit(limit).populate('company', 'name').lean();

const STEPS = [['Learn', 'Pick a path for the role you want.'], ['Practice', 'Solve topic-wise questions.'], ['Get Scored', 'Take timed tests and earn a verified score.'], ['Apply', 'Find jobs you qualify for and apply in one tap.']];
const PATHS = [['Frontend', 'React, JavaScript, HTML'], ['Java Backend', 'Java, Spring Boot, APIs'], ['Data Analyst', 'Python, SQL, Data Viz'], ['QA', 'Selenium, Test Cases, Bug Tracking']];
const POINTS = [
  ['Verified skill scores', 'Every candidate score comes from a timed, proctored test on the platform, not self-reported skills.'],
  ['Minimum score per job', 'Set Java 70, SQL 60 and see at a glance which applicants meet every minimum.'],
  ['Applicant tracking built in', 'Move candidates through Applied → Shortlisted → Interview → Offer, in bulk, and export to CSV.'],
  ['Search pre-assessed talent', 'Find candidates by skill, score and city before you even post a job.']
];

// Same text as HOME_DESC/FAQS in client/src/pages/public/Landing.jsx; keep the two in step.
const HOME_DESC = 'Practise free skill tests, earn a verified score and get hired, whether you are a fresher or experienced. Employers post jobs and shortlist pre-assessed candidates.';
const FAQS = [
  ['What is TekTitans?', 'TekTitans is a job and skill-test platform for everyone in India, from freshers to experienced professionals. You practise topic-wise questions, take timed skill tests and apply to jobs with a verified score that employers can see.'],
  ['Are the skill tests free?', 'Yes. Sign up free and start practising and taking skill tests in Java, JavaScript, Python, SQL and more with the free trial. Paid plans add the AI Resume Builder and ATS Checker, and the 1 year plan also gives a Top candidate badge and early job alerts.'],
  ['What is a verified skill score?', 'It is the score you earn in a timed TekTitans skill test. It appears on your profile and applications, so recruiters can shortlist you on what you can actually do, not just your resume.'],
  ['What kind of jobs are listed?', 'Jobs for every experience level, from fresher roles to senior positions, in development, testing, data, sales, marketing and more, from companies hiring across India and remotely.'],
  ['Is TekTitans only for freshers?', 'No. TekTitans is for everyone: freshers with no work experience and experienced professionals. Each job shows the experience it needs, and a strong verified score helps you stand out at any level.'],
  ['How do employers hire on TekTitans?', 'Employers post a job, choose the skills it needs and shortlist candidates who have already passed the relevant tests. Posting a job is free.']
];


// Keep in step with client/src/data/business.js.
const CONTACT_EMAIL = 'info@tektitans.in';
const SOCIAL = ['https://www.facebook.com/profile.php?id=61597046832346', 'https://www.instagram.com/tektitans_official', 'https://www.linkedin.com/company/tektitans/', 'https://x.com/tektitans_', 'https://whatsapp.com/channel/0029VbE6iTkEquiSifY6ab3P'];

// Keep in step with client/src/components/WhyUs.jsx (WHY_COMPANY).
const WHY_COMPANY = ['Scores, not keyword resumes', 'Shortlist in hours, not weeks', 'For every experience level', 'Your own test questions', 'Free to start, fair pricing', 'Verified, spam-free jobs'];
// FAQ and blog text shared with the React app.
const CONTENT = path.resolve(__dirname, '../../../content');
const FAQ = require(path.join(CONTENT, 'faq.json'));
const POSTS = [...require(path.join(CONTENT, 'blog.json'))].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
// Removed posts: old slug -> new slug ("" = the blog list), sent as permanent redirects.
const POST_REDIRECTS = require(path.join(CONTENT, 'blog-redirects.json'));
const COMPANY_FAQ = FAQ.company;
// Keep in step with client/src/pages/info/Blog.jsx.
const BLOG_TITLE = 'Blog: career guides for job seekers and hiring tips for companies';
const BLOG_DESC = 'How to find a good company, spot fake job offers, compare salaries and switch jobs, plus hiring guides for employers, from the TekTitans team.';
const faqLd = (items) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (items) => items.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('');
// Same rules as blocks() in client/src/content.js.
function postHtml(lines) {
  let html = ''; let inList = false;
  for (const line of lines) {
    if (line.startsWith('- ')) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${esc(line.slice(2))}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    if (line.startsWith('### ')) html += `<h3>${esc(line.slice(4))}</h3>`;
    else if (line.startsWith('## ')) html += `<h2>${esc(line.slice(3))}</h2>`;
    else html += `<p>${esc(line)}</p>`;
  }
  return inList ? `${html}</ul>` : html;
}
const COMPANY_FAQ_LD = () => faqLd(COMPANY_FAQ);

const HOME_LD = () => [
  { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: siteUrl(), logo: `${siteUrl()}/logo.png`, description: HOME_DESC, email: CONTACT_EMAIL, sameAs: SOCIAL,
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: CONTACT_EMAIL, areaServed: 'IN', availableLanguage: ['en', 'hi'] } },
  {
    '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: siteUrl(),
    potentialAction: { '@type': 'SearchAction', target: `${siteUrl()}/jobs?q={search_term_string}`, 'query-input': 'required name=search_term_string' }
  },
  faqLd(FAQS)
];

const PAGES = {
  '/': async () => ({
    head: { path: '/', desc: HOME_DESC, jsonLd: HOME_LD() },
    body: `<h1>Skill Tests &amp; Jobs for Every Career Stage</h1><p>From practice to offer in four simple steps. Build skills, ace interviews and grow your career with confidence.</p>
<h2>Your Career Journey in Four Steps</h2><ol>${STEPS.map(([t, d]) => `<li><strong>${t}</strong>: ${d}</li>`).join('')}</ol>
<h2>Choose a path, prove the skills</h2><ul>${PATHS.map(([t, d]) => `<li><strong>${t}</strong>: ${d}</li>`).join('')}</ul>
<h2>Latest jobs open now</h2>${jobListHtml(await liveJobs(6))}<p><a href="/jobs">See all jobs</a></p>
<h2>Shortlist candidates who have already proved their skills</h2><p>Get access to skilled, job-ready freshers and experienced professionals who have taken verified skill tests. <a href="/employers">Hire on TekTitans</a></p>
<h2>Frequently asked questions</h2>${FAQS.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}`
  }),
  '/jobs': async () => ({
    head: { path: '/jobs', title: 'Jobs for freshers and experienced professionals', desc: 'Latest jobs for freshers and experienced professionals across India. Apply with a verified skill score on TekTitans.' },
    body: `<h1>Jobs for freshers and experienced professionals</h1>${jobListHtml(await liveJobs(50))}`
  }),
  '/practice': async () => ({
    head: { path: '/practice', title: 'Free skill tests for job seekers', desc: 'Take free, timed skill tests in Java, JavaScript, Python, SQL and more. Earn a verified score that employers trust when shortlisting candidates.' },
    body: '<h1>Earn a verified skill score employers trust</h1><p>Each test is 10 timed questions. Your best score becomes your verified score, shown on your profile and used to match you with jobs.</p><p><a href="/register">Create a free account</a> to start a test.</p>'
  }),
  '/employers': async () => ({
    head: { path: '/employers', title: 'Hire pre-assessed talent', desc: 'Post jobs for freshers or experienced roles and shortlist candidates who have already proved their skills in verified tests. Free to start. Faster, fairer hiring for startups and IT companies in India.', jsonLd: COMPANY_FAQ_LD() },
    body: `<h1>Hire freshers and experienced talent on proven skills, not just resumes</h1><p>Post a job, set the minimum skill scores you need, and review a shortlist of candidates who have already passed a verified test. Free to start.</p>
<h2>How it works</h2><ol><li>Post a job and set minimum scores</li><li>Candidates take the job test</li><li>Shortlist, interview, hire</li></ol>
<h2>Features</h2>${POINTS.map(([t, d]) => `<h3>${esc(t)}</h3><p>${esc(d)}</p>`).join('')}
<h2>Why companies choose TekTitans</h2><ul>${WHY_COMPANY.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
<h2>Questions companies ask</h2>${faqHtml(COMPANY_FAQ)}
<p><a href="/register?role=employer">Post a job free</a> · <a href="/contact">Book a free demo</a></p>`
  }),
  '/register': async () => ({
    head: { path: '/register', title: 'Create your account', desc: 'Create a free TekTitans account. Candidates practise skill tests and apply to jobs; employers post jobs and hire pre-assessed candidates.' },
    body: '<h1>Create your free TekTitans account</h1><p>Candidates practise skill tests and apply to jobs; employers post jobs and hire pre-assessed candidates.</p>'
  }),
  '/about': async () => ({
    head: { path: '/about', title: 'About us', desc: 'TekTitans helps job seekers, from freshers to experienced professionals, prove their skills with verified tests and helps companies hire them faster. Our story, mission and what we stand for.' },
    body: '<h1>Helping people get hired for what they can do</h1><p>TekTitans makes skills, not college names or resume keywords, the main way people in India get hired, whether it is their first job or their next one. Candidates take timed, proctored skill tests and earn verified scores; employers set the minimum scores they need and shortlist candidates who already meet them.</p><p><a href="/contact">Contact us</a></p>'
  }),
  '/contact': async () => ({
    head: { path: '/contact', title: 'Contact us', desc: `Contact TekTitans for hiring, partnerships, candidate help, payments or refunds. Email ${CONTACT_EMAIL}. We reply within one working day.` },
    body: `<h1>Contact TekTitans</h1><p>Email: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. Monday to Saturday, 10 AM to 6 PM IST. We reply within one working day.</p>`
  }),
  '/privacy': async () => ({
    head: { path: '/privacy', title: 'Privacy Policy', desc: 'How TekTitans collects, uses, shares and protects the personal data of candidates and employers.' },
    body: `<h1>Privacy Policy</h1><p>How TekTitans collects, uses, shares and protects the personal data of candidates and employers. Questions: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>`
  }),
  '/terms': async () => ({
    head: { path: '/terms', title: 'Terms & Conditions', desc: 'The rules for using TekTitans as a candidate or an employer: accounts, skill tests, job posts, plans and payments.' },
    body: '<h1>Terms &amp; Conditions</h1><p>The rules for using TekTitans as a candidate or an employer: accounts, skill tests, job posts, plans and payments.</p>'
  }),
  '/faq': async () => ({
    head: { path: '/faq', title: 'FAQ', desc: 'Answers to common questions about TekTitans: skill tests, verified scores, plans, pricing, hiring and account help.', jsonLd: faqLd([...FAQ.candidate, ...FAQ.company]) },
    body: `<h1>Frequently asked questions</h1><h2>For candidates</h2>${faqHtml(FAQ.candidate)}<h2>For companies</h2>${faqHtml(FAQ.company)}`
  }),
  '/pricing': async () => {
    const plans = await listPlans().catch(() => []);
    const rs = (n) => (n ? `₹${Number(n).toLocaleString('en-IN')}` : 'Free');
    return {
      head: { path: '/pricing', title: 'Pricing', desc: 'Simple plans for candidates and companies. Start with a free trial, then 6 months or 1 year of full access. No auto-renewal, no per-candidate charges.' },
      body: `<h1>Simple plans, free to start</h1><p>Plans never renew automatically.</p><ul>${plans.map((p) => `<li><strong>${esc(p.name)}</strong>: candidates ${esc(rs(p.candidatePrice))}, companies ${esc(rs(p.employerPrice))}</li>`).join('')}</ul><p><a href="/refund-policy">Refund policy</a></p>`
    };
  },
  '/blog': async () => ({
    head: { path: '/blog', title: BLOG_TITLE, desc: BLOG_DESC, jsonLd: { '@context': 'https://schema.org', '@type': 'Blog', name: `${SITE_NAME} Blog`, url: `${siteUrl()}/blog` } },
    body: `<h1>Career and hiring guides</h1><ul>${POSTS.map((p) => `<li><a href="/blog/${esc(p.slug)}">${esc(p.title)}</a>: ${esc(p.description)}</li>`).join('')}</ul>`
  }),
  '/refund-policy': async () => ({
    head: { path: '/refund-policy', title: 'Refund and cancellation policy', desc: 'When TekTitans plans can be cancelled, when you get a refund and how long it takes.' },
    body: `<h1>Refund &amp; Cancellation Policy</h1><p>Full refund within 7 days of payment if the paid plan has not been used. Approved refunds reach the original payment method in 5 to 7 working days. Email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>`
  })
};

function send(res, html, status = 200) {
  // helmet's default Content-Security-Policy is meant for the JSON API; nginx serves the app without one.
  res.removeHeader('Content-Security-Policy');
  res.status(status).type('html').set('Cache-Control', 'public, max-age=300').send(html);
}

for (const [p, build] of Object.entries(PAGES)) {
  router.get(p, ah(async (_req, res, next) => {
    const html = template();
    if (!html) return next();
    const { head, body } = await build();
    send(res, render(html, headTags(head), wrap(body)));
  }));
}

router.get('/blog/:slug', ah(async (req, res, next) => {
  const html = template();
  if (!html) return next();
  const post = POSTS.find((p) => p.slug === req.params.slug);
  if (!post && Object.prototype.hasOwnProperty.call(POST_REDIRECTS, req.params.slug)) {
    const to = POST_REDIRECTS[req.params.slug];
    return res.redirect(301, to ? `/blog/${to}` : '/blog');
  }
  if (!post) return send(res, render(html, headTags({ path: req.path, title: 'Article not found', noindex: true }), ''), 404);
  const url = `${siteUrl()}/blog/${post.slug}`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.description,
    datePublished: post.date, dateModified: post.updated || post.date, mainEntityOfPage: url,
    author: { '@type': 'Organization', name: post.author || SITE_NAME },
    publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: `${siteUrl()}/logo.png` } },
    image: siteUrl() + (post.ogImage || OG_IMAGE)
  };
  send(res, render(html, headTags({ path: `/blog/${post.slug}`, type: 'article', title: post.title, desc: post.description, jsonLd: ld, image: post.ogImage || OG_IMAGE, imageAlt: post.imageAlt }),
    wrap(`<p><a href="/blog">All articles</a></p><h1>${esc(post.title)}</h1><p>${esc(post.author)} · ${esc(post.date)}</p>${post.image ? `<img src="${esc(post.image)}" alt="${esc(post.imageAlt || '')}" width="1200" height="630">` : ''}${postHtml(post.body)}`)));
}));

router.get('/jobs/:param', ah(async (req, res, next) => {
  const html = template();
  if (!html) return next();
  const id = idFromParam(req.params.param);
  const job = id && mongoose.isValidObjectId(id)
    ? await Job.findById(id).populate('company', 'name website').lean()
    : null;
  // Missing or not public: a real 404 for crawlers; the app still shows its own "not found" (or the job, to its employer).
  if (!job || job.status !== 'approved') {
    return send(res, render(html, headTags({ path: req.path, title: 'Job not found', noindex: true }), ''), 404);
  }
  const canonical = jobPath(job);
  // Old id-only links (and renamed jobs) move to the keyword URL, keeping any query string.
  if (req.path !== canonical) {
    const qs = req.originalUrl.slice(req.path.length);
    return res.redirect(301, canonical + qs);
  }
  const company = job.company?.name || 'Company';
  const facts = [job.location, expRange(job), ctcRange(job)].filter(Boolean).join(' · ');
  const list = (a) => (a?.length ? `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  const body = `<p><a href="/jobs">Back to jobs</a></p><h1>${esc(job.title)}</h1><p>${esc(company)} · ${esc(facts)}</p>
${job.skills?.length ? `<p>Skills: ${esc(job.skills.join(', '))}</p>` : ''}
<h2>About the role</h2><p>${esc(job.description)}</p>
${job.responsibilities?.length ? `<h2>What you’ll do</h2>${list(job.responsibilities)}` : ''}
${job.requirements?.length ? `<h2>What we’re looking for</h2>${list(job.requirements)}` : ''}
${job.eligibility ? `<p><strong>Eligibility:</strong> ${esc(job.eligibility)}</p>` : ''}
<p><a href="/register">Sign up free to apply</a></p>`;
  send(res, render(html, headTags({
    path: canonical,
    type: 'article',
    title: `${job.title} at ${company}${job.location ? `, ${job.location}` : ''}`,
    desc: `${job.title} at ${company}. ${facts}. ${job.description || ''}`,
    jsonLd: jobPostingLd(job, siteUrl() + canonical)
  }), wrap(body)));
}));

module.exports = router;
