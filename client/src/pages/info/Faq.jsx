import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';
import FaqList from '../../components/FaqList';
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
      <section className="pw-section">
        <div className="pw-container pw-section-inner">
          <div id="candidates" className="faq-group">
            <h2 className="pw-h3">For candidates</h2>
            <FaqList items={CANDIDATE_FAQ} />
          </div>
          <div id="companies" className="faq-group">
            <h2 className="pw-h3">For companies</h2>
            <FaqList items={COMPANY_FAQ} />
          </div>
        </div>
      </section>
      <CtaBanner title="Still have a question?" text="Write to us and we’ll reply within one working day."
        primary={{ to: '/contact', label: 'Contact us' }} secondary={{ to: '/register', label: 'Start free' }} />
    </>
  );
}
