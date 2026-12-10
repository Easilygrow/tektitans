import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';
import FaqList from '../../components/FaqList';
import { Icon } from '../../components/ui';
import { CANDIDATE_FAQ, COMPANY_FAQ, faqLd } from '../../content';
import { BUSINESS } from '../../data/business';
import { PageBanner, CtaBanner } from '../../components/SiteBanner';

const LD = faqLd([...CANDIDATE_FAQ, ...COMPANY_FAQ]);

export default function Faq() {
  return (
    <>
      <Seo title="FAQ" desc={`Answers to common questions about ${BUSINESS.brand}: skill tests, verified scores, plans, pricing, hiring freshers and account help.`} jsonLd={LD} />
      <PageBanner eyebrow="FAQ" title="Frequently asked questions" icon="info"
        nodes={[['users', 'Candidates'], ['building', 'Companies'], ['rupee', 'Plans']]}
        lead={<>Quick answers for candidates and companies. Can’t find yours? <Link to="/contact">Ask us</Link>.</>}>
        <nav className="faq-jump" aria-label="FAQ sections"><a href="#candidates">For candidates</a><a href="#companies">For companies</a></nav>
      </PageBanner>
      {[['candidates', 'users', 'For candidates', 'Tests, scores and jobs', 'Everything about practising, taking skill tests, your verified score and applying to jobs.', CANDIDATE_FAQ, { to: '/register', label: 'Take a free test' }],
        ['companies', 'building', 'For companies', 'Hiring freshers', 'Posting jobs, job tests, shortlisting candidates, plans and your team account.', COMPANY_FAQ, { to: '/employers#demo', label: 'Book a free demo' }]].map(([id, icon, eyebrow, title, text, items, cta]) => (
        <section key={id} id={id} className="home-sec faq-sec">
          <div className="pw-container home-split home-split--top">
            <div className="home-intro faq-intro">
              <span className="faq-intro__icon"><Icon name={icon} size={24} /></span>
              <p className="home-eyebrow">{eyebrow}</p>
              <h2>{title}</h2>
              <p>{text}</p>
              <Link className="pw-btn pw-btn--lg home-btn home-btn--line" to={cta.to}>{cta.label}<Icon name="arrowRight" size={18} /></Link>
            </div>
            <FaqList items={items} />
          </div>
        </section>
      ))}
      <CtaBanner title="Still have a question?" text="Write to us and we’ll reply within one working day."
        primary={{ to: '/contact', label: 'Contact us' }} secondary={{ to: '/register', label: 'Start free' }} />
    </>
  );
}
