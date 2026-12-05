import { useState } from 'react';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, usePaged, useToast } from '../../components/ui';

const FILTERS = [['', 'All statuses'], ['verified', 'Verified'], ['unverified', 'Not verified']];

// Super admin only: every skill in one table. Only verified skills appear in skill dropdowns for all users.
export default function AdminSkills() {
  const { data, loading, error, reload } = useApi('/admin/skills');
  const toast = useToast();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState('');
  const [edit, setEdit] = useState(null);
  const [adding, setAdding] = useState(false);
  const [accept, setAccept] = useState(null);
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);

  const q = search.trim().toLowerCase();
  const rows = (data?.items || []).filter((s) => (!show || (show === 'verified') === s.verified) && s.name.toLowerCase().includes(q));
  const paged = usePaged(rows, { resetKey: `${show}|${q}` });

  async function run(fn, done) {
    setBusy(true);
    try { await fn(); done(); reload(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const addTyped = (e) => {
    e.preventDefault();
    const names = text.split(',').map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    run(async () => {
      const r = await api('/admin/skills', { method: 'POST', body: { names } });
      toast(r.added ? `${r.added} ${r.added === 1 ? 'skill' : 'skills'} verified` : 'Already verified');
    }, () => { setText(''); setAdding(false); });
  };
  const doAccept = () => run(async () => { await api('/admin/skills', { method: 'POST', body: { names: [accept.name] } }); toast(`${accept.name} verified`); }, () => setAccept(null));
  const doRename = () => run(async () => { await api(`/admin/skills/${edit._id}`, { method: 'PATCH', body: { name: edit.name } }); toast('Skill renamed'); }, () => setEdit(null));
  const doRemove = () => run(async () => { await api(`/admin/skills/${remove._id}`, { method: 'DELETE' }); toast(`${remove.name} removed from verified skills`); }, () => setRemove(null));

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Verified skills</h1><p className="pw-support">Only verified skills are shown in skill dropdowns for all users. <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.verified}</strong> verified, <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.unverified}</strong> waiting.</p></div>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <div className="dt__search" role="search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="sk-search">Search skills</label>
              <input id="sk-search" className="input" placeholder="Search skills" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="sk-status">Status</label>
            <select id="sk-status" className="select" style={{ width: 'auto' }} value={show} onChange={(e) => setShow(e.target.value)}>{FILTERS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select>
          </div>
          <button className="pw-btn pw-btn--primary" onClick={() => { setText(''); setAdding(true); }}><Icon name="plus" size={18} />Add new</button>
        </div>

        {!rows.length ? <Empty title="No skills found" text={q || show ? 'Try a different search or status.' : undefined} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 720 }}>
            <thead><tr><th>Skill</th><th>Jobs</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{paged.items.map((s) => (
              <tr key={s._id || `u-${s.name}`}>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{s.name}</strong></div></td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{s.jobs}</td>
                <td><span className={`status status--dot status--${s.verified ? 'active' : 'pending'}`}>{s.verified ? 'Verified' : 'Not verified'}</span></td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  {s.verified ? (
                    <>
                      <button className="icon-btn" title="Edit" aria-label={`Edit ${s.name}`} onClick={() => setEdit({ _id: s._id, name: s.name })}><Icon name="edit" size={18} /></button>
                      <button className="icon-btn" title="Delete" aria-label={`Delete ${s.name}`} style={{ color: 'var(--danger)' }} onClick={() => setRemove(s)}><Icon name="trash" size={18} /></button>
                    </>
                  ) : (
                    <button className="icon-btn" title="Accept" aria-label={`Accept ${s.name}`} style={{ color: 'var(--accent)' }} onClick={() => setAccept(s)}><Icon name="check" size={18} /></button>
                  )}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager {...paged.pager} />
      </section>

      {adding && (
        <Modal title="Add new skills" onClose={() => setAdding(false)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setAdding(false)}>Cancel</button><button className="pw-btn pw-btn--primary" form="sk-add-form" disabled={busy || !text.trim()}>{busy ? 'Adding…' : 'Add'}</button></>}>
          <form id="sk-add-form" className="field" onSubmit={addTyped}>
            <label htmlFor="sk-new">Skill name</label>
            <input id="sk-new" className="input" autoFocus value={text} onChange={(e) => setText(e.target.value.slice(0, 2000))} placeholder="e.g. Kafka, Figma, Power BI" />
            <span className="hint">Added skills are verified straight away. Separate several skills with commas.</span>
          </form>
        </Modal>
      )}
      {accept && (
        <Modal title="Accept skill?" onClose={() => setAccept(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setAccept(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doAccept}>Yes</button></>}>
          <p>Verify <strong>{accept.name}</strong>? It will be shown in skill dropdowns for all users.</p>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete skill?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p>Remove <strong>{remove.name}</strong> from verified skills? It will no longer be shown in dropdowns. Profiles and jobs that already list it keep it.</p>
        </Modal>
      )}
      {edit && (
        <Modal title="Edit skill" onClose={() => setEdit(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setEdit(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy || !edit.name.trim()} onClick={doRename}>Save</button></>}>
          <div className="field"><label htmlFor="sk-edit">Skill name</label><input id="sk-edit" className="input" value={edit.name} maxLength={40} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
        </Modal>
      )}
    </>
  );
}
