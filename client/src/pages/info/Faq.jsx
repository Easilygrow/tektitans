import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';
import FaqList from '../../components/FaqList';
import { CANDIDATE_FAQ, COMPANY_FAQ, faqLd } from '../../content';
import { BUSINESS } from '../../data/business';

const LD = faqLd([...CANDIDATE_FAQ, ...COMPANY_FAQ]);

export default function Faq() {
  return (
    <>
      <Seo title="FAQ" desc={`Answers to common questions about ${BUSINESS.brand}: skill tests, verified scores, plans, pricing, hiring freshers and account help.`} jsonLd={LD} />
      <section className="pw-section pw-section--lg">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group pw-heading-group--center">
            <p className="pw-eyebrow">FAQ</p>
            <h1 className="pw-h1">Frequently asked questions</h1>
            <p className="pw-lead">Quick answers for candidates and companies. Can’t find yours? <Link to="/contact">Ask us</Link>.</p>
            <nav className="faq-jump" aria-label="FAQ sections"><a href="#candidates">For candidates</a><a href="#companies">For companies</a></nav>
          </div>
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
    </>
  );
}
