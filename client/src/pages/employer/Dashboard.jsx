import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import { canOpen } from '../../components/Layouts';
import { Empty, ErrorBox, Icon, Spinner, Status } from '../../components/ui';
import { date } from '../../utils';

const JOBS_SHOWN = 5;
const STAGES = ['applied', 'shortlisted', 'interview', 'offer'];
// A short, stable post id from the job's database id, e.g. "Post Id: 3F9A2C".
const postId = (id) => String(id).slice(-6).toUpperCase();
const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

const Wave = () => (
  <svg className="ad-wave" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60C40 58 70 50 105 38S165 12 200 4V60Z" /></svg>
);

function Kpi({ value, label, icon, color, week, to }) {
  const body = (
    <>
      <span className="cd-kpi__icon"><Icon name={icon} size={26} /></span>
      <span className="cd-kpi__text"><span className="cd-kpi__value">{value}</span><span className="cd-kpi__label">{label}</span></span>
      <span className="cd-kpi__week" title={`${week} in the last 7 days`}><Icon name="arrowUp" size={13} strokeWidth={2.5} />{week}</span>
      <Wave />
    </>
  );
  return to
    ? <Link className="cd-kpi" style={{ '--c': color }} to={to}>{body}</Link>
    : <div className="cd-kpi" style={{ '--c': color }}>{body}</div>;
}

// The ⋮ menu on a job row.
function JobMenu({ job, canEdit }) {
  // Placed against the window: the table scrolls sideways and would cut the list off.
  const [open, setOpen] = useState(null); // { top, right } while open
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(null); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(null); };
    const close = () => setOpen(null);
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);
  return (
    <div className="cd-menu" ref={ref}>
      <button type="button" className="icon-btn" aria-label={`More actions for ${job.title}`} aria-expanded={!!open} onClick={(e) => {
        if (open) { setOpen(null); return; }
        const b = e.currentTarget.getBoundingClientRect();
        const up = b.bottom + 140 > window.innerHeight; // not enough room below: open upwards
        setOpen(up ? { bottom: window.innerHeight - b.top + 4, right: window.innerWidth - b.right } : { top: b.bottom + 4, right: window.innerWidth - b.right });
      }}><Icon name="moreV" size={20} /></button>
      {open && (
        <div className="cd-menu__list" role="menu" style={open}>
          <Link role="menuitem" to={`/employer/jobs/${job._id}/applicants`}><Icon name="users" size={16} />Applicants</Link>
          {canEdit && <Link role="menuitem" to={`/employer/jobs/${job._id}/edit`}><Icon name="edit" size={16} />Edit job</Link>}
          {job.status === 'approved' && <Link role="menuitem" to={`/jobs/${job._id}`}><Icon name="eye" size={16} />View job post</Link>}
        </div>
      )}
    </div>
  );
}

export default function EmployerDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi('/employer/dashboard');
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const { company, jobs, totals, recent } = data;
  const week = data.week || {};
  const can = (key) => canOpen(user, { key });
  const live = jobs.filter((j) => j.status === 'approved').length;
  const actions = [
    ['post', '/employer/jobs/new', 'Post a New Job', 'plus', true],
    ['candidates', '/employer/candidates', 'Search Candidates', 'search'],
    ['users', '/employer/users', 'Manage Users', 'users']
  ].filter(([key]) => can(key));

  return (
    <div className="ad">
      <div className="page-head">
        <div><p className="pw-label">{company.name}</p><h1 className="pw-h2">Hiring dashboard</h1></div>
      </div>
      {company.verification !== 'verified' && (
        <div className={`callout ${company.verification === 'rejected' ? 'callout--danger' : 'callout--muted'}`}>
          <span>Company verification: <Status value={company.verification} />{company.verification === 'pending' ? ' — add your GSTIN and website on the company profile to speed this up.' : ` — ${company.verificationNote || 'update your company details and we will review again.'}`} <Link to="/employer/company">Open company profile</Link></span>
        </div>
      )}

      <div className="cd-kpis">
        <Kpi value={live} label="Active Jobs" icon="briefcase" color="#14b8a6" week={week.activeJobs || 0} to="/employer/jobs" />
        <Kpi value={data.candidates ?? totals.applied} label="Applied Candidates" icon="users" color="#3b82f6" week={week.candidates || 0} />
        <Kpi value={totals.shortlisted} label="Shortlisted" icon="checkCircle" color="#8b5cf6" week={week.shortlisted || 0} />
        <Kpi value={totals.offer} label="Hired" icon="user" color="#f59e0b" week={week.offer || 0} />
      </div>

      <section className="pw-card cd-card">
        <div className="row-between">
          <h2 className="ad-card-title"><Icon name="briefcase" size={24} style={{ color: 'var(--accent)' }} />Your Jobs</h2>
          {jobs.length > 0 && <Link className="cd-link" to="/employer/jobs">View All<Icon name="arrowRight" size={16} /></Link>}
        </div>
        {!jobs.length ? <Empty title="No jobs yet" text="Post your first job. It goes live right away." action={can('post') && <Link className="pw-btn pw-btn--primary" to="/employer/jobs/new">Post a job</Link>} /> : (
          <div className="table-wrap"><table className="table cd-table" style={{ minWidth: 820 }}>
            <thead><tr><th>Job Title</th><th>Status</th><th>Applied</th><th>Shortlisted</th><th>Interview</th><th>Offer</th><th>Manage Jobs</th></tr></thead>
            <tbody>{jobs.slice(0, JOBS_SHOWN).map((j) => (
              <tr key={j._id}>
                <td><div className="cell-title"><strong>{j.title}</strong><span>Post Id: {postId(j._id)} · Created on: {date(j.createdAt)}</span></div></td>
                <td><Status value={j.status} /></td>
                {STAGES.map((s) => <td key={s} style={{ fontVariantNumeric: 'tabular-nums' }}>{j.counts[s]}</td>)}
                <td><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)' }}>
                  <Link className="cd-btn-soft" to={`/employer/jobs/${j._id}/applicants`}>Applications<Icon name="external" size={15} /></Link>
                  <JobMenu job={j} canEdit={can('jobs')} />
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <div className="cd-bottom">
        <section className="pw-card cd-card">
          <div className="row-between">
            <h2 className="ad-card-title"><Icon name="users" size={24} style={{ color: 'var(--accent)' }} />Recent Applicants</h2>
            {recent.length > 0 && <Link className="cd-link" to="/employer/jobs">View All<Icon name="arrowRight" size={16} /></Link>}
          </div>
          {!recent.length ? <p className="pw-support">New applicants appear here.</p> : (
            <div className="table-wrap"><table className="table cd-table" style={{ minWidth: 620 }}>
              <thead><tr><th>Candidate Name</th><th>Job Title</th><th>Applied On</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>{recent.map((a) => (
                <tr key={a._id}>
                  <td><div className="user-cell"><span className="avatar cd-avatar" aria-hidden="true">{initials(a.candidate?.name)}</span><strong style={{ fontWeight: 600 }}>{a.candidate?.name || 'Candidate'}</strong></div></td>
                  <td style={{ fontWeight: 600 }}>{a.job?.title || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{date(a.createdAt)}</td>
                  <td><Status value={a.status} /></td>
                  <td>{a.job?._id ? <Link className="cd-btn-outline" to={`/employer/jobs/${a.job._id}/applicants`}>View</Link> : '—'}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>

        {actions.length > 0 && (
          <aside className="pw-card cd-card cd-actions">
            <h2 className="ad-card-title"><Icon name="zap" size={24} style={{ color: 'var(--accent)' }} />Quick Actions</h2>
            {actions.map(([key, to, label, icon, primary]) => (
              <Link key={key} to={to} className={`pw-btn ${primary ? 'pw-btn--primary' : 'pw-btn--secondary'} pw-btn--block`}><Icon name={icon} size={18} />{label}</Link>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}
