import { useState } from 'react';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Spinner, Switch, useToast } from '../../components/ui';

const BLANK = { quote: '', name: '', role: '', org: '', field: '', rating: 5, order: 0, visible: true };
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

// Super admin: the quotes in "What our users say" on the home page. Only ones switched on are shown (up to 6, by order).
function EditTestimonial({ item, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({ ...BLANK, ...item }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const body = { quote: f.quote, name: f.name, role: f.role, org: f.org, field: f.field, rating: Number(f.rating), order: Number(f.order) || 0, visible: f.visible };
      if (item?._id) await api(`/admin/testimonials/${item._id}`, { method: 'PATCH', body });
      else await api('/admin/testimonials', { method: 'POST', body });
      toast(item?._id ? 'Testimonial updated' : 'Testimonial added'); onSaved();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  const field = (id, label, input, hint) => <div className="field"><label htmlFor={id}>{label}</label>{input}{hint && <span className="hint">{hint}</span>}</div>;
  return (
    <Modal title={item?._id ? 'Edit testimonial' : 'Add testimonial'} onClose={onClose} footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button><button className="pw-btn pw-btn--primary" form="tm-form" disabled={busy || !f.quote.trim() || !f.name.trim()}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <form id="tm-form" className="form-stack" onSubmit={save}>
        {field('tm-quote', 'Testimonial', <textarea id="tm-quote" className="textarea" required maxLength={400} value={f.quote} onChange={set('quote')} placeholder="What they said about TekTitans" />, `${f.quote.length}/400`)}
        <div className="form-grid">
          {field('tm-name', 'Name', <input id="tm-name" className="input" required maxLength={60} value={f.name} onChange={set('name')} />)}
          {field('tm-role', 'Role', <input id="tm-role" className="input" maxLength={60} value={f.role} onChange={set('role')} placeholder="e.g. Credit Analyst, HR Manager" />)}
          {field('tm-org', 'Company or city', <input id="tm-org" className="input" maxLength={60} value={f.org} onChange={set('org')} placeholder="e.g. Pune" />)}
          {field('tm-field', 'Field tag', <input id="tm-field" className="input" maxLength={30} value={f.field} onChange={set('field')} placeholder="e.g. Banking, IT, Hiring" />)}
          {field('tm-rating', 'Stars', <select id="tm-rating" className="select" value={f.rating} onChange={set('rating')}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</select>)}
          {field('tm-order', 'Order', <input id="tm-order" className="input" type="number" value={f.order} onChange={set('order')} />, 'Lower numbers show first.')}
        </div>
        <Switch checked={!!f.visible} onChange={(v) => setF({ ...f, visible: v })} label="Show on home page" />
      </form>
    </Modal>
  );
}

// Share links: anyone who opens one can give stars and a comment. Answers land below, hidden until switched on.
function ShareLinks() {
  const { data, reload } = useApi('/admin/review-links');
  const toast = useToast();
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const url = (l) => `${window.location.origin}/review/${l.token}`;
  async function create(e) {
    e.preventDefault(); setBusy(true);
    try {
      const { link } = await api('/admin/review-links', { method: 'POST', body: { label } });
      setLabel(''); reload();
      try { await navigator.clipboard.writeText(url(link)); toast('Link created and copied'); } catch { toast('Link created'); }
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  async function copy(l) {
    try { await navigator.clipboard.writeText(url(l)); toast('Link copied'); } catch { toast(url(l)); }
  }
  async function toggle(l) {
    try { await api(`/admin/review-links/${l._id}`, { method: 'PATCH', body: { active: !l.active } }); toast(l.active ? 'Link closed' : 'Link open again'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }
  const items = data?.items || [];
  return (
    <section className="pw-card share-links">
      <div className="share-links__head">
        <div><h2 className="pw-h4" style={{ margin: 0 }}>Share link</h2><p className="pw-support" style={{ margin: '4px 0 0' }}>Send a link on WhatsApp or email. People open it, give stars and a comment, and press Submit. Their review appears in the list below, hidden until you switch it on.</p></div>
        <form className="share-links__form" onSubmit={create}>
          <label className="sr-only" htmlFor="rl-label">Link name</label>
          <input id="rl-label" className="input" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Link name (optional), e.g. Dec candidates" />
          <button className="pw-btn pw-btn--primary" disabled={busy}><Icon name="link" size={18} />{busy ? 'Creating…' : 'Create share link'}</button>
        </form>
      </div>
      {items.length > 0 && (
        <ul className="share-links__list">
          {items.map((l) => (
            <li key={l._id} className={l.active ? '' : 'is-off'}>
              <span className="share-links__text"><strong>{l.label || 'Review link'}</strong><code>{url(l)}</code></span>
              <span className="share-links__count">{l.submissions || 0} {l.submissions === 1 ? 'review' : 'reviews'}</span>
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => copy(l)} disabled={!l.active}><Icon name="share" size={16} />Copy</button>
              <Switch checked={!!l.active} onChange={() => toggle(l)} ariaLabel={`${l.active ? 'Close' : 'Open'} link ${l.label || ''}`} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AdminTestimonials() {
  const { data, loading, error, reload } = useApi('/admin/testimonials');
  const toast = useToast();
  const [edit, setEdit] = useState(null); // {} for a new one
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const items = data?.items || [];
  const shown = items.filter((t) => t.visible).length;

  async function toggle(t) {
    try { await api(`/admin/testimonials/${t._id}`, { method: 'PATCH', body: { visible: !t.visible } }); toast(t.visible ? 'Hidden from home page' : 'Now shows on home page'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function doRemove() {
    setBusy(true);
    try { await api(`/admin/testimonials/${remove._id}`, { method: 'DELETE' }); toast('Testimonial deleted'); setRemove(null); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Testimonials</h1><p className="pw-support">Quotes for "What our users say" on the home page. <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{shown}</strong> shown{shown > 6 ? ' (the first 6 by order appear)' : ''}. With none switched on, the section is hidden.</p></div>
        <button className="pw-btn pw-btn--primary" onClick={() => setEdit({})}><Icon name="plus" size={18} />Add testimonial</button>
      </div>

      <ShareLinks />

      <section className="pw-card dt">
        {!items.length ? <Empty title="No testimonials yet" text="Add what candidates and companies say about TekTitans, then switch on the ones to show." action={<button className="pw-btn pw-btn--primary" onClick={() => setEdit({})}><Icon name="plus" size={18} />Add testimonial</button>} /> : (
          <div className="table-wrap"><table className="table" style={{ minWidth: 820 }}>
            <thead><tr><th>Testimonial</th><th>Person</th><th>Stars</th><th>Order</th><th>Home page</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{items.map((t) => (
              <tr key={t._id}>
                <td style={{ maxWidth: 420 }}><span style={{ fontSize: 14, lineHeight: 1.5 }}>{t.quote}</span></td>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{t.name}</strong><span>{[t.role, t.org].filter(Boolean).join(', ')}{t.field ? ` · ${t.field}` : ''}</span>{t.source === 'link' && <span className="status status--dot status--active" style={{ marginTop: 4, alignSelf: 'flex-start' }} title={t.link?.label ? `From link: ${t.link.label}` : 'Sent from a share link'}>{t.visible ? 'From link' : 'New from link'}</span>}</div></td>
                <td><span style={{ color: '#f5b301', letterSpacing: 1, whiteSpace: 'nowrap' }} aria-label={`${t.rating} out of 5`}>{stars(t.rating || 5)}</span></td>
                <td>{t.order}</td>
                <td><Switch checked={!!t.visible} onChange={() => toggle(t)} ariaLabel={`Show testimonial by ${t.name} on home page`} /></td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  <button className="icon-btn" title="Edit" aria-label={`Edit testimonial by ${t.name}`} onClick={() => setEdit(t)}><Icon name="edit" size={18} /></button>
                  <button className="icon-btn" title="Delete" aria-label={`Delete testimonial by ${t.name}`} style={{ color: 'var(--danger)' }} onClick={() => setRemove(t)}><Icon name="trash" size={18} /></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {edit && <EditTestimonial item={edit._id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {remove && (
        <Modal title="Delete testimonial?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>{busy ? 'Deleting…' : 'Delete'}</button></>}>
          <p>The testimonial by <strong>{remove.name}</strong> will be deleted for good.</p>
        </Modal>
      )}
    </>
  );
}
