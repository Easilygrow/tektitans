import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from './client';
import { showApp } from '../boot';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) { setUser(null); setReady(true); return null; }
    try { const { user: u } = await api('/auth/me'); setUser(u); return u; }
    catch { tokenStore.set(null); setUser(null); return null; }
    finally { setReady(true); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  // Show the page once we know who is signed in, so the Login / Sign Up header does not flash for signed-in users.
  // A slow session check holds it for 3 s at most.
  useEffect(() => {
    if (ready) { showApp(); return undefined; }
    const t = setTimeout(showApp, 3000);
    return () => clearTimeout(t);
  }, [ready]);
  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener('portal:logout', onLogout);
    return () => window.removeEventListener('portal:logout', onLogout);
  }, []);

  const login = useCallback(async (email, password, role) => {
    const { token, user: u } = await api('/auth/login', { method: 'POST', body: { email, password, role } });
    tokenStore.set(token); setUser(u); return u;
  }, []);
  const loginWithOtp = useCallback(async (email, otp, role) => {
    const { token, user: u } = await api('/auth/login-otp/verify', { method: 'POST', body: { email, otp, role } });
    tokenStore.set(token); setUser(u); return u;
  }, []);
  // Sign-up does not log in: the account waits for the link in the verification email.
  const register = useCallback((data) => api('/auth/register', { method: 'POST', body: data }), []);
  // The email link: activates the account. The person then logs in themselves (the session the API returns is not kept).
  const verifyEmail = useCallback(async (token) => {
    const { user: u } = await api('/auth/verify-email', { method: 'POST', body: { token } });
    return u;
  }, []);
  const logout = useCallback(() => { tokenStore.set(null); setUser(null); }, []);

  const value = useMemo(() => ({ user, ready, login, loginWithOtp, register, verifyEmail, logout, refresh, setUser }), [user, ready, login, loginWithOtp, register, verifyEmail, logout, refresh]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
// Where a user lands after login. New sign-ups go to their profile first (until they complete it), everyone else to the dashboard.
export const homeFor = (u) => {
  if (!u) return '/';
  if (u.role === 'superadmin') return '/admin';
  if (u.role === 'employer') return u.profilePending ? '/employer/company' : '/employer';
  return u.profilePending ? '/candidate/profile' : '/candidate';
};
