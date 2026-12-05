import Seo from '../../components/Seo';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { homeFor, useAuth } from '../../api/auth';
import { ErrorBox, Icon } from '../../components/ui';

export default function Auth({ mode }) {
  const isLogin = mode === 'login';
  const [params] = useSearchParams();
  const [role, setRole] = useState(params.get('role') === 'employer' ? 'employer' : 'candidate');
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '', companyName: '', companyWebsite: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const { user, login, register } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => { if (user) nav(homeFor(user), { replace: true }); }, [user, nav]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const u = isLogin
        ? await login(f.email, f.password, role)
        : await register({ ...f, phone: f.phone ? `+91${f.phone.replace(/\D/g, '').slice(-10)}` : undefined, role });
      const from = loc.state?.from;
      // New accounts pick a plan first; the page then continues to where they were going.
      if (!isLogin) nav('/plans', { replace: true, state: from && u.role === 'candidate' ? { from } : undefined });
      else nav(from && u.role === 'candidate' ? from : homeFor(u), { replace: true });
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <div className="auth-wrap">
      <Seo title={isLogin ? 'Log in' : 'Create your account'} desc={isLogin ? 'Log in to TekTitans.' : 'Create a free TekTitans account. Candidates practise skill tests and apply to jobs; employers post jobs and hire pre-assessed freshers.'} noindex={isLogin} />
      <div className="pw-card auth-card" style={{ gap: 'var(--space-6)' }}>
        <div className="stack-2">
          <h1 className="pw-h3">{isLogin ? 'Log in' : 'Create your account'}</h1>
          <p className="pw-support">{isLogin ? 'Welcome back. Pick how you use the portal.' : role === 'candidate' ? 'Free for candidates. Get your verified skill score.' : 'Post jobs and shortlist pre-assessed freshers.'}</p>
        </div>
        <div className="segmented" role="group" aria-label="Account type">
          <button type="button" aria-pressed={role === 'candidate'} onClick={() => setRole('candidate')}>Candidate</button>
          <button type="button" aria-pressed={role === 'employer'} onClick={() => setRole('employer')}>Employer</button>
        </div>
        <ErrorBox error={error} />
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
          <div className="field">
            <label htmlFor="a-email">{role === 'employer' && !isLogin ? 'Work email' : 'Email'}</label>
            <input id="a-email" className="input" type="email" autoComplete="email" required value={f.email} onChange={set('email')} />
            {role === 'employer' && !isLogin && <span className="hint">Use your company domain email: it speeds up verification.</span>}
          </div>
          {!isLogin && (
            <div className="field">
              <label htmlFor="a-phone">Mobile number</label>
              <div className="input-group"><span className="prefix">+91</span><input id="a-phone" className="input" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={f.phone} onChange={set('phone')} /></div>
            </div>
          )}
          <div className="field">
            {isLogin
              ? <div className="row-between"><label htmlFor="a-pass">Password</label><Link className="fp-forgot" to="/forgot-password" state={{ email: f.email }}>Forgot password?</Link></div>
              : <label htmlFor="a-pass">Password</label>}
            <div className="input-wrap">
              <input id="a-pass" className="input" type={showPw ? 'text' : 'password'} autoComplete={isLogin ? 'current-password' : 'new-password'} required minLength={8} value={f.password} onChange={set('password')} />
              <button type="button" className="icon-btn" aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw} onClick={() => setShowPw(!showPw)}><Icon name={showPw ? 'eyeOff' : 'eye'} size={18} /></button>
            </div>
            {!isLogin && <span className="hint">At least 8 characters.</span>}
          </div>
          <button className="pw-btn pw-btn--primary pw-btn--lg pw-btn--block" disabled={busy}>{busy ? 'Please wait…' : isLogin ? 'Log in' : 'Create account'}</button>
        </form>
        <p className="pw-support" style={{ textAlign: 'center' }}>
          {isLogin ? <>New here? <Link to={`/register${role === 'employer' ? '?role=employer' : ''}`}>Create an account</Link></> : <>Already have an account? <Link to="/login">Log in</Link></>}
        </p>
        <p className="pw-label" style={{ fontWeight: 500, textAlign: 'center' }}>Google, LinkedIn and mobile OTP sign-in come in the next phase.</p>
      </div>
    </div>
  );
}
