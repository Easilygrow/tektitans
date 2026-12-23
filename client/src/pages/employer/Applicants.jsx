import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApi, useDebounced } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, usePaged, useToast } from '../../components/ui';
import { date, hasJobTest } from '../../utils';
import ApplicantView from '../../components/ApplicantView';
import ComposeMessage from '../../components/ComposeMessage';
import { ResumeDownload } from '../../components/ResumeUpload';

const STATUSES = ['applied', 'shortlisted', 'interview', 'offer', 'rejected'];
const duration = (from, to) => { const sec = Math.max(0, Math.round((new Date(to) - new Date(from)) / 1000)); return `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`; };

export default function Applicants({ admin = false }) {
  const { id } = useParams();
  // Super admin sees applicants for TekTitans jobs through the same page.
  const apiBase = admin ? '/admin/portal' : '/employer';
  const pageBase = admin ? '/admin/jobs' : '/employer/jobs';
  const toast = useToast();
  const nav = useNavigate();
  const [status, setStatus] = useState('');
  const [minTest, setMinTest] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const query = useMemo(() => qs({ status, q, minTest }), [status, q, minTest]);
  const { data, loading, error, reload } = useApi(`${apiBase}/jobs/${id}/applicants${query}`);
  // The job switcher lists the same company's jobs (for the super admin, the company of the job being viewed).
  const jobCompany = data?.job?.company;
  const jobs = useApi(admin ? (jobCompany ? `/admin/portal/jobs${qs({ company: jobCompany })}` : null) : '/employer/jobs');
  const [selected, setSelected] = useState([]);
  const [schedule, setSchedule] = useState(null);
  const [view, setView] = useState(null);
  const [reject, setReject] = useState(null); // ids of the applications being rejected
  const [busy, setBusy] = useState(false);
  const [compose, setCompose] = useState(null); // applications being messaged
  const paged = usePaged(data?.items, { resetKey: `${id}${query}` });

  // ?applicant=<id> (from the "new qualified applicant" email) opens that candidate once the list is in.
  const [params, setParams] = useSearchParams();
  const openId = params.get('applicant');
  useEffect(() => {
    if (!openId || !data) return;
    const found = data.items.find((a) => a._id === openId);
    if (found) setView(found);
    setParams({}, { replace: true });
  }, [openId, data, setParams]);

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;
  const { job, items, funnel } = data;
  // Super admin: view only for other companies' jobs; they manage their own candidates.
  const canManage = !admin || data.canManage;
  // Rejection is final, for the company and the super admin alike.
  const isLocked = (a) => a.status === 'rejected';
  const allIds = paged.items.filter((a) => !isLocked(a)).map((a) => a._id);
  const allOn = allIds.length > 0 && allIds.every((x) => selected.includes(x));
  const hasTest = hasJobTest(job);
  const cutoff = job.testCutoff ?? 60;

  async function update(ids, newStatus, extra = {}) {
    try {
      const r = await api(`${apiBase}/applications/bulk`, { method: 'POST', body: { ids, status: newStatus, ...extra } });
      toast(`${r.updated} ${r.updated === 1 ? 'candidate' : 'candidates'} moved to ${newStatus}${r.skipped ? ` · ${r.skipped} already rejected, not changed` : ''}`);
      setSelected([]); reload();
    } catch (e) { toast(e.message, 'error'); }
  }

  async function doReject() {
    setBusy(true);
    await update(reject, 'rejected'); // shows its own error
    setBusy(false); setReject(null);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="pw-h3">Applicants{admin && data.company?.name ? <span className="pw-support" style={{ fontSize: 16, fontWeight: 500 }}> · {data.company.name}</span> : null}</h1>
          <label className="sr-only" htmlFor="job-pick">Job</label>
          <select id="job-pick" className="select" style={{ maxWidth: 420, fontWeight: 600 }} value={id} onChange={(e) => { setSelected([]); setMinTest(''); setStatus(''); nav(`${pageBase}/${e.target.value}/applicants`); }}>
            {(jobs.data?.items || [job]).map((j) => <option key={j._id} value={j._id}>{j.title} ({j.location})</option>)}
          </select>
          <p className="pw-support">{hasTest ? `Job test · pass mark ${cutoff}%${job.testMinutes ? ` · ${job.testMinutes} min` : ''}${job.testAutoReject ? ' · auto-reject on' : ''}` : job.minScores?.length ? `Minimum scores: ${job.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}` : 'No minimum scores set'} · <Status value={job.status} /></p>
        </div>
        <button className="pw-btn pw-btn--secondary" onClick={() => download(`${apiBase}/jobs/${id}/applicants.csv${query}`, `applicants-${job.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={18} />Export CSV</button>
      </div>


      <div className="tiles">
        {STATUSES.map((s) => (
          <button key={s} className={`tile ${status === s ? 'is-active' : ''}`} onClick={() => { setStatus(status === s ? '' : s); setSelected([]); }} aria-pressed={status === s}>
            <span className="pw-label" style={{ textTransform: 'capitalize' }}>{s}</span><span className="tile__value">{funnel[s]}</span>
          </button>
        ))}
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar ap-toolbar">
          <div className="dt__search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="ap-q">Search candidates</label>
              <input id="ap-q" className="input" placeholder="Search name, college, city" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {hasTest && (
              <label className="ap-filter">Test marks ≥
                <input className="input" type="number" min="0" max="100" value={minTest} onChange={(e) => setMinTest(e.target.value)} placeholder="0" aria-label="Minimum job test marks (%)" />
              </label>
            )}
            <label className="sr-only" htmlFor="ap-status">Status</label>
            <select id="ap-status" className="select ap-status" value={status} onChange={(e) => { setStatus(e.target.value); setSelected([]); }}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)} ({funnel[s]})</option>)}
            </select>
          </div>
        </div>
        {canManage && selected.length > 0 && (
          <div className="ap-bulk">
            <span className="pw-support">{selected.length} selected</span>
            <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => update(selected, 'shortlisted')}>Shortlist</button>
            <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setSchedule({ ids: selected, at: '', note: '' })}>Schedule interview</button>
            <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setCompose(items.filter((a) => selected.includes(a._id)))}><Icon name="mail" size={16} />Message</button>
            {<button className="pw-btn pw-btn--ghost pw-btn--sm" style={{ color: 'var(--danger)' }} onClick={() => setReject(selected)}>Reject</button>}
          </div>
        )}

        {!items.length ? <Empty title="No applicants match" text={status || minTest || q ? 'Try relaxing the filters.' : 'Applicants appear here once candidates apply.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 1100 }}>
            <thead><tr>
              {canManage && <th style={{ width: 48 }}><input type="checkbox" aria-label="Select all on this page" checked={allOn} onChange={() => setSelected(allOn ? selected.filter((x) => !allIds.includes(x)) : [...new Set([...selected, ...allIds])])} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} /></th>}
              <th>Candidate</th><th>Test result</th><th>Time taken</th><th>Match</th><th>Applied</th><th>Status</th><th className="dt__actions">Action</th>
            </tr></thead>
            <tbody>{paged.items.map((a) => {
              const t = a.jobTest;
              const at = t?.attempt && typeof t.attempt === 'object' ? t.attempt : null;
              const hasResult = hasTest && t?.score != null;
              const below = hasResult && t.score < cutoff;
              return (
              <tr key={a._id}>
                {canManage && <td><input type="checkbox" aria-label={`Select ${a.candidate?.name}`} disabled={isLocked(a)} title={isLocked(a) ? 'Rejected candidates can’t be changed' : undefined} checked={selected.includes(a._id)} onChange={() => setSelected(selected.includes(a._id) ? selected.filter((x) => x !== a._id) : [...selected, a._id])} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} /></td>}
                <td><button className="cell-title" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => setView(a)}><strong style={{ color: 'var(--accent)' }}>{a.candidate?.name}</strong><span>{[a.candidate?.degree, a.candidate?.college, a.candidate?.city].filter(Boolean).join(' · ')}</span></button></td>
                <td>{hasResult ? (
                  <div className="ap-result" title={below ? `Below the ${cutoff}% pass mark` : 'Passed'}>
                    <strong style={{ color: below ? 'var(--danger)' : 'var(--ink)' }}>{t.score}%</strong>
                    {at && <span>{at.correct}/{at.questions?.length || 0} correct</span>}
                    <span className={`status status--dot status--${below ? 'blocked' : 'active'}`}>{below ? 'Failed' : 'Passed'}</span>
                    {['tab-switch', 'fullscreen-exit'].includes(t.endReason) && <span className="jt-auto" title={t.endReason === 'tab-switch' ? 'Auto-submitted: switched tabs' : 'Auto-submitted: left full screen'}><Icon name="alert" size={14} label="Auto-submitted" /></span>}
                  </div>
                ) : <span className="muted" title={hasTest ? 'Applied before the test was added' : 'This job has no test'}>NA</span>}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{hasResult && at?.submittedAt ? duration(at.startedAt, at.submittedAt) : <span className="muted">NA</span>}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{a.match ?? '—'}%</td>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(a.createdAt)}</td>
                <td><Status value={a.status}>{a.stage || a.status}</Status></td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  <ResumeDownload candidate={a.candidate} compact />
                  <button type="button" className="icon-btn" title="View" aria-label={`View ${a.candidate?.name}`} onClick={() => setView(a)}><Icon name="eye" size={18} /></button>
                </div></td>
              </tr>
              );
            })}</tbody>
          </table></div>
        )}
        <Pager {...paged.pager} />
      </section>

      {schedule && (
        <Modal title="Schedule interview" onClose={() => setSchedule(null)}
          footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setSchedule(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={!schedule.at} onClick={() => { update(schedule.ids, 'interview', { interviewAt: new Date(schedule.at).toISOString(), interviewNote: schedule.note }); setSchedule(null); }}>Schedule for {schedule.ids.length}</button></>}>
          <div className="field"><label htmlFor="iv-at">Date and time</label><input id="iv-at" className="input" type="datetime-local" value={schedule.at} onChange={(e) => setSchedule({ ...schedule, at: e.target.value })} /></div>
          <div className="field"><label htmlFor="iv-note">Note for the candidate</label><input id="iv-note" className="input" value={schedule.note} onChange={(e) => setSchedule({ ...schedule, note: e.target.value })} placeholder="e.g. Online technical round, 45 minutes. Link will be emailed." /></div>
        </Modal>
      )}
      {reject && (
        <Modal title={reject.length === 1 ? 'Reject candidate?' : 'Reject candidates?'} onClose={() => setReject(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setReject(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doReject}>Yes</button></>}>
          <p>Reject <strong>{reject.length} {reject.length === 1 ? 'candidate' : 'candidates'}</strong> for {job.title}?</p>
        </Modal>
      )}
      {compose && <ComposeMessage apps={compose} apiBase={apiBase} jobTitle={job.title} fromName={admin ? 'TekTitans' : (data.company?.name || job.company?.name || 'Your company')} onClose={() => setCompose(null)} onSent={() => { setCompose(null); setSelected([]); }} />}
      {view && <ApplicantView app={view} job={job} apiBase={apiBase} locked={isLocked(view)} onClose={() => setView(null)} onSaved={() => { setView(null); reload(); }} />}
      <p className="pw-label" style={{ fontWeight: 500 }}><Link to={pageBase}>← All jobs</Link></p>
    </>
  );
}
