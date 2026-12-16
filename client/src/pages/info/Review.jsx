import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Seo from '../../components/Seo';
import { ErrorBox, Icon, Spinner } from '../../components/ui';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { PageBanner } from '../../components/SiteBanner';

const FIELDS = ['IT & Software', 'Banking', 'Finance & Accounts', 'Sales & Marketing', 'HR', 'Customer Support', 'Hiring (company)', 'Other'];
const WORDS = ['', 'Poor', 'Okay', 'Good', 'Very good', 'Excellent'];

// /review/:token — opened from a share link the super admin made. Stars + comment + who you are; saved hidden for the admin to approve.
export default function Review() {
  const { token } = useParams();
  const { data, loading, error } = useApi(`/reviews/${token}`);
  const [f, setF] = useState({ rating: 0, comment: '', name: '', role: '', org: '', field: '' });
  const [hover, setHover] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault(); setErr(null);
    if (!f.rating) return setErr(new Error('Please choose a star rating.'));
    if (f.comment.trim().length < 10) return setErr(new Error('Please write a short comment (at least 10 characters).'));
    if (!f.name.trim()) return setErr(new Error('Please enter your name.'));
    setBusy(true);
    try { await api(`/reviews/${token}`, { method: 'POST', body: f }); setSent(true); }
    catch (x) { setErr(x); } finally { setBusy(false); }
  }

  const shown = hover || f.rating;
  return (
    <>
      <Seo title="Share your experience" noindex />
      <PageBanner compact center eyebrow="Share your experience" title="How was TekTitans for you?" lead="Your rating and a few words help other job seekers and companies. It takes less than a minute." />
      <section className="pw-section">
        <div className="pw-container pw-section-inner">
          <div className="pw-card review-card">
            {loading ? <Spinner /> : error ? (
              <div className="review-done">
                <span className="review-done__icon review-done__icon--off"><Icon name="alert" size={30} /></span>
                <h2 className="pw-h3">{error.status === 410 ? 'This review link is closed' : 'This link is not valid'}</h2>
                <p className="pw-support">Please ask the TekTitans team for a new link.</p>
                <Link className="pw-btn pw-btn--primary" to="/">Go to TekTitans<Icon name="arrowRight" size={18} /></Link>
              </div>
            ) : sent ? (
              <div className="review-done">
                <span className="review-done__icon"><Icon name="check" size={30} /></span>
                <h2 className="pw-h3">Thank you, {f.name.trim().split(' ')[0]}!</h2>
                <p className="pw-support">We got your review. Our team may show it on the TekTitans home page.</p>
                <Link className="pw-btn pw-btn--primary" to="/">Go to TekTitans<Icon name="arrowRight" size={18} /></Link>
              </div>
            ) : data && (
              <form className="form-stack" onSubmit={submit} noValidate>
                <div className="field">
                  <span className="field-label">Your rating</span>
                  <div className="review-stars" role="radiogroup" aria-label="Star rating" onMouseLeave={() => setHover(0)}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={f.rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`}
                        className={n <= shown ? 'on' : ''} onMouseEnter={() => setHover(n)} onClick={() => setF({ ...f, rating: n })}>
                        <Icon name="star" size={36} strokeWidth={1.5} />
                      </button>
                    ))}
                    <span className="review-stars__word">{WORDS[shown] || 'Tap a star'}</span>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="rv-comment">Your comment</label>
                  <textarea id="rv-comment" className="textarea" maxLength={400} value={f.comment} onChange={set('comment')} placeholder="What did you like? How did TekTitans help you find a job or hire?" />
                  <span className="hint">{f.comment.length}/400</span>
                </div>
                <div className="contact-row">
                  <div className="field"><label htmlFor="rv-name">Your name</label><input id="rv-name" className="input" maxLength={60} value={f.name} onChange={set('name')} autoComplete="name" /></div>
                  <div className="field"><label htmlFor="rv-role">Job title <span className="hint">(optional)</span></label><input id="rv-role" className="input" maxLength={60} value={f.role} onChange={set('role')} placeholder="e.g. Credit Analyst, HR Manager" /></div>
                  <div className="field"><label htmlFor="rv-org">Company or city <span className="hint">(optional)</span></label><input id="rv-org" className="input" maxLength={60} value={f.org} onChange={set('org')} placeholder="e.g. Pune" /></div>
                  <div className="field"><label htmlFor="rv-field">Your field <span className="hint">(optional)</span></label>
                    <select id="rv-field" className="select" value={f.field} onChange={set('field')}><option value="">Select</option>{FIELDS.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
                </div>
                <ErrorBox error={err} />
                <button className="pw-btn pw-btn--primary pw-btn--lg review-submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit review'}<Icon name="send" size={18} /></button>
              </form>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
