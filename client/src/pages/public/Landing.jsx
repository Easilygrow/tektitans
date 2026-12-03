import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { qs } from '../../api/client';
import { useAuth } from '../../api/auth';
import SearchBar from '../../components/SearchBar';
import JobCard from '../../components/JobCard';
import { Empty, ErrorBox, Icon, LogoTile, Spinner } from '../../components/ui';

const PATHS = [
  { title: 'Frontend', skills: ['JavaScript', 'React'], text: 'HTML, CSS, JavaScript and React for UI roles.' },
  { title: 'Java Backend', skills: ['Java', 'SQL'], text: 'Core Java, OOP, collections and SQL for backend roles.' },
  { title: 'Data Analyst', skills: ['SQL', 'Aptitude'], text: 'SQL queries, aggregates and quantitative aptitude.' },
  { title: 'QA', skills: ['Aptitude', 'SQL'], text: 'Testing basics, SQL checks and logical reasoning.' }
];

export default function Landing() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi('/meta/home');

  return (
    <>
      <section className="pw-section pw-section--lg">
        <div className="pw-container hero-grid">
          <div className="pw-heading-group">
            <p className="pw-eyebrow">For tech &amp; IT freshers in India</p>
            <h1 className="pw-h1">Practise. Get a verified skill score. Get hired.</h1>
            <p className="pw-lead">Employers here see your verified skill scores, not just your resume. Take free skill tests, see which jobs you qualify for, and apply in one tap.</p>
          </div>
          <SearchBar onSearch={(p) => nav(`/jobs${qs(p)}`)} />
          {data?.popularSkills?.length > 0 && (
            <div className="row">
              <span className="pw-label">Popular:</span>
              <div className="chips">{data.popularSkills.map((s) => <Link key={s} className="chip" to={`/jobs${qs({ skills: s })}`}>{s}</Link>)}</div>
            </div>
          )}
          <div className="pw-actions">
            <Link className="pw-btn pw-btn--primary pw-btn--lg" to={user?.role === 'candidate' ? '/candidate/tests' : '/register'}>Get my skill score free</Link>
            <Link className="pw-btn pw-btn--secondary pw-btn--lg" to="/jobs">Browse jobs</Link>
          </div>
        </div>
      </section>

      {data?.topCompanies?.length > 0 && (
        <section className="pw-section pw-section--sm pw-section--subtle">
          <div className="pw-container stack-4">
            <p className="pw-label">Top hiring companies</p>
            <div className="logo-strip">
              {data.topCompanies.map((c) => (
                <Link key={c.id} className="company-pill" to={`/jobs${qs({ q: c.name })}`}>
                  <LogoTile name={c.name} />{c.name}<span className="pw-label" style={{ fontWeight: 500 }}>{c.jobs} {c.jobs === 1 ? 'job' : 'jobs'}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="pw-section">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group">
            <p className="pw-eyebrow">How it works</p>
            <h2 className="pw-h2">From practice to offer, in four steps</h2>
          </div>
          <div className="steps-grid">
            {[['Learn', 'Pick a learning path that matches the role you want.'], ['Practise', 'Solve topic-wise questions until you feel ready.'], ['Get scored', 'Take a timed test and earn a verified skill score.'], ['Apply', 'See the jobs your scores qualify for and apply in one tap.']].map(([t, d], i) => (
              <div key={t} className="pw-card"><span className="step-num">{i + 1}</span><h3 className="pw-h4">{t}</h3><p className="pw-support">{d}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="pw-section pw-section--subtle">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group">
            <p className="pw-eyebrow">Learning paths</p>
            <h2 className="pw-h2">Choose a path, prove the skills</h2>
          </div>
          <div className="pw-grid pw-grid--3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            {PATHS.map((p) => (
              <article key={p.title} className="pw-card">
                <span className="pw-card__icon"><Icon name="code" size={22} /></span>
                <h3 className="pw-h4">{p.title}</h3>
                <p className="pw-support">{p.text}</p>
                <div className="chips">{p.skills.map((s) => <span key={s} className="tag">{s} test</span>)}</div>
                <Link className="pw-btn pw-btn--secondary pw-btn--block" to={user?.role === 'candidate' ? `/candidate/tests?skill=${p.skills[0]}` : '/practice'}>Start {p.title} path</Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="pw-section">
        <div className="pw-container pw-section-inner">
          <div className="row-between" style={{ alignItems: 'flex-end' }}>
            <div className="pw-heading-group"><p className="pw-eyebrow">Latest jobs</p><h2 className="pw-h2">Fresher roles open now</h2></div>
            <Link className="pw-btn pw-btn--secondary" to="/jobs">See all jobs</Link>
          </div>
          {loading && <Spinner />}
          <ErrorBox error={error} onRetry={reload} />
          {data && !data.latest.length && <Empty title="No live jobs yet" text="New jobs appear here as soon as they are approved." />}
          <div className="pw-grid pw-grid--3">{data?.latest.map((j) => <JobCard key={j._id} job={j} />)}</div>
        </div>
      </section>

      <section className="pw-section pw-section--inverse">
        <div className="pw-container row-between" style={{ gap: 'var(--space-8)' }}>
          <div className="pw-heading-group">
            <p className="pw-eyebrow" style={{ color: '#2dd4bf' }}>For employers</p>
            <h2 className="pw-h2">Shortlist freshers who have already proved their skills</h2>
            <p className="pw-lead">Set a minimum skill score per job, and only candidates who meet it can apply.</p>
          </div>
          <div className="pw-actions">
            <Link className="pw-btn pw-btn--lg" style={{ background: '#2dd4bf', color: '#04211e' }} to="/register?role=employer">Post a job free</Link>
            <Link className="pw-btn pw-btn--lg" style={{ border: '1px solid #6b7484', color: '#f3f4f6' }} to="/employers">How it works</Link>
          </div>
        </div>
      </section>
    </>
  );
}
