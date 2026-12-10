import { useState } from 'react';
import { Icon, ErrorBox, useToast } from './ui';
import { api } from '../api/client';
import { track } from '../analytics';

const TOPICS = [['company', 'I want to hire (company)'], ['candidate', 'I am a candidate'], ['billing', 'Payment or refund'], ['other', 'Something else']];
const HIRING = ['1–2 freshers', '3–10 freshers', '11–50 freshers', '50+ freshers', 'Not sure yet'];

/**
 * Sends to POST /api/contact.
 * lead      company demo request: no topic picker, company and hiring size required, own wording
 * idPrefix  keeps field ids unique when two forms could be on one page
 */
export default function ContactForm({ lead = false, idPrefix = 'ct' }) {
  const toast = useToast();
  const empty = { name: '', email: '', phone: '', company: '', topic: 'company', hiring: '', message: '', website: '' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const id = (k) => `${idPrefix}-${k}`;
  const isCompany = lead || f.topic === 'company';

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const msg = lead ? [f.hiring && `Hiring: ${f.hiring}`, f.message.trim()].filter(Boolean).join('\n') : f.message.trim();
    if (!f.name.trim() || !f.email.trim()) return setError(new Error('Please enter your name and email.'));
    if (lead && (!f.company.trim() || !f.phone.trim())) return setError(new Error('Please enter your company name and phone number.'));
    if (msg.length < 10) return setError(new Error(lead ? 'Please tell us which roles you are hiring for.' : 'Please write a message of at least 10 characters.'));
    setBusy(true);
    try {
      await api('/contact', { method: 'POST', body: { ...f, topic: lead ? 'company' : f.topic, message: lead ? `[Demo request]\n${msg}` : msg } });
      track('generate_lead', { topic: lead ? 'demo' : f.topic });
      setSent(true); setF(empty);
      toast(lead ? 'Thanks! We will call you within one working day.' : 'Message sent. We will reply soon.');
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <form className="pw-card form-stack" onSubmit={submit} noValidate>
      {sent && <p className="contact-ok" role="status"><Icon name="check" size={18} /> {lead ? 'Thanks! Our team will call or email you within one working day.' : 'Thanks! Your message has reached us. We’ll reply to your email soon.'}</p>}
      <ErrorBox error={error} />
      {!lead && <div className="field"><label htmlFor={id('topic')}>What is it about?</label>
        <select id={id('topic')} className="select" value={f.topic} onChange={set('topic')}>{TOPICS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>}
      <div className="contact-row">
        <div className="field"><label htmlFor={id('name')}>Your name</label><input id={id('name')} className="input" autoComplete="name" maxLength={80} required value={f.name} onChange={set('name')} /></div>
        <div className="field"><label htmlFor={id('email')}>{lead ? 'Work email' : 'Email'}</label><input id={id('email')} className="input" type="email" autoComplete="email" maxLength={120} required value={f.email} onChange={set('email')} /></div>
      </div>
      <div className="contact-row">
        <div className="field"><label htmlFor={id('phone')}>Phone {!lead && <span className="hint">(optional)</span>}</label><input id={id('phone')} className="input" type="tel" autoComplete="tel" maxLength={20} required={lead} value={f.phone} onChange={set('phone')} /></div>
        {isCompany && <div className="field"><label htmlFor={id('company')}>Company</label><input id={id('company')} className="input" autoComplete="organization" maxLength={120} required={lead} value={f.company} onChange={set('company')} /></div>}
      </div>
      {lead && <div className="field"><label htmlFor={id('hiring')}>How many freshers do you plan to hire in the next 6 months?</label>
        <select id={id('hiring')} className="select" value={f.hiring} onChange={set('hiring')}><option value="">Select</option>{HIRING.map((h) => <option key={h} value={h}>{h}</option>)}</select></div>}
      <div className="field"><label htmlFor={id('msg')}>{lead ? 'Roles you are hiring for' : 'Message'}</label><textarea id={id('msg')} className="textarea" rows={lead ? 3 : 5} maxLength={3000} required value={f.message} onChange={set('message')}
        placeholder={isCompany ? 'e.g. Java developer, QA tester, React developer' : 'How can we help?'} /></div>
      {/* Left empty by people; bots that fill every field are ignored by the server. */}
      <div className="sr-only" aria-hidden="true"><label htmlFor={id('website')}>Website</label><input id={id('website')} tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></div>
      <button className="pw-btn pw-btn--primary pw-btn--lg" disabled={busy}>{busy ? 'Sending…' : lead ? 'Book a free demo' : 'Send message'}</button>
    </form>
  );
}
