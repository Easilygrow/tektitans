import Seo from '../../components/Seo';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui';

const POINTS = [
  ['badge', 'Verified skill scores', 'Every candidate score comes from a timed, proctored test on the platform, not self-reported skills.'],
  ['shield', 'Minimum score per job', 'Set Java 70, SQL 60 and see at a glance which applicants meet every minimum.'],
  ['users', 'Applicant tracking built in', 'Move candidates through Applied → Shortlisted → Interview → Offer, in bulk, and export to CSV.'],
  ['search', 'Search pre-assessed talent', 'Find candidates by skill, score and city before you even post a job.']
];

export default function Employers() {
  return (
    <>
      <Seo title="Hire pre-assessed tech freshers" desc="Post fresher tech jobs and shortlist candidates who have already proved their skills in verified tests. Faster, fairer hiring for startups and IT companies." />
      <section className="pw-section pw-section--lg">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group">
            <p className="pw-eyebrow">For employers</p>
            <h1 className="pw-h1">Hire freshers on proven skills, not just resumes</h1>
            <p className="pw-lead">Post a job, set the minimum skill scores you need, and review a shortlist of candidates who have already passed.</p>
            <div className="pw-actions"><Link className="pw-btn pw-btn--primary pw-btn--lg" to="/register?role=employer">Post a job free</Link><Link className="pw-btn pw-btn--secondary pw-btn--lg" to="/login">Employer login</Link></div>
          </div>
          <div className="pw-grid pw-grid--2">
            {POINTS.map(([icon, t, d]) => <article key={t} className="pw-card"><span className="pw-card__icon"><Icon name={icon} size={22} /></span><h2 className="pw-h4">{t}</h2><p className="pw-support">{d}</p></article>)}
          </div>
        </div>
      </section>
      <section className="pw-section pw-section--subtle">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group pw-heading-group--center"><p className="pw-eyebrow">Plans</p><h2 className="pw-h2">Start free, upgrade for reach</h2></div>
          <div className="pw-grid pw-grid--3 pw-pricing-grid" id="pricing" style={{ scrollMarginTop: 96 }}>
            {[['Basic', 'Free', 'Standard listing for 30 days', false], ['Standard', '[Price]', 'Higher placement in search', false], ['Featured', '[Price]', 'Top of search and home page', true]].map(([n, price, d, feat]) => (
              <article key={n} className={`pw-card pw-plan ${feat ? 'pw-plan--featured' : ''}`}>
                <div className="pw-plan__head"><div className="pw-plan__title-row"><h3 className="pw-h4">{n}</h3>{feat && <span className="pw-badge">Most visible</span>}</div><p className="pw-support">{d}</p></div>
                <div className="pw-plan__price"><span className="pw-price">{price}</span>{price !== 'Free' && <span className="pw-support">per job</span>}</div>
                <ul className="pw-plan__features">{['Minimum skill score screening', 'Applicant tracking & CSV export', feat ? 'Featured badge on job card' : 'Email support'].map((f) => <li key={f}><Icon name="check" />{f}</li>)}</ul>
                <div className="pw-plan__cta"><Link className={`pw-btn ${feat ? 'pw-btn--primary' : 'pw-btn--secondary'} pw-btn--block`} to="/register?role=employer">Choose {n}</Link></div>
              </article>
            ))}
          </div>
          <p className="pw-support" style={{ textAlign: 'center' }}>Online payment for paid plans is planned for the next phase; plans are recorded on each job today.</p>
        </div>
      </section>
    </>
  );
}
