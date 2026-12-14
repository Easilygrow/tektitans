export const lpa = (n) => (n || n === 0 ? `₹${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)} LPA` : '');
export const ctcRange = (j) => (j.ctcMin || j.ctcMax ? (j.ctcMin && j.ctcMax && j.ctcMin !== j.ctcMax ? `${lpa(j.ctcMin).replace(' LPA', '')}–${lpa(j.ctcMax)}` : lpa(j.ctcMax || j.ctcMin)) : 'CTC not disclosed');
export const expRange = (j) => (j.experienceMax === 0 ? 'Fresher' : `${j.experienceMin ?? 0}–${j.experienceMax ?? 2} yrs`);
// Joining time: the form takes a number of days. Saved as "15 days" (0: "Immediate"); older jobs may hold any text.
export const joiningText = (v) => { const t = String(v ?? '').trim(); return /^\d+$/.test(t) ? (Number(t) === 0 ? 'Immediate' : `${Number(t)} ${Number(t) === 1 ? 'day' : 'days'}`) : t; };
// The number of days in a saved joining text, for the form ('' when there is none).
export const joiningDays = (v) => { const t = String(v ?? '').trim(); if (/^immediate(ly)?$/i.test(t)) return '0'; const m = t.match(/^(?:within\s+)?(\d+)(?:\s*days?)?$/i); return m ? m[1] : ''; };
export const modeLabel = { onsite: 'On-site', hybrid: 'Hybrid', remote: 'Remote' };
export const date = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
export function ago(d) {
  if (!d) return '';
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 3600) return 'Posted just now';
  if (s < 86400) return `Posted ${Math.floor(s / 3600)}h ago`;
  const days = Math.floor(s / 86400);
  return days === 1 ? 'Posted yesterday' : `Posted ${days} days ago`;
}
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
export const STAGES = ['applied', 'shortlisted', 'interview', 'offer'];
export function stageReached(app) {
  if (app.status !== 'rejected') return STAGES.indexOf(app.status) + 1;
  const last = [...(app.history || [])].reverse().find((h) => h.status !== 'rejected');
  return last ? STAGES.indexOf(last.status) + 1 : 1;
}

// Shrinks a picked image to fit 256×256 and returns a JPEG data URL (keeps the user record small).
export function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 256 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not an image we can read')); };
    img.src = url;
  });
}

// Plans: ₹ price and a readable duration ("30 days", "6 months", "1 year").
export const rupees = (n) => (n ? `₹${Number(n).toLocaleString('en-IN')}` : 'Free');
export function planLength(days) {
  if (!days) return '';
  if (days % 365 === 0) return days === 365 ? '1 year' : `${days / 365} years`;
  if (days >= 175 && days <= 186) return '6 months';
  if (days > 31 && days < 365) { const m = Math.round(days / 30.4); return m === 1 ? '1 month' : `${m} months`; }
  return `${days} days`;
}

// Selection process steps a job poster can tick (in this order). Rejection is always available, so it is not a step.
export const SELECTION_STEPS = [
  'Resume Shortlisting', 'Online Assessment', 'Aptitude Test', 'Technical Test', 'Coding Round', 'Assignment / Take-Home Task',
  'Telephonic Interview', 'Technical Interview', 'Managerial Interview', 'HR Interview', 'Final Interview',
  'Reference Check', 'Document Verification', 'Salary Discussion', 'Offer Rollout'
];
export const DEFAULT_SELECTION = ['Resume Shortlisting', 'Technical Interview', 'HR Interview', 'Offer Rollout'];

// Same rule as the server: which overall status a step counts as.
function statusForStep(step, i, steps) {
  if (/offer|hired|selected|joining/i.test(step) || i === steps.length - 1) return 'offer';
  if (/interview|round|discussion|hr|technical|assignment|meet/i.test(step)) return 'interview';
  return 'shortlisted';
}

// The candidate's progress through a job's own steps: { labels: ['Applied', ...steps], n: steps reached, rejected }.
// Jobs without chosen steps keep the standard Applied → Shortlisted → Interview → Offer track.
export function stepTrack(app, job) {
  const steps = job?.selectionSteps?.length ? job.selectionSteps : null;
  const rejected = app.status === 'rejected';
  if (!steps) return { labels: STAGES, n: stageReached(app), rejected };
  const at = (stage, status) => {
    if (stage) { const i = steps.findIndex((s) => s.toLowerCase() === String(stage).toLowerCase()); if (i >= 0) return i + 2; }
    if (!status || status === 'applied' || status === 'rejected') return 1;
    const i = steps.findIndex((s, k) => statusForStep(s, k, steps) === status);
    return i >= 0 ? i + 2 : 1;
  };
  let n = at(app.stage, app.status);
  if (rejected) {
    const last = [...(app.history || [])].reverse().find((h) => h.status !== 'rejected');
    n = last ? at(last.stage, last.status) : 1;
  }
  return { labels: ['Applied', ...steps], n, rejected };
}

// Keyword-rich job URLs: "/jobs/react-developer-acme-noida-6b13cc84bfe74919800dba2d".
// server/src/utils/seo.js builds the same path (sitemap, 301s from id-only links); keep the two in step.
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export function jobPath(job) {
  const id = String(job?._id ?? job ?? '');
  if (!job?.title) return `/jobs/${id}`;
  const slug = slugify([job.title, job.company?.name, job.location].filter(Boolean).join(' ')).slice(0, 80).replace(/-+$/, '');
  return `/jobs/${slug ? `${slug}-` : ''}${id}`;
}
// The job id at the end of a /jobs/:id param (old id-only links work too).
export const idFromParam = (param) => (String(param || '').match(/[a-f0-9]{24}$/i) || [String(param || '')])[0];

// Calendar days in India time (Asia/Kolkata), so "days left" matches the dates people see: a plan that started on
// 10 Dec and ends on 10 Mar has used 2 days and has 88 left on 12 Dec, whatever the time of day.
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
export function istDayNumber(d) {
  const [y, m, day] = IST_DAY.format(new Date(d)).split('-').map(Number);
  return Date.UTC(y, m - 1, day) / 86400000;
}
export const calendarDaysBetween = (from, to) => istDayNumber(to) - istDayNumber(from);

// The job has its own test: AI-written (newer jobs) or picked from the question bank (older jobs).
export const hasJobTest = (job) => !!(job && ((job.aiTest && (job.aiTest.key || job.aiTest.skills?.length)) || (job.testBlocks || []).length));
