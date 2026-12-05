// Shared SEO helpers: keyword-rich job URLs and Google Jobs structured data.
// client/src/utils.js has the same jobPath()/idFromParam(); keep the two in step.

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

// Same output as jobPostingLd() in client/src/pages/public/JobDetail.jsx.
const GOOGLE_EMPLOYMENT = { 'full-time': 'FULL_TIME', internship: 'INTERN', contract: 'CONTRACTOR', 'part-time': 'PART_TIME' };
function jobPostingLd(job, url) {
  const list = (a) => (a?.length ? `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: [job.description, list(job.responsibilities), list(job.requirements), job.eligibility].filter(Boolean).join('\n'),
    datePosted: job.createdAt,
    employmentType: GOOGLE_EMPLOYMENT[job.employmentType] || 'FULL_TIME',
    hiringOrganization: { '@type': 'Organization', name: job.company?.name || 'Company', ...(job.company?.website && { sameAs: job.company.website }) },
    identifier: { '@type': 'PropertyValue', name: job.company?.name || 'TekTitans', value: String(job._id) },
    url,
    skills: (job.skills || []).join(', '),
    directApply: job.applyMode !== 'external',
    experienceRequirements: job.experienceMax === 0
      ? 'No experience required'
      : { '@type': 'OccupationalExperienceRequirements', monthsOfExperience: (job.experienceMin || 0) * 12 }
  };
  if (job.deadline) ld.validThrough = job.deadline;
  if (job.workMode === 'remote') {
    ld.jobLocationType = 'TELECOMMUTE';
    ld.applicantLocationRequirements = { '@type': 'Country', name: 'India' };
  }
  if (job.workMode !== 'remote' || (job.location && !/remote/i.test(job.location))) {
    ld.jobLocation = { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.location, addressCountry: 'IN' } };
  }
  if (job.ctcMin || job.ctcMax) {
    ld.baseSalary = {
      '@type': 'MonetaryAmount', currency: 'INR',
      value: { '@type': 'QuantitativeValue', minValue: job.ctcMin || job.ctcMax, maxValue: job.ctcMax || job.ctcMin, unitText: 'YEAR' }
    };
  }
  return ld;
}

module.exports = { siteUrl, slugify, jobPath, idFromParam, ctcRange, expRange, jobPostingLd };
