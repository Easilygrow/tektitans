import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, usePaged, useToast } from '../../components/ui';
import { date } from '../../utils';

const Check = ({ ok, label }) => <span className="row" style={{ gap: 6, fontSize: 14, color: ok ? 'var(--accent)' : 'var(--ink-subtle)' }}><Icon name={ok ? 'check' : 'close'} size={16} />{label}</span>;

export default function AdminCompanies() {
  const [params, setParams] = useSearchParams();
  const verification = params.get('verification') || '';
  const { data, loading, error, reload } = useApi(`/admin/companies${qs({ verification })}`);
  const toast = useToast();
  const paged = usePaged(data?.items, { resetKey: verification });
  const [reject, setReject] = useState(null);

  async function act(c, action, note) {
    try { await api(`/admin/companies/${c._id}/verify`, { method: 'POST', body: { action, note } }); toast(action === 'verify' ? `${c.name} verified` : `${c.name} rejected`); setReject(null); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">Employer verification</h1><p className="pw-support">Check GSTIN, company domain email and website before verifying.</p></div></div>
      <div className="chips">{[['', 'All'], ['verified', 'Verified'], ['pending', 'Pending'], ['rejected', 'Rejected']].map(([v, l]) => <button key={l} className="chip" aria-pressed={verification === v} onClick={() => setParams({ verification: v })}>{l}</button>)}</div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : !data?.items.length ? <div className="pw-card"><Empty title="Nothing to review" /></div> : (
        <div className="pw-card"><div className="table-wrap"><table className="table" style={{ minWidth: 900 }}>
          <thead><tr><th>Company</th><th>Owner</th><th>Checks</th><th>Jobs</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{paged.items.map((c) => (
            <tr key={c._id}>
              <td><div className="cell-title"><strong>{c.name}</strong><span>{[c.city, c.gstNumber && `GSTIN ${c.gstNumber}`].filter(Boolean).join(' · ')} · joined {date(c.createdAt)}</span>{c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>{c.website}</a>}</div></td>
              <td><div className="cell-title"><strong>{c.owner?.name}</strong><span>{c.owner?.email}</span></div></td>
              <td><div className="stack-2" style={{ gap: 4 }}><Check ok={c.checks.gst} label="GSTIN format" /><Check ok={c.checks.domainEmail} label="Domain email" /><Check ok={c.checks.website} label="Website" /></div></td>
              <td>{c.jobs}</td>
              <td><Status value={c.verification} /></td>
              <td><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)' }}>
                {c.verification !== 'verified' && <button className="pw-btn pw-btn--primary pw-btn--sm" onClick={() => act(c, 'verify')}>Verify</button>}
                {c.verification !== 'rejected' && <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setReject({ c, note: '' })}>Reject</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div><Pager {...paged.pager} /></div>
      )}
      {reject && (
        <Modal title={`Reject ${reject.c.name}`} onClose={() => setReject(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setReject(null)}>Cancel</button><button className="pw-btn pw-btn--primary" onClick={() => act(reject.c, 'reject', reject.note)}>Reject</button></>}>
          <div className="field"><label htmlFor="rc-note">Reason (shown to the employer)</label><textarea id="rc-note" className="textarea" value={reject.note} onChange={(e) => setReject({ ...reject, note: e.target.value })} placeholder="e.g. GSTIN does not match the company name." /></div>
        </Modal>
      )}
    </>
  );
}
