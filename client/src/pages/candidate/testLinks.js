import { qs } from '../../api/client';

export const LEVEL_LABEL = { easy: 'Beginner', medium: 'Intermediate', hard: 'Advanced' };
export const topicsUrl = (skill) => `/candidate/tests/topics${qs({ skill })}`;
// Opens (or resumes) a test: a job's own test, one topic at one level, or the full subject test.
export const runUrl = (t) => `/candidate/tests/run${qs(t.job ? { job: t.job, applyJob: t.job } : { skill: t.skill, topic: t.topic, level: t.level })}`;
// "Aptitude > Averages (Beginner)", or just "Aptitude" for the full test.
export const testTitle = (t) => (t.topic ? `${t.skill} > ${t.topic} (${LEVEL_LABEL[t.level]})` : t.skill);
