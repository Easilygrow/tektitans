import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../api/auth';
import { Icon, Modal, Spinner, useToast } from './ui';
import { api } from '../api/client';
import { initials } from '../utils';

export const BRAND = '[Portal name]';

export function RequireRole({ roles }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return <Outlet />;
}

function useCloseOnRoute(setOpen) {
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname, setOpen]);
}

export function PublicLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  useCloseOnRoute(setOpen);
  const links = user?.role === 'candidate'
    ? [['/candidate', 'Dashboard'], ['/jobs', 'Jobs'], ['/candidate/tests', 'Skill tests'], ['/candidate/applications', 'Applications']]
    : [['/jobs', 'Jobs'], ['/practice', 'Practice'], ['/practice', 'Mock tests'], ['/employers', 'For employers']];

  return (
    <div className="pw-root">
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="pw-header">
        <div className="pw-container pw-header__inner">
          <Link className="pw-logo" to={user ? homeFor(user) : '/'}><span className="pw-logo__mark" />{BRAND}</Link>
          <nav className="pw-nav" aria-label="Main">
            {links.map(([to, label]) => <NavLink key={label} to={to} end={to === '/candidate'} style={({ isActive }) => (isActive ? { color: 'var(--ink)' } : undefined)}>{label}</NavLink>)}
          </nav>
          <div className="pw-header__actions">
            {!user && <><Link className="pw-btn pw-btn--ghost pw-btn--sm" to="/login">Log in</Link><Link className="pw-btn pw-btn--primary pw-btn--sm" to="/register">Sign up</Link></>}
            {user && user.role !== 'candidate' && <Link className="pw-btn pw-btn--primary pw-btn--sm" to={homeFor(user)}>Open dashboard</Link>}
            {user && user.role === 'candidate' && <>
              <Link className="pw-btn pw-btn--ghost pw-btn--sm" to="/candidate/profile" aria-label="My profile"><span className="logo-tile" style={{ width: 32, height: 32, fontSize: 13, borderRadius: 999 }}>{initials(user.name)}</span>{user.name.split(' ')[0]}</Link>
              <button className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => { logout(); nav('/'); }}>Log out</button>
            </>}
          </div>
          <button className="pw-menu-btn" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} /></button>
        </div>
      </header>
      {open && (
        <div className="mobile-menu">
          {links.map(([to, label]) => <Link key={label} to={to}>{label}</Link>)}
          {!user && <><Link to="/login">Log in</Link><Link to="/register">Sign up</Link></>}
          {user && <><Link to={user.role === 'candidate' ? '/candidate/profile' : homeFor(user)}>{user.role === 'candidate' ? 'My profile' : 'Dashboard'}</Link><a href="/" onClick={(e) => { e.preventDefault(); logout(); nav('/'); }}>Log out</a></>}
        </div>
      )}
      <main id="main"><Outlet /></main>
      <footer className="footer">
        <div className="pw-container footer-grid">
          <div className="stack-2" style={{ maxWidth: 320 }}>
            <span className="pw-logo"><span className="pw-logo__mark" />{BRAND}</span>
            <p className="pw-support">Practise. Get a verified skill score. Get hired. Built for tech and IT freshers across India.</p>
          </div>
          <div className="row" style={{ gap: 'var(--space-12)', alignItems: 'flex-start' }}>
            <div className="stack-2"><span className="pw-label">Candidates</span><Link to="/jobs">Browse jobs</Link><Link to="/practice">Skill tests</Link><Link to="/register">Create profile</Link></div>
            <div className="stack-2"><span className="pw-label">Employers</span><Link to="/employers">Why hire here</Link><Link to="/register?role=employer">Post a job</Link><Link to="/login">Employer login</Link></div>
          </div>
        </div>
        <div className="pw-container" style={{ marginTop: 'var(--space-8)' }}><p className="pw-label" style={{ fontWeight: 500 }}>© {new Date().getFullYear()} {BRAND}</p></div>
      </footer>
    </div>
  );
}

function PasswordModal({ onClose }) {
  const toast = useToast();
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  async function save() {
    try { await api('/auth/change-password', { method: 'POST', body: pw }); toast('Password changed'); onClose(); }
    catch (e) { toast(e.message, 'error'); }
  }
  return (
    <Modal title="Change password" onClose={onClose} footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button><button className="pw-btn pw-btn--primary" onClick={save}>Update password</button></>}>
      <div className="field"><label htmlFor="cp-cur">Current password</label><input id="cp-cur" type="password" className="input" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></div>
      <div className="field"><label htmlFor="cp-new">New password</label><input id="cp-new" type="password" className="input" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /><span className="hint">At least 8 characters.</span></div>
    </Modal>
  );
}

export function PanelLayout({ items, dark = false, title }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  useCloseOnRoute(setOpen);
  return (
    <div className="pw-root">
      <div className="shell">
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <aside className={`sidebar ${dark ? 'sidebar--dark' : ''} ${open ? 'is-open' : ''}`} aria-label={`${title} navigation`}>
          <div className="row-between">
            <Link className="pw-logo" to="/"><span className="pw-logo__mark" />{BRAND}</Link>
            {open && <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="close" /></button>}
          </div>
          <nav className="side-nav">
            {items.map((it) => (
              <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                <Icon name={it.icon} />{it.label}{it.badge ? <span className="status status--rejected" style={{ marginLeft: 'auto' }}>{it.badge}</span> : null}
              </NavLink>
            ))}
          </nav>
          <div className="side-meta">
            <strong style={{ color: dark ? '#f3f4f6' : 'var(--ink)' }}>{user?.name}</strong>
            <span>{user?.email}</span>
            <button className="side-link" style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }} onClick={() => setPwOpen(true)}><Icon name="shield" />Change password</button>
            <button className="side-link" style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }} onClick={() => { logout(); nav('/'); }}><Icon name="logout" />Log out</button>
          </div>
        </aside>
        <div className="shell-main">
          <div className="shell-top">
            <button className="pw-menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
            <span className="pw-logo">{title}</span>
            <span style={{ width: 48 }} />
          </div>
          <div className="shell-content"><Outlet /></div>
        </div>
      </div>
      {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}
