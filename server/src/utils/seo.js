// Shared SEO helpers: keyword-rich job URLs and Google Jobs structured data (built in jobPosting.js).
// client/src/utils.js has the same jobPath()/idFromParam(); keep the two in step.
const { Company } = require('../models');
const { isOpen, jobPostingLd } = require('./jobPosting');

const siteUrl = () => (process.env.SITE_URL || (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, '');

const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// "/jobs/react-developer-acme-noida-6b13cc84bfe74919800dba2d"
function jobPath(job) {
  const id = String(job._id);
  const slug = slugify([job.title, job.company?.name, job.location].filter(Boolean).join(' ')).slice(0, 80).replace(/-+$/, '');
  return `/jobs/${slug ? `${slug}-` : ''}${id}`;
}

// The job id at the end of "/jobs/:param" (works for old id-only links too), or null.
function idFromParam(param) {
  const m = String(param || '').match(/([a-f0-9]{24})$/i);
  return m ? m[1] : null;
}

const lpa = (n) => `₹${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)} LPA`;
const ctcRange = (j) => (j.ctcMin || j.ctcMax
  ? (j.ctcMin && j.ctcMax && j.ctcMin !== j.ctcMax ? `${lpa(j.ctcMin).replace(' LPA', '')}–${lpa(j.ctcMax)}` : lpa(j.ctcMax || j.ctcMin))
  : 'CTC not disclosed');
const expRange = (j) => (j.experienceMax === 0 ? 'Fresher' : `${j.experienceMin ?? 0}–${j.experienceMax ?? 2} yrs`);

// The JobPosting data for a job's page, or null when it must not be in Google Jobs (not live, or past its last date).
// `job` needs its company populated (name, website, city, state).
async function jobPostingFor(job) {
  if (!isOpen(job)) return null;
  const id = job.company?._id;
  const hasLogo = id && await Company.exists({ _id: id, logo: /^data:image\/(jpeg|png|webp);base64,/ });
  return jobPostingLd(job, siteUrl() + jobPath(job), { logo: hasLogo ? `${siteUrl()}/api/meta/companies/${id}/logo` : undefined });
}

module.exports = { siteUrl, slugify, jobPath, idFromParam, ctcRange, expRange, jobPostingFor };
