import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, usePaged, useToast } from '../../components/ui';
import { date } from '../../utils';
import DocViewer from './DocViewer';
import { INDIA_CITIES as CITIES, INDIA_STATES as STATES } from '../../data/indiaCities';

const EDIT_FIELDS = ['name', 'website', 'gstNumber', 'type', 'typeOther', 'industry', 'size', 'domainEmail', 'country', 'state', 'city', 'pinCode', 'address', 'about'];
const TYPES = [['startup', 'Startup'], ['product', 'Product'], ['service', 'IT services'], ['mnc', 'MNC'], ['other', 'Other']];
const getDoc = (c, toast) => download(`/admin/companies/${c._id}/document`, c.document.name).catch((e) => toast(e.message, 'error'));

// Super admin: edit a company's details.
function EditCompany({ company, onClose, onSaved, onView }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({ ...Object.fromEntries(EDIT_FIELDS.map((k) => [k, company[k] ?? ''])), country: company.country || 'India' }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cities = CITIES[f.state] || [];
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const body = { ...f, gstNumber: f.gstNumber.toUpperCase() };
      if (body.type !== 'other') body.typeOther = '';
      await api(`/admin/companies/${company._id}`, { method: 'PATCH', body });
      toast(`${f.name} updated`); onSaved();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  const field = (id, label, input) => <div className="field"><label htmlFor={id}>{label}</label>{input}</div>;
  return (
    <Modal title={`Edit ${company.name}`} onClose={onClose} footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button><button className="pw-btn pw-btn--primary" form="ce-form" disabled={busy || !f.name.trim()}>{busy ? 'Saving…' : 'Save changes'}</button></>}>
      <form id="ce-form" className="form-stack" onSubmit={save}>
        <div className="form-grid">
          {field('ce-name', 'Company name', <input id="ce-name" className="input" required value={f.name} onChange={set('name')} />)}
          {field('ce-web', 'Website', <input id="ce-web" className="input" value={f.website} onChange={set('website')} placeholder="https://" />)}
          {field('ce-gst', 'GSTIN', <input id="ce-gst" className="input" maxLength={15} value={f.gstNumber} onChange={(e) => setF({ ...f, gstNumber: e.target.value.toUpperCase().replace(/\s/g, '') })} />)}
          {field('ce-email', 'Company email', <input id="ce-email" className="input" type="email" value={f.domainEmail} onChange={set('domainEmail')} />)}
          {field('ce-type', 'Company type', <><select id="ce-type" className="select" value={f.type} onChange={set('type')}><option value="">Select</option>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            {f.type === 'other' && <input className="input" style={{ marginTop: 'var(--space-2)' }} aria-label="Other company type" maxLength={60} value={f.typeOther} onChange={set('typeOther')} placeholder="e.g. NGO, Consultancy" />}</>)}
          {field('ce-ind', 'Industry', <input id="ce-ind" className="input" value={f.industry} onChange={set('industry')} />)}
          {field('ce-size', 'Team size', <select id="ce-size" className="select" value={f.size} onChange={set('size')}><option value="">Select</option>{['1-10', '11-50', '51-200', '201-1000', '1000+'].map((x) => <option key={x} value={x}>{x}</option>)}</select>)}
          {field('ce-country', 'Country', <select id="ce-country" className="select" value={f.country} onChange={set('country')}><option value="India">India</option></select>)}
          {field('ce-state', 'State', <select id="ce-state" className="select" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value, city: '' })}><option value="">Select state</option>{STATES.map((x) => <option key={x} value={x}>{x}</option>)}</select>)}
          {field('ce-city', 'City', <><input id="ce-city" className="input" list="ce-cities" value={f.city} onChange={set('city')} placeholder={f.state ? 'Choose or type a city' : 'Select a state first'} /><datalist id="ce-cities">{cities.map((x) => <option key={x} value={x} />)}</datalist></>)}
          {field('ce-pin', 'PIN code', <input id="ce-pin" className="input" inputMode="numeric" maxLength={6} value={f.pinCode} onChange={(e) => setF({ ...f, pinCode: e.target.value.replace(/\D/g, '').slice(0, 6) })} />)}
        </div>
        {field('ce-address', 'Address', <textarea id="ce-address" className="textarea" style={{ minHeight: 80 }} maxLength={300} value={f.address} onChange={set('address')} />)}
        {field('ce-about', 'About the company', <textarea id="ce-about" className="textarea" maxLength={1200} value={f.about} onChange={set('about')} />)}
        <div className="field"><span className="field-label">Business document</span>
          {company.document?.name
            ? <div className="co-doc"><span className="co-doc__icon"><Icon name="file" size={22} /></span><div className="co-doc__text"><strong>{company.document.name}</strong><span className="hint">{company.document.kind} · uploaded {date(company.document.uploadedAt)}</span></div><div className="row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap' }}><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => onView(company)}><Icon name="eye" size={16} />View</button><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => getDoc(company, toast)}><Icon name="download" size={16} />Download</button></div></div>
            : <span className="hint">Not uploaded yet.</span>}
        </div>
      </form>
    </Modal>
  );
}

const VERIFICATION = [['', 'All statuses'], ['verified', 'Verified'], ['pending', 'Pending'], ['rejected', 'Rejected']];
const Check =({ ok, label }) => <span className="row" style={{ gap: 6, fontSize: 14, color: ok ? 'var(--accent)' : 'var(--ink-subtle)' }}><Icon name={ok ? 'check' : 'close'} size={16} />{label}</span>;

export default function AdminCompanies() {
  const [params, setParams] = useSearchParams();
  const verification = params.get('verification') || '';
  const q = params.get('q') || '';
  const [search, setSearch] = useState(q);
  const { data, loading, error, reload } = useApi(`/admin/companies${qs({ verification, q })}`);
  const toast = useToast();
  const paged = usePaged(data?.items, { resetKey: `${verification}|${q}` });
  const go = (patch) => {
    const next = { verification, q, ...patch };
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)));
  };
  const [reject, setReject] = useState(null);
  const [edit, setEdit] = useState(null);
  const [confirm, setConfirm] = useState(null); // { c, kind: 'status' | 'payment' }
  const [busy, setBusy] = useState(false);

  // Make a company inactive/active, or ask it to pay (its free trial or promo plan stops counting).
  async function control() {
    const { c, kind } = confirm;
    setBusy(true);
    try {
      if (kind === 'status') {
        const next = c.status === 'inactive' ? 'active' : 'inactive';
        const r = await api(`/admin/companies/${c._id}/status`, { method: 'POST', body: { status: next } });
        toast(next === 'inactive' ? `${c.name} is inactive${r.jobs ? `. ${r.jobs} live ${r.jobs === 1 ? 'job' : 'jobs'} closed.` : ''}` : `${c.name} is active again${r.jobs ? `. ${r.jobs} ${r.jobs === 1 ? 'job' : 'jobs'} reopened.` : ''}`);
      } else {
        await api(`/admin/companies/${c._id}/payment-due`, { method: 'POST', body: { due: !c.paymentDue } });
        toast(c.paymentDue ? `Payment request for ${c.name} removed` : `${c.name} must buy a paid plan at next login`);
      }
      setConfirm(null); reload();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const [doc, setDoc] = useState(null); // company whose business document is open

  // Show or hide the company's logo in "Companies hiring on TekTitans" on the home page.
  async function toggleHome(c) {
    try {
      await api(`/admin/companies/${c._id}/home`, { method: 'POST', body: { show: !c.showOnHome } });
      toast(c.showOnHome ? `${c.name} removed from the home page` : `${c.name} now shows on the home page${c.status === 'inactive' ? ' (once it is active)' : ''}`);
      reload();
    } catch (e) { toast(e.message, 'error'); }
  }

  async function act(c, action, note) {
    try { await api(`/admin/companies/${c._id}/verify`, { method: 'POST', body: { action, note } }); toast(action === 'verify' ? `${c.name} verified` : `${c.name} rejected`); setReject(null); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Employer verification</h1><p className="pw-support">Check GSTIN, business document, company domain email and website before verifying. Use the home icon to show a company's logo on the home page.{data ? <> <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.items.length}</strong> {data.items.length === 1 ? 'company' : 'companies'}.</> : ''}</p></div>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <form className="dt__search" role="search" onSubmit={(e) => { e.preventDefault(); go({ q: search.trim() }); }}>
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="c-q">Search companies</label>
              <input id="c-q" className="input" placeholder="Search by company name" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value && q) go({ q: '' }); }} />
            </div>
            <button className="pw-btn pw-btn--primary"><Icon name="search" size={18} />Search</button>
            <label className="sr-only" htmlFor="c-status">Status</label>
            <select id="c-status" className="select" style={{ width: 'auto' }} value={verification} onChange={(e) => go({ verification: e.target.value })}>{VERIFICATION.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select>
          </form>
        </div>

        {error && <div style={{ padding: '0 var(--space-6) var(--space-6)' }}><ErrorBox error={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty title="No companies found" text={q || verification ? 'Try a different search or status.' : 'Nothing to review.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 1160 }}>
            <thead><tr><th>Company</th><th>Owner</th><th>Checks</th><th>Jobs</th><th>Plan</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{paged.items.map((c) => (
              <tr key={c._id}>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{c.name}</strong><span>{[c.city && [c.city, c.state, c.pinCode].filter(Boolean).join(', '), c.gstNumber && `GSTIN ${c.gstNumber}`].filter(Boolean).join(' · ')} · joined {date(c.createdAt)}</span>{c.address && <span style={{ fontSize: 13 }}>{c.address}</span>}{c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>{c.website}</a>}</div></td>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{c.owner?.name || '—'}</strong><span>{c.owner?.email}</span></div></td>
                <td><div className="stack-2" style={{ gap: 4 }}><Check ok={c.checks.gst} label="GSTIN format" /><Check ok={c.checks.domainEmail} label="Domain email" /><Check ok={c.checks.website} label="Website" /><Check ok={c.checks.document} label="Document" />
                  {c.document?.name && <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" style={{ alignSelf: 'flex-start', paddingInline: 0, height: 'auto' }} title="View or download" aria-label={`View document of ${c.name}`} onClick={() => setDoc(c)}><Icon name="eye" size={16} />{c.document.kind || 'Document'}</button>}</div></td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{c.jobs ? <Link className="co-jobs-link" to={`/admin/jobs?company=${c._id}&cname=${encodeURIComponent(c.name)}`} title={`See all jobs of ${c.name}`}>{c.jobs}</Link> : 0}</td>
                <td><div className="cell-title" style={{ minWidth: 120 }}>{c.subscription?.plan ? <><strong style={{ fontWeight: 500 }}>{c.subscription.name || c.subscription.plan}</strong><span>{c.subscription.price ? 'Paid' : 'Free'} · {new Date(c.subscription.endsAt) > new Date() ? `till ${date(c.subscription.endsAt)}` : 'ended'}</span></> : <span className="muted">No plan</span>}{c.paymentDue && <span className="status status--dot status--blocked" style={{ marginTop: 4, alignSelf: 'flex-start' }}>Payment pending</span>}</div></td>
                <td><div className="stack-2" style={{ gap: 6 }}><Status value={c.verification} />{c.status === 'inactive' && <span className="status status--dot status--blocked">Inactive</span>}{c.showOnHome && <span className="status status--dot status--active" title="Logo shows on the home page">On home page</span>}</div></td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  <button className="icon-btn" title="Edit details" aria-label={`Edit ${c.name}`} onClick={() => setEdit(c)}><Icon name="edit" size={18} /></button>
                  <button className="icon-btn" title={c.showOnHome ? 'Hide from home page' : 'Show logo on home page'} aria-label={`${c.showOnHome ? 'Hide from home page' : 'Show on home page'}: ${c.name}`} aria-pressed={!!c.showOnHome} style={{ color: c.showOnHome ? 'var(--accent)' : undefined }} onClick={() => toggleHome(c)}><Icon name="home" size={18} /></button>
                  <button className="icon-btn" title={c.paymentDue ? 'Remove payment request' : 'Ask for payment (paid plan needed)'} aria-label={`${c.paymentDue ? 'Remove payment request for' : 'Ask for payment from'} ${c.name}`} aria-pressed={!!c.paymentDue} style={{ color: c.paymentDue ? 'var(--danger)' : undefined }} onClick={() => setConfirm({ c, kind: 'payment' })}><Icon name="rupee" size={18} /></button>
                  <button className="icon-btn" title={c.status === 'inactive' ? 'Make active' : 'Make inactive'} aria-label={`${c.status === 'inactive' ? 'Make active' : 'Make inactive'}: ${c.name}`} aria-pressed={c.status === 'inactive'} style={{ color: c.status === 'inactive' ? 'var(--danger)' : undefined }} onClick={() => setConfirm({ c, kind: 'status' })}><Icon name="power" size={18} /></button>
                  {c.verification !== 'verified' && <button className="icon-btn" title="Verify" aria-label={`Verify ${c.name}`} style={{ color: 'var(--accent)' }} onClick={() => act(c, 'verify')}><Icon name="check" size={18} /></button>}
                  {c.verification !== 'rejected' && <button className="icon-btn" title="Reject" aria-label={`Reject ${c.name}`} style={{ color: 'var(--danger)' }} onClick={() => setReject({ c, note: '' })}><Icon name="close" size={18} /></button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager {...paged.pager} />
      </section>
      {edit && !doc && <EditCompany company={edit} onView={setDoc} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {doc && <DocViewer company={doc} onClose={() => setDoc(null)} />}
      {confirm && (() => {
        const { c, kind } = confirm;
        const off = kind === 'status' ? c.status !== 'inactive' : !c.paymentDue;
        const title = kind === 'status' ? (off ? 'Make company inactive?' : 'Make company active?') : (off ? 'Ask for payment?' : 'Remove payment request?');
        const text = kind === 'status'
          ? (off ? <>People from <strong>{c.name}</strong> will not be able to log in, and its live jobs will be closed. You can make it active again later; those jobs then reopen.</> : <>People from <strong>{c.name}</strong> can log in again, and the jobs closed when it was made inactive reopen.</>)
          : (off ? <><strong>{c.name}</strong>'s free trial or promo plan stops counting. At their next login they see the Pricing page and must buy a paid plan. Free trial and promo codes are not offered.</> : <><strong>{c.name}</strong> goes back to its current plan{c.subscription?.endsAt ? ` (till ${date(c.subscription.endsAt)})` : ''}.</>);
        return (
          <Modal title={title} onClose={() => setConfirm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setConfirm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={control}>{busy ? 'Saving…' : 'Yes'}</button></>}>
            <p>{text}</p>
          </Modal>
        );
      })()}
      {reject && (
        <Modal title={`Reject ${reject.c.name}`} onClose={() => setReject(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setReject(null)}>Cancel</button><button className="pw-btn pw-btn--primary" onClick={() => act(reject.c, 'reject', reject.note)}>Reject</button></>}>
          <div className="field"><label htmlFor="rc-note">Reason (shown to the employer)</label><textarea id="rc-note" className="textarea" value={reject.note} onChange={(e) => setReject({ ...reject, note: e.target.value })} placeholder="e.g. GSTIN does not match the company name." /></div>
        </Modal>
      )}
    </>
  );
}
