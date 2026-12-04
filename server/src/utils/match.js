// Skill-match: how well a candidate's verified scores meet a job's requirements.
// - Job with minimum scores: average of min(candidate/required, 1) per skill; qualifies only if every minimum is met.
// - Job without minimums: share of the job's skills the candidate holds a verified score in (or lists on profile at half weight).
function norm(s) { return String(s || '').trim().toLowerCase(); }

function computeMatch(job, user) {
  const scores = new Map((user?.skillScores || []).map((s) => [norm(s.skill), s.score]));
  const listed = new Set((user?.skills || []).map(norm));
  const mins = job.minScores || [];
  const breakdown = [];

  if (mins.length) {
    let total = 0; let qualifies = true;
    for (const m of mins) {
      const have = scores.get(norm(m.skill)) ?? null;
      const meets = have !== null && have >= m.score;
      if (!meets) qualifies = false;
      total += have === null ? 0 : Math.min(have / m.score, 1);
      breakdown.push({ skill: m.skill, required: m.score, yours: have, meets });
    }
    return { match: Math.round((total / mins.length) * 100), qualifies, breakdown };
  }

  const skills = job.skills || [];
  if (!skills.length) return { match: 100, qualifies: true, breakdown };
  let total = 0;
  for (const s of skills) {
    const have = scores.get(norm(s)) ?? null;
    const part = have !== null ? Math.max(have / 100, 0.5) : listed.has(norm(s)) ? 0.5 : 0;
    total += part;
    breakdown.push({ skill: s, required: null, yours: have, meets: have !== null || listed.has(norm(s)) });
  }
  const match = Math.round((total / skills.length) * 100);
  return { match, qualifies: match >= 60, breakdown };
}

// Older jobs have no applyMode: their "screening test" setting meant a test before applying.
function applyModeOf(job) {
  return job.applyMode || (job.screening === 'test' && (job.minScores || []).length ? 'test' : 'direct');
}

module.exports = { computeMatch, applyModeOf };
