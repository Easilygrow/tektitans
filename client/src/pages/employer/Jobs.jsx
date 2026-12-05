import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Pager, Spinner, Status, usePaged, useToast } from '../../components/ui';
import { ctcRange, date, jobPath } from '../../utils';

export default function EmployerJobs() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const { data, loading, error, reload } = useApi(`/employer/jobs${qs({ status })}`);
  const toast = useToast();
  const paged = usePaged(data?.items, { resetKey: status });

  async function act(job, action) {
    const msg = action === 'close' ? `Close "${job.title}"? Candidates will no longer be able to apply.` : `Delete "${job.title}"? This cannot be undone.`;
    if (!window.confirm(msg)) return;
    try {
      await api(action === 'close' ? `/employer/jobs/${job._id}/close` : `/employer/jobs/${job._id}`, { method: action === 'close' ? 'POST' : 'DELETE' });
      toast(action === 'close' ? 'Job closed' : 'Job deleted'); reload();
    } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">Jobs</h1><p className="pw-support">Jobs go live when posted. Jobs flagged as possible spam wait for admin review.</p></div><Link className="pw-btn pw-btn--primary" to="/employer/jobs/new">Post a job</Link></div>
      <div className="chips">{['', 'approved', 'pending', 'rejected', 'closed'].map((s) => <button key={s || 'all'} className="chip" aria-pressed={status === s} style={{ textTransform: 'capitalize' }} onClick={() => setParams(s ? { status: s } : {})}>{s === 'approved' ? 'Live' : s || 'All'}</button>)}</div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : !data?.items.length ? <div className="pw-card"><Empty title="No jobs here" action={<Link className="pw-btn pw-btn--primary" to="/employer/jobs/new">Post a job</Link>} /></div> : (
        <div className="stack-4">
          {paged.items.map((j) => (
            <article key={j._id} className="pw-card" style={{ gap: 'var(--space-4)' }}>
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div className="cell-title"><strong style={{ fontSize: 18 }}>{j.title}</strong><span>{j.location} · {ctcRange(j)} · posted {date(j.createdAt)} · {j.views} views</span></div>
                <Status value={j.status} />
              </div>
              {j.status === 'rejected' && j.reviewNote && <div className="callout callout--danger">Admin note: {j.reviewNote}. Edit the job to resubmit it.</div>}
              <div className="row-between">
                <span className="pw-support">{j.applicants} {j.applicants === 1 ? 'applicant' : 'applicants'}{j.minScores?.length ? ` · min scores ${j.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}` : ''}</span>
                <div className="pw-actions">
                  <Link className="pw-btn pw-btn--secondary pw-btn--sm" to={`/employer/jobs/${j._id}/applicants`}>Applicants</Link>
                  <Link className="pw-btn pw-btn--ghost pw-btn--sm" to={jobPath(j)}>Preview</Link>
                  {j.status !== 'closed' && <Link className="pw-btn pw-btn--ghost pw-btn--sm" to={`/employer/jobs/${j._id}/edit`}>Edit</Link>}
                  {j.status !== 'closed' && <button className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => act(j, 'close')}>Close</button>}
                  {!j.applicants && <button className="pw-btn pw-btn--ghost pw-btn--sm" style={{ color: 'var(--danger)' }} onClick={() => act(j, 'delete')}>Delete</button>}
                </div>
              </div>
            </article>
          ))}
          <Pager {...paged.pager} />
        </div>
      )}
    </>
  );
}
