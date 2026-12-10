import Seo from '../../components/Seo';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon } from '../../components/ui';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import { planLength, rupees } from '../../utils';
import ContactForm from '../../components/ContactForm';
import { WhyGrid, CompareTable, WHY_COMPANY } from '../../components/WhyUs';
import { BUSINESS, FOUNDING_OFFER } from '../../data/business';

const PROBLEMS = [
  ['file', 'Hundreds of look-alike resumes', 'Every fresher resume lists the same skills. Reading them all takes days and still tells you little.'],
  ['alert', 'Skills nobody has checked', '“Java, SQL, React” on a resume is self-reported. You find out the truth only in the interview.'],
  ['clock', 'Interviews that go nowhere', 'Your team spends hours interviewing candidates who could have been filtered out by a 20-minute test.']
];

const STEPS = [
  ['briefcase', 'Post a job and set minimum scores', 'Describe the role and choose the skills that matter, for example Java 70 and SQL 60. Add your own questions if you like.'],
  ['badge', 'Candidates take the job test', 'Applicants take a timed, proctored test. Tab switches are recorded and every score is verified.'],
  ['users', 'Shortlist, interview, hire', 'See who meets every minimum at a glance, move them through Applied → Shortlisted → Interview → Offer and export to CSV.']
];

const FEATURES = [
  ['badge', 'Verified skill scores', 'Every candidate score comes from a timed, proctored test on the platform, not self-reported skills.'],
  ['shield', 'Minimum score per job', 'Set Java 70, SQL 60 and see at a glance which applicants meet every minimum.'],
  ['users', 'Applicant tracking built in', 'Move candidates through Applied → Shortlisted → Interview → Offer, in bulk, and export to CSV.'],
  ['search', 'Search pre-assessed talent', 'Find candidates by skill, score and city before you even post a job.'],
  ['list', 'Your own question bank', 'Create subjects, topics and questions for your company and use them in your job tests.'],
  ['building', 'Hire as a team', 'Invite HR and hiring managers to your company account and choose what each person can do.']
];

export const COMPANY_FAQ = [
  ['How much does TekTitans cost?', 'You can start with a free trial and post your first job free. After that, plans start at ₹499 for 6 months for the whole company. There are no per-candidate or per-resume charges.'],
  ['How are candidate scores verified?', 'Candidates take timed tests on TekTitans with questions drawn from a large bank. Tab switches and similar signals are recorded and shown to you, and a score only counts if the test was finished on the platform.'],
  ['Can we use our own test questions?', 'Yes. Add your own subjects, topics and questions in the question bank and pick them for a job test, together with our ready-made questions.'],
  ['What kind of candidates are on TekTitans?', 'Tech freshers and early-career candidates (0–2 years) across India, in development, testing, data and related roles.'],
  ['How quickly do jobs go live?', 'Most jobs go live as soon as you post them. Posts that look like they ask candidates for money are held for a quick review first.'],
  ['Do we need to sign a contract?', 'No. Plans run for a fixed period and do not renew automatically. You can stop at any time.']
];

const FAQ_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: COMPANY_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
};

const Section = ({ eyebrow, title, lead, subtle, id, children }) => (
  <section className={`pw-section ${subtle ? 'pw-section--subtle' : ''}`} id={id} style={id ? { scrollMarginTop: 80 } : undefined}>
    <div className="pw-container pw-section-inner">
      <div className="pw-heading-group pw-heading-group--center">
        {eyebrow && <p className="pw-eyebrow">{eyebrow}</p>}
        <h2 className="pw-h2">{title}</h2>
        {lead && <p className="pw-lead">{lead}</p>}
      </div>
      {children}
    </div>
  </section>
);

export default function Employers() {
  const plans = useApi('/subscription/plans');
  const { user } = useAuth();
  const { hash } = useLocation();
  // Footer links like /employers#pricing: scroll once the section is on the page (plans load later).
  useEffect(() => {
    if (!hash) return;
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 150);
    return () => clearTimeout(t);
  }, [hash, plans.data]);
  const postTo = user?.role === 'employer' ? '/employer/jobs/new' : '/register?role=employer';
  return (
    <>
      <Seo title="Hire pre-assessed tech freshers" desc="Post fresher tech jobs and shortlist candidates who have already proved their skills in verified tests. Free to start. Faster, fairer hiring for startups and IT companies in India." jsonLd={FAQ_LD} />

      <section className="pw-section pw-section--lg">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group">
            <p className="pw-eyebrow">For companies</p>
            <h1 className="pw-h1">Hire tech freshers on proven skills, not just resumes</h1>
            <p className="pw-lead">Post a job, set the minimum skill scores you need, and review a shortlist of candidates who have already passed a verified test.</p>
            <div className="pw-actions">
              <Link className="pw-btn pw-btn--primary pw-btn--lg" to={postTo}>Post a job free</Link>
              <a className="pw-btn pw-btn--secondary pw-btn--lg" href="#demo">Book a free demo</a>
            </div>
            <ul className="emp-trust">
              <li><Icon name="check" size={16} /> Free to start</li>
              <li><Icon name="check" size={16} /> No payment details needed</li>
              <li><Icon name="check" size={16} /> Set up in 5 minutes</li>
            </ul>
          </div>
        </div>
      </section>

      {FOUNDING_OFFER && (
        <section className="pw-container">
          <div className="emp-offer">
            <span className="emp-offer__icon"><Icon name="rocket" size={26} /></span>
            <div className="emp-offer__text"><strong>{FOUNDING_OFFER.title}</strong><p>{FOUNDING_OFFER.text}</p></div>
            <a className="pw-btn pw-btn--lg emp-offer__btn" href="#demo">{FOUNDING_OFFER.cta}</a>
          </div>
        </section>
      )}

      <Section eyebrow="The problem" title="Fresher hiring is slow and full of guesswork">
        <WhyGrid items={PROBLEMS} />
      </Section>

      <Section eyebrow="How it works" title="From job post to offer in three steps" subtle>
        <ol className="emp-steps">
          {STEPS.map(([icon, t, d], i) => (
            <li key={t} className="pw-card">
              <span className="emp-steps__num">{i + 1}</span>
              <span className="pw-card__icon"><Icon name={icon} size={22} /></span>
              <h3 className="pw-h4">{t}</h3>
              <p className="pw-support">{d}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section eyebrow="Features" title="Everything you need to hire freshers">
        <WhyGrid items={FEATURES} />
      </Section>

      <Section eyebrow="Why choose us" title={`Why companies choose ${BUSINESS.brand}`} subtle id="why">
        <WhyGrid items={WHY_COMPANY} />
        <CompareTable />
      </Section>

      <Section eyebrow="Plans" title="Start free, then pick a plan" lead="One plan covers your whole company: all jobs, all team members, all applicants." id="pricing">
        <div className="pw-grid pw-grid--3 pw-pricing-grid">
          {(plans.data?.items || []).map((p) => {
            const feat = p.key === 'year';
            return (
              <article key={p.key} className={`pw-card pw-plan ${feat ? 'pw-plan--featured' : ''}`}>
                <div className="pw-plan__head"><div className="pw-plan__title-row"><h3 className="pw-h4">{p.name}</h3>{feat && <span className="pw-badge">Best value</span>}</div>{p.description && <p className="pw-support">{p.description}</p>}</div>
                <div className="pw-plan__price"><span className="pw-price">{rupees(p.employerPrice)}</span><span className="pw-support">for {planLength(p.days)}</span></div>
                <ul className="pw-plan__features">{['Unlimited job posts', 'Job tests with your own questions', 'Applicant tracking & CSV export', 'Search pre-assessed candidates'].map((t) => <li key={t}><Icon name="check" />{t}</li>)}</ul>
                <div className="pw-plan__cta"><Link className={`pw-btn ${feat ? 'pw-btn--primary' : 'pw-btn--secondary'} pw-btn--block`} to="/register?role=employer">{p.employerPrice ? `Choose ${planLength(p.days)}` : 'Start free trial'}</Link></div>
              </article>
            );
          })}
        </div>
        <p className="pw-support" style={{ textAlign: 'center' }}>Prices in Indian Rupees. Plans do not renew automatically. See our <Link to="/refund-policy">refund policy</Link>.</p>
      </Section>

      <Section eyebrow="FAQ" title="Questions companies ask" subtle>
        <div className="emp-faq">
          {COMPANY_FAQ.map(([q, a]) => (
            <details key={q} className="pw-card emp-faq__item"><summary>{q}<Icon name="plus" size={18} /></summary><p className="pw-support">{a}</p></details>
          ))}
        </div>
      </Section>

      <section className="pw-section" id="demo" style={{ scrollMarginTop: 80 }}>
        <div className="pw-container emp-demo">
          <div className="pw-heading-group">
            <p className="pw-eyebrow">Book a free demo</p>
            <h2 className="pw-h2">See how {BUSINESS.brand} fits your hiring</h2>
            <p className="pw-lead">Tell us what you are hiring for. We’ll call you within one working day, set up your company account and help you post your first job.</p>
            <ul className="emp-demo__list">
              <li><Icon name="check" size={18} /> 15-minute call, no obligation</li>
              <li><Icon name="check" size={18} /> We set up your first job test with you</li>
              <li><Icon name="check" size={18} /> {FOUNDING_OFFER ? 'Founding partner offer applied to your account' : 'Free trial to start'}</li>
            </ul>
            <p className="pw-support">Prefer email? <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>{BUSINESS.phone && <> · <a href={`tel:${BUSINESS.phone.replace(/\s/g, '')}`}>{BUSINESS.phone}</a></>}</p>
          </div>
          <ContactForm lead idPrefix="demo" />
        </div>
      </section>
    </>
  );
}
