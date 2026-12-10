import { useState } from 'react';
import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';
import { Icon, ErrorBox, useToast } from '../../components/ui';
import { api } from '../../api/client';
import { track } from '../../analytics';
import { BUSINESS } from '../../data/business';

const TOPICS = [['company', 'I want to hire (company)'], ['candidate', 'I am a candidate'], ['billing', 'Payment or refund'], ['other', 'Something else']];
const EMPTY = { name: '', email: '', phone: '', company: '', topic: 'company', message: '', website: '' };

export default function Contact() {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (!f.name.trim() || !f.email.trim() || f.message.trim().length < 10) {
      setError(new Error('Please enter your name, email and a message of at least 10 characters.'));
      return;
    }
    setBusy(true);
    try {
      await api('/contact', { method: 'POST', body: f });
      track('generate_lead', { topic: f.topic });
      setSent(true); setF(EMPTY);
      toast('Message sent. We will reply soon.');
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <section className="pw-section pw-section--lg">
      <Seo title="Contact us" desc={`Contact ${BUSINESS.brand} for hiring, partnerships, candidate help, payments or refunds. Email ${BUSINESS.email}. We reply within one working day.`} />
      <div className="pw-container pw-section-inner">
        <div className="pw-heading-group">
          <p className="pw-eyebrow">Contact us</p>
          <h1 className="pw-h1">We’d love to hear from you</h1>
          <p className="pw-lead">Hiring freshers, partnering with us or need help with your account? Send us a message and we’ll reply within one working day.</p>
        </div>
        <div className="contact-grid">
          <div className="pw-card contact-info">
            <h2 className="pw-h4">Reach us directly</h2>
            <p><Icon name="mail" size={18} /> <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a></p>
            {BUSINESS.phone && <p><Icon name="sms" size={18} /> <a href={`tel:${BUSINESS.phone.replace(/\s/g, '')}`}>{BUSINESS.phone}</a></p>}
            {BUSINESS.whatsapp && <p><Icon name="message" size={18} /> <a href={`https://wa.me/${BUSINESS.whatsapp}`} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a></p>}
            {BUSINESS.address && <p><Icon name="building" size={18} /> {BUSINESS.legalName}, {BUSINESS.address}</p>}
            <p className="pw-support"><Icon name="clock" size={18} /> Monday to Saturday, 10 AM to 6 PM IST</p>
            <hr />
            <p className="pw-support">Hiring? See <Link to="/employers">how {BUSINESS.brand} works for companies</Link>.<br />Payments: read our <Link to="/refund-policy">refund policy</Link>.</p>
          </div>
          <form className="pw-card form-stack" onSubmit={submit} noValidate>
            {sent && <p className="contact-ok" role="status"><Icon name="check" size={18} /> Thanks! Your message has reached us. We’ll reply to your email soon.</p>}
            <ErrorBox error={error} />
            <div className="field"><label htmlFor="ct-topic">What is it about?</label>
              <select id="ct-topic" className="select" value={f.topic} onChange={set('topic')}>{TOPICS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div className="contact-row">
              <div className="field"><label htmlFor="ct-name">Your name</label><input id="ct-name" className="input" autoComplete="name" maxLength={80} required value={f.name} onChange={set('name')} /></div>
              <div className="field"><label htmlFor="ct-email">Email</label><input id="ct-email" className="input" type="email" autoComplete="email" maxLength={120} required value={f.email} onChange={set('email')} /></div>
            </div>
            <div className="contact-row">
              <div className="field"><label htmlFor="ct-phone">Phone <span className="hint">(optional)</span></label><input id="ct-phone" className="input" type="tel" autoComplete="tel" maxLength={20} value={f.phone} onChange={set('phone')} /></div>
              {f.topic === 'company' && <div className="field"><label htmlFor="ct-company">Company</label><input id="ct-company" className="input" autoComplete="organization" maxLength={120} value={f.company} onChange={set('company')} /></div>}
            </div>
            <div className="field"><label htmlFor="ct-msg">Message</label><textarea id="ct-msg" className="textarea" rows={5} maxLength={3000} required value={f.message} onChange={set('message')}
              placeholder={f.topic === 'company' ? 'Which roles are you hiring for, and how many freshers?' : 'How can we help?'} /></div>
            {/* Left empty by people; bots that fill every field are ignored by the server. */}
            <div className="sr-only" aria-hidden="true"><label htmlFor="ct-website">Website</label><input id="ct-website" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></div>
            <button className="pw-btn pw-btn--primary pw-btn--lg" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button>
          </form>
        </div>
      </div>
    </section>
  );
}
