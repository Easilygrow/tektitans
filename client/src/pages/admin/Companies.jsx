import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, usePaged, useToast } from '../../components/ui';
import { date } from '../../utils';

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

  async function act(c, action, note) {
    try { await api(`/admin/companies/${c._id}/verify`, { method: 'POST', body: { action, note } }); toast(action === 'verify' ? `${c.name} verified` : `${c.name} rejected`); setReject(null); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Employer verification</h1><p className="pw-support">Check GSTIN, business document, company domain email and website before verifying.{data ? <> <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.items.length}</strong> {data.items.length === 1 ? 'company' : 'companies'}.</> : ''}</p></div>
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
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 1000 }}>
            <thead><tr><th>Company</th><th>Owner</th><th>Checks</th><th>Jobs</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{paged.items.map((c) => (
              <tr key={c._id}>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{c.name}</strong><span>{[c.city && [c.city, c.state, c.pinCode].filter(Boolean).join(', '), c.gstNumber && `GSTIN ${c.gstNumber}`].filter(Boolean).join(' · ')} · joined {date(c.createdAt)}</span>{c.address && <span style={{ fontSize: 13 }}>{c.address}</span>}{c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>{c.website}</a>}</div></td>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{c.owner?.name || '—'}</strong><span>{c.owner?.email}</span></div></td>
                <td><div className="stack-2" style={{ gap: 4 }}><Check ok={c.checks.gst} label="GSTIN format" /><Check ok={c.checks.domainEmail} label="Domain email" /><Check ok={c.checks.website} label="Website" /><Check ok={c.checks.document} label="Business document" />
                  {c.document?.name && <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" style={{ alignSelf: 'flex-start', paddingInline: 0, height: 'auto' }} onClick={() => download(`/admin/companies/${c._id}/document`, c.document.name).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={16} />{c.document.kind || 'Document'}</button>}</div></td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{c.jobs}</td>
                <td><Status value={c.verification} /></td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  {c.verification !== 'verified' && <button className="icon-btn" title="Verify" aria-label={`Verify ${c.name}`} style={{ color: 'var(--accent)' }} onClick={() => act(c, 'verify')}><Icon name="check" size={18} /></button>}
                  {c.verification !== 'rejected' && <button className="icon-btn" title="Reject" aria-label={`Reject ${c.name}`} style={{ color: 'var(--danger)' }} onClick={() => setReject({ c, note: '' })}><Icon name="close" size={18} /></button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager {...paged.pager} />
      </section>
      {reject && (
        <Modal title={`Reject ${reject.c.name}`} onClose={() => setReject(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setReject(null)}>Cancel</button><button className="pw-btn pw-btn--primary" onClick={() => act(reject.c, 'reject', reject.note)}>Reject</button></>}>
          <div className="field"><label htmlFor="rc-note">Reason (shown to the employer)</label><textarea id="rc-note" className="textarea" value={reject.note} onChange={(e) => setReject({ ...reject, note: e.target.value })} placeholder="e.g. GSTIN does not match the company name." /></div>
        </Modal>
      )}
    </>
  );
}
