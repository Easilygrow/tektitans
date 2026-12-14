// Related jobs for the job detail page: live jobs that share skills, title words or the city with a job.
// relatedQuery() finds candidates in the database; rankRelated() scores and orders them (pure, unit tested).
const { escapeRegex } = require('./http');

const STOP = new Set(['and', 'for', 'the', 'with', 'job', 'jobs', 'role', 'senior', 'junior', 'sr', 'jr', 'intern', 'fresher', 'trainee', 'lead', 'executive', 'associate']);
const lower = (s) => String(s || '').trim().toLowerCase();
// "Java Developer (Spring Boot)" -> ['java', 'developer', 'spring', 'boot']
const titleWords = (t) => [...new Set(lower(t).split(/[^a-z0-9+#.]+/).map((w) => w.replace(/\.+$/, '')).filter((w) => w.length > 2 && !STOP.has(w)))];
// "Noida, UP" -> 'noida'; the first part names the city.
const cityOf = (l) => lower(String(l || '').split(/[,/|]/)[0]);

// A Mongo filter (to AND with the live-job filter) for jobs that could be related to `job`.
function relatedQuery(job) {
  const or = [];
  const skills = (job.skills || []).filter(Boolean);
  if (skills.length) or.push({ skills: { $in: skills.map((s) => new RegExp(`^${escapeRegex(String(s).trim())}$`, 'i')) } });
  const words = titleWords(job.title);
  if (words.length) or.push({ title: { $in: words.map((w) => new RegExp(`\\b${escapeRegex(w)}`, 'i')) } });
  const city = cityOf(job.location);
  if (city) or.push({ location: new RegExp(`^\\s*${escapeRegex(city)}\\b`, 'i') });
  return or.length ? { _id: { $ne: job._id }, $or: or } : null;
}

// Each shared skill 3, each shared title word 2, same city 1.
function scoreRelated(job, other) {
  const skills = new Set((job.skills || []).map(lower));
  const words = new Set(titleWords(job.title));
  const city = cityOf(job.location);
  const sharedSkills = (other.skills || []).filter((s) => skills.has(lower(s))).length;
  const sharedWords = titleWords(other.title).filter((w) => words.has(w)).length;
  const sameCity = city && cityOf(other.location) === city ? 1 : 0;
  return sharedSkills * 3 + sharedWords * 2 + sameCity;
}

// Featured jobs (company on the 1 year plan) get a boost of 4, so they usually come first; ties go to the newest job.
const FEATURED_BOOST = 4;
function rankRelated(job, others, limit = 6) {
  return others
    .filter((o) => String(o._id) !== String(job._id))
    .map((o) => ({ o, score: scoreRelated(job, o), at: new Date(o.createdAt || 0).getTime() }))
    .filter((x) => x.score > 0)
    .map((x) => ({ ...x, rank: x.score + (x.o.plan === 'featured' ? FEATURED_BOOST : 0) }))
    .sort((a, b) => b.rank - a.rank || b.at - a.at)
    .slice(0, limit)
    .map((x) => x.o);
}

module.exports = { relatedQuery, rankRelated, scoreRelated, titleWords };
