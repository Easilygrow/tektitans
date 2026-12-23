// Google Jobs structured data (schema.org JobPosting) for one job. The only place it is built: the prerendered page
// and GET /api/jobs/:id (used by the React job page) both send this output.
// Rules: https://developers.google.com/search/docs/appearance/structured-data/job-posting
const path = require('path');
const CITIES = require(path.resolve(__dirname, '../../../content/india-cities.json'));

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lower = (s) => String(s || '').trim().toLowerCase();

// ---------- expiry ----------
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
// "Apply by" is a date only; the job stays open through that day (same rule as LIVE() in routes/jobs.js).
const isExpired = (job) => !!job.deadline && new Date(job.deadline) < startOfToday();
const isOpen = (job) => job.status === 'approved' && !isExpired(job);

// ---------- location ----------
const ALIASES = {
  bangalore: 'Bengaluru', gurgaon: 'Gurugram', bombay: 'Mumbai', madras: 'Chennai', calcutta: 'Kolkata', mysore: 'Mysuru', mangalore: 'Mangaluru',
  cochin: 'Kochi', trivandrum: 'Thiruvananthapuram', calicut: 'Kozhikode', vizag: 'Visakhapatnam', baroda: 'Vadodara', allahabad: 'Prayagraj',
  pondicherry: 'Puducherry', trichy: 'Tiruchirappalli', hubli: 'Hubballi', belgaum: 'Belagavi', poona: 'Pune'
};
const STATE_CODES = { up: 'Uttar Pradesh', mp: 'Madhya Pradesh', hr: 'Haryana', mh: 'Maharashtra', ka: 'Karnataka', tn: 'Tamil Nadu', ts: 'Telangana', ap: 'Andhra Pradesh', wb: 'West Bengal', gj: 'Gujarat', rj: 'Rajasthan', pb: 'Punjab', kl: 'Kerala', uk: 'Uttarakhand', hp: 'Himachal Pradesh', 'delhi ncr': 'Delhi' };
const STATES = new Map(Object.keys(CITIES).map((s) => [lower(s), s]));
// City -> state. Names found in more than one state (Bilaspur, Udaipur) map to null: the state is left out, not guessed.
const CITY_STATE = new Map();
for (const [state, list] of Object.entries(CITIES)) for (const c of list) CITY_STATE.set(lower(c), CITY_STATE.has(lower(c)) ? null : state);

const place = (city, region) => ({ '@type': 'Place', address: { '@type': 'PostalAddress', ...(city && { addressLocality: city }), ...(region && { addressRegion: region }), addressCountry: 'IN' } });
const NO_PLACE = /\b(remote|work from home|wfh|anywhere|pan[\s-]?india|all india)\b/i;

// "Noida, UP" -> one place with its state; "Delhi, Mumbai / Pune" -> three places; "Remote" -> none.
function jobPlaces(job) {
  const parts = String(job.location || '').split(/[,/|;&()]|\band\b|\s-\s/i).map((s) => s.trim())
    .filter((s) => s && !NO_PLACE.test(s) && !/^(india|hybrid|on-?site)$/i.test(s) && !/^\d+$/.test(s));
  const cities = []; const others = []; let region = null;
  for (const p of parts) {
    const name = ALIASES[lower(p)] || p;
    const state = STATES.get(lower(p)) || STATE_CODES[lower(p)];
    if (CITY_STATE.has(lower(name))) cities.push(name);
    else if (state) region = region || state;
    else others.push(p);
  }
  if (cities.length > 1) return [...new Set(cities)].map((c) => place(c, CITY_STATE.get(lower(c))));
  if (cities.length === 1) return [place(cities[0], CITY_STATE.get(lower(cities[0])) || region)];
  // A town that is not in the list: keep the poster's own words, plus the company's state when it is in the same town.
  const town = others.join(', ');
  if (town && !region && job.company?.state && lower(job.company.city) === lower(town)) region = job.company.state;
  return town || region ? [place(town, region)] : [];
}

// ---------- description ----------
const listHtml = (items) => (items?.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
// Plain text typed by the poster -> paragraphs, and lists for lines starting with a bullet.
function textHtml(text) {
  let html = ''; let items = [];
  const flush = () => { html += listHtml(items); items = []; };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[•*●-]\s+(.*)$/.exec(line);
    if (bullet) { items.push(bullet[1]); continue; }
    flush();
    html += `<p>${esc(line)}</p>`;
  }
  flush();
  return html;
}
const experienceText = (job) => {
  const min = job.experienceMin || 0; const max = job.experienceMax ?? 2;
  if (max === 0) return 'Freshers can apply, no experience needed';
  return min === max ? `${min} ${min === 1 ? 'year' : 'years'}` : `${min} to ${max} years`;
};
// Google wants the full job here, and it must match what the page shows.
function descriptionHtml(job) {
  const section = (title, html) => (html ? `<h2>${title}</h2>${html}` : '');
  return [
    section('About the role', textHtml(job.description)),
    section('What you’ll do', listHtml(job.responsibilities)),
    section('What we’re looking for', listHtml(job.requirements) + (job.eligibility ? `<p>Eligibility: ${esc(job.eligibility)}</p>` : '')),
    `<p>Experience: ${experienceText(job)}</p>`,
    job.skills?.length ? `<p>Skills: ${esc(job.skills.join(', '))}</p>` : '',
    job.workMode === 'remote' ? '<p>This is a fully remote job, open to candidates in India.</p>' : job.workMode === 'hybrid' ? '<p>Work mode: Hybrid</p>' : '',
    section('Perks', listHtml(job.perks)),
    section('Selection process', listHtml(job.selectionSteps))
  ].filter(Boolean).join('\n');
}

// ---------- JobPosting ----------
const EMPLOYMENT = { 'full-time': 'FULL_TIME', internship: 'INTERN', contract: 'CONTRACTOR', 'part-time': 'PART_TIME' };

// logo: absolute URL of the company's logo, when it has one.
function jobPostingLd(job, url, { logo } = {}) {
  const name = job.company?.name || 'Company';
  const website = /^https?:\/\//i.test(job.company?.website || '') ? job.company.website : null;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: descriptionHtml(job),
    datePosted: job.createdAt,
    employmentType: EMPLOYMENT[job.employmentType] || 'FULL_TIME',
    hiringOrganization: { '@type': 'Organization', name, ...(website && { sameAs: website }), ...(logo && { logo }) },
    identifier: { '@type': 'PropertyValue', name, value: String(job._id) },
    url,
    // Applying needs an account, a resume and sometimes a test, so it is not a "direct apply" by Google's definition.
    directApply: false,
    experienceRequirements: job.experienceMin > 0
      ? { '@type': 'OccupationalExperienceRequirements', monthsOfExperience: Math.round(job.experienceMin * 12) }
      : 'no requirements'
  };
  if (job.skills?.length) ld.skills = job.skills.join(', ');
  if (job.openings > 0) ld.totalJobOpenings = job.openings;
  // Open until the end of the "Apply by" day in India, not its first minute.
  if (job.deadline) ld.validThrough = `${new Date(job.deadline).toISOString().slice(0, 10)}T23:59:59+05:30`;
  const places = jobPlaces(job);
  if (job.workMode === 'remote') {
    ld.jobLocationType = 'TELECOMMUTE';
    ld.applicantLocationRequirements = { '@type': 'Country', name: 'India' };
  } else if (!places.length) places.push(place()); // an office job with no usable city: the country is required
  if (places.length) ld.jobLocation = places.length === 1 ? places[0] : places;
  const { ctcMin: min, ctcMax: max } = job;
  if (min || max) {
    ld.baseSalary = {
      '@type': 'MonetaryAmount', currency: 'INR',
      value: { '@type': 'QuantitativeValue', unitText: 'YEAR', ...(min && max && min !== max ? { minValue: min, maxValue: max } : { value: max || min }) }
    };
  }
  return ld;
}

module.exports = { isExpired, isOpen, jobPlaces, descriptionHtml, jobPostingLd };
