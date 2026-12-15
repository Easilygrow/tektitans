import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { stepTrack } from '../utils';

/* ---------- icons (stroke, currentColor) ---------- */
const P = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  filter: <><path d="M4 6h16" /><path d="M7 12h10" /><path d="M10 18h4" /></>,
  bookmark: <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />,
  key: <><circle cx="7.5" cy="15.5" r="4.5" /><path d="m10.7 12.3 9.8-9.8M17 6l3 3M15 8l2 2" /></>,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="M5 12l5 5L20 7" />,
  home: <><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  building: <><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3" /></>,
  shield: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  list: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  download: <><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  logout: <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></>,
  code: <path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  badge: <><path d="M12 2l2.4 2.1 3.2-.3.9 3.1 2.8 1.6-1.1 3 1.1 3-2.8 1.6-.9 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.9-3.1-2.8-1.6 1.1-3-1.1-3 2.8-1.6.9-3.1 3.2.3z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 3 2 21h20z" /><path d="M12 10v5M12 18h.01" /></>,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  chevronLeft: <path d="m15 6-6 6 6 6" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" /></>,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  file: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /></>,
  github: <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />,
  linkedin: <><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z" /><rect x="2" y="9" width="4" height="12" /><circle cx="4" cy="4" r="2" /></>,
  mapPin: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" /></>,
  graduation: <><path d="M22 10 12 5 2 10l10 5 10-5z" /><path d="M6 12v5c3 2 9 2 12 0v-5M22 10v6" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 16v-5M12 8h.01" /></>,
  save: <><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M7 3v5h8M7 21v-7h10v7" /></>,
  send: <><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" /></>,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  book: <><path d="M2 5c3-1.5 6.5-1.5 10 1 3.5-2.5 7-2.5 10-1v14c-3-1.5-6.5-1.5-10 1-3.5-2.5-7-2.5-10-1z" /><path d="M12 6v14" /></>,
  rocket: <><path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2c.8-.8.8-2.2 0-3s-2.2-.8-3 0z" /><path d="M9 13l2 2c4-1.5 8-5.5 9-11-5.5 1-9.5 5-11 9z" /><path d="M14 10h.01M9 13l-3.5-.5L8 9h4M11 15l.5 3.5L15 16v-4" /></>,
  layers: <><path d="M12 3 2 8l10 5 10-5z" /><path d="m2 13 10 5 10-5M2 18l10 5 10-5" /></>,
  expand: <><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></>,
  monitor: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
  zap: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  play: <path d="M7 4v16l13-8z" />,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  message: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
  moreV: <><circle cx="12" cy="5" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="19" r="1.4" fill="currentColor" /></>,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  grid: <><rect x="3" y="3" width="7.5" height="7.5" rx="1.5" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" /></>,
  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 12l2 2 4-4M9 17h6" /></>,
  checkCircle: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  userPlus: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" /></>,
  trendUp: <><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  coins: <><ellipse cx="9" cy="7" rx="6" ry="3" /><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7" /><path d="M9 14v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.6-2.4-2.9-5.5-3" /></>,
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" /></>,
  volume: <><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></>,
  sms: <><path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-5 4V5a1 1 0 0 1 1-1z" /><path d="M8 9h8M8 13h5" /></>,
  power: <><path d="M12 2v10" /><path d="M18.4 6.6a9 9 0 1 1-12.8 0" /></>,
  rupee: <path d="M6 4h12M6 9h12M14 20 7 13h2a4.5 4.5 0 0 0 0-9" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" /></>,
  sparkle: <><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v8h14v-8M12 8v12M12 8H8.5a2.5 2.5 0 1 1 0-5C11 3 12 8 12 8zM12 8h3.5a2.5 2.5 0 1 0 0-5C13 3 12 8 12 8z" /></>
};
export function Icon({ name, size = 20, label, strokeWidth = 2, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" style={style} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      {P[name]}
    </svg>
  );
}

/* ---------- toast ---------- */
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, type = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setItems((xs) => [...xs, { id, message, type }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast ${t.type === 'error' ? 'toast--error' : ''}`}>{t.message}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- small pieces ---------- */
export const Spinner = () => <div className="center-pad"><div className="spinner" role="status" aria-label="Loading" /></div>;
export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="callout callout--danger" role="alert">
      <Icon name="alert" />
      <div className="stack-2"><span>{error.message}</span>{onRetry && <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={onRetry}>Try again</button>}</div>
    </div>
  );
}
export const Status = ({ value, children }) => <span className={`status status--${value}`}>{children || value}</span>;

export function MatchMeter({ match, qualifies }) {
  if (match === null || match === undefined) return null;
  const ok = qualifies;
  return (
    <div className={`meter ${ok ? 'meter--ok' : 'meter--low'}`}>
      <span className="meter__label">{match}% · {ok ? 'you qualify' : 'below cutoff · test optional'}</span>
      <div className="meter__track" role="progressbar" aria-label="Skill match" aria-valuenow={match} aria-valuemin={0} aria-valuemax={100}>
        <div className="meter__fill" style={{ width: `${Math.max(2, match)}%` }} />
      </div>
    </div>
  );
}

export function Switch({ checked, onChange, label, ariaLabel, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label ? undefined : ariaLabel} className="switch" onClick={() => onChange(!checked)} disabled={disabled}>
      <span className="switch__track"><span className="switch__thumb" /></span>
      {label && <span>{label}</span>}
    </button>
  );
}

// Progress bar for an application; follows the job's own selection steps when the job has them.
export function Steps({ app, job }) {
  const { labels, n, rejected } = stepTrack(app, job || app.job);
  return (
    <div className={`steps ${rejected ? 'is-rejected' : ''}`} role="img" title={labels[n - 1]} aria-label={rejected ? `Rejected after ${labels[n - 1]}` : `Step ${n} of ${labels.length}: ${labels[n - 1]}`} style={{ '--steps': labels.length }}>
      {labels.map((s, i) => <span key={s} className={i < n ? 'on' : ''} />)}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide, width }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Runs once per open: re-running on every parent render would steal focus while typing.
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('input, select, textarea, button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    // Keep the page behind from scrolling. Pad by the scrollbar width so the page does not shift sideways.
    const body = document.body;
    const prevOverflow = body.style.overflow;
    const prevPad = body.style.paddingRight;
    const bar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = 'hidden';
    if (bar > 0) body.style.paddingRight = `${bar}px`;
    return () => {
      document.removeEventListener('keydown', onKey);
      body.style.overflow = prevOverflow; body.style.paddingRight = prevPad;
      prev?.focus?.();
    };
  }, []);
  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={ref} style={width ? { maxWidth: width } : wide ? { maxWidth: 760 } : undefined}>
        <div className="row-between"><h2 id="modal-title" className="pw-h4">{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        {children}
        {footer && <div className="pw-actions" style={{ justifyContent: 'flex-end' }}>{footer}</div>}
      </div>
    </div>
  );
}

export const PAGE_SIZES = [10, 20, 50];

// Page numbers to show: always first and last, the current page and its neighbours, '…' for gaps.
function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => set.add(n));
  const out = []; let prev = 0;
  [...set].sort((a, b) => a - b).forEach((n) => {
    if (n - prev === 2) out.push(n - 1); // a one-page gap shows the page instead of '…'
    else if (n - prev > 2) out.push('gap' + n);
    out.push(n); prev = n;
  });
  return out;
}

// "Showing 1–10 of 16  ‹ 1 2 ›  [10 / page]". Leave out onLimit to hide the page-size picker.
export function Pager({ page, total, limit, onPage, onLimit, sizes = PAGE_SIZES }) {
  if (!total) return null;
  const pages = Math.max(1, Math.ceil(total / limit));
  const cur = Math.min(Math.max(1, Number(page) || 1), pages);
  const from = (cur - 1) * limit + 1;
  const to = Math.min(total, cur * limit);
  return (
    <nav className="pager" aria-label="Pagination">
      <p className="pager__info">Showing <strong>{from}–{to}</strong> of <strong>{total}</strong></p>
      <div className="pager__controls">
        {pages > 1 && (
          <div className="pager__pages">
            <button className="pager__btn" aria-label="Previous page" disabled={cur <= 1} onClick={() => onPage(cur - 1)}><Icon name="chevronLeft" size={18} /></button>
            {pageList(cur, pages).map((n) => (typeof n === 'string'
              ? <span key={n} className="pager__gap" aria-hidden="true">…</span>
              : <button key={n} className="pager__btn" aria-label={`Page ${n}`} aria-current={n === cur ? 'page' : undefined} onClick={() => n !== cur && onPage(n)}>{n}</button>))}
            <button className="pager__btn" aria-label="Next page" disabled={cur >= pages} onClick={() => onPage(cur + 1)}><Icon name="chevronRight" size={18} /></button>
          </div>
        )}
        {onLimit && (
          <select className="select pager__size" aria-label="Items per page" value={limit} onChange={(e) => onLimit(Number(e.target.value))}>
            {sizes.map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
        )}
      </div>
    </nav>
  );
}

// Client-side paging for lists the API returns in full. Goes back to page 1 when resetKey changes (e.g. a filter).
export function usePaged(items, { initialLimit = PAGE_SIZES[0], resetKey } = {}) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(initialLimit);
  useEffect(() => { setPage(1); }, [resetKey]);
  const list = items || [];
  const pages = Math.max(1, Math.ceil(list.length / limit));
  const cur = Math.min(page, pages);
  return {
    items: list.slice((cur - 1) * limit, cur * limit),
    pager: { page: cur, total: list.length, limit, onPage: setPage, onLimit: (n) => { setLimit(n); setPage(1); } }
  };
}

export function Empty({ title, text, action }) {
  return (
    <div className="empty">
      <strong style={{ color: 'var(--ink)', fontSize: 17 }}>{title}</strong>
      {text && <span className="pw-support">{text}</span>}
      {action}
    </div>
  );
}

export const LogoTile = ({ name, jobId }) => <CompanyLogo className="logo-tile" name={name} jobId={jobId} />;

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
// The company's first letter, with its logo laid over it once the image loads (no logo: the letter stays).
export function CompanyLogo({ className, name, jobId }) {
  const [state, setState] = useState('loading'); // loading | ok | none
  const src = jobId && jobId !== 'preview' ? `${API_BASE}/api/meta/jobs/${jobId}/logo` : null;
  return (
    <span className={`${className} co-mark ${state === 'ok' ? 'has-logo' : ''}`} aria-hidden="true">
      {(name || '?').trim()[0]?.toUpperCase()}
      {src && state !== 'none' && <img src={src} alt="" loading="lazy" onLoad={() => setState('ok')} onError={() => setState('none')} />}
    </span>
  );
}
export const TextLink = ({ to, children }) => <Link to={to} style={{ fontWeight: 600, textDecoration: 'none', fontSize: 15 }}>{children}</Link>;

// Password box with a show / hide eye button.
export function PasswordInput({ id, value, onChange, autoComplete, minLength, required, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-wrap">
      <input id={id} className="input" type={show ? 'text' : 'password'} autoComplete={autoComplete} minLength={minLength} required={required} placeholder={placeholder} value={value} onChange={onChange} />
      <button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}><Icon name={show ? 'eyeOff' : 'eye'} size={18} /></button>
    </div>
  );
}

// "⋮" button that opens a list of actions for a table row. Placed against the window so a sideways-scrolling table does not cut it off.
// items: [{ icon, label, onClick, tone: 'danger' | 'accent', hidden }]
export function RowMenu({ label, items }) {
  const [open, setOpen] = useState(null); // { top | bottom, right } while open
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(null); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(null); };
    const close = () => setOpen(null);
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);
  const shown = items.filter((i) => !i.hidden);
  return (
    <div className="cd-menu" ref={ref}>
      <button type="button" className="icon-btn row-menu__btn" title="Actions" aria-label={label} aria-haspopup="menu" aria-expanded={!!open} onClick={(e) => {
        if (open) { setOpen(null); return; }
        const b = e.currentTarget.getBoundingClientRect();
        const up = b.bottom + shown.length * 40 + 16 > window.innerHeight; // not enough room below: open upwards
        setOpen(up ? { bottom: window.innerHeight - b.top + 4, right: window.innerWidth - b.right } : { top: b.bottom + 4, right: window.innerWidth - b.right });
      }}><Icon name="moreV" size={20} /></button>
      {open && (
        <div className="cd-menu__list" role="menu" style={open}>
          {shown.map((i) => (
            <button key={i.label} type="button" role="menuitem" className={i.tone ? `is-${i.tone}` : undefined} onClick={() => { setOpen(null); i.onClick(); }}>
              <Icon name={i.icon} size={16} />{i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
