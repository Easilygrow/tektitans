import { useState } from 'react';
import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';
import FaqList from '../../components/FaqList';
import { Icon, Spinner } from '../../components/ui';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import { planLength, rupees } from '../../utils';
import { FOUNDING_OFFER } from '../../data/business';
import { planFeatures } from '../../data/planFeatures';
import { PageBanner, CtaBanner } from '../../components/SiteBanner';

const FAQ = [
  ['Do plans renew automatically?', 'No. Every plan runs for the period shown and then stops. Nothing is charged unless you choose a new plan.'],
  ['Is there a free trial?', 'Yes. Every new candidate and company can start with a free trial. No payment details are needed.'],
  ['What does a promo code plan include?', 'Full access for the free period the code gives. Companies get 1 job post with AI job writing; for more, buy extra job posts or choose a paid plan. Candidates get 5 AI resumes a month (generate and download) and 30 ATS checks a month.'],
  ['Can I get a refund?', 'Yes, within 7 days of payment if you have not used the paid plan. See the refund policy for details.'],
  ['Is the price per user?', 'No. A company plan covers the whole company: all team members and all applicants. It includes 1 job post on the free trial or a promo code plan, 3 on 6 months and 10 on 1 year. You can buy more job posts any time.'],
  ['Can I delete a job?', 'No. Once posted, a job stays in your account. You can edit it or make it inactive, so candidates no longer see it.']
];

export default function Pricing() {
  const { user } = useAuth();
  const [who, setWho] = useState(user?.role === 'employer' ? 'employer' : 'candidate');
  const { data, loading } = useApi('/subscription/plans');
  const priceOf = (p) => (who === 'employer' ? p.employerPrice : p.candidatePrice);
  const signup = who === 'employer' ? '/register?role=employer' : '/register';
  return (
    <>
      <Seo title="Pricing" desc="Simple plans for candidates and companies. Start with a free trial, then 6 months or 1 year of full access. No auto-renewal, no per-candidate charges." />
      <PageBanner eyebrow="Pricing" title="Simple plans, free to start" icon="rupee"
        nodes={[['zap', 'Free trial'], ['clock', '6 months'], ['star', '1 year']]}
        lead="Start with a free trial. Pick a longer plan only when you need it. Plans never renew automatically.">
        <div className="price-switch" role="tablist" aria-label="Show prices for">
          {[['candidate', 'For candidates'], ['employer', 'For companies']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={who === k} className={who === k ? 'is-on' : ''} onClick={() => setWho(k)}>{l}</button>
          ))}
        </div>
      </PageBanner>
      <section className="pw-section">
        <div className="pw-container pw-section-inner">
          {who === 'employer' && FOUNDING_OFFER && <p className="price-note"><Icon name="rocket" size={18} /> {FOUNDING_OFFER.title}: {FOUNDING_OFFER.text} <Link to="/register?role=employer">Claim it</Link></p>}
          {loading ? <Spinner /> : (
            <div className="pw-grid pw-grid--3 pw-pricing-grid" role="tabpanel">
              {(data?.items || []).map((p) => {
                const feat = p.key === 'year';
                return (
                  <article key={p.key} className={`pw-card pw-plan ${feat ? 'pw-plan--featured' : ''}`}>
                    <div className="pw-plan__head"><div className="pw-plan__title-row"><h2 className="pw-h4">{p.name}</h2>{feat && <span className="pw-badge">Best value</span>}</div>{p.description && <p className="pw-support">{p.description}</p>}</div>
                    <div className="pw-plan__price"><span className="pw-price">{rupees(priceOf(p))}</span><span className="pw-support">for {planLength(p.days)}</span></div>
                    <ul className="pw-plan__features">{planFeatures(who, p, priceOf(p), data?.extraJobPrice).map(({ text: t, off }) => <li key={t} className={off ? 'sp-plan__off' : undefined}><Icon name={off ? 'close' : 'check'} />{t}{off && <span className="sr-only"> (not included)</span>}</li>)}</ul>
                    <div className="pw-plan__cta"><Link className={`pw-btn ${feat ? 'pw-btn--primary' : 'pw-btn--secondary'} pw-btn--block`} to={user ? '/plans' : signup}>{priceOf(p) ? `Choose ${planLength(p.days)}` : 'Start free trial'}</Link></div>
                  </article>
                );
              })}
            </div>
          )}
          <p className="pw-support" style={{ textAlign: 'center' }}>Prices in Indian Rupees. {who === 'employer' ? 'One plan covers your whole company.' : 'Practice and skill tests are included in every plan.'} See our <Link to="/refund-policy">refund policy</Link>.</p>
        </div>
      </section>
      <section className="pw-section pw-section--subtle">
        <div className="pw-container pw-section-inner">
          <div className="pw-heading-group pw-heading-group--center"><p className="pw-eyebrow">FAQ</p><h2 className="pw-h2">Pricing questions</h2></div>
          <FaqList items={FAQ} />
          <p className="pw-support" style={{ textAlign: 'center' }}>More answers on our <Link to="/faq">FAQ page</Link>.</p>
        </div>
      </section>
      <CtaBanner title={who === 'employer' ? 'Make your next hire this week.' : 'Prove your skills, get hired.'}
        text={who === 'employer' ? 'Post a job free and shortlist candidates who already passed a skill test.' : 'Start with a free trial. No payment details needed.'}
        primary={{ to: signup, label: 'Start free trial' }} secondary={{ to: '/contact', label: 'Talk to us' }} />
    </>
  );
}
