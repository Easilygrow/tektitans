import Seo from '../../components/Seo';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui';
import { BUSINESS } from '../../data/business';

const VALUES = [
  ['badge', 'Skills over resumes', 'A fresher with no big college name but strong Java should get the same chance as anyone else. A verified score makes that visible.'],
  ['shield', 'Fair and honest tests', 'Every test is timed and proctored, so a score means the same thing for every candidate and every employer can trust it.'],
  ['users', 'Built for freshers', 'We focus on people starting their tech careers (0–2 years) and the startups and IT companies hiring them.'],
  ['zap', 'Fast for employers', 'Companies set the minimum scores they need and review a short list of candidates who have already passed.']
];

export default function About() {
  return (
    <>
      <Seo title="About us" desc={`${BUSINESS.brand} helps tech freshers prove their skills with verified tests and helps companies hire them faster. Our story, mission and what we stand for.`} />
      <section className="pw-section pw-section--lg">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group">
            <p className="pw-eyebrow">About us</p>
            <h1 className="pw-h1">Helping freshers get hired for what they can do</h1>
            <p className="pw-lead">Every year lakhs of tech graduates send hundreds of resumes and hear nothing back, while companies spend weeks reading resumes that all look the same. {BUSINESS.brand} fixes both sides with one simple idea: prove the skill first.</p>
          </div>
          <div className="pw-grid pw-grid--2">
            <article className="pw-card">
              <h2 className="pw-h4">Our mission</h2>
              <p className="pw-support">To make skills, not college names or resume keywords, the main way tech freshers in India get their first job.</p>
            </article>
            <article className="pw-card">
              <h2 className="pw-h4">How it works</h2>
              <p className="pw-support">Candidates practise and take timed skill tests in Java, JavaScript, Python, SQL, testing and more. Their best score becomes a verified score. Employers post jobs with the minimum scores they need and shortlist candidates who already meet them.</p>
            </article>
          </div>
        </div>
      </section>
      <section className="pw-section pw-section--subtle">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group pw-heading-group--center"><p className="pw-eyebrow">What we stand for</p><h2 className="pw-h2">Our values</h2></div>
          <div className="pw-grid pw-grid--2">
            {VALUES.map(([icon, t, d]) => <article key={t} className="pw-card"><span className="pw-card__icon"><Icon name={icon} size={22} /></span><h3 className="pw-h4">{t}</h3><p className="pw-support">{d}</p></article>)}
          </div>
        </div>
      </section>
      <section className="pw-section">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group pw-heading-group--center">
            <h2 className="pw-h2">Start today</h2>
            <p className="pw-lead">Candidates can take their first test free. Companies can post a job free.</p>
            <div className="pw-actions" style={{ justifyContent: 'center' }}>
              <Link className="pw-btn pw-btn--primary pw-btn--lg" to="/register">Take a free test</Link>
              <Link className="pw-btn pw-btn--secondary pw-btn--lg" to="/employers">Hire freshers</Link>
              <Link className="pw-btn pw-btn--secondary pw-btn--lg" to="/contact">Contact us</Link>
            </div>
            <p className="pw-support">{BUSINESS.brand} is operated by {BUSINESS.legalName}{BUSINESS.address ? `, ${BUSINESS.address}` : ''}.</p>
          </div>
        </div>
      </section>
    </>
  );
}
