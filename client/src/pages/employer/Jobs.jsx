import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Modal, Pager, Spinner, Status, usePaged, useToast } from '../../components/ui';
import { ctcRange, date, jobPath } from '../../utils';
import BuyJobPosts from '../../components/BuyJobPosts';

export default function EmployerJobs() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const { data, loading, error, reload } = useApi(`/employer/jobs${qs({ status })}`);
  const toast = useToast();
  const quota = useApi('/employer/job-quota');
  const [confirm, setConfirm] = useState(null); // { job } to make inactive
  const [busy, setBusy] = useState(false);
  const paged = usePaged(data?.items, { resetKey: status });

  async function doConfirm() {
    const { job } = confirm;
    setBusy(true);
    try {
      await api(`/employer/jobs/${job._id}/close`, { method: 'POST' });
      toast('Job is now inactive'); setConfirm(null); reload();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">Jobs</h1><p className="pw-support">Jobs go live when posted. Jobs flagged as possible spam wait for admin review.</p></div><Link className="pw-btn pw-btn--primary" to="/employer/jobs/new">Post a job</Link></div>
      {quota.data?.active && (
        <div className={`callout ${quota.data.left ? '' : 'callout--danger'} job-quota`}>
          <span><strong>Job posts: {quota.data.used} of {quota.data.limit} used</strong> in your current plan{quota.data.extra ? ` (${quota.data.plan} in the plan + ${quota.data.extra} bought)` : ''}. {quota.data.left ? `${quota.data.left} left.` : 'All are used.'} Posted jobs cannot be deleted; make them inactive instead.</span>
          <span className="pw-actions"><BuyJobPosts quota={quota.data} onDone={() => quota.reload()} className={`pw-btn ${quota.data.left ? 'pw-btn--secondary' : 'pw-btn--primary'} pw-btn--sm`} />{!quota.data.left && <Link className="pw-btn pw-btn--secondary pw-btn--sm" to="/plans">Upgrade plan</Link>}</span>
        </div>
      )}
      <div className="chips">{['', 'approved', 'pending', 'rejected', 'closed'].map((s) => <button key={s || 'all'} className="chip" aria-pressed={status === s} style={{ textTransform: 'capitalize' }} onClick={() => setParams(s ? { status: s } : {})}>{s === 'approved' ? 'Live' : s === 'closed' ? 'Inactive' : s || 'All'}</button>)}</div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : !data?.items.length ? <div className="pw-card"><Empty title="No jobs here" action={<Link className="pw-btn pw-btn--primary" to="/employer/jobs/new">Post a job</Link>} /></div> : (
        <div className="stack-4">
          {paged.items.map((j) => (
            <article key={j._id} className="pw-card" style={{ gap: 'var(--space-4)' }}>
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div className="cell-title"><strong style={{ fontSize: 18 }}>{j.title}</strong><span>{j.location} · {ctcRange(j)} · posted {date(j.createdAt)} · {j.views} views</span></div>
                <Status value={j.status}>{j.status === 'closed' ? 'inactive' : undefined}</Status>
              </div>
              {j.status === 'rejected' && j.reviewNote && <div className="callout callout--danger">Admin note: {j.reviewNote}. Edit the job to resubmit it.</div>}
              <div className="row-between">
                <span className="pw-support">{j.applicants} {j.applicants === 1 ? 'applicant' : 'applicants'}{j.minScores?.length ? ` · min scores ${j.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}` : ''}</span>
                <div className="pw-actions">
                  <Link className="pw-btn pw-btn--secondary pw-btn--sm" to={`/employer/jobs/${j._id}/applicants`}>Applicants</Link>
                  <Link className="pw-btn pw-btn--ghost pw-btn--sm" to={jobPath(j)}>Preview</Link>
                  <Link className="pw-btn pw-btn--ghost pw-btn--sm" to={`/employer/jobs/${j._id}/edit`}>Edit</Link>
                  {j.status !== 'closed' && <button className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => setConfirm({ job: j })}>Make inactive</button>}
                </div>
              </div>
            </article>
          ))}
          <Pager {...paged.pager} />
        </div>
      )}
      {confirm && (
        <Modal title="Make job inactive?" onClose={() => setConfirm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setConfirm(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doConfirm}>Yes</button></>}>
          <p>Make <strong>{confirm.job.title}</strong> inactive? Candidates will no longer see it or apply. You can still edit it and see its applicants.</p>
        </Modal>
      )}
    </>
  );
}
