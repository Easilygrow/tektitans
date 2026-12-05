import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, usePaged, useToast } from '../../components/ui';

// Approval state of a subject or topic a company asked for.
export const REVIEW_STATUSES = [['', 'All statuses'], ['pending', 'Pending approval'], ['approved', 'Approved'], ['rejected', 'Rejected']];
const REVIEW_CLASS = { approved: 'active', pending: 'pending', rejected: 'blocked' };
const REVIEW_LABEL = { approved: 'Approved', pending: 'Pending approval', rejected: 'Rejected' };
export const ReviewTag = ({ value, note }) => (
  <span className={`status status--dot status--${REVIEW_CLASS[value] || 'active'}`} title={value === 'rejected' && note ? `Reason: ${note}` : undefined}>{REVIEW_LABEL[value] || 'Approved'}</span>
);

// Approve / reject buttons and the reject-reason pop-up, shared by Subjects and Topics.
export function useReview(kind, reload) {
  const toast = useToast();
  const [rejecting, setRejecting] = useState(null); // { item, note }
  const [busy, setBusy] = useState(false);
  async function review(item, action, note) {
    setBusy(true);
    try {
      await api(`/admin/${kind}/${item._id}/review`, { method: 'POST', body: { action, note } });
      toast(action === 'approve' ? `${item.name} approved. It is now available to all job posters.` : `${item.name} rejected`);
      setRejecting(null); reload();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const buttons = (item) => item.status === 'pending' && <>
    <button className="icon-btn" title="Approve" aria-label={`Approve ${item.name}`} style={{ color: 'var(--accent)' }} disabled={busy} onClick={() => review(item, 'approve')}><Icon name="check" size={18} /></button>
    <button className="icon-btn" title="Reject" aria-label={`Reject ${item.name}`} style={{ color: 'var(--danger)' }} onClick={() => setRejecting({ item, note: '' })}><Icon name="close" size={18} /></button>
  </>;
  const dialog = rejecting && (
    <Modal title={`Reject ${rejecting.item.name}?`} onClose={() => setRejecting(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRejecting(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy || !rejecting.note.trim()} onClick={() => review(rejecting.item, 'reject', rejecting.note.trim())}>Reject</button></>}>
      <p className="pw-support">Requested by {rejecting.item.company?.name || 'a company'}. They will see this reason.</p>
      <div className="field"><label htmlFor="rv-note">Reason<span className="req" aria-hidden="true">*</span></label><textarea id="rv-note" className="textarea" maxLength={300} value={rejecting.note} onChange={(e) => setRejecting({ ...rejecting, note: e.target.value })} placeholder="e.g. Already covered by the subject “Java”." /></div>
    </Modal>
  );
  return { buttons, dialog };
}

// Question bank subjects. Super admin: manage all and approve company requests.
// Company (mode="employer"): request new subjects; they stay private to the company until approved.
export default function Subjects({ mode = 'admin' }) {
  const isAdmin = mode === 'admin';
  const listUrl = isAdmin ? '/admin/subjects' : '/bank/manage/subjects';
  const writeBase = isAdmin ? '/admin/subjects' : '/bank/subjects';
  const { data, loading, error, reload } = useApi(listUrl);
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null); // { _id?, name, description }
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const rv = useReview('subjects', reload);

  const q = search.trim().toLowerCase();
  const all = data?.items || [];
  const pending = all.filter((s) => s.status === 'pending').length;
  const rows = all
    .filter((s) => (!status || s.status === status) && (s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q)))
    .sort((a, b) => (b.status === 'pending') - (a.status === 'pending')); // pending first, otherwise by name
  const paged = usePaged(rows, { resetKey: `${q}|${status}` });
  const canEdit = (s) => isAdmin || (s.mine && s.status !== 'approved');

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const body = { name: form.name, description: form.description };
      if (form._id) await api(`${writeBase}/${form._id}`, { method: 'PATCH', body });
      else await api(writeBase, { method: 'POST', body });
      toast(isAdmin ? (form._id ? 'Subject updated' : 'Subject added') : (form._id ? 'Request updated and sent for review' : 'Subject sent to TekTitans for approval'));
      setForm(null); reload();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  async function doRemove() {
    setBusy(true);
    try { await api(`${writeBase}/${remove._id}`, { method: 'DELETE' }); toast(`${remove.name} deleted`); setRemove(null); reload(); }
    catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Subjects</h1><p className="pw-support">{isAdmin
          ? <>Subjects group the question bank, and each subject is a skill test for candidates. Subjects added by companies wait here for your approval. <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{all.length}</strong> in total{pending ? <>, <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{pending}</strong> pending</> : ''}.</>
          : <>Subjects your job tests can use. A subject you add is reviewed by TekTitans: until it is approved only your company sees it, and once approved every job poster can use it.</>}</p></div>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <div className="dt__search" role="search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="sb-search">Search subjects</label>
              <input id="sb-search" className="input" placeholder="Search subjects" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="sb-status">Status</label>
            <select id="sb-status" className="select" style={{ width: 'auto' }} value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
              {REVIEW_STATUSES.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
            </select>
          </div>
          <button className="pw-btn pw-btn--primary" onClick={() => setForm({ name: '', description: '' })}><Icon name="plus" size={18} />Add new</button>
        </div>

        {!rows.length ? <Empty title="No subjects found" text={q || status ? 'Try a different search or status.' : 'Add your first subject.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 820 }}>
            <thead><tr><th>Subject</th><th>Added by</th><th>Topics</th><th>Questions</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{paged.items.map((s) => (
              <tr key={s._id}>
                <td style={{ maxWidth: 420 }}><div className="cell-title"><strong style={{ fontWeight: 500 }}>{s.name}</strong>{s.description && <span>{s.description}</span>}</div></td>
                <td className="muted">{isAdmin ? (s.company?.name || 'TekTitans') : (s.mine ? 'Your company' : 'TekTitans')}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{s.topics}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{s.questions}</td>
                <td><ReviewTag value={s.status} note={s.reviewNote} />{s.status === 'rejected' && s.reviewNote && <span className="rv-note">{s.reviewNote}</span>}</td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  {isAdmin && rv.buttons(s)}
                  {canEdit(s) ? <>
                    <button className="icon-btn" title="Edit" aria-label={`Edit ${s.name}`} onClick={() => setForm({ _id: s._id, name: s.name, description: s.description || '' })}><Icon name="edit" size={18} /></button>
                    <button className="icon-btn" title="Delete" aria-label={`Delete ${s.name}`} style={{ color: 'var(--danger)' }} onClick={() => setRemove(s)}><Icon name="trash" size={18} /></button>
                  </> : <span className="muted">—</span>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager {...paged.pager} />
      </section>

      {form && (
        <Modal title={form._id ? 'Edit subject' : 'Add new subject'} onClose={() => setForm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setForm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" form="sb-form" disabled={busy || !form.name.trim()}>{busy ? 'Saving…' : isAdmin ? (form._id ? 'Save' : 'Add') : 'Send for approval'}</button></>}>
          <form id="sb-form" className="form-stack" onSubmit={save}>
            {!isAdmin && <p className="callout callout--muted" style={{ margin: 0 }}><Icon name="info" size={18} /><span>TekTitans reviews new subjects. You can use it in your own tests straight away; other companies see it after approval.</span></p>}
            <div className="field"><label htmlFor="sb-name">Subject name<span className="req" aria-hidden="true">*</span></label><input id="sb-name" className="input" required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Java" /></div>
            <div className="field"><label htmlFor="sb-desc">Description</label><textarea id="sb-desc" className="textarea" maxLength={500} style={{ minHeight: 96 }} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What this subject covers" /></div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete subject?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p>Delete <strong>{remove.name}</strong>? A subject that still has topics or questions cannot be deleted.</p>
        </Modal>
      )}
      {rv.dialog}
    </>
  );
}
