import Seo from '../../components/Seo';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui';
import { BUSINESS } from '../../data/business';
import { PageBanner, CtaBanner } from '../../components/SiteBanner';

const VALUES = [
  ['badge', 'Skills over resumes', 'Someone with no big college name or brand on their resume but strong skills should get the same chance as anyone else. A verified score makes that visible.'],
  ['shield', 'Fair and honest tests', 'Every test is timed and proctored, so a score means the same thing for every candidate and every employer can trust it.'],
  ['users', 'For every career stage', 'Freshers looking for their first job and experienced professionals looking for their next one, and the companies hiring them.'],
  ['zap', 'Fast for employers', 'Companies set the minimum scores they need and review a short list of candidates who have already passed.']
];

export default function About() {
  return (
    <>
      <Seo title="About us" desc={`${BUSINESS.brand} helps freshers and experienced professionals prove their skills with verified tests and helps companies hire them faster. Our story, mission and what we stand for.`} />
      <PageBanner eyebrow="About us" title="Helping people get hired for what they can do" icon="users"
        nodes={[['book', 'Learn'], ['badge', 'Get scored'], ['briefcase', 'Get hired']]}
        lead={`Every year lakhs of job seekers send hundreds of resumes and hear nothing back, while companies spend weeks reading resumes that all look the same. ${BUSINESS.brand} fixes both sides with one simple idea: prove the skill first.`} />
      <section className="pw-section">
        <div className="pw-container pw-section-inner">
          <div className="pw-grid pw-grid--2">
            <article className="pw-card">
              <h2 className="pw-h4">Our mission</h2>
              <p className="pw-support">To make skills, not college names or resume keywords, the main way people in India get hired, whether it is their first job or their next one.</p>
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
      <CtaBanner title="Start today, free." text="Candidates can take their first test free. Companies can post a job free."
        primary={{ to: '/register', label: 'Take a free test' }} secondary={{ to: '/employers', label: 'Hire talent' }} />
      <p className="pw-support site-operator">{BUSINESS.brand} is operated by {BUSINESS.legalName}{BUSINESS.address ? `, ${BUSINESS.address}` : ''}. Questions? <Link to="/contact">Contact us</Link>.</p>
    </>
  );
}
