import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { Empty, ErrorBox, Spinner, Status } from '../../components/ui';
import { date } from '../../utils';

export default function EmployerDashboard() {
  const { data, loading, error, reload } = useApi('/employer/dashboard');
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const { company, jobs, totals, recent } = data;
  const live = jobs.filter((j) => j.status === 'approved').length;
  const pending = jobs.filter((j) => j.status === 'pending').length;

  return (
    <>
      <div className="page-head">
        <div><p className="pw-label">{company.name}</p><h1 className="pw-h2">Hiring dashboard</h1></div>
        <Link className="pw-btn pw-btn--primary" to="/employer/jobs/new">Post a job</Link>
      </div>
      {company.verification !== 'verified' && (
        <div className={`callout ${company.verification === 'rejected' ? 'callout--danger' : 'callout--muted'}`}>
          <span>Company verification: <Status value={company.verification} />{company.verification === 'pending' ? ' — add your GSTIN and website on the company profile to speed this up.' : ` — ${company.verificationNote || 'update your company details and we will review again.'}`} <Link to="/employer/company">Open company profile</Link></span>
        </div>
      )}
      <div className="tiles">
        <div className="tile"><span className="pw-label">Live jobs</span><span className="tile__value">{live}</span><span className="pw-label" style={{ fontWeight: 500 }}>{pending} awaiting approval</span></div>
        {['applied', 'shortlisted', 'interview', 'offer'].map((s) => <div key={s} className="tile"><span className="pw-label" style={{ textTransform: 'capitalize' }}>{s}</span><span className="tile__value">{totals[s]}</span></div>)}
      </div>
      <section className="pw-card stack-4">
        <div className="card-head"><h2 className="pw-h4">Your jobs</h2><Link className="pw-btn pw-btn--ghost pw-btn--sm" to="/employer/jobs">Manage jobs</Link></div>
        {!jobs.length ? <Empty title="No jobs yet" text="Post your first job. It goes live right away." action={<Link className="pw-btn pw-btn--primary" to="/employer/jobs/new">Post a job</Link>} /> : (
          <div className="table-wrap"><table className="table" style={{ minWidth: 680 }}>
            <thead><tr><th>Job</th><th>Status</th><th>Applied</th><th>Shortlisted</th><th>Interview</th><th>Offer</th><th /></tr></thead>
            <tbody>{jobs.slice(0, 8).map((j) => (
              <tr key={j._id}>
                <td><div className="cell-title"><strong>{j.title}</strong><span>{j.location} · posted {date(j.createdAt)}</span></div></td>
                <td><Status value={j.status} /></td>
                {['applied', 'shortlisted', 'interview', 'offer'].map((s) => <td key={s} style={{ fontVariantNumeric: 'tabular-nums' }}>{j.counts[s]}</td>)}
                <td><Link to={`/employer/jobs/${j._id}/applicants`}>Applicants</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      <section className="pw-card stack-4">
        <h2 className="pw-h4">Latest applicants</h2>
        {!recent.length ? <p className="pw-support">New applicants appear here.</p> : (
          <div className="table-wrap"><table className="table" style={{ minWidth: 560 }}>
            <thead><tr><th>Candidate</th><th>Job</th><th>Verified scores</th><th>Status</th></tr></thead>
            <tbody>{recent.map((a) => (
              <tr key={a._id}>
                <td><div className="cell-title"><strong>{a.candidate?.name}</strong><span>{a.candidate?.city}</span></div></td>
                <td><Link to={`/employer/jobs/${a.job?._id}/applicants`}>{a.job?.title}</Link></td>
                <td className="muted">{(a.candidate?.skillScores || []).map((s) => `${s.skill} ${s.score}`).join(' · ') || '—'}</td>
                <td><Status value={a.status} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
