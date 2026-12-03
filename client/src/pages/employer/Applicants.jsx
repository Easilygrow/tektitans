import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApi, useDebounced } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, usePaged, useToast } from '../../components/ui';
import { date } from '../../utils';

const STATUSES = ['applied', 'shortlisted', 'interview', 'offer', 'rejected'];

export default function Applicants() {
  const { id } = useParams();
  const toast = useToast();
  const nav = useNavigate();
  const [status, setStatus] = useState('');
  const [mins, setMins] = useState({});
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const query = useMemo(() => qs({ status, q, ...Object.fromEntries(Object.entries(mins).filter(([, v]) => v).map(([k, v]) => [`min_${k}`, v])) }), [status, q, mins]);
  const { data, loading, error, reload } = useApi(`/employer/jobs/${id}/applicants${query}`);
  const jobs = useApi('/employer/jobs');
  const [selected, setSelected] = useState([]);
  const [schedule, setSchedule] = useState(null);
  const [view, setView] = useState(null);
  const paged = usePaged(data?.items, { resetKey: `${id}${query}` });

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;
  const { job, items, funnel, scoreColumns } = data;
  const allIds = paged.items.map((a) => a._id);
  const allOn = allIds.length > 0 && allIds.every((x) => selected.includes(x));
  const scoreOf = (a, s) => (a.candidate?.skillScores || []).find((x) => x.skill.toLowerCase() === s.toLowerCase())?.score;

  async function update(ids, newStatus, extra = {}) {
    try {
      const r = await api('/employer/applications/bulk', { method: 'POST', body: { ids, status: newStatus, ...extra } });
      toast(`${r.updated} ${r.updated === 1 ? 'candidate' : 'candidates'} moved to ${newStatus}`);
      setSelected([]); reload();
    } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="pw-h3">Applicants</h1>
          <label className="sr-only" htmlFor="job-pick">Job</label>
          <select id="job-pick" className="select" style={{ maxWidth: 420, fontWeight: 600 }} value={id} onChange={(e) => { setSelected([]); setMins({}); setStatus(''); nav(`/employer/jobs/${e.target.value}/applicants`); }}>
            {(jobs.data?.items || [job]).map((j) => <option key={j._id} value={j._id}>{j.title} ({j.location})</option>)}
          </select>
          <p className="pw-support">{job.minScores?.length ? `Minimum scores: ${job.minScores.map((m) => `${m.skill} ${m.score}`).join(', ')}` : 'No minimum scores set'} · <Status value={job.status} /></p>
        </div>
        <button className="pw-btn pw-btn--secondary" onClick={() => download(`/employer/jobs/${id}/applicants.csv${query}`, `applicants-${job.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={18} />Export CSV</button>
      </div>

      <div className="tiles">
        {STATUSES.map((s) => (
          <button key={s} className={`tile ${status === s ? 'is-active' : ''}`} onClick={() => { setStatus(status === s ? '' : s); setSelected([]); }} aria-pressed={status === s}>
            <span className="pw-label" style={{ textTransform: 'capitalize' }}>{s}</span><span className="tile__value">{funnel[s]}</span>
          </button>
        ))}
      </div>

      <section className="pw-card stack-4">
        <div className="row-between">
          <div className="row">
            <label className="sr-only" htmlFor="ap-q">Search candidates</label>
            <input id="ap-q" className="input" style={{ width: 240, height: 40 }} placeholder="Search name, college, city" value={search} onChange={(e) => setSearch(e.target.value)} />
            {scoreColumns.map((s) => (
              <label key={s} className="row" style={{ gap: 'var(--space-2)', fontSize: 14, fontWeight: 600 }}>{s} ≥
                <input className="input" style={{ width: 72, height: 40 }} type="number" min="0" max="100" value={mins[s] || ''} onChange={(e) => setMins({ ...mins, [s]: e.target.value })} placeholder="0" />
              </label>
            ))}
          </div>
          {selected.length > 0 && (
            <div className="pw-actions">
              <span className="pw-support">{selected.length} selected</span>
              <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => update(selected, 'shortlisted')}>Shortlist</button>
              <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setSchedule({ ids: selected, at: '', note: '' })}>Schedule interview</button>
              <button className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => { const emails = items.filter((a) => selected.includes(a._id)).map((a) => a.candidate?.email).filter(Boolean); window.location.href = `mailto:?bcc=${emails.join(',')}&subject=${encodeURIComponent(job.title)}`; }}>Message</button>
              <button className="pw-btn pw-btn--ghost pw-btn--sm" style={{ color: 'var(--danger)' }} onClick={() => window.confirm(`Reject ${selected.length} candidates?`) && update(selected, 'rejected')}>Reject</button>
            </div>
          )}
        </div>

        {!items.length ? <Empty title="No applicants match" text={status || Object.values(mins).some(Boolean) || q ? 'Try relaxing the filters.' : 'Applicants appear here once candidates apply.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 860 }}>
            <thead><tr>
              <th><input type="checkbox" aria-label="Select all on this page" checked={allOn} onChange={() => setSelected(allOn ? selected.filter((x) => !allIds.includes(x)) : [...new Set([...selected, ...allIds])])} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} /></th>
              <th>Candidate</th>{scoreColumns.map((s) => <th key={s}>{s}</th>)}<th>Match</th><th>Applied</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>{paged.items.map((a) => (
              <tr key={a._id}>
                <td><input type="checkbox" aria-label={`Select ${a.candidate?.name}`} checked={selected.includes(a._id)} onChange={() => setSelected(selected.includes(a._id) ? selected.filter((x) => x !== a._id) : [...selected, a._id])} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} /></td>
                <td><button className="cell-title" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => setView(a)}><strong style={{ color: 'var(--accent)' }}>{a.candidate?.name}</strong><span>{[a.candidate?.degree, a.candidate?.college, a.candidate?.city].filter(Boolean).join(' · ')}</span></button></td>
                {scoreColumns.map((s) => { const v = scoreOf(a, s); const min = job.minScores?.find((m) => m.skill === s)?.score; return <td key={s} style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: v === undefined ? 'var(--ink-subtle)' : min && v < min ? 'var(--danger)' : 'var(--ink)' }}>{v ?? '—'}</td>; })}
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{a.match ?? '—'}%</td>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(a.createdAt)}</td>
                <td><Status value={a.status} /></td>
                <td><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)' }}>
                  <label className="sr-only" htmlFor={`st-${a._id}`}>Move {a.candidate?.name} to</label>
                  <select id={`st-${a._id}`} className="select" style={{ height: 40, width: 'auto' }} value="" onChange={(e) => { const v = e.target.value; if (v === 'interview') setSchedule({ ids: [a._id], at: '', note: '' }); else if (v) update([a._id], v); }}>
                    <option value="">Move to…</option>{STATUSES.filter((s) => s !== a.status).map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                  </select>
                </div></td>
              </tr>
            ))}</tbody>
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
      {view && (
        <Modal title={view.candidate?.name || 'Candidate'} onClose={() => setView(null)}>
          <div className="stack-4">
            <p className="pw-support">{[view.candidate?.degree, view.candidate?.college, view.candidate?.graduationYear, view.candidate?.city].filter(Boolean).join(' · ')}</p>
            <div className="stack-2">{(view.candidate?.skillScores || []).map((s) => <div key={s.skill} className="stack-2"><div className="row-between"><strong style={{ fontSize: 15 }}>{s.skill}</strong><span>{s.score}/100</span></div><div className="bar"><span style={{ width: `${s.score}%` }} /></div></div>)}</div>
            <div className="stack-2" style={{ fontSize: 15 }}>
              <span>Email: <a href={`mailto:${view.candidate?.email}`}>{view.candidate?.email}</a></span>
              {view.candidate?.phone && <span>Phone: <a href={`tel:${view.candidate.phone}`}>{view.candidate.phone}</a></span>}
              {view.candidate?.projectLink && <a href={view.candidate.projectLink} target="_blank" rel="noopener noreferrer">Project link</a>}
              {view.candidate?.resumeUrl && <a href={view.candidate.resumeUrl} target="_blank" rel="noopener noreferrer">Resume</a>}
            </div>
            <div className="chips">{(view.candidate?.skills || []).map((s) => <span key={s} className="tag">{s}</span>)}</div>
          </div>
        </Modal>
      )}
      <p className="pw-label" style={{ fontWeight: 500 }}><Link to="/employer/jobs">← All jobs</Link></p>
    </>
  );
}
