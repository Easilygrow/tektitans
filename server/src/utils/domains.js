// Candidate domains (work areas) and the skills each one brings to the candidate's skill tests.
// The list lives in content/domains.json so the app and the server read the same names.
const path = require('path');
const { keyOf } = require('./questions');

const DOMAINS = require(path.resolve(__dirname, '../../../content/domains.json'));
const findDomain = (name) => DOMAINS.find((d) => keyOf(d.name) === keyOf(name)) || null;

// The candidate's own test subjects: profile skills first, then the domain's skills. One entry per name, ignoring case.
function personalSkills(user) {
  const out = new Map();
  for (const s of user.skills || []) if (String(s).trim() && !out.has(keyOf(s))) out.set(keyOf(s), { name: String(s).trim(), source: 'skill' });
  const d = user.domain && findDomain(user.domain);
  for (const s of d ? d.skills : []) if (!out.has(keyOf(s))) out.set(keyOf(s), { name: s, source: 'domain' });
  return [...out.values()];
}

module.exports = { DOMAINS, findDomain, personalSkills };
