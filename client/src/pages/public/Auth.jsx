import Seo from '../../components/Seo';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { homeFor, useAuth } from '../../api/auth';
import { ErrorBox, Icon, useToast } from '../../components/ui';
import { CheckYourEmail, ResendVerification } from '../../components/EmailVerify';

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APPLICANTS_RX = /^\/(employer|admin)\/jobs\/[^/]+\/applicants/;

export default function Auth({ mode }) {
  const isLogin = mode === 'login';
  const [params] = useSearchParams();
  const loc = useLocation();
  const [role, setRole] = useState(params.get('role') === 'employer' || loc.state?.from?.startsWith('/employer/') ? 'employer' : 'candidate');
  // Coming from the email link: the address is filled in and a note says it is verified.
  const [f, setF] = useState({ name: '', email: loc.state?.email || '', password: '', phone: '', companyName: '', companyWebsite: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  // Log in with OTP: ask for the email, then for the code sent to it.
  const [byOtp, setByOtp] = useState(false);
  const [sentMsg, setSentMsg] = useState(''); // set once a code was requested
  const [otp, setOtp] = useState('');
  const [wait, setWait] = useState(0); // seconds until "Resend OTP" is allowed
  const [pending, setPending] = useState(null); // after sign-up: { email, message } while the account waits for the email link
  const otpRef = useRef(null);
  const toast = useToast();
  const { user, login, loginWithOtp, register } = useAuth();
  const nav = useNavigate();

  useEffect(() => { if (user) nav(homeFor(user), { replace: true }); }, [user, nav]);
  useEffect(() => { if (sentMsg) otpRef.current?.focus(); }, [sentMsg]);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const otpMode = isLogin && byOtp;
  const askCode = otpMode && !!sentMsg;
  const switchMethod = () => { setByOtp(!byOtp); setSentMsg(''); setOtp(''); setWait(0); setError(null); };

  async function sendOtp() {
    setError(null);
    if (!EMAIL_RX.test(f.email.trim())) { setError(new Error('Enter a valid email address')); return; }
    setBusy(true);
    try {
      const r = await api('/auth/login-otp', { method: 'POST', body: { email: f.email.trim(), role } });
      if (sentMsg) toast('A new OTP is on its way');
      setSentMsg(r.message); setWait(r.resendIn || 60); setOtp('');
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Back to the page that sent them to log in: candidates to any page, companies only to /plans (a promo link)
  // or a job's applicants (the button in the "new qualified applicant" email).
  // New accounts complete their profile first.
  // A promo link (/plans?promo=CODE) is kept for the Plans page, even if the profile comes first.
  useEffect(() => { const m = /[?&]promo=([^&]+)/.exec(loc.state?.from || ''); if (m) sessionStorage.setItem('tt_promo', decodeURIComponent(m[1])); }, [loc.state]);
  const goIn = (u) => { const from = loc.state?.from; const back = from && !u.profilePending && (u.role === 'candidate' || from.startsWith('/plans') || APPLICANTS_RX.test(from)); nav(back ? from : homeFor(u), { replace: true }); };
  const phone = f.phone ? `+91${f.phone.replace(/\D/g, '').slice(-10)}` : undefined;

  async function submit(e) {
    e.preventDefault();
    if (otpMode && !askCode) { sendOtp(); return; }
    setBusy(true); setError(null);
    try {
      if (isLogin) goIn(await (otpMode ? loginWithOtp(f.email.trim(), otp, role) : login(f.email, f.password, role)));
      else { const r = await register({ ...f, phone, role }); setPending({ email: r.email, message: r.message }); window.scrollTo(0, 0); }
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <div className="auth-wrap">
      <Seo title={isLogin ? 'Log in' : 'Create your account'} desc={isLogin ? 'Log in to TekTitans.' : 'Create a free TekTitans account. Candidates practise skill tests and apply to jobs; employers post jobs and hire pre-assessed candidates.'} noindex={isLogin} />
      <div className="pw-card auth-card" style={{ gap: 'var(--space-6)' }}>
        {pending ? <CheckYourEmail email={pending.email} message={pending.message} /> : <>
        <div className="stack-2">
          <h1 className="pw-h3">{isLogin ? 'Log in' : 'Create your account'}</h1>
          <p className="pw-support">{isLogin ? 'Welcome back. Pick how you use the portal.' : role === 'candidate' ? 'Free for candidates. Get your verified skill score.' : 'Post jobs and shortlist pre-assessed candidates.'}</p>
        </div>
        <div className="segmented" role="group" aria-label="Account type">
          <button type="button" aria-pressed={role === 'candidate'} onClick={() => setRole('candidate')}>Candidate</button>
          <button type="button" aria-pressed={role === 'employer'} onClick={() => setRole('employer')}>Employer</button>
        </div>
        {isLogin && loc.state?.verified && !error && <p className="contact-ok" role="status"><Icon name="check" size={18} /> Your email is verified. Log in to complete your profile.</p>}
        <ErrorBox error={error} />
        {error?.details?.needsVerification && <ResendVerification email={error.details.email} />}
        <form className="form-stack" onSubmit={submit} noValidate>
          {!isLogin && (
            <div className="field"><label htmlFor="a-name">Full name</label><input id="a-name" className="input" autoComplete="name" required value={f.name} onChange={set('name')} /></div>
          )}
          {!isLogin && role === 'employer' && (
            <>
              <div className="field"><label htmlFor="a-co">Company name</label><input id="a-co" className="input" required value={f.companyName} onChange={set('companyName')} /></div>
              <div className="field"><label htmlFor="a-web">Company website</label><input id="a-web" className="input" placeholder="https://" value={f.companyWebsite} onChange={set('companyWebsite')} /></div>
            </>
          )}
          {!askCode && <div className="field">
            <label htmlFor="a-email">{role === 'employer' && !isLogin ? 'Work email' : 'Email'}</label>
            <input id="a-email" className="input" type="email" autoComplete="email" required value={f.email} onChange={set('email')} />
            {role === 'employer' && !isLogin && <span className="hint">Use your company domain email: it speeds up verification.</span>}
          </div>}
          {!isLogin && (
            <div className="field">
              <label htmlFor="a-phone">Mobile number</label>
              <div className="input-group"><span className="prefix">+91</span><input id="a-phone" className="input" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={f.phone} onChange={set('phone')} /></div>
            </div>
          )}
          {askCode && (
            <div className="field">
              <p className="pw-support">{sentMsg} <span className="fp-email">{f.email.trim()}</span></p>
              <label htmlFor="a-otp">6-digit OTP</label>
              <input id="a-otp" ref={otpRef} className="input fp-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••"
                value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-describedby="a-otp-hint" />
              <span className="hint" id="a-otp-hint">Check your spam folder if you can’t find the email.</span>
            </div>
          )}
          {!otpMode && <div className="field">
            {isLogin
              ? <div className="row-between"><label htmlFor="a-pass">Password</label><Link className="fp-forgot" to="/forgot-password" state={{ email: f.email }}>Forgot password?</Link></div>
              : <label htmlFor="a-pass">Password</label>}
            <div className="input-wrap">
              <input id="a-pass" className="input" type={showPw ? 'text' : 'password'} autoComplete={isLogin ? 'current-password' : 'new-password'} required minLength={8} value={f.password} onChange={set('password')} />
              <button type="button" className="icon-btn" aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw} onClick={() => setShowPw(!showPw)}><Icon name={showPw ? 'eyeOff' : 'eye'} size={18} /></button>
            </div>
            {!isLogin && <span className="hint">At least 8 characters.</span>}
          </div>}
          <button className="pw-btn pw-btn--primary pw-btn--lg pw-btn--block" disabled={busy || (askCode && otp.length !== 6)}>{busy ? 'Please wait…' : !isLogin ? 'Create account' : otpMode && !askCode ? 'Send OTP' : 'Log in'}</button>
          {askCode && (
            <div className="row-between fp-links">
              <button type="button" className="fp-link" onClick={() => { setSentMsg(''); setOtp(''); setWait(0); setError(null); }}>Use a different email</button>
              <button type="button" className="fp-link" onClick={sendOtp} disabled={busy || wait > 0}>{wait > 0 ? `Resend OTP in ${wait}s` : 'Resend OTP'}</button>
            </div>
          )}
          {isLogin && <div className="auth-or">or</div>}
          {isLogin && (
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--lg pw-btn--block auth-alt" onClick={switchMethod} disabled={busy}><Icon name={byOtp ? 'shield' : 'mail'} size={18} />{byOtp ? 'Log in with password' : 'Log in with OTP'}</button>
          )}
        </form>
        <p className="pw-support" style={{ textAlign: 'center' }}>
          {isLogin ? <>New here? <Link to={`/register${role === 'employer' ? '?role=employer' : ''}`}>Create an account</Link></> : <>Already have an account? <Link to="/login">Log in</Link></>}
        </p>
        </>}
      </div>
    </div>
  );
}
