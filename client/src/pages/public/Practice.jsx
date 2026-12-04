import Seo from '../../components/Seo';
import { Link, Navigate } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import { Icon, Spinner } from '../../components/ui';

export default function Practice() {
  const { user } = useAuth();
  const { data, loading } = useApi('/meta/skills');
  if (user?.role === 'candidate') return <Navigate to="/candidate/tests" replace />;
  return (
    <section className="pw-section">
      <Seo title="Free skill tests for tech freshers" desc="Take free, timed skill tests in Java, JavaScript, Python, SQL and more. Earn a verified score that employers trust when shortlisting freshers." />
      <div className="pw-container pw-section-inner">
        <div className="pw-heading-group">
          <p className="pw-eyebrow">Practice &amp; mock tests</p>
          <h1 className="pw-h2">Earn a verified skill score employers trust</h1>
          <p className="pw-lead">Each test is 10 timed questions picked at random from our question bank. Your best score becomes your verified score, shown on your profile and used to match you with jobs.</p>
          <div className="pw-actions"><Link className="pw-btn pw-btn--primary pw-btn--lg" to="/register">Create a free account to start</Link></div>
        </div>
        {loading ? <Spinner /> : (
          <div className="pw-grid pw-grid--3">
            {(data?.testSkills || []).map((s) => (
              <article key={s} className="pw-card">
                <span className="pw-card__icon"><Icon name="badge" size={22} /></span>
                <h2 className="pw-h4">{s}</h2>
                <p className="pw-support">10 questions · 10 minutes · tab switches are recorded</p>
                <Link className="pw-btn pw-btn--secondary pw-btn--block" to="/login" state={{ from: `/candidate/tests?skill=${s}` }}>Take {s} test</Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
