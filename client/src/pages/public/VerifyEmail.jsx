import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Seo from '../../components/Seo';
import { useAuth } from '../../api/auth';
import { Icon, Spinner, useToast } from '../../components/ui';
import { ResendVerification } from '../../components/EmailVerify';

// Opened from the sign-up email: activates the account, then sends the person to log in. After that login, new
// sign-ups land on their profile first (homeFor).
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { verifyEmail } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [error, setError] = useState(null);
  const started = useRef(false); // a link works once, so never send it twice (React runs effects twice in development)

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    verifyEmail(token)
      .then((u) => { toast('Email verified. Log in to continue.'); nav(`/login?role=${u.role === 'employer' ? 'employer' : 'candidate'}`, { replace: true, state: { email: u.email, verified: true } }); })
      .catch(setError);
  }, [token, verifyEmail, nav, toast]);

  return (
    <div className="auth-wrap">
      <Seo title="Verify your email" noindex />
      <div className="pw-card auth-card" style={{ gap: 'var(--space-6)' }}>
        {!error ? (
          <div className="stack-4" style={{ textAlign: 'center' }}>
            <Spinner />
            <p className="pw-support">Verifying your email…</p>
          </div>
        ) : (
          <div className="stack-6 verify-box">
            <div className="verify-box__icon verify-box__icon--danger" aria-hidden="true"><Icon name="alert" size={28} /></div>
            <div className="stack-2" style={{ textAlign: 'center' }}>
              <h1 className="pw-h3">{error.details?.expired ? 'This link has expired' : 'We couldn’t verify this link'}</h1>
              <p className="pw-support">{error.message}</p>
            </div>
            {error.details?.expired && error.details.email && <ResendVerification email={error.details.email} />}
            <Link className={`pw-btn ${error.details?.expired ? 'pw-btn--ghost' : 'pw-btn--primary'} pw-btn--block`} to="/login">Go to log in</Link>
          </div>
        )}
      </div>
    </div>
  );
}
