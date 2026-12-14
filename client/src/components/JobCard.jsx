import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { CompanyLogo, Icon, LogoTile, MatchMeter, useToast } from './ui';
import { ago, ctcRange, expRange, jobPath, modeLabel } from '../utils';
import { api } from '../api/client';
import { useAuth } from '../api/auth';
import { useApply } from './useApply';

export default function JobCard({ job, onChange, variant }) {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [saved, setSaved] = useState(!!job.saved);
  const [applied, setApplied] = useState(!!job.applied);
  const isCandidate = user?.role === 'candidate';
  const needsScore = job.minScores?.length > 0;

  async function toggleSave() {
    if (!user) return nav('/login', { state: { from: `/jobs/${job._id}` } });
    try { const r = await api(`/jobs/${job._id}/save`, { method: 'POST' }); setSaved(r.saved); toast(r.saved ? 'Job saved' : 'Removed from saved'); onChange?.(); }
    catch (e) { toast(e.message, 'error'); }
  }

  // Apply follows the job's method: direct, test first, or the company website.
  const { apply, busy: applying, dialog } = useApply(job, { onApplied: () => { setApplied(true); onChange?.(); } });
  const external = job.applyMode === 'external';

  const canApply = !user || isCandidate;
  const actions = (
    <>
      {job.applyMode === 'test' && !applied && canApply && <span className="job-apply-note"><Icon name="badge" size={14} />Skill test before applying</span>}
      <div className={`job-actions ${canApply ? '' : 'job-actions--single'}`}>
        <Link className="pw-btn pw-btn--secondary pw-btn--sm job-actions__secondary" to={jobPath(job)}>View details</Link>
        {canApply && (applied
          ? <button type="button" className="pw-btn pw-btn--sm job-actions__applied" disabled><Icon name="check" size={16} />Applied</button>
          : <button type="button" className="pw-btn pw-btn--primary pw-btn--sm" onClick={apply} disabled={applying}
              title={external ? 'Opens the company website in a new tab' : undefined}>
              {applying ? 'Applying…' : external ? <>Apply on site<Icon name="external" size={15} /></> : 'Apply'}
            </button>)}
      </div>
      {dialog}
    </>
  );

  const saveBtn = user?.role !== 'employer' && user?.role !== 'superadmin' && (
    <button className="icon-btn" aria-pressed={saved} aria-label={saved ? `Unsave ${job.title}` : `Save ${job.title}`} onClick={toggleSave}><Icon name="bookmark" size={18} /></button>
  );

  // Smallest card (home page): logo, title, company, one meta line, actions.
  if (variant === 'mini') {
    return (
      <article className="jm">
        <div className="jm__top">
          <CompanyLogo className="jc__logo jm__logo" name={job.company?.name} jobId={job._id} />
          <div className="jm__head">
            <h3><Link to={jobPath(job)}>{job.title}</Link></h3>
            <span>{job.company?.name}{job.plan === 'featured' && <span className="jc-featured"><Icon name="star" size={12} />Featured</span>}</span>
          </div>
          {saveBtn}
        </div>
        <p className="jm__meta"><Icon name="mapPin" size={13} />{job.location}<span aria-hidden="true">•</span>{expRange(job)}<span aria-hidden="true">•</span>{ctcRange(job)}</p>
        {actions}
      </article>
    );
  }

  // Smaller card for dashboard lists: one meta line with icons and an outlined action.
  if (variant === 'compact') {
    return (
      <article className="jc">
        <div className="jc__top">
          <CompanyLogo className="jc__logo" name={job.company?.name} jobId={job._id} />
          <div className="jc__co"><strong>{job.company?.name}</strong><span>{ago(job.createdAt)}</span></div>
          {saveBtn}
        </div>
        <h3 className="jc__title"><Link to={jobPath(job)}>{job.title}</Link>{job.plan === 'featured' && <span className="jc-featured"><Icon name="star" size={12} />Featured</span>}</h3>
        <ul className="jc__meta">
          <li><Icon name="mapPin" size={15} />{job.location} · {modeLabel[job.workMode]}</li>
          <li><Icon name="briefcase" size={15} />{expRange(job)}</li>
          <li><Icon name="rupee" size={15} />{ctcRange(job)}</li>
        </ul>
        {job.skills?.length > 0 && <div className="jc__tags">{job.skills.slice(0, 3).map((s) => <span key={s} className="pill">{s}</span>)}</div>}
        {isCandidate && <MatchMeter match={job.match} qualifies={job.qualifies} />}
        {actions}
      </article>
    );
  }

  return (
    <article className="pw-card job-card">
      <div className="job-card__top">
        <div className="row" style={{ flexWrap: 'nowrap', minWidth: 0 }}>
          <LogoTile name={job.company?.name} jobId={job._id} />
          <div className="stack-2" style={{ gap: 2, minWidth: 0 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>{job.company?.name}</span>
            <span className="pw-label" style={{ fontWeight: 500 }}>{ago(job.createdAt)}</span>
          </div>
        </div>
        {saveBtn}
      </div>
      <div className="stack-2" style={{ gap: 'var(--space-1)' }}>
        <h3 className="pw-h4" style={{ fontSize: 20 }}><Link to={jobPath(job)}>{job.title}</Link>{job.plan === 'featured' && <span className="jc-featured"><Icon name="star" size={12} />Featured</span>}</h3>
        <p className="pw-support">{job.location} · {modeLabel[job.workMode]} · {expRange(job)}</p>
        <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>{ctcRange(job)}</p>
      </div>
      <div className="chips">
        {(job.skills || []).slice(0, 4).map((s) => <span key={s} className="tag">{s}</span>)}
        {needsScore && !isCandidate && <span className="pw-badge">Min score: {job.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}</span>}
      </div>
      {isCandidate && <div className="divider-top"><MatchMeter match={job.match} qualifies={job.qualifies} /></div>}
      {actions}
    </article>
  );
}
