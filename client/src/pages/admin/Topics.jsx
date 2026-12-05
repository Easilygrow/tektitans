import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, usePaged, useToast } from '../../components/ui';
import { REVIEW_STATUSES, ReviewTag, useReview } from './Subjects';

export const SEVERITIES = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
const SEVERITY_STATUS = { easy: 'active', medium: 'pending', hard: 'blocked' };
export const SeverityTag = ({ value }) => <span className={`status status--dot status--${SEVERITY_STATUS[value] || 'pending'}`} style={{ textTransform: 'capitalize' }}>{value}</span>;

// Topics inside a subject, each with a default severity.
// Super admin: manage all and approve company requests. Company (mode="employer"): request new topics.
export default function Topics({ mode = 'admin' }) {
  const isAdmin = mode === 'admin';
  const subjects = useApi(isAdmin ? '/admin/subjects' : '/bank/manage/subjects');
  const { data, loading, error, reload } = useApi(isAdmin ? '/admin/topics' : '/bank/manage/topics');
  const writeBase = isAdmin ? '/admin/topics' : '/bank/topics';
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const [subject, setSubject] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null); // { _id?, subject, name, severity, description }
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const rv = useReview('topics', reload);

  const q = search.trim().toLowerCase();
  const all = data?.items || [];
  const pending = all.filter((t) => t.status === 'pending').length;
  const rows = all
    .filter((t) => (!subject || t.subject?._id === subject) && (!status || t.status === status) && (t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)))
    .sort((a, b) => (b.status === 'pending') - (a.status === 'pending'));
  const paged = usePaged(rows, { resetKey: `${subject}|${q}|${status}` });
  const subjectList = subjects.data?.items || [];
  // New topics go under approved subjects, or the company's own pending ones.
  const pickable = subjectList.filter((s) => s.status !== 'rejected' && (isAdmin || s.status === 'approved' || s.mine));
  const canEdit = (t) => isAdmin || (t.mine && t.status !== 'approved');

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const body = { subject: form.subject, name: form.name, severity: form.severity, description: form.description };
      if (form._id) await api(`${writeBase}/${form._id}`, { method: 'PATCH', body });
      else await api(writeBase, { method: 'POST', body });
      toast(isAdmin ? (form._id ? 'Topic updated' : 'Topic added') : (form._id ? 'Request updated and sent for review' : 'Topic sent to TekTitans for approval'));
      setForm(null); reload(); subjects.reload();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  async function doRemove() {
    setBusy(true);
    try { await api(`${writeBase}/${remove._id}`, { method: 'DELETE' }); toast(`${remove.name} deleted`); setRemove(null); reload(); subjects.reload(); }
    catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Topics</h1><p className="pw-support">{isAdmin
          ? <>Topics sit inside a subject. Their severity is the default difficulty for new questions. Topics added by companies wait here for your approval. <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{all.length}</strong> in total{pending ? <>, <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{pending}</strong> pending</> : ''}.</>
          : <>Topics sit inside a subject. A topic you add is reviewed by TekTitans: until it is approved only your company sees it, and once approved every job poster can use it.</>}</p></div>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <div className="dt__search" role="search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="tp-search">Search topics</label>
              <input id="tp-search" className="input" placeholder="Search topics" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="tp-subject">Subject</label>
            <select id="tp-subject" className="select" style={{ width: 'auto' }} value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option value="">All subjects</option>{subjectList.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
            <label className="sr-only" htmlFor="tp-status">Status</label>
            <select id="tp-status" className="select" style={{ width: 'auto' }} value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
              {REVIEW_STATUSES.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
            </select>
          </div>
          <button className="pw-btn pw-btn--primary" disabled={!pickable.length} title={pickable.length ? undefined : 'Add a subject first'} onClick={() => setForm({ subject: pickable.some((s) => s._id === subject) ? subject : '', name: '', severity: 'medium', description: '' })}><Icon name="plus" size={18} />Add new</button>
        </div>

        {!rows.length ? <Empty title="No topics found" text={q || subject || status ? 'Try a different search, subject or status.' : subjectList.length ? 'Add your first topic.' : 'Add a subject first, then add its topics.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 960 }}>
            <thead><tr><th>Topic</th><th>Subject</th><th>Added by</th><th>Severity</th><th>Questions</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{paged.items.map((t) => (
              <tr key={t._id}>
                <td style={{ maxWidth: 360 }}><div className="cell-title"><strong style={{ fontWeight: 500 }}>{t.name}</strong>{t.description && <span>{t.description}</span>}</div></td>
                <td>{t.subject?.name || '—'}</td>
                <td className="muted">{isAdmin ? (t.company?.name || 'TekTitans') : (t.mine ? 'Your company' : 'TekTitans')}</td>
                <td><SeverityTag value={t.severity} /></td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{t.questions}</td>
                <td><ReviewTag value={t.status} note={t.reviewNote} />{t.status === 'rejected' && t.reviewNote && <span className="rv-note">{t.reviewNote}</span>}</td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  {isAdmin && rv.buttons(t)}
                  {canEdit(t) ? <>
                    <button className="icon-btn" title="Edit" aria-label={`Edit ${t.name}`} onClick={() => setForm({ _id: t._id, subject: t.subject?._id, name: t.name, severity: t.severity, description: t.description || '' })}><Icon name="edit" size={18} /></button>
                    <button className="icon-btn" title="Delete" aria-label={`Delete ${t.name}`} style={{ color: 'var(--danger)' }} onClick={() => setRemove(t)}><Icon name="trash" size={18} /></button>
                  </> : <span className="muted">—</span>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager {...paged.pager} />
      </section>

      {form && (
        <Modal title={form._id ? 'Edit topic' : 'Add new topic'} onClose={() => setForm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setForm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" form="tp-form" disabled={busy || !form.subject || !form.name.trim()}>{busy ? 'Saving…' : isAdmin ? (form._id ? 'Save' : 'Add') : 'Send for approval'}</button></>}>
          <form id="tp-form" className="form-stack" onSubmit={save}>
            {!isAdmin && <p className="callout callout--muted" style={{ margin: 0 }}><Icon name="info" size={18} /><span>TekTitans reviews new topics. Other companies see it after approval.</span></p>}
            <div className="field"><label htmlFor="tp-f-subject">Subject<span className="req" aria-hidden="true">*</span></label>
              <select id="tp-f-subject" className="select" required disabled={!!form._id} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                <option value="">Select a subject</option>{(form._id ? subjectList : pickable).map((s) => <option key={s._id} value={s._id}>{s.name}{s.status === 'pending' ? ' (pending approval)' : ''}</option>)}
              </select>
              {form._id && <span className="hint">The subject of a topic cannot be changed.</span>}
            </div>
            <div className="form-grid">
              <div className="field"><label htmlFor="tp-f-name">Topic name<span className="req" aria-hidden="true">*</span></label><input id="tp-f-name" className="input" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Collections" /></div>
              <div className="field"><label htmlFor="tp-f-sev">Severity<span className="req" aria-hidden="true">*</span></label>
                <select id="tp-f-sev" className="select" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{SEVERITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </div>
            </div>
            <div className="field"><label htmlFor="tp-f-desc">Description</label><textarea id="tp-f-desc" className="textarea" maxLength={500} style={{ minHeight: 96 }} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What this topic covers" /></div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete topic?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p>Delete <strong>{remove.name}</strong> from {remove.subject?.name}? A topic that still has questions cannot be deleted.</p>
        </Modal>
      )}
      {rv.dialog}
    </>
  );
}
