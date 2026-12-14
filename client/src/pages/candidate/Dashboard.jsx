import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { useAuth } from '../../api/auth';
import JobCard from '../../components/JobCard';
import { ErrorBox, Icon, Spinner, Status, Steps, Switch, useToast } from '../../components/ui';
import { date, jobPath } from '../../utils';
import { testTitle } from './testLinks';

function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening'; }

const NUDGE_ICON = { project: 'link', resume: 'file', test: 'badge', verify: 'shield', phone: 'user', address: 'mapPin', experience: 'briefcase' };
const ALERTS = [['email', 'Email', 'mail'], ['whatsapp', 'WhatsApp', 'message'], ['sms', 'SMS', 'sms']];

/* ---------- decorative illustrations (hidden from screen readers) ---------- */
function HeroArt() {
  return (
    <svg className="db-art db-hero__art" viewBox="0 0 320 170" aria-hidden="true">
      <circle className="t1" cx="230" cy="96" r="78" />
      <circle className="t2" cx="120" cy="150" r="58" />
      <circle className="t2" cx="300" cy="40" r="16" />
      <circle className="t3" cx="150" cy="40" r="9" />
      <circle className="t3" cx="176" cy="22" r="5" />
      {/* person */}
      <rect className="body" x="200" y="78" width="66" height="66" rx="26" />
      <circle className="skin" cx="232" cy="56" r="20" />
      <path className="hair" d="M212 52c0-14 10-22 22-22 11 0 20 7 20 17-6-4-14-5-22-2-8 3-14 5-20 7z" />
      {/* laptop + desk */}
      <path className="dark" d="M168 104h58l-10 40h-58z" />
      <circle className="t2" cx="190" cy="124" r="4" />
      <rect className="dark" x="120" y="144" width="190" height="6" rx="3" />
      {/* plant */}
      <path className="leaf" d="M290 118c-14-8-16-24-10-32 10 6 12 20 10 32zM292 118c4-16 16-22 26-20-2 12-12 20-26 20z" />
      <path className="body" d="M280 118h22l-3 26h-16z" />
    </svg>
  );
}
function ClipboardArt() {
  return (
    <svg className="db-art db-test__art" viewBox="0 0 120 120" aria-hidden="true">
      <circle className="t1" cx="64" cy="62" r="54" />
      <rect className="paper" x="32" y="24" width="56" height="74" rx="8" />
      <rect className="body" x="48" y="17" width="24" height="12" rx="4" />
      <path className="tick" d="M41 46l4 4 7-8M41 64l4 4 7-8M41 82l4 4 7-8" />
      <path className="line" d="M58 46h20M58 64h20M58 82h14" />
      <path className="dark" d="M98 40l8 8-26 26-11 3 3-11z" />
    </svg>
  );
}
function EmptyArt() {
  return (
    <svg className="db-art db-empty__art" viewBox="0 0 140 100" aria-hidden="true">
      <circle className="t2" cx="20" cy="30" r="5" /><circle className="t2" cx="122" cy="52" r="6" /><circle className="t3" cx="110" cy="18" r="4" />
      <path className="t1" d="M30 30h28l8 9h44a6 6 0 0 1 6 6v38a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6V36a6 6 0 0 1 6-6z" />
      <path className="body" d="M24 48h92v35a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6z" />
      <circle className="paper ring" cx="92" cy="66" r="15" />
      <path className="ring" d="M103 77l12 12" />
    </svg>
  );
}

function CardHead({ icon, id, title, sub, action }) {
  return (
    <div className="db-head">
      <span className="db-head__icon"><Icon name={icon} size={20} /></span>
      <div className="db-head__text"><h2 id={id}>{title}</h2>{sub && <p>{sub}</p>}</div>
      {action}
    </div>
  );
}
const MoreLink = ({ to, children }) => <Link className="db-more" to={to}>{children}<Icon name="arrowRight" size={16} /></Link>;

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
  const unverified = user.skills.filter((s) => !user.skillScores.some((x) => x.skill.toLowerCase() === s.toLowerCase()));
  const subtitle = applications.length
    ? `${active} active ${active === 1 ? 'application' : 'applications'}${moved ? `, ${moved} moved forward` : ''}. Keep going!`
    : 'Let’s keep going! Complete your profile and explore new opportunities.';

  return (
    <div className="db-page">
      <div className="pw-container db-wrap">
        {/* ---------- hero ---------- */}
        <section className="db-hero" aria-labelledby="db-hi">
          <div className="db-hero__text">
            <h1 id="db-hi">{greeting()}, {user.name}! <span aria-hidden="true">👋</span></h1>
            <p>{subtitle}</p>
          </div>
          <HeroArt />
        </section>

        <div className="db-grid">
          <div className="db-main">
            {/* ---------- profile completeness ---------- */}
            <section className="db-card" aria-labelledby="pc-h">
              <div className="db-pc">
                <span className="db-pc__avatar">{user.avatar ? <img src={user.avatar} alt="" /> : <Icon name="user" size={30} />}</span>
                <div className="db-pc__body">
                  <h2 id="pc-h">Profile Completeness</h2>
                  <p>Complete your profile to get more interview &amp; job opportunities.</p>
                  <div className="db-bar" role="progressbar" aria-label="Profile completeness" aria-valuenow={user.profileCompleteness} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${user.profileCompleteness}%` }} /></div>
                </div>
                <strong className="db-pc__value">{user.profileCompleteness}%</strong>
              </div>
              {nudges.length > 0 ? (
                <ul className="db-nudges">
                  {nudges.map((n) => (
                    <li key={n.key} className="db-nudge">
                      <span className="db-nudge__icon"><Icon name={NUDGE_ICON[n.key] || 'check'} size={20} /></span>
                      <div className="db-nudge__text"><strong>{n.title}</strong><span>{n.text}</span></div>
                      <MoreLink to={n.to}>{n.cta}</MoreLink>
                    </li>
                  ))}
                </ul>
              ) : <MoreLink to="/candidate/profile">Review my profile</MoreLink>}
            </section>

            {/* ---------- applications ---------- */}
            <section className="db-card" aria-labelledby="ap-h">
              <CardHead icon="briefcase" id="ap-h" title="My Applications" sub={applications.length ? 'Applied → Shortlisted → Interview → Offer' : null} action={<MoreLink to="/candidate/applications">View All</MoreLink>} />
              {!applications.length ? (
                <div className="db-empty">
                  <EmptyArt />
                  <strong>No applications yet!</strong>
                  <span>Apply to a job and track your progress here.</span>
                  <Link className="pw-btn pw-btn--primary" to="/jobs">Browse Jobs<Icon name="arrowRight" size={18} /></Link>
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table" style={{ minWidth: 640 }}>
                    <thead><tr><th>Role</th><th>Location</th><th>Applied</th><th>Progress</th><th>Status</th></tr></thead>
                    <tbody>{applications.slice(0, 6).map((a) => (
                      <tr key={a._id}>
                        <td><div className="cell-title"><Link to={jobPath(a.job)} style={{ color: 'var(--ink)', fontWeight: 600, textDecoration: 'none' }}>{a.job?.title || 'Job removed'}</Link><span>{a.job?.company?.name}</span></div></td>
                        <td className="muted">{a.job?.location}</td>
                        <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(a.createdAt)}</td>
                        <td><Steps app={a} /></td>
                        <td><Status value={a.status}>{a.status !== 'rejected' && a.stage ? a.stage : a.status}</Status></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              {upcomingInterview && (
                <div className="callout"><Icon name="calendar" /><span><strong>Interview on {new Date(upcomingInterview.interviewAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</strong> for {upcomingInterview.job?.title}.{upcomingInterview.interviewNote ? ` ${upcomingInterview.interviewNote}` : ''}</span></div>
              )}
            </section>

            {/* ---------- recommended ---------- */}
            <section className="db-card" aria-labelledby="rec-h">
              <CardHead icon="star" id="rec-h" title="Recommended for you" action={<MoreLink to="/jobs?sort=match">See all jobs</MoreLink>} />
              {!recommended.length
                ? <div className="db-empty"><strong>No new jobs to recommend</strong><span>Check back soon, or add more skills to your profile.</span></div>
                : <div className="db-jobs">{recommended.map((j) => <JobCard key={j._id} job={j} variant="compact" />)}</div>}
            </section>

            {/* ---------- saved jobs ---------- */}
            <section className="db-card" aria-labelledby="sv-h">
              <CardHead icon="bookmark" id="sv-h" title="Saved Jobs" sub={data.savedCount ? `${data.savedCount} ${data.savedCount === 1 ? 'job' : 'jobs'} saved` : null} action={<MoreLink to="/candidate/saved">View All</MoreLink>} />
              {!data.savedJobs?.length
                ? <div className="db-empty"><strong>No saved jobs yet</strong><span>Tap the bookmark on any job to save it for later.</span></div>
                : <div className="db-jobs">{data.savedJobs.map((j) => <JobCard key={j._id} job={j} variant="compact" onChange={reload} />)}</div>}
            </section>
          </div>

          <aside className="db-side">
            {/* ---------- skill test + verified scores ---------- */}
            <section className="db-card db-test" aria-labelledby="sc-h">
              <div className="db-test__top">
                <div className="stack-4">
                  <h2 id="sc-h" className="db-title"><Icon name="zap" size={22} />Take a Skill Test</h2>
                  <p className="db-muted">Showcase your skills and boost your chances.</p>
                  <div><Link className="pw-btn pw-btn--primary pw-btn--sm" to="/candidate/tests">Find Tests<Icon name="arrowRight" size={16} /></Link></div>
                </div>
                <ClipboardArt />
              </div>
              {user.skillScores.length > 0 && (
                <ul className="db-scores">
                  {user.skillScores.map((s) => (
                    <li key={s.skill}>
                      <div className="row-between"><span className="db-scores__skill">{s.skill}<Icon name="badge" size={15} label="Verified" /></span><span className="db-scores__val">{s.score}<small> / 100</small></span></div>
                      <div className="bar"><span style={{ width: `${s.score}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
              {unverified.length > 0 && (
                <div className="stack-2"><span className="pw-label">Listed but not verified</span><div className="chips">{unverified.map((s) => <Link key={s} className="tag" to={`/candidate/tests?skill=${encodeURIComponent(s)}`} style={{ textDecoration: 'none' }}>{s}</Link>)}</div></div>
              )}
            </section>

            {/* ---------- practice ---------- */}
            <section className="db-card" aria-labelledby="cpr-h">
              <h2 id="cpr-h" className="db-title"><Icon name="play" size={20} />Continue Practising</h2>
              {data.recentAttempts.length ? data.recentAttempts.slice(0, 3).map((a) => (
                <Link key={a._id} to={`/candidate/tests/result/${a._id}`} className="db-attempt">
                  <div className="row-between"><strong>{a.topic ? testTitle(a) : `${a.skill} test`}</strong><span>{a.score}/100 · {date(a.submittedAt)}</span></div>
                  <div className="bar" style={{ height: 6 }}><span style={{ width: `${a.score}%` }} /></div>
                </Link>
              )) : <p className="db-muted">Your recent tests will show here.</p>}
              <Link className="pw-btn pw-btn--secondary pw-btn--block db-outline" to="/candidate/tests"><Icon name="play" size={18} />Open Practice Hub</Link>
            </section>

            {/* ---------- alerts ---------- */}
            <section className="db-card" aria-labelledby="al-h">
              <div className="stack-2">
                <h2 id="al-h" className="db-title"><Icon name="bell" size={20} />Job Alerts</h2>
                <p className="db-muted">New jobs matching {user.skills.slice(0, 3).join(', ') || 'your skills'}.</p>
              </div>
              <ul className="db-alerts">
                {ALERTS.map(([k, l, icon]) => (
                  <li key={k}><span className="db-alerts__label"><Icon name={icon} size={20} />{l}</span><Switch checked={!!user.alerts?.[k]} onChange={(v) => setAlert(k, v)} ariaLabel={`${l} alerts`} /></li>
                ))}
              </ul>
              <div className="callout db-note"><Icon name="info" size={18} /><span>Your privacy is our priority. Preferences are saved now; WhatsApp and SMS delivery starts once a messaging provider is connected.</span></div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
