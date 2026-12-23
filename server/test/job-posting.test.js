// Google Jobs: JobPosting data, the prerendered job page and sitemap.xml. Runs without MongoDB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SITE_URL = 'https://tektitans.in';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
process.env.CLIENT_DIST = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-'));
fs.writeFileSync(path.join(process.env.CLIENT_DIST, 'index.html'), '<html><head><title>x</title></head><body><div id="root"></div></body></html>');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { Job, Company, Application } = require('../src/models');
const { createApp } = require('../src/app');
const { jobPlaces, jobPostingLd } = require('../src/utils/jobPosting');

const chain = (v) => { const c = { select: () => c, lean: () => c, sort: () => c, limit: () => c, populate: () => c, then: (a, b) => Promise.resolve().then(v).then(a, b) }; return c; };
const DAY = 86400000;
let job; let hasLogo; let viewOpts;
beforeEach(() => {
  hasLogo = true; viewOpts = null;
  job = {
    _id: new mongoose.Types.ObjectId(), title: 'Relationship Manager', status: 'approved', employmentType: 'full-time', workMode: 'onsite', location: 'Gurgaon, Haryana',
    description: 'Meet clients & grow accounts.\n- Open accounts\n- Sell <b>loans</b></script>', responsibilities: ['Meet clients'], requirements: ['Good communication'], skills: ['Sales', 'Banking'],
    experienceMin: 1, experienceMax: 3, ctcMin: 300000, ctcMax: 500000, openings: 2, createdAt: new Date('2026-12-01T05:00:00Z'), updatedAt: new Date('2026-12-02T05:00:00Z'),
    company: { _id: new mongoose.Types.ObjectId(), name: 'Sahyog Finance', website: 'https://sahyog.example', city: 'Rewa', state: 'Madhya Pradesh' }
  };
});
Job.findById = () => chain(() => job);
Job.find = () => chain(() => [job]);
Job.countDocuments = async () => 0;
Job.updateOne = async (_q, _u, opts) => { viewOpts = opts; };
Application.countDocuments = async () => 0;
Company.exists = async () => (hasLogo ? { _id: job.company._id } : null);
const app = createApp();
const slug = () => `/jobs/relationship-manager-sahyog-finance-gurgaon-haryana-${job._id}`;
const ldOf = (html) => { const m = /<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s.exec(html); return m && JSON.parse(m[1]); };
const addresses = (location, company) => jobPlaces({ location, company }).map(({ address: a }) => [a.addressLocality, a.addressRegion]);

test('job page HTML carries complete JobPosting data', async () => {
  const r = await request(app).get(slug());
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /noindex/);
  const ld = ldOf(r.text);
  assert.equal(ld['@type'], 'JobPosting');
  assert.equal(ld.title, 'Relationship Manager');
  assert.equal(ld.datePosted, '2026-12-01T05:00:00.000Z');
  assert.deepEqual(ld.jobLocation.address, { '@type': 'PostalAddress', addressLocality: 'Gurugram', addressRegion: 'Haryana', addressCountry: 'IN' });
  assert.deepEqual(ld.baseSalary.value, { '@type': 'QuantitativeValue', unitText: 'YEAR', minValue: 300000, maxValue: 500000 });
  assert.equal(ld.experienceRequirements.monthsOfExperience, 12);
  assert.equal(ld.hiringOrganization.logo, `https://tektitans.in/api/meta/companies/${job.company._id}/logo`);
  assert.equal(ld.validThrough, undefined);
  assert.match(ld.description, /<p>Meet clients &amp; grow accounts\.<\/p><ul><li>Open accounts<\/li><li>Sell &lt;b&gt;loans&lt;\/b&gt;/);
});

test('the API sends the same data to the React page, and a view does not touch updatedAt', async () => {
  const html = ldOf((await request(app).get(slug())).text);
  const r = await request(app).get(`/api/jobs/${job._id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.jobPosting, html);
  assert.deepEqual(viewOpts, { timestamps: false });
});

test('last date: open through that day in India, then out of Google Jobs', async () => {
  job.deadline = new Date(new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10));
  assert.equal(ldOf((await request(app).get(slug())).text).validThrough, `${job.deadline.toISOString().slice(0, 10)}T23:59:59+05:30`);
  job.deadline = new Date(Date.now() - 2 * DAY);
  const r = await request(app).get(slug());
  assert.equal(ldOf(r.text), null);
  assert.match(r.text, /noindex/);
  assert.match(r.text, /no longer accepting applications/);
  const api = await request(app).get(`/api/jobs/${job._id}`);
  assert.equal(api.body.jobPosting, null);
  assert.equal(api.body.job.expired, true);
});

test('closed jobs give a 404 without JobPosting', async () => {
  job.status = 'closed';
  const r = await request(app).get(slug());
  assert.equal(r.status, 404);
  assert.equal(ldOf(r.text), null);
});

test('sitemap lists the job page Google will open, with its last edit', async () => {
  const r = await request(app).get('/sitemap.xml');
  assert.match(r.text, new RegExp(`<loc>https://tektitans\\.in${slug()}</loc><lastmod>2026-12-02T05:00:00\\.000Z</lastmod>`));
});

test('locations: state added, several cities split, ambiguous or unknown towns not guessed', () => {
  assert.deepEqual(addresses('Noida, UP'), [['Noida', 'Uttar Pradesh']]);
  assert.deepEqual(addresses('Delhi, Mumbai / Pune'), [['Delhi', 'Delhi'], ['Mumbai', 'Maharashtra'], ['Pune', 'Maharashtra']]);
  assert.deepEqual(addresses('Bilaspur'), [['Bilaspur', undefined]]);
  assert.deepEqual(addresses('Bilaspur, Chhattisgarh'), [['Bilaspur', 'Chhattisgarh']]);
  assert.deepEqual(addresses('Karnataka'), [[undefined, 'Karnataka']]);
  assert.deepEqual(addresses('Smalltown'), [['Smalltown', undefined]]);
  assert.deepEqual(addresses('Smalltown', { city: 'Smalltown', state: 'Bihar' }), [['Smalltown', 'Bihar']]);
  assert.deepEqual(addresses('Remote'), []);
});

test('remote, fresher and undisclosed salary', () => {
  const ld = jobPostingLd({ ...job, workMode: 'remote', location: 'Remote', experienceMin: 0, experienceMax: 0, ctcMin: undefined, ctcMax: undefined }, 'https://x');
  assert.equal(ld.jobLocationType, 'TELECOMMUTE');
  assert.equal(ld.applicantLocationRequirements.name, 'India');
  assert.equal(ld.jobLocation, undefined);
  assert.equal(ld.experienceRequirements, 'no requirements');
  assert.equal(ld.baseSalary, undefined);
  assert.equal(jobPostingLd({ ...job, location: 'Pan India' }, 'https://x').jobLocation.address.addressCountry, 'IN');
});
