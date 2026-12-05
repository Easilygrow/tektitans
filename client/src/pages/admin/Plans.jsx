import { useState } from 'react';
import { useApi, useDebounced } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Spinner, useToast } from '../../components/ui';
import { date, planLength, rupees } from '../../utils';

const PAYMENT = { free: ['Free', 'active'], skipped: ['Not collected', 'pending'], paid: ['Paid', 'active'] };

// Super admin: set the price and length of the plans shown after sign-up, and see who chose what.
export default function AdminPlans() {
  const { data, loading, error, reload } = useApi('/admin/plans');
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [audience, setAudience] = useState('');
  const [plan, setPlan] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim(), 300);
  const subs = useApi(`/admin/subscriptions${qs({ audience, plan, q, page, limit: 10 })}`);

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      await api(`/admin/plans/${form.key}`, { method: 'PATCH', body: { name: form.name, description: form.description, days: Number(form.days), candidatePrice: Number(form.candidatePrice), employerPrice: Number(form.employerPrice), active: form.active } });
      toast(`${form.name} updated. New prices apply to plans chosen from now on.`); setForm(null); reload();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;
  const items = data?.items || [];
  const total = items.reduce((s, p) => s + p.amount, 0);
  const sd = subs.data;

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Plans &amp; pricing</h1><p className="pw-support">Candidates and companies choose one of these plans after sign-up. Set a separate price for each. Price changes apply to plans chosen from now on. Online payment is not live yet, so plans start without payment. Value of plans chosen: <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{rupees(total)}</strong>.</p></div>
      </div>

      <div className="sp-admin-grid">
        {items.map((p) => (
          <article key={p.key} className={`pw-card sp-admin-card ${p.active ? '' : 'is-off'}`}>
            <div className="row-between" style={{ alignItems: 'flex-start' }}>
              <div className="stack-1"><h2 className="pw-h4">{p.name}</h2><span className="pw-support">{planLength(p.days)} · {p.days} days</span></div>
              <button className="icon-btn" title="Edit" aria-label={`Edit ${p.name}`} onClick={() => setForm({ ...p })}><Icon name="edit" size={18} /></button>
            </div>
            <div className="sp-prices">
              <div><span className="pw-label">Candidate</span><strong>{rupees(p.candidatePrice)}</strong></div>
              <div><span className="pw-label">Company</span><strong>{rupees(p.employerPrice)}</strong></div>
            </div>
            <div className="sp-meta">
              <span><Icon name="user" size={16} />{p.candidates} {p.candidates === 1 ? 'candidate' : 'candidates'}</span>
              <span><Icon name="building" size={16} />{p.companies} {p.companies === 1 ? 'company' : 'companies'}</span>
              {!p.active && <span className="status status--dot status--blocked">Hidden</span>}
            </div>
          </article>
        ))}
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <div className="dt__search" role="search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="sp-search">Search subscribers</label>
              <input id="sp-search" className="input" placeholder="Search name, email or company" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <label className="sr-only" htmlFor="sp-aud">Type</label>
            <select id="sp-aud" className="select" style={{ width: 'auto' }} value={audience} onChange={(e) => { setAudience(e.target.value); setPage(1); }}>
              <option value="">Candidates &amp; companies</option><option value="candidate">Candidates</option><option value="employer">Companies</option>
            </select>
            <label className="sr-only" htmlFor="sp-plan">Plan</label>
            <select id="sp-plan" className="select" style={{ width: 'auto' }} value={plan} onChange={(e) => { setPlan(e.target.value); setPage(1); }}>
              <option value="">All plans</option>{items.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            </select>
          </div>
        </div>
        {subs.error && !sd ? <ErrorBox error={subs.error} onRetry={subs.reload} /> : !sd ? <Spinner /> : !sd.items.length ? <Empty title="No subscriptions yet" text={q || audience || plan ? 'Try a different search or filter.' : 'Plans chosen after sign-up show here.'} /> : (
          <div className="table-wrap" style={{ opacity: subs.loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 820 }}>
            <thead><tr><th>Subscriber</th><th>Type</th><th>Plan</th><th>Price</th><th>Payment</th><th>Started</th><th>Ends</th></tr></thead>
            <tbody>{sd.items.map((s) => (
              <tr key={s._id}>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{s.audience === 'employer' ? s.company?.name || '—' : s.user?.name || '—'}</strong><span>{s.user?.email}</span></div></td>
                <td>{s.audience === 'employer' ? 'Company' : 'Candidate'}</td>
                <td>{s.name}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{rupees(s.price)}</td>
                <td><span className={`status status--dot status--${(PAYMENT[s.payment] || PAYMENT.skipped)[1]}`}>{(PAYMENT[s.payment] || PAYMENT.skipped)[0]}</span></td>
                <td>{date(s.startedAt)}</td>
                <td>{date(s.endsAt)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {sd && sd.pages > 1 && (
          <div className="dt__pager row-between" style={{ padding: 'var(--space-4) var(--space-6)' }}>
            <span className="pw-support">Page {sd.page} of {sd.pages} · {sd.total} total</span>
            <div className="row" style={{ gap: 'var(--space-2)' }}>
              <button className="icon-btn" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevronLeft" size={18} /></button>
              <button className="icon-btn" aria-label="Next page" disabled={page >= sd.pages} onClick={() => setPage(page + 1)}><Icon name="chevronRight" size={18} /></button>
            </div>
          </div>
        )}
      </section>

      {form && (
        <Modal title={`Edit ${form.name}`} onClose={() => setForm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setForm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" form="sp-form" disabled={busy || !String(form.name).trim()}>{busy ? 'Saving…' : 'Save'}</button></>}>
          <form id="sp-form" className="form-stack" onSubmit={save}>
            <div className="field"><label htmlFor="sp-name">Plan name<span className="req" aria-hidden="true">*</span></label><input id="sp-name" className="input" required maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="sp-desc">Short description</label><input id="sp-desc" className="input" maxLength={200} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="form-grid">
              <div className="field"><label htmlFor="sp-cp">Candidate price (₹)<span className="req" aria-hidden="true">*</span></label><input id="sp-cp" className="input" type="number" min={0} step={1} required inputMode="numeric" value={form.candidatePrice} onChange={(e) => setForm({ ...form, candidatePrice: e.target.value })} /><span className="hint">0 makes it free.</span></div>
              <div className="field"><label htmlFor="sp-ep">Company price (₹)<span className="req" aria-hidden="true">*</span></label><input id="sp-ep" className="input" type="number" min={0} step={1} required inputMode="numeric" value={form.employerPrice} onChange={(e) => setForm({ ...form, employerPrice: e.target.value })} /></div>
            </div>
            <div className="field"><label htmlFor="sp-days">Length (days)<span className="req" aria-hidden="true">*</span></label><input id="sp-days" className="input" type="number" min={1} max={3650} step={1} required value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /><span className="hint">Shown as “{planLength(Number(form.days)) || '—'}”.</span></div>
            <label className="row" style={{ gap: 'var(--space-2)' }}><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Show this plan to new subscribers</label>
          </form>
        </Modal>
      )}
    </>
  );
}
