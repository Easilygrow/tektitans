const { Skill, Question } = require('../models');

// Starting list, used once when no skill has been verified yet.
const STARTER_SKILLS = ['Java', 'Python', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'C++', 'Selenium', 'TestNG', 'API Testing', 'Manual Testing', 'HTML', 'CSS', 'Spring Boot', 'AWS', 'Git', 'Linux'];

const skillKey = (name) => String(name).trim().toLowerCase();
const cleanSkill = (name) => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);

// Adds skills, skipping ones that already exist (any letter case). Returns how many were added.
async function addSkills(names, addedBy) {
  const seen = new Set();
  const docs = names.map(cleanSkill).filter(Boolean)
    .filter((n) => { const k = skillKey(n); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((name) => ({ name, key: skillKey(name), addedBy }));
  const existing = new Set(await Skill.distinct('key', { key: { $in: docs.map((d) => d.key) } }));
  const fresh = docs.filter((d) => !existing.has(d.key));
  if (!fresh.length) return 0;
  try {
    return (await Skill.insertMany(fresh, { ordered: false })).length;
  } catch (e) {
    // Two requests adding the same skill at once: the unique key keeps one, which is fine.
    if (e.code === 11000 || e.writeErrors) return e.insertedDocs?.length ?? 0;
    throw e;
  }
}

// On first use, verify the starter list plus every skill that has a test in the question bank.
async function ensureSkillsSeeded() {
  if (await Skill.estimatedDocumentCount()) return;
  await addSkills([...STARTER_SKILLS, ...await Question.distinct('skill', { status: 'active' })]);
}

async function verifiedSkillNames() {
  await ensureSkillsSeeded();
  return (await Skill.find().select('name').lean()).map((s) => s.name).sort((a, b) => a.localeCompare(b));
}

module.exports = { addSkills, cleanSkill, skillKey, ensureSkillsSeeded, verifiedSkillNames };
