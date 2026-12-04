import Seo from '../../components/Seo';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, tokenStore } from '../../api/client';
import { homeFor, useAuth } from '../../api/auth';
import { ErrorBox, Icon, useToast } from '../../components/ui';

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STEPS = ['Email', 'Code', 'New password'];

export default function ForgotPassword() {
  const loc = useLocation();
  const nav = useNavigate();
  const toast = useToast();
  const { user, setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState(loc.state?.email || '');
  const [otp, setOtp] = useState('');
  const [pw, setPw] = useState({ next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // seconds until "Resend code" is allowed
  const [info, setInfo] = useState('');
  const focusRef = useRef(null);

  useEffect(() => { if (user) nav(homeFor(user), { replace: true }); }, [user, nav]);
  useEffect(() => { focusRef.current?.focus(); }, [step]);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(e) {
    e?.preventDefault();
    setError(null);
    if (!EMAIL_RX.test(email.trim())) { setError(new Error('Enter a valid email address')); return; }
    setBusy(true);
    try {
      const r = await api('/auth/forgot-password', { method: 'POST', body: { email: email.trim() } });
      setInfo(r.message); setWait(r.resendIn || 60); setOtp('');
      if (step === 0) setStep(1); else toast('If the email is registered, a new code is on its way');
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  async function verify(e) {
    e.preventDefault(); setError(null);
    if (!/^\d{6}$/.test(otp)) { setError(new Error('Enter the 6-digit code from the email')); return; }
    setBusy(true);
    try { await api('/auth/verify-reset-otp', { method: 'POST', body: { email: email.trim(), otp } }); setStep(2); }
    catch (err) { setError(err); } finally { setBusy(false); }
  }

  async function reset(e) {
    e.preventDefault(); setError(null);
    if (pw.next.length < 8) { setError(new Error('Password must be at least 8 characters')); return; }
    if (pw.next !== pw.confirm) { setError(new Error('The two passwords do not match')); return; }
    setBusy(true);
    try {
      const { token, user: u } = await api('/auth/reset-password', { method: 'POST', body: { email: email.trim(), otp, newPassword: pw.next } });
      tokenStore.set(token); setUser(u);
      toast('Password reset. You are now logged in.');
      nav(homeFor(u), { replace: true });
    } catch (err) {
      setError(err);
      // A code that expired or ran out of attempts cannot be fixed here: go back for a new one.
      if (/expired|Request a new/i.test(err.message)) { setStep(1); setOtp(''); }
    } finally { setBusy(false); }
  }

  return (
    <div className="auth-wrap">
      <Seo title="Reset your password" noindex />
      <div className="pw-card auth-card" style={{ gap: 'var(--space-6)' }}>
        <div className="stack-2">
          <span className="fp-icon"><Icon name={step === 2 ? 'shield' : 'mail'} size={22} /></span>
          <h1 className="pw-h3">{step === 0 ? 'Forgot your password?' : step === 1 ? 'Check your email' : 'Set a new password'}</h1>
          <p className="pw-support">
            {step === 0 && 'Enter the email you log in with. We’ll send you a 6-digit code to reset your password.'}
            {step === 1 && <>{info || 'We sent a 6-digit code.'} <span className="fp-email">{email.trim()}</span></>}
            {step === 2 && 'Choose a password you haven’t used here before. You’ll be logged out on other devices.'}
          </p>
        </div>

        <ol className="fp-steps" aria-label="Progress">
          {STEPS.map((s, i) => <li key={s} className={i < step ? 'is-done' : i === step ? 'is-current' : ''} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}</span>{s}</li>)}
        </ol>

        <ErrorBox error={error} />

        {step === 0 && (
          <form className="form-stack" onSubmit={sendCode} noValidate>
            <div className="field"><label htmlFor="fp-email">Email</label><input id="fp-email" ref={focusRef} className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <button className="pw-btn pw-btn--primary pw-btn--lg pw-btn--block" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
          </form>
        )}

        {step === 1 && (
          <form className="form-stack" onSubmit={verify} noValidate>
            <div className="field">
              <label htmlFor="fp-otp">6-digit code</label>
              <input id="fp-otp" ref={focusRef} className="input fp-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••"
                value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-describedby="fp-otp-hint" />
              <span className="hint" id="fp-otp-hint">The code expires in 10 minutes. Check your spam folder if you can’t find it.</span>
            </div>
            <button className="pw-btn pw-btn--primary pw-btn--lg pw-btn--block" disabled={busy || otp.length !== 6}>{busy ? 'Checking…' : 'Verify code'}</button>
            <div className="row-between fp-links">
              <button type="button" className="fp-link" onClick={() => { setStep(0); setError(null); }}>Use a different email</button>
              <button type="button" className="fp-link" onClick={() => sendCode()} disabled={busy || wait > 0}>{wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}</button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form className="form-stack" onSubmit={reset} noValidate>
            {/* Hidden username helps password managers save the new password for the right account. */}
            <input type="email" autoComplete="username" value={email.trim()} readOnly hidden />
            <div className="field">
              <label htmlFor="fp-new">New password</label>
              <div className="input-wrap">
                <input id="fp-new" ref={focusRef} className="input" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} aria-describedby="fp-new-hint" />
                <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name={show ? 'eyeOff' : 'eye'} size={18} /></button>
              </div>
              <span className="hint" id="fp-new-hint">At least 8 characters.</span>
            </div>
            <div className="field">
              <label htmlFor="fp-confirm">Confirm new password</label>
              <input id="fp-confirm" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </div>
            <button className="pw-btn pw-btn--primary pw-btn--lg pw-btn--block" disabled={busy}>{busy ? 'Saving…' : 'Reset password'}</button>
          </form>
        )}

        <p className="pw-support" style={{ textAlign: 'center' }}>Remembered it? <Link to="/login">Back to log in</Link></p>
      </div>
    </div>
  );
}
