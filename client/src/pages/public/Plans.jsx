import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { homeFor, useAuth } from '../../api/auth';
import { ErrorBox, Icon, Spinner, useToast } from '../../components/ui';
import Seo from '../../components/Seo';
import { PageBanner } from '../../components/SiteBanner';
import { calendarDaysBetween, date, planLength, rupees } from '../../utils';

// Time left on a plan, updated every minute. days: calendar days from today to the end date (India time), so it
// drops by one each midnight and matches the dates shown. hours/minutes: for the last day.
function useTimeLeft(endsAt) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60 * 1000); return () => clearInterval(t); }, []);
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - now;
  return { ms, now, days: Math.max(0, calendarDaysBetween(now, endsAt)), hours: Math.floor(ms / 3600000), minutes: Math.max(0, Math.floor((ms % 3600000) / 60000)) };
}
const leftText = (t) => (!t ? '' : t.ms <= 0 ? 'Expired' : t.days === 0 ? `${t.hours}h ${t.minutes}m left` : `${t.days} ${t.days === 1 ? 'day' : 'days'} left`);

function CurrentBadge({ endsAt }) { const t = useTimeLeft(endsAt); return <span className="pw-badge">Current plan{t ? ` · ${leftText(t)}` : ''}</span>; }

// Countdown card for the current plan: a ring with the days left, the plan's dates and a bar of time used.
function PlanCountdown({ sub }) {
  const t = useTimeLeft(sub.endsAt);
  if (!t) return null;
  // Plan length and days used, in calendar days between the dates shown (Started, Ends, today).
  const totalDays = sub.startedAt ? Math.max(1, calendarDaysBetween(sub.startedAt, sub.endsAt)) : Math.max(1, sub.days || 1);
  const expired = t.ms <= 0;
  const used = expired ? totalDays : Math.min(totalDays, Math.max(0, totalDays - t.days));
  const pct = expired ? 0 : Math.min(100, Math.max(0, (t.days / totalDays) * 100));
  const soon = !expired && t.days <= 7;
  const R = 52; const C = 2 * Math.PI * R;
  const state = expired ? ['Expired', 'is-expired'] : soon ? ['Ending soon', 'is-soon'] : ['Active', ''];
  return (
    <div className={`sp-countdown ${state[1]}`} role="status">
      <div className="sp-countdown__ring" aria-hidden="true">
        <svg viewBox="0 0 120 120" width="132" height="132">
          <circle cx="60" cy="60" r={R} className="sp-countdown__track" />
          <circle cx="60" cy="60" r={R} className="sp-countdown__arc" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 60 60)" />
        </svg>
        <div className="sp-countdown__num">
          {expired ? <strong className="is-word">0</strong> : t.days === 0 ? <strong>{t.hours}<small>h</small></strong> : <strong>{t.days}</strong>}
          <span>{expired ? 'days left' : t.days === 0 ? `${t.minutes}m left` : t.days === 1 ? 'day left' : 'days left'}</span>
        </div>
      </div>
      <div className="sp-countdown__body">
        <div className="sp-countdown__head">
          <span className="sp-countdown__icon"><Icon name={sub.price ? 'star' : 'gift'} size={20} /></span>
          <div className="sp-countdown__title"><span className="sp-countdown__label">Current plan</span><strong>{sub.name}{sub.price ? '' : ' (free)'}</strong></div>
          <span className="sp-countdown__pill"><i />{state[0]}</span>
        </div>
        <div className="sp-countdown__bar" aria-hidden="true"><span style={{ width: `${100 - pct}%` }} /></div>
        <div className="sp-countdown__stats">
          <div><span>Started</span><strong>{sub.startedAt ? date(sub.startedAt) : '—'}</strong></div>
          <div><span>{expired ? 'Ended' : 'Ends'}</span><strong>{date(sub.endsAt)}</strong></div>
          <div><span>Used</span><strong>{used} of {totalDays} days</strong></div>
        </div>
      </div>
    </div>
  );
}

const PLAN_ICON = { trial: 'zap', half: 'clock', year: 'rocket' };

// What each plan really gives (see server/src/utils/plans.js: isPremium, resumeAiMonthly, isTopCandidate, jobAiLimit).
// Keep the two in step. Candidates: every plan can apply, take skill tests and track applications. AI Resume Builder +
// ATS Checker: not on the trial, 10 runs a month on 6 months, unlimited on 1 year. 1 year also gets the "Top candidate"
// badge (shown first in company search) and new-job alerts 24 hours before others.
// Companies: AI job writing is locked on the trial, 5 job posts on 6 months, 15 on 1 year.
const BASE = {
  candidate: ['Apply to jobs from verified companies', 'Unlimited skill tests and verified scores', 'Application tracking and status alerts'],
  employer: ['Post jobs that go live straight away', 'Job tests before applying (subject, topic, timer)', 'Applicant tracking, messages and CSV export']
};
const PLAN_FEATURES = {
  candidate: {
    trial: [...BASE.candidate, { text: 'AI Resume Builder and ATS Checker', off: true }],
    half: [...BASE.candidate, 'AI Resume Builder and ATS Checker: 10 runs a month', { text: 'Top candidate badge and early job alerts', off: true }],
    year: [...BASE.candidate, 'Unlimited AI Resume Builder and ATS Checker', '"Top candidate" badge: shown first to companies', 'New job alerts 24 hours before others']
  },
  employer: {
    trial: [...BASE.employer, { text: 'AI job writing', off: true }],
    half: [...BASE.employer, 'AI job writing for 5 job posts'],
    year: [...BASE.employer, 'AI job writing for 15 job posts']
  }
};
// Another plan the super admin made: paid plans get the paid features, free ones the trial's.
const featuresFor = (role, p, price) => PLAN_FEATURES[role][p.key] || PLAN_FEATURES[role][price ? (p.days >= 300 ? 'year' : 'half') : 'trial'];

// Razorpay's checkout script, loaded once when someone pays.
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true); s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

// Shown right after sign-up (and to any candidate or company without a plan). Also "My plan".
// Paid plans open the Razorpay checkout; the plan starts once the server has checked the payment.
export default function Plans() {
  const { user, refresh } = useAuth();
  const { data, loading, error, reload } = useApi('/subscription');
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const [busy, setBusy] = useState('');
  const isEmployer = user?.role === 'employer';
  const current = data?.subscription;
  const priceOf = (p) => (isEmployer ? p.employerPrice : p.candidatePrice);
  const expired = !!(current?.endsAt && new Date(current.endsAt) <= new Date());
  // The super admin marked this company's payment as due: only paid plans, no trial or promo code.
  const due = !!current?.paymentDue;
  // A running paid plan locks the other plans until it ends. A free plan (trial or promo) can switch to a paid plan
  // at any time; the paid plan starts at once and replaces it. Other free plans are closed while a free plan runs.
  const paidLock = !!(current && !due && current.price > 0 && !expired);
  const onFree = !!(current && !due && !(current.price > 0) && !expired && current.plan !== 'none');
  // Promo code: from the email link (?promo=CODE), or kept from before login.
  const [code, setCode] = useState(() => new URLSearchParams(loc.search).get('promo') || sessionStorage.getItem('tt_promo') || '');
  const [applying, setApplying] = useState(false);

  async function applyCode(e) {
    e.preventDefault();
    if (!code.trim()) return;
    setApplying(true);
    try {
      const r = await api('/subscription/promo', { method: 'POST', body: { code: code.trim() } });
      sessionStorage.removeItem('tt_promo');
      const u = await refresh();
      toast(`Promo applied. Your plan is free until ${date(r.subscription.endsAt)}.`);
      const from = loc.state?.from;
      nav(from && !from.startsWith('/plans') ? from : homeFor(u || user), { replace: true });
    } catch (err) { toast(err.message, 'error'); } finally { setApplying(false); }
  }

  const payments = !!data?.payments;
  const done = async (msg) => {
    const u = await refresh();
    toast(msg);
    const from = loc.state?.from;
    nav(from && !from.startsWith('/plans') ? from : homeFor(u || user), { replace: true });
  };

  async function pay(p) {
    const order = await api('/subscription/order', { method: 'POST', body: { plan: p.key } });
    if (!(await loadCheckout())) throw new Error('Could not open the payment window. Check your internet connection and try again.');
    await new Promise((resolve, reject) => {
      const rzp = new window.Razorpay({
        key: order.keyId, order_id: order.orderId, amount: order.amount, currency: order.currency,
        name: 'TekTitans', description: `${order.plan} plan`, prefill: order.prefill, theme: { color: '#0f766e' },
        handler: async (resp) => {
          try { await api('/subscription/verify', { method: 'POST', body: resp }); resolve(); } catch (e) { reject(e); }
        },
        modal: { ondismiss: () => reject(Object.assign(new Error('Payment cancelled. Your plan has not changed.'), { quiet: true })) }
      });
      rzp.on('payment.failed', (r) => reject(new Error(r?.error?.description || 'Payment failed. No money was taken, or it will be refunded automatically.')));
      rzp.open();
    });
    await done(`Payment received. ${p.name} is active.`);
  }

  async function choose(p) {
    setBusy(p.key);
    try {
      if (priceOf(p) && payments) await pay(p);
      else {
        await api('/subscription', { method: 'POST', body: { plan: p.key } });
        await done(`${p.name} is active${priceOf(p) ? '. Payment will be collected once online payment is live.' : ''}`);
      }
    } catch (e) { toast(e.message, e.quiet ? 'info' : 'error'); reload(); } finally { setBusy(''); }
  }

  if (loading && !data) return <Spinner />;
  if (error && !data) return <div className="pw-container" style={{ padding: 'var(--space-12) var(--gutter-mobile)' }}><ErrorBox error={error} onRetry={reload} /></div>;
  const items = data?.items || [];

  const bannerTitle = due ? 'Payment pending' : expired ? 'Your plan has ended' : current ? (isEmployer ? 'Your company plan' : 'Your plan') : 'Choose a plan to get started';
  const bannerLead = due
    ? <>Your company's {current.plan === 'none' ? 'free access' : <strong>{current.name}</strong>} has ended. Buy a paid plan to keep posting jobs and reviewing applicants.</>
    : expired ? <>Your <strong>{current.name}</strong> plan ended on <strong>{date(current.endsAt)}</strong>. Choose a plan to continue.</>
    : current ? null
    : isEmployer ? 'Pick a plan for your company. Every plan includes job tests.' : 'Start with a free trial or pick a longer plan.';

  return (
    <>
      <Seo title="Choose your plan" noindex />
      <PageBanner compact eyebrow={isEmployer ? 'Company plan' : 'My plan'} title={bannerTitle} lead={bannerLead} icon="rupee"
        nodes={[['zap', 'Free trial'], ['clock', '6 months'], ['star', '1 year']]} />
    <section className="pw-section">
      <div className="pw-container pw-section-inner">
        {current && !due && <PlanCountdown sub={current} />}
        {due && <div className="callout" role="status"><Icon name="alert" /><span>Free trial and promo codes are not available for your company now. Choose a paid plan below.</span></div>}

        {onFree && <div className="callout sp-upgrade-note" role="note"><Icon name="zap" /><span>You are on a free plan. <strong>Upgrade to a paid plan any time</strong>: it starts today and replaces your free plan.</span></div>}
        {!due && <form id="promo" className="pw-card promo-box" onSubmit={applyCode}>
          <div className="promo-box__text"><Icon name="gift" size={20} /><div><strong>Have a promo code?</strong><span className="pw-support">Apply it to get your free months.</span></div></div>
          <label className="sr-only" htmlFor="promo-code">Promo code</label>
          <input id="promo-code" className="input promo-box__input" placeholder="Enter code" autoComplete="off" maxLength={40} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button className="pw-btn pw-btn--primary" disabled={applying || !code.trim()}>{applying ? 'Applying…' : 'Apply code'}</button>
        </form>}

        <div className="pw-heading-group pw-heading-group--center"><p className="pw-eyebrow">{current && !expired && !due ? 'Upgrade' : 'Plans'}</p><h2 className="pw-h2">{current && !expired && !due ? 'Get more time' : 'Pick your plan'}</h2></div>
        <div className="pw-grid pw-grid--3 pw-pricing-grid">
          {items.filter((p) => !due || priceOf(p) > 0).map((p) => {
            const price = priceOf(p);
            const featured = p.key === 'year';
            const isCurrent = current?.plan === p.key && !expired && !due;
            const trialGone = p.key === 'trial' && data.trialUsed && !isCurrent;
            const locked = paidLock && !isCurrent;
            const freeBlocked = onFree && !isCurrent && !priceOf(p);
            return (
              <article key={p.key} className={`pw-card pw-plan sp-plan ${featured ? 'pw-plan--featured sp-plan--featured' : ''} ${isCurrent ? 'sp-current' : ''}`}>
                {(isCurrent || featured) && <span className="sp-plan__ribbon">{isCurrent ? <CurrentBadge endsAt={current.endsAt} /> : <><Icon name="star" size={14} />Best value</>}</span>}
                <div className="sp-plan__top">
                  <span className="sp-plan__icon"><Icon name={PLAN_ICON[p.key] || 'star'} size={22} /></span>
                  <div className="sp-plan__name"><h2 className="pw-h4">{p.name}</h2>{p.description && <p className="pw-support">{p.description}</p>}</div>
                </div>
                <div className="sp-plan__price">
                  <span className="pw-price">{rupees(price)}</span><span className="pw-support">for {planLength(p.days)}</span>
                  <span className="sp-plan__per">{price ? `About ${rupees(Math.round(price / Math.max(1, p.days / 30)))} a month` : 'No payment needed'}</span>
                </div>
                <ul className="pw-plan__features sp-plan__features">{featuresFor(isEmployer ? 'employer' : 'candidate', p, price).map((f) => { const off = typeof f === 'object'; const t = off ? f.text : f; return <li key={t} className={off ? 'sp-plan__off' : undefined}><span className="sp-plan__tick"><Icon name={off ? 'close' : 'check'} size={14} /></span>{t}{off && <span className="sr-only"> (not included)</span>}</li>; })}</ul>
                <div className="pw-plan__cta">
                  <button type="button" className={`pw-btn ${featured ? 'pw-btn--primary' : 'pw-btn--secondary'} pw-btn--block`} disabled={!!busy || isCurrent || trialGone || locked || freeBlocked} title={locked ? `Available after ${date(current.endsAt)}` : undefined} onClick={() => choose(p)}>
                    {busy === p.key ? (price && payments ? 'Opening payment…' : 'Activating…') : isCurrent ? 'Current plan' : locked ? `Available after ${date(current.endsAt)}` : trialGone ? 'Trial already used' : freeBlocked ? 'You are on a free plan' : price ? (onFree ? (payments ? `Upgrade · Pay ${rupees(price)}` : `Upgrade to ${planLength(p.days)}`) : payments ? `Pay ${rupees(price)}` : `Choose ${planLength(p.days)}`) : 'Start free trial'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <p className="pw-support" style={{ textAlign: 'center' }}><Icon name="info" size={16} /> {payments
          ? 'Secure payment by Razorpay: UPI, cards, net banking and wallets. Plans never renew automatically.'
          : 'Online payment is coming soon. Until then, any plan you choose starts right away at no charge.'}</p>
      </div>
    </section>
    </>
  );
}
