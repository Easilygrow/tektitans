import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { Icon, useToast } from './ui';

// "Resend verification link" with a countdown between sends.
export function ResendVerification({ email, startWait = 0, className = 'pw-btn pw-btn--secondary pw-btn--block' }) {
  const toast = useToast();
  const [wait, setWait] = useState(startWait);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function resend() {
    setBusy(true);
    try {
      const r = await api('/auth/resend-verification', { method: 'POST', body: { email } });
      toast(r.message); setWait(r.resendIn || 60);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <button type="button" className={className} onClick={resend} disabled={busy || wait > 0 || !email}>
      <Icon name="mail" size={18} />{busy ? 'Sending…' : wait > 0 ? `Resend link in ${wait}s` : 'Resend verification link'}
    </button>
  );
}

// Shown after sign-up: the account waits for the email link.
export function CheckYourEmail({ email, message }) {
  return (
    <div className="stack-6 verify-box">
      <div className="verify-box__icon" aria-hidden="true"><Icon name="mail" size={28} /></div>
      <div className="stack-2" style={{ textAlign: 'center' }}>
        <h1 className="pw-h3">Check your email</h1>
        <p className="pw-support">{message || 'We sent you a verification link.'}</p>
        <p className="fp-email">{email}</p>
      </div>
      <ul className="verify-box__steps">
        <li>Open the email from TekTitans and click <strong>Verify Email Address</strong>.</li>
        <li>The link works for 24 hours. You’ll be logged in straight away.</li>
        <li>Can’t find it? Check your spam or promotions folder.</li>
      </ul>
      <ResendVerification email={email} startWait={60} />
      <p className="pw-support" style={{ textAlign: 'center' }}>Already verified? <Link to="/login">Log in</Link></p>
    </div>
  );
}
