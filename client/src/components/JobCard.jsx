import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { Icon, LogoTile, MatchMeter, useToast } from './ui';
import { ago, ctcRange, expRange, modeLabel } from '../utils';
import { api } from '../api/client';
import { useAuth } from '../api/auth';

export default function JobCard({ job, onChange }) {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [saved, setSaved] = useState(!!job.saved);
  const isCandidate = user?.role === 'candidate';
  const needsScore = job.minScores?.length > 0;

  async function toggleSave() {
    if (!user) return nav('/login', { state: { from: `/jobs/${job._id}` } });
    try { const r = await api(`/jobs/${job._id}/save`, { method: 'POST' }); setSaved(r.saved); toast(r.saved ? 'Job saved' : 'Removed from saved'); onChange?.(); }
    catch (e) { toast(e.message, 'error'); }
  }

  const primary = !isCandidate || job.qualifies !== false
    ? { to: `/jobs/${job._id}`, label: isCandidate ? 'Quick apply' : 'View job', cls: 'pw-btn--primary' }
    : { to: `/candidate/tests?skill=${encodeURIComponent((job.matchBreakdown?.find((b) => !b.meets) || job.minScores?.[0] || {}).skill || '')}`, label: 'Take skill test', cls: 'pw-btn--secondary' };

  return (
    <article className="pw-card job-card">
      <div className="job-card__top">
        <div className="row" style={{ flexWrap: 'nowrap', minWidth: 0 }}>
          <LogoTile name={job.company?.name} />
          <div className="stack-2" style={{ gap: 2, minWidth: 0 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>{job.company?.name}</span>
            <span className="pw-label" style={{ fontWeight: 500 }}>{ago(job.createdAt)}</span>
          </div>
        </div>
        {user?.role !== 'employer' && user?.role !== 'superadmin' && (
          <button className="icon-btn" aria-pressed={saved} aria-label={saved ? `Unsave ${job.title}` : `Save ${job.title}`} onClick={toggleSave}><Icon name="bookmark" size={18} /></button>
        )}
      </div>
      <div className="stack-2" style={{ gap: 'var(--space-1)' }}>
        <h3 className="pw-h4" style={{ fontSize: 20 }}><Link to={`/jobs/${job._id}`}>{job.title}</Link></h3>
        <p className="pw-support">{job.location} · {modeLabel[job.workMode]} · {expRange(job)}</p>
        <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>{ctcRange(job)}</p>
      </div>
      <div className="chips">
        {(job.skills || []).slice(0, 4).map((s) => <span key={s} className="tag">{s}</span>)}
        {needsScore && !isCandidate && <span className="pw-badge">Min score: {job.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}</span>}
      </div>
      {isCandidate && <div className="divider-top"><MatchMeter match={job.match} qualifies={job.qualifies} /></div>}
      <Link className={`pw-btn ${primary.cls} pw-btn--block`} to={primary.to}>{primary.label}</Link>
    </article>
  );
}
