export const lpa = (n) => (n || n === 0 ? `₹${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)} LPA` : '');
export const ctcRange = (j) => (j.ctcMin || j.ctcMax ? (j.ctcMin && j.ctcMax && j.ctcMin !== j.ctcMax ? `${lpa(j.ctcMin).replace(' LPA', '')}–${lpa(j.ctcMax)}` : lpa(j.ctcMax || j.ctcMin)) : 'CTC not disclosed');
export const expRange = (j) => (j.experienceMax === 0 ? 'Fresher' : `${j.experienceMin ?? 0}–${j.experienceMax ?? 2} yrs`);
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
