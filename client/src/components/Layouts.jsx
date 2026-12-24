import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../api/auth';
import { Icon, Modal, Spinner, useToast, PasswordInput } from './ui';
import Seo from './Seo';
import { api } from '../api/client';
import { initials } from '../utils';
import { useTheme } from '../api/theme';
import logoDark from '../images/Logo.png';
import logoLight from '../images/tektitans-logo-horizontal-light.png';
import UserForm from '../pages/admin/UserForm';
import NotificationBell from './NotificationBell';
import { BUSINESS, SOCIAL } from '../data/business';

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

// The plan that applies: a candidate's own, or an employer's company plan.
// When the super admin marks a company's payment as due, its plan stops counting until it buys a paid plan.
export const subscriptionOf = (u) => {
  if (u?.role === 'candidate') return u.subscription || null;
  if (u?.role !== 'employer' || !u.company || typeof u.company !== 'object') return null;
  const sub = u.company.subscription || null;
  return u.company.paymentDue ? { ...(sub || { plan: 'none', name: 'No plan' }), paymentDue: true } : sub;
};
// A plan counts until its end date; after that a new plan is needed.
export const isPlanActive = (sub) => !!(sub?.plan && !sub.paymentDue && (!sub.endsAt || new Date(sub.endsAt) > new Date()));
// Candidates and companies pick a plan after sign-up (and again when it ends) before using their area.
export const needsPlan = (u) => (u?.role === 'candidate' || u?.role === 'employer') && !isPlanActive(subscriptionOf(u));

export function RequireRole({ roles, planFree = false }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  if (!planFree && needsPlan(user)) return <Navigate to="/plans" replace state={{ from: loc.pathname + loc.search }} />;
  // Signed-in areas never belong in search results.
  return <><Seo title="My account" noindex /><Outlet /></>;
}

function useCloseOnRoute(setOpen) {
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname, setOpen]);
}

// Avatar + first name; opens a small menu (My profile, Log out). Closes on outside click, Esc, or a route change.
// onLeave (test page): called with the chosen action instead of running it, so the page can ask first.
export function UserMenu({ user, onLogout, onLeave }) {
  const nav = useNavigate();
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
  const guard = (to) => (onLeave ? (e) => { e.preventDefault(); setOpen(false); onLeave(() => nav(to)); } : undefined);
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
          <Link role="menuitem" className="user-menu__item" to="/candidate/profile" onClick={guard('/candidate/profile')}><Icon name="user" size={18} />My profile</Link>
          <Link role="menuitem" className="user-menu__item" to="/plans" onClick={guard('/plans')}><Icon name="star" size={18} />My plan</Link>
          <button role="menuitem" type="button" className="user-menu__item user-menu__item--danger" onClick={onLeave ? () => { setOpen(false); onLeave(onLogout); } : onLogout}><Icon name="logout" size={18} />Log out</button>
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

export function ThemeToggle() {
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
    // A new page starts at the top, like a fresh load; #section links scroll to their section instead.
    if (!loc.hash) { window.scrollTo(0, 0); return undefined; }
    const t = setTimeout(() => document.getElementById(decodeURIComponent(loc.hash.slice(1)))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    return () => clearTimeout(t);
  }, [loc.pathname, loc.hash]);
}

const SITE_PAGES = /^\/(about|contact|privacy|terms|refund-policy|faq|pricing|plans|blog|employers|practice|review)(\/|$)/;

export function PublicLayout() {
  const { user, logout } = useAuth();
  const { theme } = useTheme();
  const nav = useNavigate();
  const loc = useLocation();
  const isHome = loc.pathname === '/';
  // Info and marketing pages share the home page look (glass header, mint glow, glass cards).
  const isSite = isHome || SITE_PAGES.test(loc.pathname);
  const [open, setOpen] = useState(false);
  const closeMenu = useCallback(() => setOpen(false), []);
  useCloseOnRoute(setOpen);
  useHashScroll();
  const isCandidate = user?.role === 'candidate';

  const resourceItems = [
    { to: '/#how', label: 'How it works', text: 'From practice to offer in four steps', icon: 'book' },
    { to: '/#paths', label: 'Learning paths', text: 'Frontend, Java, Data and QA', icon: 'layers' },
    { to: '/#jobs', label: 'Latest jobs', text: 'Roles open right now', icon: 'briefcase' },
    { to: '/blog', label: 'Blog', text: 'Career guides and hiring tips', icon: 'file' },
    { to: '/pricing', label: 'Pricing', text: 'Free trial, then simple plans', icon: 'rupee' },
    { to: '/faq', label: 'FAQ', text: 'Answers for candidates and companies', icon: 'info' }
  ];
  const candidateLinks = [['/candidate', 'Dashboard'], ['/jobs', 'Jobs'], ['/candidate/tests', 'Skill tests'], ['/candidate/applications', 'Applications'], ['/candidate/saved', 'Saved jobs']];
  const doLogout = () => { logout(); nav('/'); };

  return (
    <div className={`pw-root ${isSite ? 'pw-root--home' : ''} ${isSite && !isHome ? 'pw-root--site' : ''}`} data-theme={theme}>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="pw-header">
        <div className="pw-container pw-header__inner">
          <button className="pw-menu-btn" aria-label="Open menu" aria-expanded={open} aria-controls="mobile-drawer" onClick={() => setOpen(true)}><Icon name="menu" /></button>
          <Link className="pw-logo" to={user ? homeFor(user) : '/'}><BrandLogo /></Link>
          {isCandidate ? (
            <nav className="pw-nav" aria-label="Main">
              {candidateLinks.map(([to, label]) => <NavLink key={label} to={to} end={to === '/candidate'}>{label}</NavLink>)}
            </nav>
          ) : user ? <div className="pw-nav" aria-hidden="true" /> : (
            <nav className="pw-nav pw-nav--pill" aria-label="Main">
              <NavLink to="/" end>Home</NavLink>
              <NavLink to="/jobs">Jobs</NavLink>
              <NavDropdown label="Resources" items={resourceItems} />
              <NavLink to="/employers">For Companies</NavLink>
            </nav>
          )}
          <div className="pw-header__actions">
            {user?.role === 'candidate' && <NotificationBell />}
            <ThemeToggle />
            {!user && <><Link className="pw-btn pw-btn--secondary pw-btn--sm hdr-login" to="/login">Login</Link><Link className="pw-btn pw-btn--primary pw-btn--sm hdr-signup" to="/register">Sign Up</Link></>}
            {user && !isCandidate && <PanelUser user={user} dashboard={homeFor(user)} profileLabel="Company profile" onProfile={user.role === 'employer' && canOpen(user, { key: 'company' }) ? () => nav('/employer/company') : undefined} onLogout={doLogout} />}
            {isCandidate && <UserMenu user={user} onLogout={doLogout} />}
          </div>
          <div className="pw-header__mobile-end">{user?.role === 'candidate' && <NotificationBell />}<ThemeToggle />{isSite && !user && <Link className="pw-btn pw-btn--sm hdr-login" to="/login">Login</Link>}</div>
        </div>
      </header>
      <MobileDrawer open={open} onClose={closeMenu} home={user ? homeFor(user) : '/'}
        links={isCandidate ? candidateLinks.map(([to, label], i) => ({ to, label, icon: CANDIDATE_ICONS[i], end: to === '/candidate' })) : user ? [] : PUBLIC_LINKS}
        resources={user ? null : resourceItems}
        footer={!user
          ? <div className="drawer__cta"><Link className="pw-btn pw-btn--secondary" to="/login">Login</Link><Link className="pw-btn pw-btn--primary" to="/register">Sign Up</Link></div>
          : <>
            <div className="drawer__user"><span className="drawer__avatar">{user.avatar ? <img src={user.avatar} alt="" /> : initials(user.name)}</span><div><strong>{user.name}</strong><span>{user.email}</span></div></div>
            <Link className="drawer__link" to={isCandidate ? '/candidate/profile' : homeFor(user)}><Icon name={isCandidate ? 'user' : 'home'} size={20} />{isCandidate ? 'My profile' : 'Dashboard'}</Link>
            {(user.role === 'candidate' || user.role === 'employer') && <Link className="drawer__link" to="/plans"><Icon name="star" size={20} />My plan</Link>}
            <button type="button" className="drawer__link" onClick={doLogout}><Icon name="logout" size={20} />Log out</button>
          </>} />
      <main id="main"><Outlet /></main>
      <SiteFooter compact={isCandidate} />
    </div>
  );
}

const PUBLIC_LINKS = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/jobs', label: 'Jobs', icon: 'briefcase' },
  { to: '/employers', label: 'For Companies', icon: 'building' }
];
const CANDIDATE_ICONS = ['home', 'briefcase', 'badge', 'file', 'bookmark'];

// Phone/tablet menu: slides in from the left. Closes on the scrim, the close button, Esc, or a route change.
function MobileDrawer({ open, onClose, home, links, resources, footer }) {
  const closeRef = useRef(null);
  const drawerRef = useRef(null);
  // Hidden drawer stays out of the tab order and away from screen readers.
  useEffect(() => { if (drawerRef.current) drawerRef.current.inert = !open; }, [open]);
  // Links to a section of the current page (e.g. /#how) do not change the route, so close here too.
  const closeOnLink = (e) => { if (e.target.closest('a')) onClose(); };
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // keep the page behind from scrolling
    closeRef.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  return (
    <div className={`drawer-wrap ${open ? 'is-open' : ''}`} aria-hidden={!open}>
      <div className="drawer-scrim" onClick={onClose} />
      <aside ref={drawerRef} id="mobile-drawer" className="drawer" role="dialog" aria-modal="true" aria-label="Menu" onClick={closeOnLink}>
        <div className="drawer__head">
          <Link className="pw-logo" to={home}><BrandLogo /></Link>
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close menu"><Icon name="close" /></button>
        </div>
        <nav className="drawer__body" aria-label="Main">
          {links.map((it) => (
            <NavLink key={it.to + it.label} to={it.to} end={it.end} className="drawer__link"><Icon name={it.icon} size={20} />{it.label}</NavLink>
          ))}
          {resources && (
            <>
              <span className="drawer__label">Resources</span>
              {resources.map((it) => <Link key={it.label} to={it.to} className="drawer__link drawer__link--sub"><Icon name={it.icon} size={18} />{it.label}</Link>)}
            </>
          )}
        </nav>
        <div className="drawer__foot">{footer}</div>
      </aside>
    </div>
  );
}

// TekTitans profiles. Paths are filled brand marks on a 24×24 grid.
const SOCIAL_LINKS = [
  ['Facebook', SOCIAL.Facebook, 'M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.6c-.3 0-1.2-.1-2.4-.1-2.4 0-4 1.5-4 4.1v1.9H8v3.2h2.6V21h3.4v-9.3h2.6l.4-3.2H14z'],
  ['Instagram', SOCIAL.Instagram, 'M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4h-9zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm5.3-3.3a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2z'],
  ['LinkedIn', SOCIAL.LinkedIn, 'M6.9 8.8H3.6V20h3.3V8.8zM5.3 3.5a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zM20.5 13.6c0-3-1.6-5-4.3-5-1.5 0-2.5.8-3 1.6V8.8H10V20h3.3v-5.6c0-1.5.3-2.9 2.1-2.9s1.8 1.7 1.8 3V20h3.3v-6.4z'],
  ['X', SOCIAL.X, 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z'],
  ['WhatsApp channel', SOCIAL['WhatsApp channel'], 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z']
];

// compact: only the copyright line, for signed-in candidates.
function SiteFooter({ compact = false }) {
  const cols = [
    ['Quick Links', [['/jobs', 'Jobs'], ['/practice', 'Practice'], ['/candidate/tests', 'Mock Tests'], ['/blog', 'Blog'], ['/faq', 'FAQ']]],
    ['For Companies', [['/register?role=employer', 'Post a Job'], ['/employers', 'Hire Talent'], ['/employers#why', 'Why Choose Us'], ['/pricing', 'Pricing'], ['/employers#demo', 'Book a Demo']]],
    ['Company', [['/about', 'About us'], ['/contact', 'Contact us'], ['/privacy', 'Privacy Policy'], ['/terms', 'Terms & Conditions'], ['/refund-policy', 'Refund Policy']]]
  ];
  return (
    <footer className="site-footer">
      {!compact && <div className="pw-container site-footer__grid">
        <div className="site-footer__brand">
          <span className="pw-logo"><BrandLogo /></span>
          <p>Learn. Practice. Get Hired.</p>
          <p><a className="site-footer__mail" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a></p>
          <div className="site-footer__social">
            {SOCIAL_LINKS.map(([label, href, d]) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${BRAND} on ${label}`} title={label}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={d} /></svg>
              </a>
            ))}
          </div>
        </div>
        {cols.map(([title, links]) => (
          <nav key={title} className="site-footer__col" aria-label={title}>
            <h2>{title}</h2>
            {links.map(([to, label]) => <Link key={label} to={to}>{label}</Link>)}
          </nav>
        ))}
      </div>}
      <div className="site-footer__bottom"><div className="pw-container"><p>© {new Date().getFullYear()} {BRAND}. All rights reserved.</p></div></div>
    </footer>
  );
}

function PasswordModal({ onClose }) {
  const toast = useToast();
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  async function save() {
    if (pw.newPassword.length < 8) return toast('New password must be at least 8 characters', 'error');
    if (pw.newPassword !== (pw.confirmPassword || '')) return toast('New password and confirm password do not match', 'error');
    try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } }); toast('Password changed'); onClose(); }
    catch (e) { toast(e.message, 'error'); }
  }
  return (
    <Modal title="Change password" onClose={onClose} footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button><button className="pw-btn pw-btn--primary" onClick={save}>Update password</button></>}>
      <div className="field"><label htmlFor="cp-cur">Current password</label><PasswordInput id="cp-cur" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></div>
      <div className="field"><label htmlFor="cp-new">New password</label><PasswordInput id="cp-new" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /><span className="hint">At least 8 characters.</span></div>
      <div className="field"><label htmlFor="cp-confirm">Confirm password</label><PasswordInput id="cp-confirm" autoComplete="new-password" value={pw.confirmPassword || ''} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} />{pw.confirmPassword && pw.confirmPassword !== pw.newPassword && <span className="field-error" role="alert">Passwords do not match</span>}</div>
    </Modal>
  );
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening'; };

// Top-right of the admin/employer panel (and of the site header when they are logged in): avatar, greeting and name. Opens on hover (or click/tap, or keyboard).
function PanelUser({ user, onProfile, profileLabel, onLogout, dashboard }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const timer = useRef(null);
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useDismiss(ref, open, setOpen);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 180); };
  const pick = (fn) => () => { setOpen(false); fn(); };
  // Employers see their company's name in the top bar.
  const shown = (user.role === 'employer' && user.company?.name) || user.name;
  return (
    <div className="panel-user" ref={ref} onMouseEnter={show} onMouseLeave={hide}>
      <button type="button" className="panel-user__btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="panel-user__text"><span className="panel-user__hello">{greeting()},</span><strong className="panel-user__name">{shown}</strong></span>
        <span className="user-menu__avatar panel-user__avatar">{user.avatar ? <img src={user.avatar} alt="" /> : initials(shown)}</span>
        <Icon name="chevronDown" size={16} style={{ transition: 'transform .15s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && (
        <div className="user-menu__list" role="menu">
          <div className="user-menu__who"><strong>{user.name}</strong><span>{user.email}</span></div>
          {dashboard && <Link role="menuitem" className="user-menu__item" to={dashboard}><Icon name="home" size={18} />Dashboard</Link>}
          {onProfile && <button role="menuitem" type="button" className="user-menu__item" onClick={pick(onProfile)}><Icon name={user.role === 'employer' ? 'building' : 'user'} size={18} />{profileLabel}</button>}
          {user.role === 'employer' && <Link role="menuitem" className="user-menu__item" to="/plans"><Icon name="star" size={18} />Company plan</Link>}
          <button role="menuitem" type="button" className="user-menu__item user-menu__item--danger" onClick={pick(onLogout)}><Icon name="logout" size={18} />Log out</button>
        </div>
      )}
    </div>
  );
}

// A custom role limits the panel to the menus it grants; "Roles & access" is for full super admins only.
export const canOpen = (user, item) => (item.ownerOnly ? !!user?.access?.owner : item.fullOnly ? !!user?.access?.full : !user?.access || user.access.full || (user.access.menus || []).includes(item.key));

const SideLink = ({ it, sub = false }) => (
  <NavLink to={it.to} end={it.end} className={({ isActive }) => `side-link ${sub ? 'side-link--sub' : ''} ${isActive ? 'active' : ''}`}>
    {!sub && <Icon name={it.icon} />}{it.label}{it.badge ? <span className="status status--rejected" style={{ marginLeft: 'auto' }}>{it.badge}</span> : null}
  </NavLink>
);

// Items sharing a `group` become one collapsible menu (e.g. Users > Manage Users, Roles).
// A group with a single visible item shows as a plain link named after the group.
function navEntries(items) {
  const out = [];
  items.forEach((it) => {
    if (!it.group) return out.push(it);
    let g = out.find((e) => e.label === it.group && e.children);
    if (!g) { g = { label: it.group, icon: it.groupIcon || it.icon, children: [] }; out.push(g); }
    g.children.push(it);
  });
  return out.map((e) => (e.children && e.children.length === 1 ? { ...e.children[0], label: e.label, icon: e.icon } : e));
}

function SideGroup({ label, icon, items, pathname }) {
  const here = items.some((it) => pathname === it.to || pathname.startsWith(`${it.to}/`));
  const [open, setOpen] = useState(here);
  useEffect(() => { if (here) setOpen(true); }, [here]);
  const id = `side-group-${label.toLowerCase().replace(/W+/g, '-')}`;
  return (
    <div className={`side-group ${here ? 'is-here' : ''}`}>
      <button type="button" className="side-link side-group__btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon name={icon} />{label}
        <span className="side-group__chev" style={{ transform: open ? 'rotate(180deg)' : 'none' }}><Icon name="chevronDown" size={16} /></span>
      </button>
      {open && <div id={id} className="side-group__list">{items.map((it) => <SideLink key={it.to} it={it} sub />)}</div>}
    </div>
  );
}

export function PanelLayout({ items: allItems, dark = false, title }) {
  const { user, logout, refresh } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const items = allItems.filter((it) => canOpen(user, it));
  // The section the current page belongs to: the longest menu path that starts the URL.
  const section = [...allItems].sort((a, b) => b.to.length - a.to.length).find((it) => (it.end ? loc.pathname === it.to : loc.pathname === it.to || loc.pathname.startsWith(`${it.to}/`)));
  const blocked = section && !canOpen(user, section) && !(section.key === 'dashboard' && !items.length);
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const { theme, toggle } = useTheme();
  useCloseOnRoute(setOpen);
  const isEmployer = user?.role === 'employer';
  const openProfile = () => (isEmployer ? (canOpen(user, { key: 'company' }) ? nav('/employer/company') : setProfileOpen(true)) : setProfileOpen(true));
  if (blocked) return <Navigate to={items[0]?.to || '/'} replace />;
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
            {navEntries(items.filter((it) => !it.hidden)).map((e) => (e.children
              ? <SideGroup key={e.label} label={e.label} icon={e.icon} items={e.children} pathname={loc.pathname} />
              : <SideLink key={e.to} it={e} />))}
          </nav>
          <div className="side-meta">
            <strong style={{ color: dark ? '#f3f4f6' : 'var(--ink)' }}>{(user?.role === 'employer' && user.company?.name) || user?.name}</strong>
            <span>{user?.email}</span>
            {user?.access?.role && <span className="side-role"><Icon name="key" size={14} />{user.access.role}</span>}
            <button className="side-link" style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }} onClick={() => setPwOpen(true)}><Icon name="shield" />Change password</button>
            <button className="side-link" style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }} onClick={toggle}><Icon name={theme === 'dark' ? 'sun' : 'moon'} />{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>          </div>
        </aside>
        <div className="shell-main">
          <header className="shell-top">
            <button className="pw-menu-btn" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
            <span className="pw-logo shell-top__title">{title}</span>
            {user?.role === 'candidate' && <NotificationBell />}
            {user && <PanelUser user={user} profileLabel={isEmployer && canOpen(user, { key: 'company' }) ? 'Company profile' : 'My profile'} onProfile={openProfile} onLogout={() => { logout(); nav('/'); }} />}
          </header>
          <div className="shell-content"><Outlet /></div>
        </div>
      </div>
      {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
      {profileOpen && user && <UserForm title="My profile" user={user} me={user} onClose={() => setProfileOpen(false)} onSaved={() => { setProfileOpen(false); refresh(); }} />}
    </div>
  );
}
