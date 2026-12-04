import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../api/auth';
import { Icon, Modal, Spinner, useToast } from './ui';
import { api } from '../api/client';
import { initials } from '../utils';
import { useApi } from '../api/hooks';
import { useTheme } from '../api/theme';
import logoDark from '../images/Logo.png';
import logoLight from '../images/tektitans-logo-horizontal-light.png';

export const BRAND = 'TekTitans';

// Logo.png has light lettering for dark backgrounds; the light-surface variant is shown otherwise (switched in CSS).
export function BrandLogo() {
  return (
    <>
      <img className="pw-logo__img pw-logo__img--on-light" src={logoLight} alt="TekTitans" />
      <img className="pw-logo__img pw-logo__img--on-dark" src={logoDark} alt="TekTitans" />
    </>
  );
}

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

// Avatar + first name; opens a small menu (My profile, Log out). Closes on outside click, Esc, or a route change.
function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="user-menu__btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="user-menu__avatar">{user.avatar ? <img src={user.avatar} alt="" /> : initials(user.name)}</span>
        <span className="user-menu__name">{user.name.split(' ')[0]}</span>
        <Icon name="chevronDown" size={16} style={{ transition: 'transform .15s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && (
        <div className="user-menu__list" role="menu">
          <div className="user-menu__who"><strong>{user.name}</strong><span>{user.email}</span></div>
          <Link role="menuitem" className="user-menu__item" to="/candidate/profile"><Icon name="user" size={18} />My profile</Link>
          <button role="menuitem" type="button" className="user-menu__item user-menu__item--danger" onClick={onLogout}><Icon name="logout" size={18} />Log out</button>
        </div>
      )}
    </div>
  );
}

// Closes a popup on outside click or Esc (focus goes back to its button).
function useDismiss(ref, open, setOpen) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, ref, setOpen]);
}

function NavDropdown({ label, items, active }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname, loc.hash]);
  useDismiss(ref, open, setOpen);
  return (
    <div className="nav-dd" ref={ref}>
      <button type="button" className={`nav-dd__btn ${active ? 'is-active' : ''}`} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>
        {label}<Icon name="chevronDown" size={15} style={{ transition: 'transform .15s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && (
        <div className="nav-dd__list">
          {items.map((it) => (
            <Link key={it.label} to={it.to} className="nav-dd__item">
              <span className="nav-dd__icon"><Icon name={it.icon} size={18} /></span>
              <span><strong>{it.label}</strong>{it.text && <small>{it.text}</small>}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button type="button" className="theme-btn" onClick={toggle} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Light theme' : 'Dark theme'}>
      <Icon name={dark ? 'moon' : 'sun'} size={20} />
    </button>
  );
}

// Scrolls to #section links (react-router does not do this by itself).
function useHashScroll() {
  const loc = useLocation();
  useEffect(() => {
    if (!loc.hash) return;
    const t = setTimeout(() => document.getElementById(decodeURIComponent(loc.hash.slice(1)))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    return () => clearTimeout(t);
  }, [loc.pathname, loc.hash]);
}

export function PublicLayout() {
  const { user, logout } = useAuth();
  const { theme } = useTheme();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const meta = useApi('/meta/skills');
  useCloseOnRoute(setOpen);
  useHashScroll();
  const isCandidate = user?.role === 'candidate';

  // Logged-out visitors are sent to log in first and come back to the test.
  const testLink = (s) => `/candidate/tests?skill=${encodeURIComponent(s)}`;
  const practiceItems = [
    ...(meta.data?.testSkills || []).slice(0, 5).map((s) => ({ to: testLink(s), label: `${s} test`, icon: 'code' })),
    { to: '/practice', label: 'All skill tests', text: 'Free, timed tests with verified scores', icon: 'badge' }
  ];
  const resourceItems = [
    { to: '/#how', label: 'How it works', text: 'From practice to offer in four steps', icon: 'book' },
    { to: '/#paths', label: 'Learning paths', text: 'Frontend, Java, Data and QA', icon: 'layers' },
    { to: '/#jobs', label: 'Latest fresher jobs', text: 'Roles open right now', icon: 'briefcase' },
    { to: '/forgot-password', label: 'Account help', text: 'Reset a forgotten password', icon: 'shield' }
  ];
  const candidateLinks = [['/candidate', 'Dashboard'], ['/jobs', 'Jobs'], ['/candidate/tests', 'Skill tests'], ['/candidate/applications', 'Applications']];
  const doLogout = () => { logout(); nav('/'); };

  return (
    <div className="pw-root" data-theme={theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="pw-header">
        <div className="pw-container pw-header__inner">
          <Link className="pw-logo" to={user ? homeFor(user) : '/'}><BrandLogo /></Link>
          {isCandidate ? (
            <nav className="pw-nav" aria-label="Main">
              {candidateLinks.map(([to, label]) => <NavLink key={label} to={to} end={to === '/candidate'}>{label}</NavLink>)}
            </nav>
          ) : (
            <nav className="pw-nav pw-nav--pill" aria-label="Main">
              <NavLink to="/" end>Home</NavLink>
              <NavLink to="/jobs">Jobs</NavLink>
              <NavDropdown label="Practice" items={practiceItems} active={loc.pathname === '/practice'} />
              <NavLink to="/candidate/tests">Mock Tests</NavLink>
              <NavDropdown label="Resources" items={resourceItems} />
              <NavLink to="/employers">For Employers</NavLink>
            </nav>
          )}
          <div className="pw-header__actions">
            <ThemeToggle />
            {!user && <><Link className="pw-btn pw-btn--secondary pw-btn--sm hdr-login" to="/login">Login</Link><Link className="pw-btn pw-btn--primary pw-btn--sm hdr-signup" to="/register">Sign Up</Link></>}
            {user && !isCandidate && <Link className="pw-btn pw-btn--primary pw-btn--sm" to={homeFor(user)}>Open dashboard</Link>}
            {isCandidate && <UserMenu user={user} onLogout={doLogout} />}
          </div>
          <button className="pw-menu-btn" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} /></button>
        </div>
      </header>
      {open && (
        <div className="mobile-menu">
          {isCandidate
            ? candidateLinks.map(([to, label]) => <Link key={label} to={to}>{label}</Link>)
            : <>
              <Link to="/">Home</Link><Link to="/jobs">Jobs</Link><Link to="/practice">Practice</Link><Link to="/candidate/tests">Mock Tests</Link>
              <span className="mobile-menu__label">Resources</span>
              {resourceItems.map((it) => <Link key={it.label} to={it.to} className="mobile-menu__sub">{it.label}</Link>)}
              <Link to="/employers">For Employers</Link>
            </>}
          <MobileThemeRow />
          {!user && <><Link to="/login">Login</Link><Link to="/register">Sign Up</Link></>}
          {user && <><Link to={isCandidate ? '/candidate/profile' : homeFor(user)}>{isCandidate ? 'My profile' : 'Dashboard'}</Link><a href="/" onClick={(e) => { e.preventDefault(); doLogout(); }}>Log out</a></>}
        </div>
      )}
      <main id="main"><Outlet /></main>
      <SiteFooter />
    </div>
  );
}

function MobileThemeRow() {
  const { theme, toggle } = useTheme();
  return <button type="button" className="mobile-menu__theme" onClick={toggle}><Icon name={theme === 'dark' ? 'moon' : 'sun'} size={18} />{theme === 'dark' ? 'Dark theme' : 'Light theme'}<span>Switch</span></button>;
}

function SiteFooter() {
  const cols = [
    ['Quick Links', [['/jobs', 'Jobs'], ['/practice', 'Practice'], ['/candidate/tests', 'Mock Tests']]],
    ['For Employers', [['/register?role=employer', 'Post a Job'], ['/employers', 'Hire Freshers'], ['/employers#pricing', 'Pricing']]],
    ['Account', [['/register', 'Create account'], ['/login', 'Log in'], ['/forgot-password', 'Reset password']]]
  ];
  return (
    <footer className="site-footer">
      <div className="pw-container site-footer__grid">
        <div className="site-footer__brand">
          <span className="pw-logo"><BrandLogo /></span>
          <p>Learn. Practice. Get Hired.</p>
        </div>
        {cols.map(([title, links]) => (
          <nav key={title} className="site-footer__col" aria-label={title}>
            <h2>{title}</h2>
            {links.map(([to, label]) => <Link key={label} to={to}>{label}</Link>)}
          </nav>
        ))}
      </div>
      <div className="site-footer__bottom"><div className="pw-container"><p>© {new Date().getFullYear()} {BRAND}. All rights reserved.</p></div></div>
    </footer>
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
  const { theme, toggle } = useTheme();
  useCloseOnRoute(setOpen);
  return (
    <div className="pw-root" data-theme={theme}>
      <div className="shell">
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <aside className={`sidebar ${dark ? 'sidebar--dark' : ''} ${open ? 'is-open' : ''}`} aria-label={`${title} navigation`}>
          <div className="row-between">
            <Link className="pw-logo" to="/"><BrandLogo /></Link>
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
            <button className="side-link" style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }} onClick={toggle}><Icon name={theme === 'dark' ? 'sun' : 'moon'} />{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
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
