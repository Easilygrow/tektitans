import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { useAuth } from '../../api/auth';
import JobCard from '../../components/JobCard';
import { Empty, ErrorBox, Icon, Spinner, Status, Steps, Switch, useToast } from '../../components/ui';
import { date } from '../../utils';

function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

export default function CandidateDashboard() {
  const { data, loading, error, reload, setData } = useApi('/candidate/dashboard');
  const { setUser } = useAuth();
  const toast = useToast();
  if (loading && !data) return <Spinner />;
  if (error) return <div className="pw-container" style={{ padding: 'var(--space-12) 0' }}><ErrorBox error={error} onRetry={reload} /></div>;
  const { user, nudges, applications, recommended, upcomingInterview, counts } = data;

  async function setAlert(k, v) {
    const alerts = { ...user.alerts, [k]: v };
    setData({ ...data, user: { ...user, alerts } });
    try { await api('/candidate/alerts', { method: 'PUT', body: { [k]: v } }); setUser((u) => ({ ...u, alerts })); }
    catch (e) { toast(e.message, 'error'); reload(); }
  }
  const active = applications.filter((a) => a.status !== 'rejected').length;
  const moved = (counts.shortlisted || 0) + (counts.interview || 0) + (counts.offer || 0);

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6">
        <div className="page-head">
          <div>
            <p className="pw-label">{[user.degree, user.graduationYear && `${user.graduationYear} graduate`, user.city].filter(Boolean).join(' · ') || 'Candidate'}</p>
            <h1 className="pw-h2">{greeting()}, {user.name.split(' ')[0]}</h1>
            <p className="pw-support">{applications.length ? `${active} active ${active === 1 ? 'application' : 'applications'}${moved ? `, ${moved} moved forward` : ''}.` : 'Get a verified score, then apply to jobs you qualify for.'}</p>
          </div>
          <div className="pw-actions"><Link className="pw-btn pw-btn--secondary" to="/candidate/tests">Take a skill test</Link><Link className="pw-btn pw-btn--primary" to="/jobs">Find jobs</Link></div>
        </div>

        <div className="two-col">
          <div className="main-col">
            <section className="pw-card" style={{ gap: 'var(--space-6)' }} aria-labelledby="pc-h">
              <div className="row-between" style={{ alignItems: 'baseline' }}>
                <div className="stack-2" style={{ gap: 4 }}><h2 id="pc-h" className="pw-h4">Profile completeness</h2><p className="pw-support">Complete profiles show up in more employer searches.</p></div>
                <span className="tile__value">{user.profileCompleteness}%</span>
              </div>
              <div className="bar" role="progressbar" aria-label="Profile completeness" aria-valuenow={user.profileCompleteness} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${user.profileCompleteness}%` }} /></div>
              {nudges.length > 0 && (
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                  {nudges.map((n) => (
                    <li key={n.key} className="stack-2" style={{ padding: 'var(--space-4)', border: '1px solid var(--line)', borderRadius: 'var(--radius-md)', gap: 'var(--space-3)' }}>
                      <strong style={{ fontSize: 15 }}>{n.title}</strong>
                      <span className="pw-support" style={{ fontSize: 14 }}>{n.text}</span>
                      <Link to={n.to} style={{ fontWeight: 600, fontSize: 15, textDecoration: 'none' }}>{n.cta} →</Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="pw-card" style={{ gap: 'var(--space-6)' }} aria-labelledby="ap-h">
              <div className="card-head"><div className="stack-2" style={{ gap: 4 }}><h2 id="ap-h" className="pw-h4">My applications</h2><p className="pw-support">Applied → Shortlisted → Interview → Offer</p></div><Link className="pw-btn pw-btn--ghost pw-btn--sm" to="/candidate/applications">View all</Link></div>
              {!applications.length ? <Empty title="No applications yet" text="Apply to a job and track its progress here." action={<Link className="pw-btn pw-btn--primary" to="/jobs">Browse jobs</Link>} /> : (
                <div className="table-wrap">
                  <table className="table" style={{ minWidth: 640 }}>
                    <thead><tr><th>Role</th><th>Location</th><th>Applied</th><th>Progress</th><th>Status</th></tr></thead>
                    <tbody>{applications.slice(0, 6).map((a) => (
                      <tr key={a._id}>
                        <td><div className="cell-title"><Link to={`/jobs/${a.job?._id}`} style={{ color: 'var(--ink)', fontWeight: 600, textDecoration: 'none' }}>{a.job?.title || 'Job removed'}</Link><span>{a.job?.company?.name}</span></div></td>
                        <td className="muted">{a.job?.location}</td>
                        <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(a.createdAt)}</td>
                        <td><Steps app={a} /></td>
                        <td><Status value={a.status} /></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              {upcomingInterview && (
                <div className="callout"><Icon name="calendar" /><span><strong>Interview on {new Date(upcomingInterview.interviewAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</strong> for {upcomingInterview.job?.title}.{upcomingInterview.interviewNote ? ` ${upcomingInterview.interviewNote}` : ''}</span></div>
              )}
            </section>

            <section className="stack-4" aria-labelledby="rec-h">
              <div className="card-head"><h2 id="rec-h" className="pw-h4">Recommended for you</h2><Link className="pw-btn pw-btn--ghost pw-btn--sm" to="/jobs?sort=match">See all jobs</Link></div>
              {!recommended.length ? <div className="pw-card"><Empty title="No new jobs to recommend" text="Check back soon." /></div> : (
                <div style={{ display: 'grid', gap: 'var(--space-6)', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
                  {recommended.map((j) => <JobCard key={j._id} job={j} />)}
                </div>
              )}
            </section>
          </div>

          <aside className="side-col">
            <section className="pw-card" style={{ gap: 'var(--space-6)' }} aria-labelledby="sc-h">
              <div className="card-head"><h2 id="sc-h" className="pw-h4">Verified skill scores</h2><Link to="/candidate/tests" style={{ fontWeight: 600, fontSize: 15, textDecoration: 'none' }}>Take a test</Link></div>
              {!user.skillScores.length ? <p className="pw-support">No verified scores yet. Take your first test to unlock jobs that set minimum scores.</p> : (
                <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="stack-4">
                  {user.skillScores.map((s) => (
                    <li key={s.skill} className="stack-2">
                      <div className="row-between"><span className="row" style={{ gap: 'var(--space-2)', fontWeight: 600, fontSize: 15 }}>{s.skill}<span style={{ color: 'var(--accent)', display: 'inline-flex' }}><Icon name="badge" size={16} label="Verified" /></span></span><span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{s.score}<span className="pw-label" style={{ fontWeight: 500 }}> / 100</span></span></div>
                      <div className="bar"><span style={{ width: `${s.score}%` }} /></div>
                      <span className="pw-label" style={{ fontWeight: 500 }}>Verified {date(s.verifiedAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {user.skills.filter((s) => !user.skillScores.some((x) => x.skill.toLowerCase() === s.toLowerCase())).length > 0 && (
                <div className="stack-2"><span className="pw-label">Listed but not verified</span><div className="chips">{user.skills.filter((s) => !user.skillScores.some((x) => x.skill.toLowerCase() === s.toLowerCase())).map((s) => <Link key={s} className="tag" to={`/candidate/tests?skill=${encodeURIComponent(s)}`} style={{ textDecoration: 'none' }}>{s}</Link>)}</div></div>
              )}
            </section>

            <section className="pw-card stack-4" aria-labelledby="cp-h">
              <h2 id="cp-h" className="pw-h4">Continue practising</h2>
              {data.recentAttempts.length ? data.recentAttempts.slice(0, 3).map((a) => (
                <Link key={a._id} to={`/candidate/tests/result/${a._id}`} className="stack-2" style={{ padding: 'var(--space-4)', border: '1px solid var(--line)', borderRadius: 'var(--radius-md)', color: 'var(--ink)', textDecoration: 'none' }}>
                  <div className="row-between"><strong style={{ fontSize: 15 }}>{a.skill} test</strong><span className="pw-label" style={{ fontWeight: 500 }}>{a.score}/100 · {date(a.submittedAt)}</span></div>
                  <div className="bar" style={{ height: 6 }}><span style={{ width: `${a.score}%` }} /></div>
                </Link>
              )) : <p className="pw-support">Your recent tests will show here.</p>}
              <Link className="pw-btn pw-btn--secondary pw-btn--block" to="/candidate/tests">Open practice hub</Link>
            </section>

            <section className="pw-card stack-4" aria-labelledby="al-h">
              <div className="stack-2" style={{ gap: 4 }}><h2 id="al-h" className="pw-h4">Job alerts</h2><p className="pw-support">New jobs matching {user.skills.slice(0, 3).join(', ') || 'your skills'}.</p></div>
              {[['email', 'Email'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS']].map(([k, l]) => (
                <div key={k} className="row-between"><span style={{ fontSize: 15, fontWeight: 500 }}>{l}</span><Switch checked={!!user.alerts?.[k]} onChange={(v) => setAlert(k, v)} ariaLabel={`${l} alerts`} /></div>
              ))}
              <p className="pw-label" style={{ fontWeight: 500 }}>Preferences are saved now; WhatsApp and SMS delivery starts once a messaging provider is connected.</p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
