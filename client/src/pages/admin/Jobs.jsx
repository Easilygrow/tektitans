import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, useToast } from '../../components/ui';
import { ctcRange, date } from '../../utils';
import ShareJob from '../../components/ShareJob';

const JOB_STATUSES = [['', 'All statuses'], ['approved', 'Live'], ['pending', 'Pending'], ['rejected', 'Rejected'], ['closed', 'Closed']];
const APPLY_LABEL ={ direct: 'Direct', test: 'Skill test', external: 'Company site' };
// Older jobs have no applyMode: a "screening test" meant test before applying.
const applyModeOf = (j) => j.applyMode || (j.screening === 'test' && j.minScores?.length ? 'test' : 'direct');

export default function AdminJobs() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const page = Number(params.get('page')) || 1;
  const limit = Number(params.get('limit')) || 10;
  const q = params.get('q') || '';
  const company = params.get('company') || '';
  const cname = params.get('cname') || '';
  const [search, setSearch] = useState(q);
  const { data, loading, error, reload } = useApi(`/admin/jobs${qs({ status, q, company, page, limit })}`);
  // Keeps status, search and page size in the URL; any change goes back to page 1 unless a page is given.
  const go = (patch) => {
    const next = { status, q, company, cname, limit: limit === 10 ? '' : String(limit), ...patch };
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)));
  };
  const toast = useToast();
  const [reject, setReject] = useState(null);
  const [open, setOpen] = useState(null);
  const [share, setShare] = useState(null);

  async function review(job, action, note) {
    try { await api(`/admin/jobs/${job._id}/review`, { method: 'POST', body: { action, note } }); toast(action === 'approve' ? 'Job approved and live' : 'Job rejected'); setReject(null); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Job approvals</h1><p className="pw-support">Possible spam posts stay pending until you review them. Check for fees, phone numbers and unrealistic pay.{data ? <> <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.total}</strong> in total.</> : ''}</p></div>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <form className="dt__search" role="search" onSubmit={(e) => { e.preventDefault(); go({ q: search.trim() }); }}>
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="j-q">Search jobs</label>
              <input id="j-q" className="input" placeholder="Search by job title" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value && q) go({ q: '' }); }} />
            </div>
            <button className="pw-btn pw-btn--primary"><Icon name="search" size={18} />Search</button>
            <label className="sr-only" htmlFor="j-status">Status</label>
            <select id="j-status" className="select" style={{ width: 'auto' }} value={status} onChange={(e) => go({ status: e.target.value })}>{JOB_STATUSES.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select>
          </form>
          <Link className="pw-btn pw-btn--primary" to="/admin/jobs/new"><Icon name="plus" size={18} />Post a job</Link>
        </div>
        {company && <div className="co-filter"><span>Showing all jobs of <strong>{cname || 'this company'}</strong></span><button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => go({ company: '', cname: '' })}><Icon name="close" size={16} />Show all companies</button><Link className="pw-btn pw-btn--ghost pw-btn--sm" to="/admin/companies"><Icon name="arrowLeft" size={16} />Back to companies</Link></div>}

        {error && <div style={{ padding: '0 var(--space-6) var(--space-6)' }}><ErrorBox error={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty title="No jobs found" text={q || status || company ? 'Try a different search or status.' : 'Queue is clear.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 960 }}>
            <thead><tr><th>Job</th><th>Company</th><th>Posted</th><th>Apply via</th><th>Applicants</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{data.items.map((j) => (
              <tr key={j._id}>
                <td><button className="cell-title" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit' }} onClick={() => setOpen(j)}><strong style={{ fontWeight: 500, color: 'var(--accent)' }}>{j.title}</strong><span>{j.location} · {ctcRange(j)}</span></button></td>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{j.company?.name}</strong><span><Status value={j.company?.verification} /></span></div></td>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(j.createdAt)}</td>
                <td><span className="pill">{APPLY_LABEL[applyModeOf(j)]}</span></td>
                <td>{j.applicants ? <Link to={`/admin/jobs/${j._id}/applicants`} style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{j.applicants}</Link> : <span className="muted">0</span>}</td>
                <td><Status value={j.status} /></td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  <Link className="icon-btn" title="View applicants" aria-label={`View applicants for ${j.title}`} to={`/admin/jobs/${j._id}/applicants`}><Icon name="users" size={18} /></Link>
                  {j.status === 'approved' && <button className="icon-btn" title={j.whatsappSharedAt ? 'Share on WhatsApp again' : 'Share on WhatsApp'} aria-label={`Share ${j.title} on WhatsApp`} onClick={() => setShare(j._id)}><Icon name="share" size={18} /></button>}
                  {j.status !== 'approved' && j.status !== 'closed' && <button className="icon-btn" title="Approve" aria-label={`Approve ${j.title}`} style={{ color: 'var(--accent)' }} onClick={() => review(j, 'approve')}><Icon name="check" size={18} /></button>}
                  {j.status !== 'rejected' && j.status !== 'closed' && <button className="icon-btn" title="Reject" aria-label={`Reject ${j.title}`} style={{ color: 'var(--danger)' }} onClick={() => setReject({ job: j, note: '' })}><Icon name="close" size={18} /></button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {data && <Pager page={data.page} total={data.total} limit={limit} onPage={(n) => go({ page: String(n) })} onLimit={(n) => go({ limit: String(n) })} />}
      </section>
      {share && <ShareJob id={share} onClose={() => setShare(null)} onShared={() => { setShare(null); reload(); }} />}
      {reject && (
        <Modal title="Reject job" onClose={() => setReject(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setReject(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={!reject.note.trim()} onClick={() => review(reject.job, 'reject', reject.note.trim())}>Reject job</button></>}>
          <p className="pw-support">{reject.job.title} · {reject.job.company?.name}</p>
          <div className="field"><label htmlFor="rj-note">Reason (shown to the employer)</label><textarea id="rj-note" className="textarea" value={reject.note} onChange={(e) => setReject({ ...reject, note: e.target.value })} placeholder="e.g. Job asks candidates to pay a fee." /></div>
        </Modal>
      )}
      {open && (
        <Modal title={open.title} onClose={() => setOpen(null)} footer={<><Link className="pw-btn pw-btn--secondary" to={`/admin/jobs/${open._id}/applicants`}><Icon name="users" size={18} />View applicants ({open.applicants || 0})</Link><Link className="pw-btn pw-btn--secondary" to={`/jobs/${open._id}`} target="_blank"><Icon name="file" size={18} />Open full page</Link></>}>
          <p className="pw-support">{open.company?.name} · {open.location} · {ctcRange(open)} · posted by {open.postedBy?.name} ({open.postedBy?.email})</p>
          <div className="chips">{open.skills.map((s) => <span key={s} className="tag">{s}</span>)}</div>
          <p className="prose">{open.description}</p>
          <div className="callout callout--muted" style={{ flexDirection: 'column', gap: 'var(--space-1)' }}>
            <strong>How candidates apply: {APPLY_LABEL[applyModeOf(open)]}</strong>
            {applyModeOf(open) === 'test' && (open.aiTest?.skills?.length
              ? <span>Job test written by AI: {open.aiTest.skills.join(', ')} · {open.aiTest.skills.length * (open.aiTest.perSkill || 10)} questions · pass mark {open.testCutoff ?? 60}%{open.testAutoReject ? ' · auto-reject on' : ''}</span>
              : open.testBlocks?.length
              ? <span>Job test: {new Set(open.testBlocks.flatMap((b) => b.questions)).size} questions from the question bank in {open.testBlocks.length} {open.testBlocks.length === 1 ? 'part' : 'parts'} · pass mark {open.testCutoff ?? 60}%</span>
              : <span>Tests before applying: {(open.minScores || []).map((m) => `${m.skill} (cutoff ${m.score})`).join(', ')}</span>)}
            {applyModeOf(open) === 'direct' && open.minScores?.length > 0 && <span>Minimum scores (highlight only): {open.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}</span>}
            {applyModeOf(open) === 'external' && <span className="admin-url">Link: <a href={open.applyUrl} target="_blank" rel="noopener noreferrer">{open.applyUrl}</a>. Check it belongs to {open.company?.name} before approving.</span>}
          </div>
        </Modal>
      )}
    </>
  );
}
