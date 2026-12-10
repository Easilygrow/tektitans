// Simple heuristics for the admin approval queue. Flags, never blocks: an admin decides.
const PATTERNS = [
  /registration\s*fee/i, /security\s*deposit/i, /pay\s*(rs\.?|₹|inr)?\s*\d+/i, /processing\s*fee/i,
  /training\s*fee/i, /whats\s*app\s*(me|on|at)?\s*[+\d]/i, /(\+91[\s-]?)?[6-9]\d{9}/, /earn\s*(rs\.?|₹)?\s*\d+.*(daily|per\s*day)/i,
  /work\s*from\s*home.*(no\s*interview|no\s*skills)/i, /bit\.ly|tinyurl\.com|t\.me\//i
];

function spamCheck(job) {
  const text = [job.title, job.description, job.eligibility, job.hiringProcess].filter(Boolean).join(' ');
  if (PATTERNS.some((p) => p.test(text))) return true;
  if (job.ctcMax && job.ctcMax > 5000000) return true; // > 50 LPA: unusual, worth a review
  return false;
}

module.exports = { spamCheck };
