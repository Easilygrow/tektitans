import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, Steps, usePaged, useToast } from '../../components/ui';
import { date, jobPath } from '../../utils';

const FILTERS = ['', 'applied', 'shortlisted', 'interview', 'offer', 'rejected'];

export default function Applications() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const { data, loading, error, reload } = useApi(`/candidate/applications${qs({ status })}`);
  const toast = useToast();
  const [withdraw, setWithdraw] = useState(null); // application being withdrawn
  const [busy, setBusy] = useState(false);
  const paged = usePaged(data?.items, { resetKey: status });
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;

  async function doWithdraw() {
    setBusy(true);
    try { await api(`/candidate/applications/${withdraw._id}`, { method: 'DELETE' }); toast('Application withdrawn'); setWithdraw(null); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6">
        <div className="page-head"><div><h1 className="pw-h2">My applications</h1><p className="pw-support">Track every job you have applied to.</p></div><Link className="pw-btn pw-btn--primary" to="/jobs">Find more jobs</Link></div>
        <div className="chips" role="group" aria-label="Filter by status">
          {FILTERS.map((s) => <button key={s || 'all'} className="chip" aria-pressed={status === s} onClick={() => setParams(s ? { status: s } : {})} style={{ textTransform: 'capitalize' }}>{s || 'All'} · {s ? data?.counts?.[s] || 0 : total}</button>)}
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Spinner /> : data && !data.items.length ? <div className="pw-card"><Empty title="Nothing here yet" text="Applications with this status will appear here." /></div> : (
          <div className="stack-4">
            {paged.items.map((a) => (
              <article key={a._id} className="pw-card" style={{ gap: 'var(--space-4)' }}>
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div className="cell-title"><Link to={jobPath(a.job)} style={{ color: 'var(--ink)', fontWeight: 600, fontSize: 18, textDecoration: 'none' }}>{a.job?.title || 'Job removed'}</Link><span>{a.job?.company?.name} · {a.job?.location} · applied {date(a.createdAt)}</span></div>
                  <Status value={a.status}>{a.status !== 'rejected' && a.stage ? a.stage : a.status}</Status>
                </div>
                <Steps app={a} />
                {a.status === 'interview' && a.interviewAt && <div className="callout"><Icon name="calendar" />Interview on {new Date(a.interviewAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{a.interviewNote ? ` · ${a.interviewNote}` : ''}</div>}
                {(a.job || a.status === 'applied') && (
                  <div className="row">
                    {a.job && <Link className="pw-btn pw-btn--secondary pw-btn--sm" to={jobPath(a.job)}>View details</Link>}
                    {a.status === 'applied' && <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setWithdraw(a)}>Withdraw</button>}
                  </div>
                )}
              </article>
            ))}
            <Pager {...paged.pager} />
          </div>
        )}
      </div>
      {withdraw && (
        <Modal title="Withdraw application?" onClose={() => setWithdraw(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setWithdraw(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doWithdraw}>Yes</button></>}>
          <p>Withdraw your application{withdraw.job?.title ? <> for <strong>{withdraw.job.title}</strong></> : ''}{withdraw.job?.company?.name ? ` at ${withdraw.job.company.name}` : ''}?</p>
        </Modal>
      )}
    </div>
  );
}
