import { useEffect, useState } from 'react';
import { useApi, useDebounced } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Spinner, useToast } from '../../components/ui';
import { date, planLength, rupees } from '../../utils';

const AUDIENCE = { all: 'Everyone', candidate: 'Candidates', employer: 'Companies' };
const randomCode = () => `TITAN-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

// Promo codes: make a code, email it to everyone, see how many applied it.
function PromoCodes({ onChange }) {
  const { data, error, reload } = useApi('/admin/promos');
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [confirm, setConfirm] = useState(null); // { promo, total, candidates, employers }
  const [busy, setBusy] = useState(false);
  const items = data?.items || [];
  const sending = items.some((p) => p.sending);
  // While emails go out, refresh the counts every few seconds.
  useEffect(() => { if (!sending) return undefined; const t = setInterval(reload, 4000); return () => clearInterval(t); }, [sending, reload]);

  async function create(e) {
    e.preventDefault(); setBusy(true);
    try {
      await api('/admin/promos', { method: 'POST', body: { code: form.code, days: Number(form.days), audience: form.audience, autoSend: form.autoSend, expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59+05:30` : undefined } });
      toast(`Promo code ${form.code.toUpperCase()} created`); setForm(null); reload();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  async function toggle(p) {
    try { await api(`/admin/promos/${p._id}`, { method: 'PATCH', body: { active: !p.active } }); reload(); } catch (err) { toast(err.message, 'error'); }
  }
  async function setAuto(p) {
    try {
      await api(`/admin/promos/${p._id}`, { method: 'PATCH', body: { autoSend: !p.autoSend } });
      toast(p.autoSend ? `${p.code} will no longer go to new users` : `${p.code} will be emailed to every new user after they verify their email`);
      reload();
    } catch (err) { toast(err.message, 'error'); }
  }
  async function askSend(p) {
    try { setConfirm({ promo: p, ...(await api(`/admin/promos/${p._id}/recipients`)) }); } catch (err) { toast(err.message, 'error'); }
  }
  async function send() {
    setBusy(true);
    try {
      const r = await api(`/admin/promos/${confirm.promo._id}/email`, { method: 'POST', body: { confirm: true } });
      toast(r.queued ? `Sending ${r.queued} emails. The count updates as they go out.` : 'Everyone has already had this email');
      setConfirm(null); reload(); onChange?.();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <section className="pw-card dt promo-table" style={{ marginBottom: 'var(--space-6)' }}>
      <div className="dt__toolbar row-between">
        <div className="stack-1"><h2 className="pw-h4">Promo codes</h2><span className="pw-support">A code gives a free plan for its days. Each candidate and each company can apply it once. After it ends they choose a paid plan. The code marked <strong>New users</strong> is emailed to everyone automatically right after they verify their email.</span></div>
        <button className="pw-btn pw-btn--primary" onClick={() => setForm({ code: randomCode(), days: 90, audience: 'all', expiresAt: '', autoSend: !items.some((x) => x.autoSend) })}><Icon name="plus" size={18} />New code</button>
      </div>
      {error && !data ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Spinner /> : !items.length ? <Empty title="No promo codes yet" text="Make a code, then email it to your candidates and companies." /> : (
        <div className="table-wrap"><table className="table" style={{ minWidth: 1080 }}>
          <thead><tr><th>Code</th><th>Free for</th><th>For</th><th>Apply by</th><th>Emailed</th><th>Applied</th><th>Status</th><th>New users</th><th aria-label="Actions" /></tr></thead>
          <tbody>{items.map((p) => (
            <tr key={p._id}>
              <td><span className="promo-code">{p.code}</span></td>
              <td>{planLength(p.days)}</td>
              <td>{AUDIENCE[p.audience]}</td>
              <td>{p.expiresAt ? date(p.expiresAt) : 'No end'}</td>
              <td style={{ fontVariantNumeric: 'tabular-nums' }}>{p.emailedCount}{p.sending ? ' · sending…' : ''}{p.lastError ? <span className="hint" style={{ display: 'block', color: 'var(--danger, #b42318)' }}>{p.lastError}</span> : null}</td>
              <td style={{ fontVariantNumeric: 'tabular-nums' }}>{p.redemptions}</td>
              <td><span className={`status status--dot status--${p.active ? 'active' : 'blocked'}`}>{p.active ? 'On' : 'Off'}</span></td>
              <td><label className="row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap', whiteSpace: 'nowrap', cursor: p.active ? 'pointer' : 'not-allowed' }} title="Email this code to every new user after they verify their email">
                <input type="checkbox" checked={!!p.autoSend} disabled={!p.active && !p.autoSend} onChange={() => setAuto(p)} />{p.autoSend ? 'Auto-sent' : 'Off'}
              </label></td>
              <td><div className="row" style={{ gap: 'var(--space-2)', justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                <button className="pw-btn pw-btn--secondary pw-btn--sm" disabled={!p.active || p.sending} onClick={() => askSend(p)}><Icon name="mail" size={16} />Email to users</button>
                <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => toggle(p)}>{p.active ? 'Turn off' : 'Turn on'}</button>
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}

      {form && (
        <Modal title="New promo code" onClose={() => setForm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setForm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" form="promo-form" disabled={busy || !form.code.trim()}>{busy ? 'Creating…' : 'Create code'}</button></>}>
          <form id="promo-form" className="form-stack" onSubmit={create}>
            <div className="field"><label htmlFor="pc-code">Code<span className="req" aria-hidden="true">*</span></label><input id="pc-code" className="input" required maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9-]{3,29}" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /><span className="hint">4 to 30 letters, numbers or dashes.</span></div>
            <div className="form-grid">
              <div className="field"><label htmlFor="pc-days">Free days<span className="req" aria-hidden="true">*</span></label><input id="pc-days" className="input" type="number" min={1} max={730} required value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /><span className="hint">90 days = {planLength(90)}. Now: {planLength(Number(form.days)) || '—'}.</span></div>
              <div className="field"><label htmlFor="pc-aud">For</label><select id="pc-aud" className="select" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>{Object.entries(AUDIENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            </div>
            <div className="field"><label htmlFor="pc-exp">Last date to apply</label><input id="pc-exp" className="input" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /><span className="hint">Leave empty for no end date.</span></div>
            <label style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-start', flexWrap: 'nowrap', fontWeight: 400 }}><input type="checkbox" checked={!!form.autoSend} onChange={(e) => setForm({ ...form, autoSend: e.target.checked })} style={{ marginTop: 4, flex: 'none', width: 16 }} /><span style={{ flex: 1 }}>Email this code to every new user right after they verify their email<span className="hint" style={{ display: 'block' }}>Only one code can do this. Ticking it here moves it from any other code.</span></span></label>
          </form>
        </Modal>
      )}

      {confirm && (
        <Modal title={`Email ${confirm.promo.code}?`} onClose={() => setConfirm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setConfirm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy || !confirm.total} onClick={send}>{busy ? 'Starting…' : `Send ${confirm.total} emails`}</button></>}>
          {confirm.total
            ? <p>This sends the code to <strong>{confirm.total}</strong> {confirm.total === 1 ? 'person' : 'people'} ({confirm.candidates} candidates, {confirm.employers} company users) who have not had it yet. Emails cannot be taken back once sent.</p>
            : <p>Everyone this code is for has already had the email.</p>}
        </Modal>
      )}
    </section>
  );
}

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
        <div><h1 className="pw-h2">Plans &amp; pricing</h1><p className="pw-support">Candidates and companies choose one of these plans after sign-up. Set a separate price for each. Price changes apply to plans chosen from now on. Paid plans are paid online through Razorpay; the Payment column shows which were paid. Value of plans chosen: <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{rupees(total)}</strong>.</p></div>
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

      <PromoCodes onChange={subs.reload} />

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
              <option value="">All plans</option>{items.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}<option value="promo">Promo code</option>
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
