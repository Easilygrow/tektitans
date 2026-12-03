import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { useAuth } from '../../api/auth';
import { ErrorBox, Icon, LogoTile, MatchMeter, Spinner, Status, useToast } from '../../components/ui';
import { STAGES, ago, ctcRange, date, expRange, modeLabel, stageReached } from '../../utils';

export default function JobDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useApi(`/jobs/${id}`);
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Spinner />;
  if (error) return <div className="pw-container" style={{ padding: 'var(--space-12) 0' }}><ErrorBox error={error} /><p style={{ marginTop: 16 }}><Link to="/jobs">Back to jobs</Link></p></div>;
  const job = data.job;
  const isCandidate = user?.role === 'candidate';
  const app = job.application;
  const blocked = isCandidate && job.screening !== 'none' && job.minScores?.length > 0 && !job.qualifies;
  const firstGap = job.matchBreakdown?.find((b) => !b.meets);

  async function apply() {
    if (!user) return nav('/login', { state: { from: `/jobs/${id}` } });
    setBusy(true);
    try { await api(`/jobs/${id}/apply`, { method: 'POST' }); toast('Application sent'); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  async function save() {
    if (!user) return nav('/login', { state: { from: `/jobs/${id}` } });
    try { const r = await api(`/jobs/${id}/save`, { method: 'POST' }); toast(r.saved ? 'Job saved' : 'Removed from saved'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  return (
    <section className="pw-section" style={{ paddingTop: 'var(--space-8)' }}>
      <div className="pw-container stack-6">
        <Link to="/jobs" className="row" style={{ textDecoration: 'none', fontWeight: 600, fontSize: 15, gap: 'var(--space-2)' }}><Icon name="arrowLeft" size={18} />All jobs</Link>
        {job.status !== 'approved' && <div className="callout callout--muted">This job is <Status value={job.status} /> and is not visible to candidates.</div>}

        <div className="pw-card" style={{ gap: 'var(--space-6)' }}>
          <div className="row-between" style={{ alignItems: 'flex-start' }}>
            <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <LogoTile name={job.company?.name} />
              <div className="stack-2">
                <h1 className="pw-h3">{job.title}</h1>
                <p className="pw-support">{job.company?.name}{job.company?.verification === 'verified' && <> · <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Verified employer</span></>} · {ago(job.createdAt)}</p>
                <div className="chips">
                  <span className="tag">{job.location}</span><span className="tag">{modeLabel[job.workMode]}</span><span className="tag">{expRange(job)}</span>
                  <span className="tag">{ctcRange(job)}</span><span className="tag">{job.openings} {job.openings === 1 ? 'opening' : 'openings'}</span>
                  {job.deadline && <span className="tag">Apply by {date(job.deadline)}</span>}
                </div>
              </div>
            </div>
            {(!user || isCandidate) && (
              <div className="pw-actions">
                <button className="pw-btn pw-btn--secondary" onClick={save} aria-pressed={job.saved}><Icon name="bookmark" size={18} />{job.saved ? 'Saved' : 'Save'}</button>
                {app ? <span className="pw-btn pw-btn--secondary" aria-disabled="true" style={{ cursor: 'default' }}><Icon name="check" size={18} />Applied</span>
                  : blocked ? <Link className="pw-btn pw-btn--primary" to={`/candidate/tests?skill=${encodeURIComponent(firstGap?.skill || '')}`}>Take {firstGap?.skill} test to apply</Link>
                    : <button className="pw-btn pw-btn--primary" onClick={apply} disabled={busy}>{busy ? 'Applying…' : 'Apply with one tap'}</button>}
              </div>
            )}
          </div>

          {app && (
            <div className="stack-4 divider-top">
              <div className="row-between"><strong>Your application</strong><Status value={app.status} /></div>
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 'var(--space-2)' }}>
                {STAGES.map((s, i) => {
                  const reached = i < stageReached(app);
                  const rej = app.status === 'rejected' && i === stageReached(app) - 1;
                  return (
                    <li key={s} className="stack-2">
                      <span style={{ height: 6, borderRadius: 3, background: rej ? 'var(--danger)' : reached ? 'var(--accent)' : 'var(--line)' }} />
                      <span style={{ fontSize: 14, fontWeight: 600, textTransform: 'capitalize', color: reached ? 'var(--ink)' : 'var(--ink-subtle)' }}>{s}</span>
                    </li>
                  );
                })}
              </ol>
              {app.status === 'interview' && app.interviewAt && <div className="callout"><Icon name="calendar" />Interview on {new Date(app.interviewAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{app.interviewNote ? ` · ${app.interviewNote}` : ''}</div>}
            </div>
          )}
        </div>

        <div className="two-col">
          <div className="main-col">
            <div className="pw-card stack-6">
              <div className="stack-2"><h2 className="pw-h4">About the role</h2><p className="prose">{job.description}</p></div>
              <div className="stack-2"><h2 className="pw-h4">Skills</h2><div className="chips">{job.skills.map((s) => <span key={s} className="tag">{s}</span>)}</div></div>
              {job.eligibility && <div className="stack-2"><h2 className="pw-h4">Eligibility</h2><p className="prose">{job.eligibility}</p></div>}
              {job.hiringProcess && <div className="stack-2"><h2 className="pw-h4">Hiring process</h2><p className="prose">{job.hiringProcess}</p></div>}
            </div>
          </div>
          <aside className="side-col">
            <div className="pw-card stack-4">
              <h2 className="pw-h4">Your skill match</h2>
              {!user && <><p className="pw-support">Log in to see how your verified scores match this job.</p><Link className="pw-btn pw-btn--secondary pw-btn--block" to="/login" state={{ from: `/jobs/${id}` }}>Log in</Link></>}
              {isCandidate && <>
                <MatchMeter match={job.match} qualifies={job.qualifies} />
                <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="stack-2">
                  {(job.matchBreakdown || []).map((b) => (
                    <li key={b.skill} className="row-between" style={{ fontSize: 15, padding: 'var(--space-2) 0', borderBottom: '1px solid var(--line)' }}>
                      <span style={{ fontWeight: 600 }}>{b.skill}</span>
                      <span className="pw-support">{b.required ? `needs ${b.required} · ` : ''}you {b.yours ?? '—'}</span>
                      <Status value={b.meets ? 'approved' : 'rejected'}>{b.meets ? (b.required ? 'Meets' : 'Listed') : b.required ? 'Below' : 'Missing'}</Status>
                    </li>
                  ))}
                </ul>
                {!job.qualifies && firstGap && <Link className="pw-btn pw-btn--primary pw-btn--block" to={`/candidate/tests?skill=${encodeURIComponent(firstGap.skill)}`}>Take the {firstGap.skill} screening test</Link>}
              </>}
              {user && !isCandidate && <p className="pw-support">Minimum scores: {job.minScores?.length ? job.minScores.map((m) => `${m.skill} ${m.score}`).join(', ') : 'none set'}.</p>}
            </div>
            <div className="pw-card stack-4">
              <div className="row" style={{ flexWrap: 'nowrap' }}><LogoTile name={job.company?.name} /><div className="stack-2" style={{ gap: 2 }}><strong>{job.company?.name}</strong><span className="pw-label" style={{ fontWeight: 500 }}>{[job.company?.industry, job.company?.size && `${job.company.size} people`, job.company?.city].filter(Boolean).join(' · ')}</span></div></div>
              {job.company?.about && <p className="pw-support">{job.company.about}</p>}
              {job.company?.website && <a href={job.company.website} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, fontSize: 15 }}>Visit website</a>}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
