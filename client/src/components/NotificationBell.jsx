import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { Icon } from './ui';

const POLL_MS = 60000;
const ago = (d) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(d)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

// Bell with an unread count; opens the latest notifications. Render only for signed-in users.
export default function NotificationBell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  const loc = useLocation();

  const load = useCallback(() => api('/notifications').then(setData).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  function toggle() { if (!open) load(); setOpen(!open); }
  async function openItem(n) {
    if (!n.read) {
      setData((d) => ({ unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x._id === n._id ? { ...x, read: true } : x)) }));
      api(`/notifications/${n._id}/read`, { method: 'POST' }).catch(() => {});
    }
    setOpen(false);
    if (n.link) nav(n.link);
  }
  async function readAll() {
    setData((d) => ({ unread: 0, items: d.items.map((x) => ({ ...x, read: true })) }));
    api('/notifications/read-all', { method: 'POST' }).catch(() => {});
  }

  const { items, unread } = data;
  return (
    <div className="nb" ref={ref}>
      <button type="button" className="theme-btn nb__btn" onClick={toggle} aria-expanded={open} aria-haspopup="true"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications">
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="nb__count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="nb__panel" role="dialog" aria-label="Notifications">
          <div className="nb__head">
            <strong>Notifications</strong>
            {unread > 0 && <button type="button" className="nb__readall" onClick={readAll}>Mark all as read</button>}
          </div>
          {!items.length ? (
            <div className="nb__empty"><Icon name="bell" size={22} /><span>No notifications yet. Updates on your applications appear here.</span></div>
          ) : (
            <ul className="nb__list">
              {items.map((n) => (
                <li key={n._id}>
                  <button type="button" className={`nb__item ${n.read ? '' : 'is-unread'}`} onClick={() => openItem(n)}>
                    <span className="nb__dot" aria-hidden="true" />
                    <span className="nb__body">
                      <strong>{n.title}</strong>
                      {n.text && <span>{n.text}</span>}
                      <small>{ago(n.createdAt)}{n.read ? '' : ' · unread'}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
