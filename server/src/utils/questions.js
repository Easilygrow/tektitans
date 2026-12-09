const mongoose = require('mongoose');
const { Subject, Topic, Question, AiQuestion } = require('../models');
const { HttpError } = require('./http');

const LEVELS = ['easy', 'medium', 'hard'];
const TYPES = ['single', 'multiple'];
// Candidate tests can only show single-answer questions for now.
// (null also matches very old questions saved without a type.)
const TESTABLE = { type: { $in: ['single', 'mcq', null] } };
// TekTitans questions (no company): the only ones in candidate skill tests.
const SHARED = { company: null };
// Questions candidate skill tests may use. Questions saved before the option existed count as on.
const IN_SKILL_TEST = { status: 'active', ...TESTABLE, ...SHARED, inSkillTest: { $ne: false } };
// Questions a job poster may use: TekTitans ones plus, for a company, its own.
const questionScope = (user) => (user && user.role === 'employer' && user.company ? { company: { $in: [null, user.company] } } : SHARED);

const keyOf = (s) => String(s).trim().toLowerCase();
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const str = (s, max) => (s === undefined || s === null ? '' : String(s).slice(0, max));

// One-time: older questions only have skill/topic text. Turn those into subjects and topics and link them.
let seeding = null;
async function ensureSubjectsSeeded() {
  if (await Subject.estimatedDocumentCount()) return;
  if (!seeding) {
    seeding = (async () => {
      const pairs = await Question.aggregate([
        { $group: { _id: { skill: '$skill', topic: '$topic' }, levels: { $push: '$difficulty' } } }
      ]);
      const subjects = new Map();
      for (const p of pairs) {
        const name = clean(p._id.skill, 60); if (!name) continue;
        let s = subjects.get(keyOf(name));
        if (!s) {
          s = await Subject.findOneAndUpdate({ key: keyOf(name) }, { $setOnInsert: { name, key: keyOf(name) } }, { upsert: true, new: true });
          subjects.set(keyOf(name), s);
        }
        await Question.updateMany({ skill: p._id.skill }, { subject: s._id, skill: s.name });
        const tname = clean(p._id.topic, 80);
        if (!tname) continue;
        // Severity: the level most of the topic's questions already have.
        const counts = LEVELS.map((l) => p.levels.filter((x) => x === l).length);
        const severity = LEVELS[counts.indexOf(Math.max(...counts))];
        const t = await Topic.findOneAndUpdate({ subject: s._id, key: keyOf(tname) }, { $setOnInsert: { subject: s._id, name: tname, key: keyOf(tname), severity } }, { upsert: true, new: true });
        await Question.updateMany({ skill: p._id.skill, topic: p._id.topic }, { topicRef: t._id, topic: t.name });
      }
    })().finally(() => { seeding = null; });
  }
  await seeding;
}

// Finds the subject and topic a question (or a bulk upload) belongs to; the topic must be under the subject.
async function resolvePlacement(subjectId, topicId) {
  if (!mongoose.isValidObjectId(subjectId)) throw new HttpError(400, 'Choose a subject');
  if (!mongoose.isValidObjectId(topicId)) throw new HttpError(400, 'Choose a topic');
  const subject = await Subject.findById(subjectId);
  if (!subject) throw new HttpError(400, 'Choose a subject');
  const topic = await Topic.findOne({ _id: topicId, subject: subject._id });
  if (!topic) throw new HttpError(400, 'Choose a topic under this subject');
  return { subject, topic };
}

// Builds and checks a question from form fields. `place` comes from resolvePlacement.
function buildQuestion(b, place) {
  const type = TYPES.includes(b.type) ? b.type : b.type === 'mcq' ? 'single' : '';
  if (!type) throw new HttpError(400, 'Choose a question type');
  const difficulty = LEVELS.includes(b.difficulty) ? b.difficulty : place.topic.severity;
  const text = str(b.text, 4000).trim();
  if (!text) throw new HttpError(400, 'Enter the question');
  const marks = b.marks === undefined || b.marks === '' ? 1 : Number(b.marks);
  if (!Number.isInteger(marks) || marks < 1 || marks > 100) throw new HttpError(400, 'Marks must be a whole number from 1 to 100');

  const q = {
    subject: place.subject._id, skill: place.subject.name, topicRef: place.topic._id, topic: place.topic.name,
    type, difficulty, text, marks,
    status: b.status === 'inactive' ? 'inactive' : 'active',
    options: [], correctIndex: undefined, correctIndexes: [], shuffle: b.shuffle !== false && b.shuffle !== 'false'
  };

  q.options = (Array.isArray(b.options) ? b.options : []).map((o) => str(o, 500).trim());
  if (q.options.some((o) => !o)) throw new HttpError(400, 'Fill in every option or remove the empty ones');
  if (q.options.length < 2 || q.options.length > 6) throw new HttpError(400, 'Add 2 to 6 options');
  if (new Set(q.options.map(keyOf)).size !== q.options.length) throw new HttpError(400, 'Two options are the same');
  const inRange = (i) => Number.isInteger(i) && i >= 0 && i < q.options.length;
  if (type === 'single') {
    q.correctIndex = Number(b.correctIndex);
    if (!inRange(q.correctIndex)) throw new HttpError(400, 'Mark the correct option');
  } else {
    q.correctIndexes = [...new Set((Array.isArray(b.correctIndexes) ? b.correctIndexes : []).map(Number))].filter(inRange).sort((x, y) => x - y);
    if (!q.correctIndexes.length) throw new HttpError(400, 'Mark at least one correct option');
  }
  return q;
}

// An attempt's questions, from the question bank or written by AI.
async function findQuestions(ids, fields) {
  const [a, b] = await Promise.all([Question, AiQuestion].map((M) => M.find({ _id: { $in: ids } }).select(fields || '').lean()));
  return [...a, ...b];
}

module.exports = { findQuestions, SHARED, IN_SKILL_TEST, questionScope, LEVELS, TYPES, TESTABLE, keyOf, clean, ensureSubjectsSeeded, resolvePlacement, buildQuestion };
