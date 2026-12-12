import { useState } from 'react';
import { api } from '../api/client';
import { Icon, Modal, Status, useToast } from './ui';
import { date } from '../utils';
import { ResumeDownload } from './ResumeUpload';

// Mirrors the server: a job's selection steps, or a default pipeline.
export const DEFAULT_STEPS = ['Shortlisted', 'Interview', 'Offer'];
export const stepsOf = (job) => (job?.selectionSteps?.length ? job.selectionSteps : DEFAULT_STEPS);
export function statusForStep(step, i, steps) {
  if (/offer|hired|selected|joining/i.test(step) || i === steps.length - 1) return 'offer';
  if (/interview|round|discussion|\bhr\b|technical|assignment|meet/i.test(step)) return 'interview';
  return 'shortlisted';
}
const duration = (from, to) => { const sec = Math.max(0, Math.round((new Date(to) - new Date(from)) / 1000)); return `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`; };
const toLocalInput = (d) => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

// Candidate details plus the job's selection process, where the poster (or super admin) moves the candidate.
// locked: a rejected candidate. Rejection is final, so the steps are read-only.
export default function ApplicantView({ app, job, apiBase, locked = false, onClose, onSaved }) {
  const toast = useToast();
  const steps = stepsOf(job);
  const current = app.status === 'rejected' ? 'rejected' : app.stage || (app.status === 'applied' ? 'applied' : '');
  const [stage, setStage] = useState(current);
  const [at, setAt] = useState(toLocalInput(app.interviewAt));
  const [note, setNote] = useState(app.interviewNote || '');
  const [busy, setBusy] = useState(false);
  const c = app.candidate || {};
  const t = app.jobTest;
  const attempt = t?.attempt && typeof t.attempt === 'object' ? t.attempt : null;
  const cutoff = job.testCutoff ?? 60;
  const hasTest = (job.testBlocks || []).length > 0 && t?.score != null;
  const stepIndex = steps.findIndex((s) => s === stage);
  const isInterview = stepIndex >= 0 && statusForStep(stage, stepIndex, steps) === 'interview';
  const reachedIndex = steps.findIndex((s) => s === current);

  async function save() {
    setBusy(true);
    try {
      const body = { stage };
      if (isInterview) { body.interviewAt = at ? new Date(at).toISOString() : undefined; body.interviewNote = note; }
      await api(`${apiBase}/applications/${app._id}/stage`, { method: 'PATCH', body });
      toast(stage === 'rejected' ? `${c.name} rejected` : stage === 'applied' ? `${c.name} moved back to Applied` : `${c.name} moved to ${stage}`);
      onSaved();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <Modal title={c.name || 'Candidate'} onClose={onClose} wide footer={<>
      <button type="button" className="pw-btn pw-btn--secondary" onClick={onClose}>Close</button>
      {!locked && <button type="button" className="pw-btn pw-btn--primary" disabled={busy || !stage || (stage === current && !isInterview)} onClick={save}>{busy ? 'Saving…' : 'Update status'}</button>}
    </>}>
      <div className="av-head">
        <p className="pw-support">{[c.degree, c.college, c.graduationYear, c.city].filter(Boolean).join(' · ')}</p>
        <Status value={app.status}>{app.stage || app.status}</Status>
      </div>

      <div className="av-grid">
        <div className="av-fact"><span>Test result</span><strong style={{ color: hasTest && t.score < cutoff ? 'var(--danger)' : undefined }}>{hasTest ? `${t.score}%${attempt ? ` · ${attempt.correct}/${attempt.questions?.length || 0}` : ''}` : 'NA'}</strong></div>
        <div className="av-fact"><span>Time taken</span><strong>{hasTest && attempt?.submittedAt ? duration(attempt.startedAt, attempt.submittedAt) : 'NA'}</strong></div>
        <div className="av-fact"><span>Match</span><strong>{app.match ?? '—'}%</strong></div>
        <div className="av-fact"><span>Applied</span><strong>{date(app.createdAt)}</strong></div>
      </div>

      <div className="stack-2" style={{ fontSize: 15 }}>
        <span>Email: <a href={`mailto:${c.email}`}>{c.email}</a></span>
        {c.phone && <span>Phone: <a href={`tel:${c.phone}`}>{c.phone}</a></span>}
        <div className="row" style={{ gap: 'var(--space-3)' }}>
          <ResumeDownload candidate={c} />
          {/^https?:\/\//i.test(c.projectLink || '') && <a className="pw-btn pw-btn--ghost pw-btn--sm" href={c.projectLink} target="_blank" rel="noopener noreferrer"><Icon name="external" size={16} />Project</a>}
        </div>
      </div>
      {(c.projects || []).length > 0 && (
        <section className="stack-2">
          <h3 className="pw-h4" style={{ fontSize: 17 }}>Projects</h3>
          <ul className="proj-list">{c.projects.map((p, i) => (
            <li key={i}>
              <div className="proj-list__head"><strong>{p.title}</strong>{/^https?:\/\//i.test(p.link || '') && <a href={p.link} target="_blank" rel="noopener noreferrer">View project</a>}</div>
              {p.technologies && <span className="proj-list__tech">{p.technologies}</span>}
              {p.description && <p>{p.description}</p>}
            </li>
          ))}</ul>
        </section>
      )}
      {(c.skillScores || []).length > 0 && (
        <div className="chips">{c.skillScores.map((s) => <span key={s.skill} className="tag">{s.skill} · {s.score}</span>)}</div>
      )}

      <section className="stack-4">
        <div className="stack-2">
          <h3 className="pw-h4" style={{ fontSize: 17 }}>Selection process</h3>
          {locked && <p className="pw-support" role="note" style={{ fontSize: 14, color: 'var(--danger)' }}>This candidate has been rejected, so their status can’t be changed.</p>}
          <p className="pw-support" style={{ fontSize: 14 }}>{job.selectionSteps?.length ? 'The steps set when this job was posted. Choose where this candidate is now.' : 'This job has no selection steps, so a standard process is used.'}</p>
        </div>
        <fieldset className="av-steps" role="radiogroup" aria-label="Selection process" disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <label className={`av-step ${stage === 'applied' ? 'is-active' : ''}`}>
            <input type="radio" name="av-stage" checked={stage === 'applied'} onChange={() => setStage('applied')} />
            <span className="av-step__num">0</span><span>Applied</span>
          </label>
          {steps.map((s, i) => (
            <label key={s} className={`av-step ${stage === s ? 'is-active' : ''} ${reachedIndex >= 0 && i < reachedIndex && current !== 'rejected' ? 'is-done' : ''}`}>
              <input type="radio" name="av-stage" checked={stage === s} onChange={() => setStage(s)} />
              <span className="av-step__num">{reachedIndex >= 0 && i < reachedIndex && current !== 'rejected' ? <Icon name="check" size={14} /> : i + 1}</span><span>{s}</span>
            </label>
          ))}
          {(job.rejectStep !== false || current === 'rejected') && (
          <label className={`av-step av-step--reject ${stage === 'rejected' ? 'is-active' : ''}`}>
            <input type="radio" name="av-stage" checked={stage === 'rejected'} onChange={() => setStage('rejected')} />
            <span className="av-step__num"><Icon name="close" size={14} /></span><span>Rejected</span>
          </label>
          )}
        </fieldset>
        {isInterview && (
          <div className="form-grid">
            <div className="field"><label htmlFor="av-at">Interview date and time (optional)</label><input id="av-at" className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></div>
            <div className="field"><label htmlFor="av-note">Note for the candidate</label><input id="av-note" className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Online round, 45 minutes" /></div>
          </div>
        )}
      </section>
    </Modal>
  );
}
