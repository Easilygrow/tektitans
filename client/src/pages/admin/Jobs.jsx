import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, useToast } from '../../components/ui';
import { ctcRange, date } from '../../utils';

const APPLY_LABEL = { direct: 'Direct', test: 'Skill test', external: 'Company site' };
// Older jobs have no applyMode: a "screening test" meant test before applying.
const applyModeOf = (j) => j.applyMode || (j.screening === 'test' && j.minScores?.length ? 'test' : 'direct');

export default function AdminJobs() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const page = Number(params.get('page')) || 1;
  const limit = Number(params.get('limit')) || 10;
  const { data, loading, error, reload } = useApi(`/admin/jobs${qs({ status, page, limit })}`);
  const toast = useToast();
  const [reject, setReject] = useState(null);
  const [open, setOpen] = useState(null);

  async function review(job, action, note) {
    try { await api(`/admin/jobs/${job._id}/review`, { method: 'POST', body: { action, note } }); toast(action === 'approve' ? 'Job approved and live' : 'Job rejected'); setReject(null); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function flag(job) {
    try { await api(`/admin/jobs/${job._id}/spam`, { method: 'PATCH', body: { spamFlag: !job.spamFlag } }); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">Job approvals</h1><p className="pw-support">Flagged posts are listed first. Check for fees, phone numbers and unrealistic pay.</p></div></div>
      <div className="chips">{[['', 'All'], ['approved', 'Live'], ['pending', 'Pending'], ['rejected', 'Rejected'], ['closed', 'Closed']].map(([v, l]) => <button key={l} className="chip" aria-pressed={status === v} onClick={() => setParams({ status: v })}>{l}</button>)}</div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : !data?.items.length ? <div className="pw-card"><Empty title="Queue is clear" text="No jobs with this status." /></div> : (
        <div className="pw-card"><div className="table-wrap"><table className="table" style={{ minWidth: 900 }}>
          <thead><tr><th>Job</th><th>Company</th><th>Posted</th><th>Apply via</th><th>Flags</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{data.items.map((j) => (
            <tr key={j._id}>
              <td><button className="cell-title" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit' }} onClick={() => setOpen(j)}><strong style={{ color: 'var(--accent)' }}>{j.title}</strong><span>{j.location} · {ctcRange(j)}</span></button></td>
              <td><div className="cell-title"><strong>{j.company?.name}</strong><span><Status value={j.company?.verification} /></span></div></td>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(j.createdAt)}</td>
              <td><span className="pill">{APPLY_LABEL[applyModeOf(j)]}</span></td>
              <td>{j.spamFlag ? <Status value="spam">Possible spam</Status> : <span className="muted">—</span>}</td>
              <td><Status value={j.status} /></td>
              <td><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)' }}>
                {j.status !== 'approved' && j.status !== 'closed' && <button className="pw-btn pw-btn--primary pw-btn--sm" onClick={() => review(j, 'approve')}>Approve</button>}
                {j.status !== 'rejected' && j.status !== 'closed' && <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setReject({ job: j, note: '' })}>Reject</button>}
                <button className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => flag(j)}>{j.spamFlag ? 'Unflag' : 'Flag'}</button>
              </div></td>
            </tr>
          ))}</tbody>
        </table></div></div>
      )}
      {data && <Pager page={data.page} total={data.total} limit={limit} onPage={(n) => setParams({ status, page: String(n), limit: String(limit) })} onLimit={(n) => setParams({ status, limit: String(n) })} />}
      {reject && (
        <Modal title="Reject job" onClose={() => setReject(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setReject(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={!reject.note.trim()} onClick={() => review(reject.job, 'reject', reject.note.trim())}>Reject job</button></>}>
          <p className="pw-support">{reject.job.title} · {reject.job.company?.name}</p>
          <div className="field"><label htmlFor="rj-note">Reason (shown to the employer)</label><textarea id="rj-note" className="textarea" value={reject.note} onChange={(e) => setReject({ ...reject, note: e.target.value })} placeholder="e.g. Job asks candidates to pay a fee." /></div>
        </Modal>
      )}
      {open && (
        <Modal title={open.title} onClose={() => setOpen(null)} footer={<Link className="pw-btn pw-btn--secondary" to={`/jobs/${open._id}`} target="_blank"><Icon name="file" size={18} />Open full page</Link>}>
          <p className="pw-support">{open.company?.name} · {open.location} · {ctcRange(open)} · posted by {open.postedBy?.name} ({open.postedBy?.email})</p>
          <div className="chips">{open.skills.map((s) => <span key={s} className="tag">{s}</span>)}</div>
          <p className="prose">{open.description}</p>
          <div className="callout callout--muted" style={{ flexDirection: 'column', gap: 'var(--space-1)' }}>
            <strong>How candidates apply: {APPLY_LABEL[applyModeOf(open)]}</strong>
            {applyModeOf(open) === 'test' && <span>Tests before applying: {open.minScores.map((m) => `${m.skill} (cutoff ${m.score})`).join(', ')}</span>}
            {applyModeOf(open) === 'direct' && open.minScores?.length > 0 && <span>Minimum scores (highlight only): {open.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}</span>}
            {applyModeOf(open) === 'external' && <span className="admin-url">Link: <a href={open.applyUrl} target="_blank" rel="noopener noreferrer">{open.applyUrl}</a>. Check it belongs to {open.company?.name} before approving.</span>}
          </div>
        </Modal>
      )}
    </>
  );
}
